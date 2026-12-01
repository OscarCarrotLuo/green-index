import {useEffect,useState} from 'react';
import maplibregl,{type Map} from 'maplibre-gl';
import {researchAsset} from './assets';
import {parseVeg3d,parseCityVeg3d,treesFromTile,tilesNear,thinTrees,absoluteTemplate,TREE_BUDGET,VEG3D_COLORS,type Veg3dSummary} from './vegetation3dModel';
import {TreeLayer} from './treeLayer';
export {nearPilot,VEG3D_COLORS,type Veg3dSummary} from './vegetation3dModel';

// Schematic 3D for the vegetation lens of every study area. Everything loads only where the map is looking:
// trees are placed in the browser from the published U-Net class tiles near the view, and buildings come from
// vector tiles (Philadelphia's official heights, OpenStreetMap context elsewhere). Grass/shrub is the class raster on the ground.
export const veg3dBase=researchAsset('data/philadelphia/vegetation-3d');
/** Buildings and trees appear from this zoom; below it the view is too wide to draw them usefully. */
export const VEG3D_MIN_ZOOM=14;
const OSM_TILES='https://tiles.openfreemap.org/planet';
/** An absolute tile template for this page (see absoluteTemplate). */
export const tileTemplate=(path:string)=>absoluteTemplate(path,location.href);

/** One summary per study area, loaded on first use and kept for the session (a failure is retried on the next request). */
const summaries=new globalThis.Map<string,Promise<Veg3dSummary>>();
function loadSummary(city:string){
 let p=summaries.get(city);
 if(!p){
  const url=city==='philadelphia'?`${veg3dBase}/summary.json`:researchAsset(`data/${city}/vegetation-3d.json`);
  p=fetch(url).then(r=>{if(!r.ok)throw new Error(String(r.status));return r.json()}).then(raw=>{
   const s=city==='philadelphia'?parseVeg3d(raw,researchAsset):parseCityVeg3d(raw,city,researchAsset);if(!s)throw new Error('malformed');return s});
  summaries.set(city,p);p.catch(()=>{if(summaries.get(city)===p)summaries.delete(city)});
 }
 return p;
}
export function useVegetation3d(on:boolean,city='philadelphia'){
 const [state,setState]=useState<{city:string;summary:Veg3dSummary|null;error:string}>({city,summary:null,error:''});
 useEffect(()=>{if(!on)return;let live=true;
  loadSummary(city).then(summary=>{if(live)setState({city,summary,error:''})},e=>{if(live)setState({city,summary:null,error:(e as Error).message==='malformed'?'The 3D data is malformed.':'The 3D view could not load.'})});
  return()=>{live=false}},[on,city]);
 return state.city===city?{summary:state.summary,error:state.error}:{summary:null,error:''};
}

/** Decode a class tile to RGBA without colour management, so class colours stay exact. */
async function tilePixels(url:string,signal:AbortSignal){
 const r=await fetch(url,{signal});if(r.status===404)return null;if(!r.ok)throw new Error(String(r.status));
 const bmp=await createImageBitmap(await r.blob(),{premultiplyAlpha:'none',colorSpaceConversion:'none'});
 if(signal.aborted){bmp.close();throw new DOMException('aborted','AbortError')}
 const canvas=typeof OffscreenCanvas!=='undefined'?new OffscreenCanvas(bmp.width,bmp.height):Object.assign(document.createElement('canvas'),{width:bmp.width,height:bmp.height});
 const ctx=canvas.getContext('2d',{willReadFrequently:true}) as CanvasRenderingContext2D|OffscreenCanvasRenderingContext2D|null;if(!ctx){bmp.close();return null}
 // Read the size before close(): a closed bitmap reports zero width.
 const size=bmp.width;ctx.drawImage(bmp,0,0);const data=ctx.getImageData(0,0,size,bmp.height).data;bmp.close();return {data,size};
}

const CACHE_TILES=48;
/** Keeps the trees of the class tiles nearest the view. Requests for tiles that leave the view are cancelled; finished tiles stay in a
 *  bounded cache (oldest unused dropped first); the drawn set stays within TREE_BUDGET instances. */
class TreeTiles{
 private cache=new globalThis.Map<string,Float64Array>();private loading=new globalThis.Map<string,AbortController>();
 private wanted:{key:string;near:boolean}[]=[];private active=false;private timer:ReturnType<typeof setTimeout>|undefined;
 /** The tile set last drawn; a camera move that keeps it (every frame of a tour) uploads nothing. */
 private drawn='';
 constructor(private map:Map,private layer:TreeLayer,private s:Veg3dSummary,private budget=TREE_BUDGET){this.update=this.update.bind(this)}
 setActive(on:boolean){if(on===this.active)return;this.active=on;
  if(on){this.map.on('moveend',this.update);this.update()}else{this.map.off('moveend',this.update);this.cancel(()=>true);this.wanted=[];this.drawn='';this.layer.setTrees(new Float64Array(0))}}
 private cancel(stale:(key:string)=>boolean){for(const [k,a] of this.loading)if(stale(k)){a.abort();this.loading.delete(k)}}
 private update(){
  const m=this.map,z=this.s.classes.zoom;
  if(m.getZoom()<VEG3D_MIN_ZOOM){this.wanted=[];this.drawn='';this.cancel(()=>true);this.layer.setTrees(new Float64Array(0));return}
  // Close in, a ring of one tile (about 2.8 km square) is enough; further out, two (about 4.7 km).
  const c=maplibregl.MercatorCoordinate.fromLngLat(m.getCenter()),ring=m.getZoom()>=16?1:2,[w,so,e,n]=this.s.bbox,v=m.getBounds();
  const n2=2**z,lat=(t:number)=>Math.atan(Math.sinh(Math.PI-2*Math.PI*t/n2))*180/Math.PI;
  const inside=([x,y]:[number,number])=>{const west=x/n2*360-180,east=(x+1)/n2*360-180,north=lat(y),south=lat(y+1);
   return east>=Math.max(w,v.getWest())&&west<=Math.min(e,v.getEast())&&north>=Math.max(so,v.getSouth())&&south<=Math.min(n,v.getNorth())};
  const cx=Math.floor(c.x*n2),cy=Math.floor(c.y*n2);
  this.wanted=tilesNear(c.x,c.y,z,ring).filter(inside).map(([x,y])=>({key:`${x}/${y}`,near:Math.max(Math.abs(x-cx),Math.abs(y-cy))<=1}));
  const keys=new Set(this.wanted.map(t=>t.key));
  this.cancel(k=>!keys.has(k));
  for(const {key} of this.wanted)if(!this.cache.has(key)&&!this.loading.has(key))this.load(key);
  const drawn=this.wanted.map(t=>`${t.key}${t.near?'n':''}${this.cache.has(t.key)?'':'?'}`).join();
  if(drawn!==this.drawn)this.publish();
 }
 /** Tiles finishing together upload once: the combined instance list is rebuilt at most every 120 ms while tiles arrive. */
 private soon(){if(this.timer===undefined)this.timer=setTimeout(()=>{this.timer=undefined;if(this.active)this.publish()},120)}
 private load(k:string){
  const [x,y]=k.split('/').map(Number),z=this.s.classes.zoom,abort=new AbortController();this.loading.set(k,abort);
  const url=new URL(this.s.classes.tiles.replace('{z}',String(z)).replace('{x}',String(x)).replace('{y}',String(y)),location.href).href;
  tilePixels(url,abort.signal).then(px=>{
   this.cache.set(k,px?treesFromTile(px.data,px.size,x,y,z,this.s.classes.tree):new Float64Array(0));
   if(this.cache.size>CACHE_TILES){const keep=new Set(this.wanted.map(t=>t.key));for(const old of this.cache.keys()){if(!keep.has(old)){this.cache.delete(old);if(this.cache.size<=CACHE_TILES)break}}}
  }).catch(()=>{}).finally(()=>{if(this.loading.get(k)===abort)this.loading.delete(k);if(this.active&&!abort.signal.aborted)this.soon()});
 }
  private publish(){
  this.drawn=this.wanted.map(t=>`${t.key}${t.near?'n':''}${this.cache.has(t.key)?'':'?'}`).join();
  const pick=(near:boolean)=>this.wanted.filter(t=>t.near===near).map(t=>this.cache.get(t.key)).filter((t):t is Float64Array=>!!t);
  this.layer.setTrees(thinTrees(pick(true),pick(false),this.budget));
  const el=this.map.getContainer();el.dataset.veg3dTrees=String(this.layer.count);el.dataset.veg3dTiles=`${this.wanted.filter(t=>this.cache.has(t.key)).length}/${this.wanted.length}`;
 }
 dispose(){clearTimeout(this.timer);this.timer=undefined;this.setActive(false);this.cache.clear()}
}

const managers=new WeakMap<Map,TreeTiles>(),treeLayers=new WeakMap<Map,TreeLayer>();

/** Sources and layers are added once per map; the vegetation lens toggles them. */
/** `budget` caps the drawn tree instances (the homepage tour, which redraws every frame, uses a smaller one). */
export function addVeg3d(m:Map,s:Veg3dSummary,budget=TREE_BUDGET){
 if(m.getSource('veg3d-buildings'))return;
 const b=s.buildings;
 if(b.kind==='local'){
  m.addSource('veg3d-buildings',{type:'vector',tiles:[tileTemplate(b.tiles)],minzoom:b.minzoom,maxzoom:b.maxzoom,bounds:s.bbox,attribution:b.attribution});
  m.addLayer({id:'veg3d-buildings',type:'fill-extrusion',source:'veg3d-buildings','source-layer':b.layer,minzoom:VEG3D_MIN_ZOOM,layout:{visibility:'none'},
   paint:{'fill-extrusion-color':VEG3D_COLORS.building,'fill-extrusion-base':0,'fill-extrusion-height':['get','h'],'fill-extrusion-opacity':.86,'fill-extrusion-vertical-gradient':true}});
 }else{
  // OpenStreetMap buildings as context (OpenMapTiles schema): mapped heights where present, the schema's default elsewhere.
  m.addSource('veg3d-buildings',{type:'vector',url:OSM_TILES,attribution:b.attribution});
  m.addLayer({id:'veg3d-buildings',type:'fill-extrusion',source:'veg3d-buildings','source-layer':'building',minzoom:VEG3D_MIN_ZOOM,filter:['!=',['get','hide_3d'],true],layout:{visibility:'none'},
   paint:{'fill-extrusion-color':VEG3D_COLORS.building,'fill-extrusion-base':['coalesce',['get','render_min_height'],0],'fill-extrusion-height':['coalesce',['get','render_height'],6],'fill-extrusion-opacity':.8,'fill-extrusion-vertical-gradient':true}});
 }
 const layer=new TreeLayer('veg3d-trees');m.addLayer(layer);treeLayers.set(m,layer);
 const manager=new TreeTiles(m,layer,s,budget);managers.set(m,manager);m.once('remove',()=>manager.dispose());
}

export function showVeg3d(m:Map,on:boolean){
 if(m.getLayer('veg3d-buildings'))m.setLayoutProperty('veg3d-buildings','visibility',on?'visible':'none');
 managers.get(m)?.setActive(on);treeLayers.get(m)?.setVisible(on);
}

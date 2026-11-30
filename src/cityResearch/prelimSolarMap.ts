import type {Map,GeoJSONSource,ExpressionSpecification,LayerSpecification} from 'maplibre-gl';
import type {Feature,FeatureCollection} from 'geojson';
import {PV_COLOR} from '../philadelphia/solarModel';
import {parseTileIndex,groupsInView,type PrelimSolar,type PrelimLayer,type PrelimScene,type TileGroup} from './preliminarySolar';

const EMPTY:FeatureCollection={type:'FeatureCollection',features:[]};
const PREFIX='prelim-';
/** Layer roles by id (the contract's layer names): predicted PV in the PV colour, scored coverage as a dashed outline, everything else as quiet context. */
export const prelimRole=(id:string)=>/predict|candidate_loc|contour/i.test(id)?'pv':/window|coverage|footprint|scored/i.test(id)?'coverage':/site|example|control$/i.test(id)?'site':'context';
const role=(l:PrelimLayer)=>prelimRole(l.id);
export const PRELIM_COLORS={pv:PV_COLOR,coverage:'#c8ced5',site:'#f5ead0',context:'#ecf2fa'} as const;
const GROUP_CACHE=160;

/** Map layers of one preliminary product: plain GeoJSON layers load once; a tile-index layer (NYC) loads only the groups in view at its zoom.
 *  Stale group requests are cancelled when the view moves; loaded groups stay in a bounded cache. One scene image can be shown at a time. */
export class PrelimLayers{
 private abort=new AbortController();private groupAbort=new globalThis.Map<string,AbortController>();private groups=new globalThis.Map<string,Feature[]>();
 private index=new globalThis.Map<string,TileGroup[]>();private visible=false;private scene:string|null=null;private timer:ReturnType<typeof setTimeout>|undefined;
 /** Optional layers (default_visible: false) stay off until asked for. */
 private optional=new Set<string>();
 constructor(private map:Map,private data:PrelimSolar,private base:string,private fail:(message:string)=>void,private stats:(s:Record<string,number>)=>void=()=>{}){this.update=this.update.bind(this)}
 private url(path:string){return new URL(`${this.base}/${path}`,location.href).href}
 private get(path:string,signal:AbortSignal){return fetch(this.url(path),{signal}).then(r=>{if(!r.ok||!/json/.test(r.headers.get('content-type')??''))throw Error(`${path} ${r.status}`);return r.json()})}
 layerIds(){return this.data.layers.flatMap(l=>[`${PREFIX}${l.id}-fill`,`${PREFIX}${l.id}-line`,`${PREFIX}${l.id}-point`]).filter(id=>this.map.getLayer(id))}
 start(){
  const m=this.map;
  m.addSource(`${PREFIX}scene`,{type:'image',url:'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7',coordinates:[[0,0.001],[0.001,0.001],[0.001,0],[0,0]]});
  m.addLayer({id:`${PREFIX}scene`,type:'raster',source:`${PREFIX}scene`,layout:{visibility:'none'},paint:{'raster-opacity':.92,'raster-fade-duration':0}});
  // Context first, then coverage, sites and predicted PV on top.
  const order=['context','coverage','site','pv'];
  for(const l of [...this.data.layers].sort((a,b)=>order.indexOf(role(a))-order.indexOf(role(b)))){
   const id=`${PREFIX}${l.id}`,r=role(l),color=PRELIM_COLORS[r],zoom={minzoom:l.minZoom,maxzoom:l.maxZoom};
   m.addSource(id,{type:'geojson',data:EMPTY});
   const add=(spec:Omit<LayerSpecification,'source'>)=>m.addLayer({...spec,source:id,layout:{visibility:'none'},...zoom} as LayerSpecification);
   if(l.geometry==='polygon'){
    if(r==='pv'||r==='coverage')add({id:`${id}-fill`,type:'fill',paint:{'fill-color':color,'fill-opacity':r==='pv'?.55:.07}} as Omit<LayerSpecification,'source'>);
    add({id:`${id}-line`,type:'line',paint:{'line-color':color,'line-width':r==='pv'?['interpolate',['linear'],['zoom'],12,.6,19,1.8] as ExpressionSpecification:1,'line-opacity':r==='context'?.45:.85,...(r==='coverage'?{'line-dasharray':[2,1.2]}:{})}} as Omit<LayerSpecification,'source'>);
   }else if(l.geometry==='line')add({id:`${id}-line`,type:'line',paint:{'line-color':color,'line-width':.8,'line-opacity':.5}} as Omit<LayerSpecification,'source'>);
   else add({id:`${id}-point`,type:'circle',paint:{'circle-color':r==='site'?'rgba(0,0,0,0)':color,'circle-radius':(r==='pv'?['interpolate',['linear'],['zoom'],12,1.6,15,3,18,5]:['interpolate',['linear'],['zoom'],9,3,15,6]) as ExpressionSpecification,'circle-stroke-color':color,'circle-stroke-width':r==='site'?2:.8}} as Omit<LayerSpecification,'source'>);
   if(l.type==='geojson')this.get(l.path,this.abort.signal).then((fc:FeatureCollection)=>{(m.getSource(id) as GeoJSONSource|undefined)?.setData(fc);
    // Districts with per-district counts are coloured by model-flagged pixels (a count, not a coverage share).
    const counts=(fc.features??[]).map(f=>Number(f.properties?.raw_candidate_pixels)).filter(Number.isFinite),max=Math.max(0,...counts);
    if(l.geometry==='polygon'&&counts.length&&max>0){if(!m.getLayer(`${id}-fill`))m.addLayer({id:`${id}-fill`,type:'fill',source:id,minzoom:l.minZoom,maxzoom:l.maxZoom,layout:{visibility:this.visible&&this.layerOn(`${id}-fill`)?'visible':'none'},
     paint:{'fill-color':['interpolate',['linear'],['coalesce',['get','raw_candidate_pixels'],0],0,'#2a2f36',max,PV_COLOR],'fill-opacity':.55}},`${id}-line`)}})
    .catch(e=>{if(e.name!=='AbortError')this.fail(`${l.label} could not load.`)});
   else this.get(l.path,this.abort.signal).then(raw=>{this.index.set(l.id,parseTileIndex(raw));this.update()}).catch(e=>{if(e.name!=='AbortError')this.fail(`${l.label} could not load.`)});
  }
  for(const l of this.data.layers)if(!l.defaultVisible)this.optional.add(l.id);
  m.on('moveend',this.update);
 }
 private layerOn(id:string){const l=this.data.layers.find(x=>id.startsWith(`${PREFIX}${x.id}-`));return !!l&&!this.optional.has(l.id)}
 setOptional(id:string,on:boolean){if(on)this.optional.delete(id);else this.optional.add(id);if(this.visible)for(const lid of this.layerIds())this.map.setLayoutProperty(lid,'visibility',this.layerOn(lid)?'visible':'none')}
 /** Viewport groups for each tile-index layer, from its minimum zoom; requests that leave the view are cancelled. */
 private update(){
  const m=this.map,z=m.getZoom(),b=m.getBounds(),view:[number,number,number,number]=[b.getWest(),b.getSouth(),b.getEast(),b.getNorth()];
  const wanted=new Set<string>();
  for(const l of this.data.layers){if(l.type!=='tile-index')continue;const idx=this.index.get(l.id);if(!idx)continue;
   const groups=this.visible&&z>=l.minZoom&&z<=l.maxZoom?groupsInView(idx,view):[];
   for(const g of groups){const key=`${l.id}|${g.path}`;wanted.add(key);if(!this.groups.has(key)&&!this.groupAbort.has(key))this.load(l,g,key)}
  }
  for(const [k,a] of this.groupAbort)if(!wanted.has(k)){a.abort();this.groupAbort.delete(k)}
  if(this.groups.size>GROUP_CACHE)for(const k of this.groups.keys()){if(!wanted.has(k)){this.groups.delete(k);if(this.groups.size<=GROUP_CACHE)break}}
  this.publish(wanted);
 }
 private load(l:PrelimLayer,g:TileGroup,key:string){
  const a=new AbortController();this.groupAbort.set(key,a);
  this.get(g.path,a.signal).then((fc:FeatureCollection)=>{this.groups.set(key,Array.isArray(fc?.features)?fc.features:[])}).catch(()=>{})
   .finally(()=>{if(this.groupAbort.get(key)===a)this.groupAbort.delete(key);if(!a.signal.aborted&&this.timer===undefined)this.timer=setTimeout(()=>{this.timer=undefined;this.update()},120)});
 }
 private publish(wanted:Set<string>){
  const counts:Record<string,number>={};
  for(const l of this.data.layers){if(l.type!=='tile-index')continue;
   const features=[...wanted].filter(k=>k.startsWith(`${l.id}|`)).flatMap(k=>this.groups.get(k)??[]);counts[l.id]=features.length;
   (this.map.getSource(`${PREFIX}${l.id}`) as GeoJSONSource|undefined)?.setData({type:'FeatureCollection',features})}
  counts.groupsLoaded=this.groups.size;counts.groupsPending=this.groupAbort.size;this.stats(counts);
 }
 setVisible(on:boolean){
  if(on===this.visible)return;this.visible=on;
  for(const id of this.layerIds())this.map.setLayoutProperty(id,'visibility',on&&this.layerOn(id)?'visible':'none');
  this.map.setLayoutProperty(`${PREFIX}scene`,'visibility',on&&this.scene?'visible':'none');
  this.update();
 }
 /** The scene's portable image, georeferenced by its NW, NE, SE, SW corners; null hides it. */
 setScene(scene:PrelimScene|null){
  this.scene=scene?.image&&scene.corners?scene.id:null;
  const src=this.map.getSource(`${PREFIX}scene`) as {updateImage?:(o:{url:string;coordinates:[number,number][]})=>void}|undefined;
  if(scene?.image&&scene.corners)src?.updateImage?.({url:this.url(scene.image),coordinates:scene.corners});
  this.map.setLayoutProperty(`${PREFIX}scene`,'visibility',this.visible&&this.scene?'visible':'none');
 }
 stop(){
  clearTimeout(this.timer);this.abort.abort();for(const a of this.groupAbort.values())a.abort();this.groupAbort.clear();this.groups.clear();this.map.off('moveend',this.update);
  try{if(!this.map.getStyle())return;for(const l of this.map.getStyle().layers)if(l.id.startsWith(PREFIX))this.map.removeLayer(l.id);
   for(const id of Object.keys(this.map.getStyle().sources))if(id.startsWith(PREFIX))this.map.removeSource(id)}catch{/* map already removed */}
 }
}

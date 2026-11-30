import {useEffect,useRef,useState,type ReactNode} from 'react';
import maplibregl,{type Map,type StyleSpecification,type ExpressionSpecification,type GeoJSONSource} from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import type {FeatureCollection} from 'geojson';
import type {Lens} from '../data';
import {fitArea,type Bounds} from '../philadelphia/mapLayout';
import {CITY_DETAIL} from '../philadelphia/solarCityModel';
import {addSolarCity,setSolarCityData,showSolarCity,highlightSolarCity,hitSolarCity,CITY_SOURCES,type SolarCityLayer,type CityHit} from '../philadelphia/solarCityMap';
import {PV_COLOR} from '../philadelphia/solarModel';
import {PvShards,CANDIDATE_COLOR,type ShardKind} from './pvShards';
import {attachNaip,naipKey as naipKeyOf,type NaipRegistration,type NaipState} from './naipSource';
import {addVeg3d,showVeg3d,nearPilot,VEG3D_MIN_ZOOM,type Veg3dSummary} from '../philadelphia/vegetation3d';
import {PrelimLayers} from './prelimSolarMap';
import type {PrelimSolar,PrelimScene} from './preliminarySolar';

/** Native PV geometry of an export that publishes block shards: index and shard folder URLs, and which extra layers it declares. */
export type PvGeometryLayer={index:string;base:string;candidates:boolean;unknown:boolean};
const SHARD_SOURCE:Record<Exclude<ShardKind,'roof'>,string>={outside:'pvshard-outside',unknown:'pvshard-unknown'};
const SHARD_LAYERS=['pvshard-unknown-fill','pvshard-unknown-line','pvshard-outside-fill','pvshard-outside-line'];
const SHARD_HITS=['pvshard-outside-fill','pvshard-unknown-fill'];
const HATCH='pvshard-hatch';
function hatch(){const s=8,data=new Uint8Array(s*s*4);
 for(let y=0;y<s;y++)for(let x=0;x<s;x++)if((x+y)%s<2){const i=(y*s+x)*4;data.set([200,206,213,210],i)}
 return {width:s,height:s,data}}

export type MapCommand={id:number;action:string;center?:[number,number];zoom?:number;bounds?:Bounds};
/** `tracts` holds the declared districts (the layer ids keep Philadelphia's names); `live` is true for a loaded export even without districts. */
export type VegLayer={live:boolean;tracts:FeatureCollection|null;fill:ExpressionSpecification|null;pixels:boolean;tiles:{url:string;minzoom:number;maxzoom:number;bounds:[number,number,number,number]}|null;attribution:string;selected:string;hovered:string;
 imagery:{url:string|null;registration:NaipRegistration|null;tileSize:256|512;minzoom:number;maxzoom:number;bounds:[number,number,number,number];attribution:string}|null};
export type TipKind='tract'|'solar'|'prelim';
/** A preliminary solar product (NYC, LA, Chicago): its layers draw on the solar lens instead of a citywide coverage export. */
export type PrelimLayer={data:PrelimSolar;base:string;scene:PrelimScene|null;shown?:string[]};
const EMPTY:FeatureCollection={type:'FeatureCollection',features:[]};
const none=['==',['get','id'],''] as ExpressionSpecification;
const SELECTED='#f5ead0';
/** Reviewed PV outside the mapped roofs (a reviewed-correction export's supplemental layer). */
const SUPP_SOURCE='review-supplemental',SUPP_FILL='review-supplemental-fill',SUPP_LINE='review-supplemental-line';
/** Whole-city views clear the page heading by the city's full bounding box (see mapLayout.clearOfTitle). */
const TITLE_INSET=0;

// One map serves every lens of a five-city page, as on Philadelphia's: lens changes toggle layers.
// Tract layers keep Philadelphia's `district-*` ids, which the shared citywide solar layers stack beneath.
/** `onZoomBand(close, source)`: close is the detail band; source is true once the export's own imagery has taken over from the context imagery.
 *  `markersClose` keeps the per-footprint PV markers drawn close in, for an export that publishes no PV outlines; `smallMarkers` draws them
 *  small and faint at city scale, so district colours stay readable under thousands of markers.
 *  `geometry` loads exact native PV cells by viewport close in: roof PV in the predicted-PV layers, candidates and unknown coverage in their own. */
export default function CityResearchMap({name,bounds,lens,command,veg,veg3d={on:false,summary:null},prelim=null,onTract,onTractHover,solar,supplemental=null,markersClose=false,smallMarkers=markersClose,geometry=null,onSolarPick,onSolarHover,onZoomBand,onNaipState,tooltip}:{
 name:string;bounds:Bounds;lens:Lens;command:MapCommand;
 veg:VegLayer;veg3d?:{on:boolean;summary:Veg3dSummary|null};prelim?:PrelimLayer|null;onTract:(id:string)=>void;onTractHover:(id:string)=>void;
 solar:SolarCityLayer;supplemental?:FeatureCollection|null;markersClose?:boolean;smallMarkers?:boolean;geometry?:PvGeometryLayer|null;onSolarPick:(hit:CityHit)=>void;onSolarHover:(id:string)=>void;onZoomBand:(close:boolean,source:boolean)=>void;onNaipState?:(state:NaipState)=>void;
 tooltip:(properties:Record<string,unknown>,kind:TipKind)=>ReactNode}){
 const container=useRef<HTMLDivElement>(null),map=useRef<Map|null>(null);
 // Context imagery stays until the export's own imagery begins (raster tiles round, so half a level before its minimum zoom), then gives way to it.
 const handover=Math.max(CITY_DETAIL,(solar.imageryZoom?.minzoom??0)-.5);
 const sourceImagery=!!solar.imagery;
 const current=useRef({lens,bounds,onTract,onTractHover,onSolarPick,onSolarHover,onZoomBand,onNaipState,handover,sourceImagery,vegHovered:veg.hovered,vegLive:!!veg.tracts,solarLive:solar.live,solarUnit:solar.unit,solarHovered:solar.hovered});
 current.current={lens,bounds,onTract,onTractHover,onSolarPick,onSolarHover,onZoomBand,onNaipState,handover,sourceImagery,vegHovered:veg.hovered,vegLive:!!veg.tracts,solarLive:solar.live,solarUnit:solar.unit,solarHovered:solar.hovered};
 const bandRef=useRef<()=>void>(()=>{});
 const prelimRef=useRef<PrelimLayers|null>(null);
 // Schematic 3D (vegetation lens): trees from the class tiles near the view, OpenStreetMap buildings as context.
 const threeD=lens==='vegetation'&&veg.live&&veg3d.on,pilot=veg3d.summary,view3d=useRef({threeD,pilot});view3d.current={threeD,pilot};
 const [veg3dReady,setVeg3dReady]=useState(false),[veg3dState,setVeg3dState]=useState<'loading'|'ready'|'zoom'>('loading');
 const [ready,setReady]=useState(false),[pixelsReady,setPixelsReady]=useState(false),[naipReady,setNaipReady]=useState(false),[solarReady,setSolarReady]=useState(false),[error,setError]=useState('');
 const [tip,setTip]=useState<{x:number;y:number;properties:Record<string,unknown>;kind:TipKind}|null>(null),[suppTick,setSuppTick]=useState(0);
 useEffect(()=>{
  if(!container.current)return;
  const style:StyleSpecification={version:8,glyphs:'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',sources:{
   imagery:{type:'raster',tiles:['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'],tileSize:256,maxzoom:19,attribution:'Context imagery © Esri, Maxar, Earthstar Geographics'},
   districts:{type:'geojson',data:EMPTY},
  },layers:[
   {id:'background',type:'background',paint:{'background-color':'#1b222b'}},
   {id:'imagery',type:'raster',source:'imagery',paint:{'raster-opacity':.38,'raster-saturation':-.65}},
   {id:'district-fill',type:'fill',source:'districts',layout:{visibility:'none'},paint:{'fill-color':'rgba(0,0,0,0)','fill-opacity':.8}},
   {id:'district-line',type:'line',source:'districts',layout:{visibility:'none'},paint:{'line-color':'#0f151e','line-width':['interpolate',['linear'],['zoom'],10,.3,14,1],'line-opacity':.7}},
   {id:'district-hover',type:'line',source:'districts',filter:none,paint:{'line-color':'#ecf2fa','line-width':1.6}},
   {id:'district-selection',type:'line',source:'districts',filter:none,paint:{'line-color':SELECTED,'line-width':3}},
  ]};
  const [[w,s],[e,n]]=current.current.bounds;
  let m:Map;try{m=new maplibregl.Map({container:container.current,style,center:[(w+e)/2,(s+n)/2],zoom:10,attributionControl:{compact:true}})}catch{setError('Interactive map needs WebGL. Results remain available in the panel.');return}
  map.current=m;setReady(false);setPixelsReady(false);setNaipReady(false);setSolarReady(false);setVeg3dReady(false);
  m.addControl(new maplibregl.ScaleControl({maxWidth:100,unit:'metric'}),'bottom-right');
  // `source` is true only where the export's own imagery is actually drawn; without it (a hosted page and a local-preview service) the context imagery stays.
  let band='';const zoomBand=()=>{const z=m.getZoom(),close=z>=CITY_DETAIL,source=current.current.sourceImagery&&z>=current.current.handover,key=`${close}|${source}`;if(key!==band){band=key;current.current.onZoomBand(close,source)}};
  bandRef.current=zoomBand;
  m.once('style.load',()=>{setReady(true);zoomBand()});
  m.on('zoom',zoomBand);
  m.on('idle',()=>{if(container.current)container.current.dataset.loaded='true'});
  // Reviewed PV outside the mapped roofs answers before roofs and districts; it only reports its own area.
  const suppAt=(p:{x:number;y:number})=>m.getLayer(SUPP_FILL)&&m.getLayoutProperty(SUPP_FILL,'visibility')==='visible'?m.queryRenderedFeatures([p.x,p.y],{layers:[SUPP_FILL]})[0]:undefined;
  const tractAt=(p:{x:number;y:number})=>m.getLayer('district-fill')&&m.getLayoutProperty('district-fill','visibility')==='visible'?m.queryRenderedFeatures([p.x,p.y],{layers:['district-fill']})[0]:undefined;
  // Off-footprint candidates and unknown coverage answer only where no roof PV does; they report themselves, never a district value.
  const shardAt=(p:{x:number;y:number})=>{const layers=SHARD_HITS.filter(id=>m.getLayer(id)&&m.getLayoutProperty(id,'visibility')==='visible');return layers.length?m.queryRenderedFeatures([p.x,p.y],{layers})[0]:undefined};
  m.on('click',ev=>{const c=current.current;
   if(c.lens==='solar'&&c.solarLive){if(suppAt(ev.point))return;c.onSolarPick(hitSolarCity(m,ev.point,c.solarUnit));return}
   if(c.lens==='vegetation'&&c.vegLive){const f=tractAt(ev.point);c.onTract(f?String(f.properties.id):'')}});
  m.on('mousemove',ev=>{if(!m.isStyleLoaded())return;const c=current.current;
   // Preliminary solar layers report their own layer and feature; they carry no coverage value.
   const pl=prelimRef.current;if(c.lens==='solar'&&pl){const ids=pl.layerIds().filter(id=>m.getLayoutProperty(id,'visibility')==='visible'),f=ids.length?m.queryRenderedFeatures([ev.point.x,ev.point.y],{layers:ids})[0]:undefined;
    setTip(f?{x:ev.point.x,y:ev.point.y,properties:{...f.properties,__layer:f.layer.id.replace(/^prelim-|-(fill|line|point)$/g,'')},kind:'prelim'}:null);m.getCanvas().style.cursor='';return}
   if(c.lens==='vegetation'&&c.vegLive){const f=tractAt(ev.point),id=f?String(f.properties.id):'';if(id!==c.vegHovered)c.onTractHover(id);
    setTip(f?{x:ev.point.x,y:ev.point.y,properties:f.properties,kind:'tract'}:null);m.getCanvas().style.cursor=f?'pointer':'';return}
   if(c.lens==='solar'&&c.solarLive){const sf=suppAt(ev.point);if(sf){setTip({x:ev.point.x,y:ev.point.y,properties:{...sf.properties,__hit:'supplemental'},kind:'solar'});m.getCanvas().style.cursor='';return}
    const hit=hitSolarCity(m,ev.point,c.solarUnit);
    if(!hit||hit.kind==='footprint'){const x=shardAt(ev.point);if(x){if(c.solarHovered)c.onSolarHover('');
     setTip({x:ev.point.x,y:ev.point.y,properties:{...x.properties,__hit:x.layer.id.startsWith('pvshard-outside')?'candidate':'unknown'},kind:'solar'});m.getCanvas().style.cursor='';return}}
    const id=hit&&(hit.kind==='area'||hit.kind==='cell')?String(hit.properties.id):'';
    if(id!==c.solarHovered)c.onSolarHover(id);
    setTip(hit?{x:ev.point.x,y:ev.point.y,properties:{...hit.properties,__hit:hit.kind},kind:'solar'}:null);m.getCanvas().style.cursor=hit?'pointer':'';return}
   m.getCanvas().style.cursor='';setTip(null)});
  m.on('mouseout',()=>{setTip(null);const c=current.current;if(c.vegHovered)c.onTractHover('');if(c.solarHovered)c.onSolarHover('')});
  // A missing historical-imagery tile (outside its footprint) simply leaves the context imagery showing.
  m.on('error',ev=>{if('sourceId' in ev&&ev.sourceId==='classes')setError('The pixel layer could not load. District values remain available.')});
  return()=>{m.remove();map.current=null};
 },[]);
 useEffect(()=>{if(ready)bandRef.current()},[ready,handover,sourceImagery]);
 useEffect(()=>{const m=map.current,src=m?.getSource('districts') as GeoJSONSource|undefined;if(m&&ready&&src)src.setData(veg.tracts??EMPTY)},[ready,veg.tracts]);
 // U-Net class tiles follow the current export: rebuilt when its tiles change, removed when it is withdrawn.
 const tileKey=veg.tiles?[veg.tiles.url,veg.tiles.minzoom,veg.tiles.maxzoom,veg.tiles.bounds.join(),veg.attribution].join('|'):'';
 useEffect(()=>{const m=map.current;if(!m||!ready)return;setPixelsReady(false);
  const t=veg.tiles;
  const apply=()=>{if(!m.isStyleLoaded()){m.once('idle',apply);return}
   if(m.getLayer('classes'))m.removeLayer('classes');if(m.getSource('classes'))m.removeSource('classes');if(!t)return;
   m.addSource('classes',{type:'raster',tiles:[t.url],tileSize:256,minzoom:t.minzoom,maxzoom:t.maxzoom,bounds:t.bounds,attribution:veg.attribution});
   m.addLayer({id:'classes',type:'raster',source:'classes',layout:{visibility:'none'},paint:{'raster-resampling':'nearest','raster-opacity':.9}},'district-fill');
   setPixelsReady(true)};
  apply();return()=>{m.off('idle',apply)}},[ready,tileKey]);
 // The export's historical imagery sits under the classes (above the context imagery, which still shows outside its coverage and zoom range).
 // NAIP is registered at load from the export's frozen query (see naipSource); until it is served, and if it cannot be, the layer and its credit stay out.
 const naip=veg.imagery,naipId=naip?`${naipKeyOf(naip)}|${naip.bounds.join()}`:'';
 useEffect(()=>{const m=map.current;if(!m||!ready)return;setNaipReady(false);let detach=()=>{};
  const apply=()=>{if(!m.isStyleLoaded()){m.once('idle',apply);return}
   detach();if(!naip){current.current.onNaipState?.('off');return}
   detach=attachNaip(m,naip,()=>m.getLayer('classes')?'classes':'district-fill',st=>{setNaipReady(st==='pending'||st==='ready');current.current.onNaipState?.(st)})};
  apply();return()=>{m.off('idle',apply);detach()}},[ready,naipId]);
 // Citywide solar layers follow the current export's imagery (template, tile size, zoom range, bounds) the same way.
 const solarKey=solar.bounds?[solar.imagery??'context-only',solar.imageryTileSize??256,solar.imageryZoom?.minzoom,solar.imageryZoom?.maxzoom,solar.bounds.join(),solar.attribution].join('|'):'';
 useEffect(()=>{const m=map.current;if(!m||!ready)return;
  const remove=()=>{for(const l of m.getStyle().layers)if(l.id.startsWith('solarc-'))m.removeLayer(l.id);for(const id of CITY_SOURCES)if(m.getSource(id))m.removeSource(id)};
  setSolarReady(false);
  const add=()=>{if(!m.isStyleLoaded()){m.once('idle',add);return}remove();if(!solarKey)return;addSolarCity(m,solar);
   // Per-footprint markers (no outline file): small and faint across a whole large city so the district colours read through;
   // they stay close in only when no native geometry replaces them there.
   if(smallMarkers&&m.getLayer('solarc-points')){const big=['>=',['get','pv_m2'],1] as ExpressionSpecification;if(markersClose)m.setLayerZoomRange('solarc-points',0,24);
    m.setPaintProperty('solarc-points','circle-radius',['interpolate',['linear'],['zoom'],9,['case',big,1.2,.7],11.5,['case',big,1.5,.9],13.5,['case',big,2.6,1.6],CITY_DETAIL,['case',big,4.5,2.6]]);
    m.setPaintProperty('solarc-points','circle-opacity',['interpolate',['linear'],['zoom'],9,.55,11.5,.55,13.5,.85,CITY_DETAIL,.9]);
    m.setPaintProperty('solarc-points','circle-stroke-width',['interpolate',['linear'],['zoom'],9,0,12.5,0,13.5,.3,CITY_DETAIL,.8])}
   setSolarReady(true)};
  add();return()=>{m.off('idle',add)}},[ready,solarKey,markersClose,smallMarkers]);
 useEffect(()=>{const m=map.current;if(m&&ready&&solarReady)setSolarCityData(m,solar)},[ready,solarReady,solar.areas,solar.grid,solar.points,solar.detections]);
 useEffect(()=>{const m=map.current;if(m&&ready&&solarReady)highlightSolarCity(m,solar)},[ready,solarReady,solar.unit,solar.hovered,solar.selected,solar.building]);
 // The supplemental layer uses the predicted-PV style, joins after the citywide solar layers, and is replaced with each export.
 useEffect(()=>{const m=map.current;if(!m||!ready||!solarReady)return;
  for(const id of [SUPP_LINE,SUPP_FILL])if(m.getLayer(id))m.removeLayer(id);if(m.getSource(SUPP_SOURCE))m.removeSource(SUPP_SOURCE);
  if(!supplemental)return;
  m.addSource(SUPP_SOURCE,{type:'geojson',data:supplemental});
  m.addLayer({id:SUPP_FILL,type:'fill',source:SUPP_SOURCE,minzoom:CITY_DETAIL,layout:{visibility:'none'},paint:{'fill-color':PV_COLOR,'fill-opacity':.45}});
  m.addLayer({id:SUPP_LINE,type:'line',source:SUPP_SOURCE,minzoom:CITY_DETAIL,layout:{visibility:'none'},paint:{'line-color':PV_COLOR,'line-width':['interpolate',['linear'],['zoom'],CITY_DETAIL,.8,20,2],'line-dasharray':[2,1]}});
  setSuppTick(n=>n+1)},[ready,solarReady,supplemental]);
 // Native PV geometry by viewport: roof PV fills the predicted-PV source (its style and hover); candidates and unknown coverage sit beneath it.
 const geoKey=geometry?[geometry.index,geometry.base,geometry.candidates,geometry.unknown].join('|'):'';
 useEffect(()=>{const m=map.current;if(!m||!ready||!solarReady||!geometry||!m.getLayer('solarc-pv-fill'))return;
  const clear=()=>{for(const id of SHARD_LAYERS)if(m.getLayer(id))m.removeLayer(id);for(const id of Object.values(SHARD_SOURCE))if(m.getSource(id))m.removeSource(id);if(m.hasImage(HATCH))m.removeImage(HATCH)};
  clear();
  const below='solarc-pv-fill',kinds:ShardKind[]=['roof'];
  if(geometry.unknown){kinds.push('unknown');m.addImage(HATCH,hatch());m.addSource(SHARD_SOURCE.unknown,{type:'geojson',data:EMPTY});
   m.addLayer({id:'pvshard-unknown-fill',type:'fill',source:SHARD_SOURCE.unknown,minzoom:CITY_DETAIL,layout:{visibility:'none'},paint:{'fill-pattern':HATCH,'fill-opacity':.85}},below);
   m.addLayer({id:'pvshard-unknown-line',type:'line',source:SHARD_SOURCE.unknown,minzoom:CITY_DETAIL,layout:{visibility:'none'},paint:{'line-color':'#c8ced5','line-width':.8,'line-opacity':.6}},below)}
  if(geometry.candidates){kinds.push('outside');m.addSource(SHARD_SOURCE.outside,{type:'geojson',data:EMPTY});
   m.addLayer({id:'pvshard-outside-fill',type:'fill',source:SHARD_SOURCE.outside,minzoom:CITY_DETAIL,layout:{visibility:'none'},paint:{'fill-color':CANDIDATE_COLOR,'fill-opacity':.2}},below);
   m.addLayer({id:'pvshard-outside-line',type:'line',source:SHARD_SOURCE.outside,minzoom:CITY_DETAIL,layout:{visibility:'none'},paint:{'line-color':CANDIDATE_COLOR,'line-width':['interpolate',['linear'],['zoom'],CITY_DETAIL,.6,20,1.6],'line-dasharray':[2,1.2]}},below)}
  const shards=new PvShards(m,{indexUrl:geometry.index,base:geometry.base,minzoom:CITY_DETAIL,kinds,
   publish:(k,fc)=>{(m.getSource(k==='roof'?'solarc-detections':SHARD_SOURCE[k]) as GeoJSONSource|undefined)?.setData(fc)},
   stats:s=>{if(container.current)container.current.dataset.pvShards=JSON.stringify(s)},fail:setError});
  void shards.start();setSuppTick(n=>n+1);
  return()=>{shards.stop();try{if(m.getStyle()){clear();(m.getSource('solarc-detections') as GeoJSONSource|undefined)?.setData(EMPTY)}}catch{/* map already removed */}}
 },[ready,solarReady,geoKey]);
 // A preliminary solar product's layers join once its metadata loads and leave with it.
 const prelimKey=prelim?`${prelim.base}|${prelim.data.layers.map(l=>l.id+l.path).join()}`:'';
 useEffect(()=>{const m=map.current;if(!m||!ready||!prelim)return;
  let layers:PrelimLayers|null=null;
  const add=()=>{if(!m.isStyleLoaded()){m.once('idle',add);return}layers=new PrelimLayers(m,prelim.data,prelim.base,setError,s=>{if(container.current)container.current.dataset.prelim=JSON.stringify(s)});layers.start();prelimRef.current=layers;setSuppTick(n=>n+1)};
  add();return()=>{m.off('idle',add);layers?.stop();if(prelimRef.current===layers)prelimRef.current=null}},[ready,prelimKey]);
 useEffect(()=>{prelimRef.current?.setVisible(lens==='solar')},[lens,suppTick]);
 useEffect(()=>{prelimRef.current?.setScene(prelim?.scene??null)},[prelim?.scene,suppTick]);
 const shownKey=(prelim?.shown??[]).join();
 useEffect(()=>{const pl=prelimRef.current;if(!pl||!prelim)return;for(const l of prelim.data.layers)if(!l.defaultVisible)pl.setOptional(l.id,(prelim.shown??[]).includes(l.id))},[shownKey,suppTick]);
 // The 3D layers join the style the first time the vegetation lens asks for them.
 useEffect(()=>{const m=map.current;if(!m||!ready||!pilot)return;
  const add=()=>{try{addVeg3d(m,pilot);setVeg3dReady(true)}catch{m.once('styledata',add)}};
  add();return()=>{m.off('styledata',add)}},[ready,pilot]);
 // Entering 3D tilts the camera, flying to the city's starting local view when the map is elsewhere; leaving it lays the map flat again.
 const was3d=useRef(false);
 useEffect(()=>{const m=map.current;if(!m||!ready)return;const duration=matchMedia('(prefers-reduced-motion: reduce)').matches?0:1200;
  if(threeD&&pilot){was3d.current=true;
   if(nearPilot(m.getCenter(),m.getZoom(),pilot.bbox))m.easeTo({pitch:pilot.view.pitch,bearing:m.getBearing()||pilot.view.bearing,duration});
   else m.flyTo({center:pilot.center,...pilot.view,duration})}
  else if(!threeD&&was3d.current){was3d.current=false;m.easeTo({pitch:0,bearing:0,duration:Math.min(duration,700)})}
 },[ready,threeD,pilot]);
 // Buildings load only in view from zoom 14; say so while they arrive, or when the view is too wide to draw them.
 useEffect(()=>{const m=map.current;if(!m||!ready||!threeD||!veg3dReady)return;
  const check=()=>setVeg3dState(m.getZoom()<VEG3D_MIN_ZOOM?'zoom':m.getSource('veg3d-buildings')&&m.isSourceLoaded('veg3d-buildings')?'ready':'loading');
  check();m.on('sourcedata',check);m.on('idle',check);m.on('zoomend',check);return()=>{m.off('sourcedata',check);m.off('idle',check);m.off('zoomend',check)}},[ready,threeD,veg3dReady]);
 useEffect(()=>{const m=map.current;if(!m||!ready||!m.getLayer('district-fill'))return;
  const show=(id:string,on:boolean)=>{if(m.getLayer(id))m.setLayoutProperty(id,'visibility',on?'visible':'none')};
  const vegOn=lens==='vegetation'&&!!veg.tracts,pixels=lens==='vegetation'&&veg.live&&veg.pixels&&pixelsReady,solarOn=lens==='solar'&&solar.live;
  // In 3D the class raster lies on the ground (grass/shrub and the canopy footprint) beneath buildings and trees.
  const ground=lens==='vegetation'&&veg.live&&pixelsReady&&(veg.pixels||threeD),flat=vegOn&&!pixels&&!threeD;
  show('district-fill',flat);show('district-line',vegOn);show('district-hover',vegOn&&!threeD);show('district-selection',vegOn);show('classes',ground);showVeg3d(m,threeD&&veg3dReady);
  if(m.getLayer('classes'))m.setPaintProperty('classes','raster-opacity',threeD?.62:.9);
  showSolarCity(m,solarOn,solar,80);show(SUPP_FILL,solarOn);show(SUPP_LINE,solarOn);for(const id of SHARD_LAYERS)show(id,solarOn);
  // Hundreds of Census tracts carry numbered names only; unlike Philadelphia's 18 districts, labels would be clutter.
  if(m.getLayer('solarc-labels'))m.setLayoutProperty('solarc-labels','visibility','none');
  if(veg.fill)m.setPaintProperty('district-fill','fill-color',veg.fill);
  m.setPaintProperty('district-line','line-color',ground?'#ecf2fa':'#0f151e');m.setPaintProperty('district-line','line-opacity',ground?.3:.7);
  // Preliminary solar sits on the context imagery at a readable strength.
  const context=lens==='satellite'?.9:ground?.6:lens==='solar'&&!!prelimRef.current?.layerIds().length?.62:.38;
  // Close in, the export's own imagery replaces the context; without it (hosted page, local-preview service) the context brightens instead.
  m.setPaintProperty('imagery','raster-opacity',solarOn?(sourceImagery?['step',['zoom'],context,handover,0]:['step',['zoom'],context,CITY_DETAIL,.72]):context);
  m.setPaintProperty('imagery','raster-saturation',lens==='satellite'?-.2:-.65);
  // Opaque where it has data, dimmed like the context layer over the dark ground (opacity a over #1b222b ≈ brightness a+0.07(1-a)…0.07(1-a)), a little more colour among the pixels.
  const naipOn=lens==='vegetation'&&veg.live&&naipReady;show('naip',naipOn);
  if(naipOn){const floor=.07*(1-context);m.setPaintProperty('naip','raster-brightness-min',floor);m.setPaintProperty('naip','raster-brightness-max',context+floor);m.setPaintProperty('naip','raster-saturation',ground?-.3:-.65)}
 },[ready,pixelsReady,naipReady,solarReady,veg3dReady,threeD,suppTick,lens,veg.live,veg.tracts,veg.fill,veg.pixels,solar.live,solar.unit,solar.areaFill,solar.gridFill,solar.grid,handover,sourceImagery]);
 useEffect(()=>{const m=map.current;if(!m||!ready||!m.getLayer('district-hover'))return;m.setFilter('district-hover',['==',['get','id'],veg.hovered||'']);m.setFilter('district-selection',['==',['get','id'],veg.selected||''])},[ready,veg.hovered,veg.selected]);
 useEffect(()=>{if(lens==='satellite'||veg.pixels)setTip(null)},[lens,veg.pixels]);
 useEffect(()=>{const m=map.current;if(!m||!ready)return;const duration=matchMedia('(prefers-reduced-motion: reduce)').matches?0:650;
  // In 3D, resetting the view returns to the city's starting local view at the same tilt.
  const v3=view3d.current;if(command.action==='reset'&&v3.threeD&&v3.pilot){m.flyTo({center:v3.pilot.center,...v3.pilot.view,duration});return}
  if(command.action==='in')m.zoomIn({duration});else if(command.action==='out')m.zoomOut({duration});else if(command.action==='north')m.easeTo({bearing:0,duration});
  else if(command.action==='point'&&command.center)m.flyTo({center:command.center,zoom:command.zoom??15.5,duration});
  else if(command.action==='area'&&command.bounds)fitArea(m,command.bounds,duration,command.zoom);
  else fitArea(m,bounds,duration,15.5,undefined,TITLE_INSET);
 },[command,ready]);
 const tipOn=tip&&(lens==='vegetation'&&!veg.pixels||lens==='solar'&&(solar.live||tip.kind==='prelim'));
 return <><div ref={container} className="city-map" aria-label={`${name} research map`}/>
  {tipOn&&<div className={`phl-tooltip ${tip.x+300>(container.current?.clientWidth??0)-(window.innerWidth>=1000?460:0)?'flip':''}`} style={{left:tip.x,top:tip.y}} role="presentation">{tooltip(tip.properties,tip.kind)}</div>}
  {threeD&&veg3dState!=='ready'&&!error&&<div className="map-loading veg3d-status" role="status">{!pilot?'Loading 3D view…':veg3dState==='zoom'?'Zoom in to see 3D buildings and trees':'Loading 3D buildings…'}</div>}
  {error&&<div className="phl-map-error" role="alert">{error}</div>}</>;
}

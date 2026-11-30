import {useEffect,useRef,useState,type ReactNode} from 'react';
import maplibregl,{type Map,type StyleSpecification,type ExpressionSpecification,type GeoJSONSource} from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import type {FeatureCollection} from 'geojson';
import type {Lens} from '../data';
import {researchAsset,vegetationBase} from './assets';
import {fitArea,fitCity,type Bounds} from './mapLayout';
import type {FootprintTiles} from './solarFootprints';
import {tileUrl,AREA_COLOR,ROOF_COLOR,type SolarTiles} from './solarModel';
import {CITY_DETAIL} from './solarCityModel';
import {addSolarCity,addFootprints,setSolarCityData,showSolarCity,highlightSolarCity,hitSolarCity,type SolarCityLayer,type CityHit,type CityImagery} from './solarCityMap';
import type {VegImagery} from '../cityResearch/model';
import {addVeg3d,showVeg3d,nearPilot,VEG3D_MIN_ZOOM,type Veg3dSummary} from './vegetation3d';
import {attachNaip,naipKey as naipKeyOf,type NaipState} from '../cityResearch/naipSource';
export type MapCommand={id:number;action:string;center?:[number,number];zoom?:number;minZoom?:number;bounds?:Bounds};
export type FootprintLayer={base:string;tiles:FootprintTiles|null};
export type SolarLayer={base:string;tiles:SolarTiles|null;attribution:string;areas:FeatureCollection|null;roofs:FeatureCollection|null;showPV:boolean;showRoofs:boolean;selected:string;hovered:string;live:boolean};
export type TipKind='district'|'area'|'roof'|'city';
const EMPTY:FeatureCollection={type:'FeatureCollection',features:[]};
const hidden=['==',['get','id'],''] as ExpressionSpecification;
const SELECTED='#f5ead0';
/** Layers that pick a trial area: the city-scale marker, then the area itself. */
const solarPick=(m:Map)=>['solar-area-points','solar-area-fill'].filter(id=>m.getLayer(id));
/** Raster tiles round to the nearest zoom, so the solar imagery appears half a level before its minimum zoom; roofs and labels follow it. */
const solarDetail=(minzoom:number)=>minzoom-.5;

// One map for every Philadelphia lens: switching lenses toggles layers instead
// of rebuilding the map. Solar footprint tiles join the style once their extent is known.
export default function ResearchMap({lens,opacity,satellite,command,onSite,districts,districtFill,pixels,tileBounds,naip=null,onNaipState,veg3d={on:false,summary:null},selected,hovered,onHover,onDistrict,footprints,solar,onSolarArea,onSolarHover,solarCity,onCityPick,onCityHover,onCityImagery,onZoomBand,tooltip}:{
 lens:Lens;opacity:number;satellite:boolean;command:MapCommand;onSite:(id:string)=>void;districts:FeatureCollection|null;districtFill:ExpressionSpecification|null;pixels:boolean;tileBounds:[number,number,number,number]|null;naip?:VegImagery|null;onNaipState?:(state:NaipState)=>void;veg3d?:{on:boolean;summary:Veg3dSummary|null};
 selected:string;hovered:string;onHover:(id:string)=>void;onDistrict:(id:string)=>void;
 footprints:FootprintLayer;solar:SolarLayer;onSolarArea:(id:string)=>void;onSolarHover:(id:string)=>void;
 solarCity:SolarCityLayer;onCityPick:(hit:CityHit)=>void;onCityHover:(id:string)=>void;onCityImagery:(state:CityImagery)=>void;onZoomBand:(detailVisible:boolean)=>void;tooltip:(properties:Record<string,unknown>,kind:TipKind)=>ReactNode}){
 const container=useRef<HTMLDivElement>(null),map=useRef<Map|null>(null);
 const solarMin=solar.tiles?solarDetail(solar.tiles.pv.minzoom):null,solarLive=solar.live,cityLive=solarCity.live;
 const city={cityLive,cityUnit:solarCity.unit,cityHovered:solarCity.hovered,onCityPick,onCityHover,onCityImagery};
 const current=useRef({lens,onSite,onHover,onDistrict,onSolarArea,onSolarHover,onZoomBand,hovered,solarHovered:solar.hovered,solarLive,solarMin,...city});
 current.current={lens,onSite,onHover,onDistrict,onSolarArea,onSolarHover,onZoomBand,hovered,solarHovered:solar.hovered,solarLive,solarMin,...city};
 const recheckBand=useRef<()=>void>(()=>{}),recheckImagery=useRef<()=>void>(()=>{});
 const threeD=lens==='vegetation'&&veg3d.on,pilot=veg3d.summary,view3d=useRef({threeD,pilot});view3d.current={threeD,pilot};
 const [veg3dReady,setVeg3dReady]=useState(false);
 const [ready,setReady]=useState(false),[classesReady,setClassesReady]=useState(false),[naipReady,setNaipReady]=useState(false),[footprintsReady,setFootprintsReady]=useState(false),[solarReady,setSolarReady]=useState(false),[cityReady,setCityReady]=useState(false),[error,setError]=useState(''),[tip,setTip]=useState<{x:number;y:number;properties:Record<string,unknown>;kind:TipKind}|null>(null);
 useEffect(()=>{
  if(!container.current)return;
  const style:StyleSpecification={version:8,glyphs:'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',sources:{
   imagery:{type:'raster',tiles:['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'],tileSize:256,maxzoom:19,attribution:'Context imagery © Esri, Maxar, Earthstar Geographics'},
   districts:{type:'geojson',data:EMPTY,attribution:'Planning districts: City of Philadelphia'},
   'district-points':{type:'geojson',data:EMPTY},
   sites:{type:'geojson',data:researchAsset('data/philadelphia/solar-sites.geojson')},
  },layers:[
   {id:'background',type:'background',paint:{'background-color':'#1b222b'}},
   {id:'imagery',type:'raster',source:'imagery',paint:{'raster-opacity':.38,'raster-saturation':-.65}},
   {id:'district-fill',type:'fill',source:'districts',layout:{visibility:'none'},paint:{'fill-color':'#5f9e61','fill-opacity':.8}},
   {id:'district-line',type:'line',source:'districts',layout:{visibility:'none'},paint:{'line-color':'#0f151e','line-width':1.2,'line-opacity':.85}},
   {id:'district-hover',type:'line',source:'districts',filter:hidden,paint:{'line-color':'#ecf2fa','line-width':1.6}},
   {id:'district-selection',type:'line',source:'districts',filter:hidden,paint:{'line-color':SELECTED,'line-width':3}},
   {id:'district-labels',type:'symbol',source:'district-points',layout:{visibility:'none','text-field':['get','name'],'text-font':['Noto Sans Regular'],'text-size':12,'text-max-width':8,'text-padding':4},paint:{'text-color':'#ecf2fa','text-halo-color':'#0f151ecc','text-halo-width':1.4}},
   {id:'sites',type:'circle',source:'sites',layout:{visibility:'none'},paint:{'circle-color':'#f4cc75','circle-radius':8,'circle-stroke-color':'#162019','circle-stroke-width':2}},
  ]};
  let m:Map;try{m=new maplibregl.Map({container:container.current,style,center:[-75.14,40],zoom:10.4,attributionControl:{compact:true}})}catch{setError('Interactive map needs WebGL. All research results remain available in the panel.');return}
  // A new map starts without the lazily added footprint and solar layers.
  map.current=m;setReady(false);setVeg3dReady(false);setClassesReady(false);setNaipReady(false);setFootprintsReady(false);setSolarReady(false);setCityReady(false);m.addControl(new maplibregl.ScaleControl({maxWidth:100,unit:'metric'}),'bottom-right');
  // Detail (footprints, or solar imagery and PV) draws from zoom 14, or from the solar tiles' minimum zoom.
  let band=false;const zoomBand=(force=false)=>{const c=current.current,min=c.lens==='solar'&&c.cityLive?CITY_DETAIL:c.lens==='solar'&&c.solarLive&&c.solarMin!=null?c.solarMin:CITY_DETAIL,z=m.getZoom()>=min;if(force||z!==band){band=z;c.onZoomBand(z)}};
  recheckBand.current=()=>zoomBand(true);
  // Local district geometry can render as soon as the style exists, even while remote imagery is still loading.
  m.once('style.load',()=>{setReady(true);zoomBand()});
  m.on('zoom',()=>zoomBand());
  m.on('idle',()=>{if(container.current)container.current.dataset.loaded='true'});
  // Citywide detail view: report whether the on-demand 2018 imagery in view has arrived, is loading, or failed for some tiles.
  let rgbErrors=0;const imagery=()=>{const c=current.current;
   if(!(c.lens==='solar'&&c.cityLive)||m.getZoom()<CITY_DETAIL||!m.getSource('solarc-rgb')){c.onCityImagery('off');return}
   c.onCityImagery(!m.isSourceLoaded('solarc-rgb')?'loading':rgbErrors?'error':'ready')};
  recheckImagery.current=imagery;
  m.on('movestart',()=>{rgbErrors=0});
  m.on('dataloading',e=>{if('sourceId' in e&&e.sourceId==='solarc-rgb')imagery()});
  m.on('sourcedata',e=>{if(e.sourceId==='solarc-rgb')imagery()});
  m.on('zoomend',imagery);m.on('idle',imagery);
  m.on('click',e=>{const c=current.current;
   if(c.lens==='solar'&&c.cityLive){c.onCityPick(hitSolarCity(m,e.point,c.cityUnit));return}
   if(c.lens==='solar'&&c.solarLive){const f=m.queryRenderedFeatures(e.point,{layers:solarPick(m)})[0];if(f)c.onSolarArea(String(f.properties.id));return}
   if(c.lens==='solar'){const f=m.queryRenderedFeatures(e.point,{layers:['sites']})[0];if(f)c.onSite(String(f.properties.site));return}
   if(c.lens==='vegetation'){const f=m.queryRenderedFeatures(e.point,{layers:['district-fill']})[0];c.onDistrict(f?String(f.properties.id):'');return}

  });
  m.on('mousemove',e=>{if(!m.isStyleLoaded())return;const c=current.current;
   if(c.lens==='vegetation'){
    const f=m.queryRenderedFeatures(e.point,{layers:['district-fill']})[0];
    const id=f?String(f.properties.id):'';if(id!==c.hovered)c.onHover(id);
    setTip(f?{x:e.point.x,y:e.point.y,properties:f.properties,kind:'district'}:null);m.getCanvas().style.cursor=f?'pointer':'';return}
   if(c.lens==='solar'&&c.cityLive){const hit=hitSolarCity(m,e.point,c.cityUnit),id=hit&&(hit.kind==='area'||hit.kind==='cell')?String(hit.properties.id):'';
    if(id!==c.cityHovered)c.onCityHover(id);
    setTip(hit?{x:e.point.x,y:e.point.y,properties:{...hit.properties,__hit:hit.kind},kind:'city'}:null);m.getCanvas().style.cursor=hit?'pointer':'';return}
   if(c.lens==='solar'&&c.solarLive){
    // Close in, a roof answers; otherwise the trial area under the pointer does.
    const roof=c.solarMin!=null&&m.getZoom()>=c.solarMin&&m.getLayer('solar-roof-fill')&&m.getLayoutProperty('solar-roof-fill','visibility')==='visible'?m.queryRenderedFeatures(e.point,{layers:['solar-roof-fill']})[0]:undefined;
    const area=m.queryRenderedFeatures(e.point,{layers:solarPick(m)})[0],id=area?String(area.properties.id):'';
    if(id!==c.solarHovered)c.onSolarHover(id);
    const f=roof??area;setTip(f?{x:e.point.x,y:e.point.y,properties:f.properties,kind:roof?'roof':'area'}:null);m.getCanvas().style.cursor=area?'pointer':'';return}
   m.getCanvas().style.cursor=c.lens==='solar'&&m.queryRenderedFeatures(e.point,{layers:['sites']}).length?'pointer':'';
  });
  m.on('mouseout',()=>{setTip(null);if(current.current.hovered)current.current.onHover('');if(current.current.solarHovered)current.current.onSolarHover('');if(current.current.cityHovered)current.current.onCityHover('')});
  // Footprint tiles skip empty ground, so a missing tile is not an error.
  m.on('error',e=>{if('sourceId' in e&&e.sourceId==='solarc-rgb'){rgbErrors++;imagery();return}
   if('sourceId' in e&&['sites','classes'].includes(String(e.sourceId)))setError(e.sourceId==='classes'?'The pixel layer could not load. District values remain available.':'Research map data could not load. Reload the page to try again.')});
  return()=>{m.remove();map.current=null};
 },[]);
 useEffect(()=>{const m=map.current,source=m?.getSource('districts') as GeoJSONSource|undefined;if(!m||!ready||!districts||!source)return;source.setData(districts);
  // One label per district at its precomputed interior point; polygon labels repeat across tiles.
  (m.getSource('district-points') as GeoJSONSource|undefined)?.setData({type:'FeatureCollection',features:districts.features.map(f=>({type:'Feature',properties:{name:f.properties?.name},geometry:{type:'Point',coordinates:f.properties?.label}}))});
 },[ready,districts]);
 // The U-Net display tiles join the style once their bounds are known.
 useEffect(()=>{const m=map.current;if(!m||!ready||!tileBounds||!m.getLayer('district-fill'))return;
  if(!m.getSource('classes')){
   m.addSource('classes',{type:'raster',tiles:[`${location.origin}${vegetationBase}/tiles/{z}/{x}/{y}.png`],tileSize:256,minzoom:10,maxzoom:15,bounds:tileBounds,attribution:naip?'U-Net classes':'U-Net classes from 2017 NAIP'});
   m.addLayer({id:'classes',type:'raster',source:'classes',layout:{visibility:'none'},paint:{'raster-resampling':'nearest','raster-opacity':.9}},'district-fill');
  }
  setClassesReady(true);
 },[ready,tileBounds]);
 // The U-Net's source-year NAIP sits under the classes and districts; the context imagery still shows outside its coverage and zoom range.
 // Registered at load from the export's frozen NAIP query (cityResearch/naipSource); if it cannot be served, no NAIP layer or credit appears.
 const naipId=naip&&tileBounds?`${naipKeyOf(naip)}|${tileBounds.join()}`:'';
 const naipStateRef=useRef(onNaipState);naipStateRef.current=onNaipState;
 useEffect(()=>{const m=map.current;if(!m||!ready)return;setNaipReady(false);let detach=()=>{};
  const apply=()=>{if(!m.isStyleLoaded()){m.once('idle',apply);return}
   detach();if(!naip||!tileBounds){naipStateRef.current?.('off');return}
   detach=attachNaip(m,{...naip,bounds:tileBounds},()=>m.getLayer('classes')?'classes':'district-fill',st=>{setNaipReady(st==='pending'||st==='ready');naipStateRef.current?.(st)})};
  apply();return()=>{m.off('idle',apply);detach()}},[ready,naipId]);
 // The schematic 3D pilot joins the style the first time the vegetation lens asks for it.
 useEffect(()=>{const m=map.current;if(!m||!ready||!pilot)return;
  // Sources and layers join as soon as the style accepts them, without waiting for every tile to settle.
  const add=()=>{try{addVeg3d(m,pilot);setVeg3dReady(true)}catch{m.once('styledata',add)}};
  add();return()=>{m.off('styledata',add)}},[ready,pilot]);
 // Entering 3D tilts the camera, flying to the pilot when the view is elsewhere; leaving it lays the map flat again.
 const was3d=useRef(false);
 useEffect(()=>{const m=map.current;if(!m||!ready)return;const duration=matchMedia('(prefers-reduced-motion: reduce)').matches?0:1200;
  if(threeD&&pilot){was3d.current=true;
   if(nearPilot(m.getCenter(),m.getZoom(),pilot.bbox))m.easeTo({pitch:pilot.view.pitch,bearing:m.getBearing()||pilot.view.bearing,duration});
   else m.flyTo({center:pilot.center,...pilot.view,duration})}
  else if(!threeD&&was3d.current){was3d.current=false;m.easeTo({pitch:0,bearing:0,duration:Math.min(duration,700)})}
 },[ready,threeD,pilot]);
 // Solar roof outlines have no energy, use or height attributes.
 useEffect(()=>{const m=map.current,t=footprints.tiles;if(!m||!ready||!t||!m.getLayer('district-fill'))return;
  if(!m.getSource('solar-footprints'))m.addSource('solar-footprints',{type:'vector',
   tiles:[`${location.origin}${footprints.base}/tiles/{z}/{x}/{y}.pbf`],minzoom:t.minzoom,maxzoom:t.maxzoom,bounds:t.bounds,
   attribution:'Footprint outlines: City of Philadelphia'});
  setFootprintsReady(true);
 },[ready,footprints.tiles,footprints.base]);
 // Solar trial areas: 2018 imagery and PV tiles, roof outlines and area outlines, added once the export is known.
 useEffect(()=>{const m=map.current,t=solar.tiles;if(!m||!ready||!t)return;
  const add=()=>{if(m.getSource('solar-pv')){setSolarReady(true);return}if(!m.isStyleLoaded()){m.once('idle',add);return}
   const base=`${location.origin}${solar.base}`;
   const raster=(kind:'rgb'|'pv')=>{const set=t[kind]!;return {type:'raster' as const,tiles:[tileUrl(base,kind,set)],tileSize:256,minzoom:set.minzoom,maxzoom:set.maxzoom,bounds:t.bounds}};
   if(t.rgb){m.addSource('solar-rgb',{...raster('rgb'),attribution:solar.attribution});m.addLayer({id:'solar-rgb',type:'raster',source:'solar-rgb',layout:{visibility:'none'}},'district-fill')}
   m.addSource('solar-pv',raster('pv'));m.addLayer({id:'solar-pv',type:'raster',source:'solar-pv',layout:{visibility:'none'},paint:{'raster-resampling':'nearest'}},'district-fill');
   for(const id of ['solar-areas','solar-area-points','solar-roofs'])m.addSource(id,{type:'geojson',data:EMPTY});
   const min=solarDetail(t.pv.minzoom);
   m.addLayer({id:'solar-roof-fill',type:'fill',source:'solar-roofs',minzoom:min,layout:{visibility:'none'},paint:{'fill-color':'#000','fill-opacity':.001}});
   m.addLayer({id:'solar-roof-line',type:'line',source:'solar-roofs',minzoom:min,layout:{visibility:'none'},paint:{'line-color':ROOF_COLOR,'line-width':['interpolate',['linear'],['zoom'],min,.6,18,1.4,20,2.2],'line-opacity':.9}});
   m.addLayer({id:'solar-area-fill',type:'fill',source:'solar-areas',layout:{visibility:'none'},paint:{'fill-color':AREA_COLOR,'fill-opacity':['interpolate',['linear'],['zoom'],12,.18,min,.001]}});
   m.addLayer({id:'solar-area-line',type:'line',source:'solar-areas',layout:{visibility:'none'},paint:{'line-color':AREA_COLOR,'line-width':1.6}});
   m.addLayer({id:'solar-area-hover',type:'line',source:'solar-areas',filter:hidden,layout:{visibility:'none'},paint:{'line-color':'#ecf2fa','line-width':2}});
   m.addLayer({id:'solar-area-selection',type:'line',source:'solar-areas',filter:hidden,layout:{visibility:'none'},paint:{'line-color':SELECTED,'line-width':3}});
   // At city scale a 624 m square is a few pixels; a marker carries it until the outline is legible.
   m.addLayer({id:'solar-area-points',type:'circle',source:'solar-area-points',maxzoom:13.5,layout:{visibility:'none'},paint:{'circle-color':AREA_COLOR,'circle-radius':7,'circle-stroke-color':'#162019','circle-stroke-width':2}});
   m.addLayer({id:'solar-area-labels',type:'symbol',source:'solar-area-points',maxzoom:min,layout:{visibility:'none','text-field':['get','name'],'text-font':['Noto Sans Regular'],'text-size':12,'text-radial-offset':1.1,'text-variable-anchor':['top','bottom','left','right','top-left','top-right'],'text-justify':'auto','text-max-width':8},paint:{'text-color':'#ecf2fa','text-halo-color':'#0f151ecc','text-halo-width':1.4}});
   setSolarReady(true);
  };add();return()=>{m.off('idle',add)};
 },[ready,solar.tiles,solar.base,solar.attribution]);
 useEffect(()=>{const m=map.current;if(!m||!ready||!solarReady)return;
  if(solar.areas){(m.getSource('solar-areas') as GeoJSONSource|undefined)?.setData(solar.areas);
   (m.getSource('solar-area-points') as GeoJSONSource|undefined)?.setData({type:'FeatureCollection',features:solar.areas.features.map(f=>({type:'Feature',properties:{id:f.properties?.id,name:f.properties?.name},geometry:{type:'Point',coordinates:f.properties?.label}}))})}
  if(solar.roofs)(m.getSource('solar-roofs') as GeoJSONSource|undefined)?.setData(solar.roofs);
 },[ready,solarReady,solar.areas,solar.roofs]);
 useEffect(()=>{const m=map.current;if(!m||!ready||!solarReady||!m.getLayer('solar-area-hover'))return;
  m.setFilter('solar-area-hover',['==',['get','id'],solar.hovered||'']);m.setFilter('solar-area-selection',['==',['get','id'],solar.selected||''])},[ready,solarReady,solar.hovered,solar.selected]);
 // Citywide solar: on-demand 2018 imagery, district or block choropleth, predicted PV; footprints use independent solar geometry tiles.
 useEffect(()=>{const m=map.current;if(!m||!ready||!solarCity.imagery)return;
  const add=()=>{if(m.getSource('solarc-areas')){setCityReady(true);return}if(!m.isStyleLoaded()){m.once('idle',add);return}addSolarCity(m,solarCity);setCityReady(true)};
  add();return()=>{m.off('idle',add)};
 },[ready,solarCity.imagery]);
 useEffect(()=>{const m=map.current;if(m&&ready&&cityReady&&footprintsReady&&cityLive)addFootprints(m)},[ready,cityReady,footprintsReady,cityLive]);
 useEffect(()=>{const m=map.current;if(m&&ready&&cityReady)setSolarCityData(m,solarCity)
 },[ready,cityReady,solarCity.areas,solarCity.grid,solarCity.points,solarCity.detections]);
 useEffect(()=>{const m=map.current;if(m&&ready&&cityReady)highlightSolarCity(m,solarCity)
 },[ready,cityReady,footprintsReady,solarCity.unit,solarCity.hovered,solarCity.selected,solarCity.building]);
 useEffect(()=>{recheckBand.current()},[lens,solarLive,solarMin,cityLive]);
 useEffect(()=>{recheckImagery.current()},[lens,cityLive,cityReady]);
 useEffect(()=>{const m=map.current;if(!m||!ready)return;
  // The style can be mutated before imagery finishes loading. A rebuilt map may still lack its layers.
  if(!m.getLayer('district-fill'))return;
   const show=(id:string,on:boolean)=>{if(m.getLayer(id))m.setLayoutProperty(id,'visibility',on?'visible':'none')};
   const cityOn=lens==='solar'&&solarCity.live,veg=lens==='vegetation',outline=lens==='satellite'||lens==='solar'&&!cityOn;
   // In 3D the district choropleth and class pixels give way to the pilot's extruded vegetation and buildings.
   show('district-fill',veg&&!threeD&&!(pixels&&classesReady));show('district-line',veg||outline);show('district-labels',veg&&!pixels&&!threeD||lens==='satellite');show('district-hover',veg&&!threeD);show('district-selection',veg);
   const sol=lens==='solar'&&solar.live;
   // In 3D the class raster lies on the ground (grass/shrub and canopy footprints) beneath buildings and trees.
   show('classes',veg&&(pixels||threeD));showVeg3d(m,threeD&&veg3dReady);show('sites',lens==='solar'&&!solar.live&&!cityOn);
   showSolarCity(m,cityOn,solarCity,opacity);
   for(const id of ['solar-rgb','solar-area-fill','solar-area-line','solar-area-hover','solar-area-selection','solar-area-points','solar-area-labels'])show(id,sol);
   show('solar-roof-fill',sol&&solar.showRoofs);show('solar-roof-line',sol&&solar.showRoofs);
   show('solar-pv',sol&&solar.showPV);
   if(m.getLayer('solar-pv'))m.setPaintProperty('solar-pv','raster-opacity',opacity/100);
   if(districtFill)m.setPaintProperty('district-fill','fill-color',districtFill);
   m.setPaintProperty('district-fill','fill-opacity',opacity/100);
   m.setPaintProperty('district-labels','text-opacity',1);
   const flatDark=veg&&!pixels&&!threeD;
   m.setPaintProperty('district-line','line-color',flatDark?'#0f151e':'#ecf2fa');m.setPaintProperty('district-line','line-opacity',flatDark?.85:.32);
   if(m.getLayer('classes'))m.setPaintProperty('classes','raster-opacity',threeD?.62:Math.min(1,opacity/100+.1));
   // Close in on the citywide solar map, context imagery from another year gives way to a neutral ground wherever 2018 tiles have not arrived.
   const context=satellite?(lens==='satellite'?.9:veg&&(pixels||threeD)?.6:.38):0;
   m.setPaintProperty('imagery','raster-opacity',cityOn?['step',['zoom'],context,CITY_DETAIL,0]:context);
   m.setPaintProperty('imagery','raster-saturation',lens==='satellite'?-.2:-.65);
   // NAIP is dimmed to the same strength as the context imagery it covers.
   const naipOn=veg&&naipReady;show('naip',naipOn);
   if(naipOn){const floor=.07*(1-context);m.setPaintProperty('naip','raster-brightness-min',floor);m.setPaintProperty('naip','raster-brightness-max',context+floor);m.setPaintProperty('naip','raster-saturation',pixels||threeD?-.3:-.65)}
 },[ready,classesReady,naipReady,footprintsReady,solarReady,cityReady,veg3dReady,threeD,lens,opacity,satellite,districtFill,pixels,tileBounds,solar.live,solar.showPV,solar.showRoofs,solarCity.live,solarCity.unit,solarCity.areaFill,solarCity.gridFill,solarCity.grid]);
 // 3D loads only the building tiles in view, from zoom 14; say so while they arrive, or when the view is too wide to draw them.
 const [veg3dState,setVeg3dState]=useState<'loading'|'ready'|'zoom'>('loading');
 useEffect(()=>{const m=map.current;if(!m||!ready||!threeD||!veg3dReady)return;
  const check=()=>setVeg3dState(m.getZoom()<VEG3D_MIN_ZOOM?'zoom':m.getSource('veg3d-buildings')&&m.isSourceLoaded('veg3d-buildings')?'ready':'loading');
  check();m.on('sourcedata',check);m.on('idle',check);m.on('zoomend',check);return()=>{m.off('sourcedata',check);m.off('idle',check);m.off('zoomend',check)}},[ready,threeD,veg3dReady]);
 useEffect(()=>{const m=map.current;if(!m||!ready||!m.getLayer('district-hover'))return;m.setFilter('district-hover',['==',['get','id'],hovered||'']);m.setFilter('district-selection',['==',['get','id'],selected||''])},[ready,hovered,selected]);
 useEffect(()=>{if(lens!=='vegetation'&&lens!=='solar'||pixels)setTip(null)},[lens,pixels]);
 useEffect(()=>{const m=map.current;if(!m||!ready)return;const duration=matchMedia('(prefers-reduced-motion: reduce)').matches?0:650;
  const v3=view3d.current;
  // In 3D, resetting the view frames the pilot again at the same tilt.
  if(command.action==='reset'&&v3.threeD&&v3.pilot){m.flyTo({center:v3.pilot.center,...v3.pilot.view,duration});return}
  if(command.action==='in')m.zoomIn({duration});else if(command.action==='out')m.zoomOut({duration});else if(command.action==='north')m.easeTo({bearing:0,duration});
  else if(command.action==='site'&&command.center)m.flyTo({center:command.center,zoom:17,padding:window.innerWidth<1000?{top:220,bottom:300,left:25,right:25}:{top:160,bottom:200,left:60,right:520},duration});
  else if(command.action==='point'&&command.center)m.flyTo({center:command.center,zoom:command.zoom??15.5,duration});
  else if(command.action==='area'&&command.bounds)fitArea(m,command.bounds,duration,command.zoom,command.minZoom);
  else fitCity(m,duration);
 },[command,ready]);
 return <><div ref={container} className="city-map" aria-label="Philadelphia research map"/>
  {tip&&(lens==='vegetation'&&!pixels||lens==='solar'&&(solar.live||solarCity.live))&&<div className={`phl-tooltip ${tip.x+300>(container.current?.clientWidth??0)-(window.innerWidth>=1000?460:0)?'flip':''}`} style={{left:tip.x,top:tip.y}} role="presentation">{tooltip(tip.properties,tip.kind)}</div>}
  {threeD&&veg3dState!=='ready'&&!error&&<div className="map-loading veg3d-status" role="status">{veg3dState==='zoom'?'Zoom in to see 3D buildings and trees':'Loading 3D buildings…'}</div>}
  {error&&<div className="phl-map-error" role="alert">{error}</div>}</>;
}

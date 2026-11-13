import {useEffect,useRef,useState,type ReactNode} from 'react';
import maplibregl,{type Map,type StyleSpecification,type ExpressionSpecification,type GeoJSONSource} from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import type {FeatureCollection} from 'geojson';
import type {Lens} from '../data';
import {researchAsset,vegetationBase} from './assets';
import {fitArea,fitCity,type Bounds} from './mapLayout';
import {BUILDING_MINZOOM,NO_VALUE,type BuildingProps} from './buildingModel';
import {tileUrl,AREA_COLOR,ROOF_COLOR,type SolarTiles} from './solarModel';
import {CITY_DETAIL} from './solarCityModel';
import {addSolarCity,addFootprints,setSolarCityData,showSolarCity,highlightSolarCity,hitSolarCity,type SolarCityLayer,type CityHit,type CityImagery} from './solarCityMap';
export type MapCommand={id:number;action:string;center?:[number,number];zoom?:number;minZoom?:number;bounds?:Bounds};
export type BuildingLayer={base:string;tiles:{minzoom:number;maxzoom:number;bounds:[number,number,number,number]}|null;color:ExpressionSpecification|null;opacity:ExpressionSpecification|number|null;selected:string;threeD:boolean};
export type SolarLayer={base:string;tiles:SolarTiles|null;attribution:string;areas:FeatureCollection|null;roofs:FeatureCollection|null;showPV:boolean;showRoofs:boolean;selected:string;hovered:string;live:boolean};
export type TipKind='district'|'building'|'area'|'roof'|'city';
const EMPTY:FeatureCollection={type:'FeatureCollection',features:[]};
const hidden=['==',['get','id'],''] as ExpressionSpecification;
const SELECTED='#f5ead0';
/** Layers that pick a trial area: the city-scale marker, then the area itself. */
const solarPick=(m:Map)=>['solar-area-points','solar-area-fill'].filter(id=>m.getLayer(id));
/** Raster tiles round to the nearest zoom, so the solar imagery appears half a level before its minimum zoom; roofs and labels follow it. */
const solarDetail=(minzoom:number)=>minzoom-.5;

// One map for every Philadelphia lens: switching lenses toggles layers instead
// of rebuilding the map. Building tiles join the style once their extent is known.
export default function ResearchMap({lens,opacity,satellite,command,onSite,districts,districtFill,pixels,tileBounds,selected,hovered,onHover,onDistrict,buildings,onBuilding,solar,onSolarArea,onSolarHover,solarCity,onCityPick,onCityHover,onCityImagery,onZoomBand,tooltip}:{
 lens:Lens;opacity:number;satellite:boolean;command:MapCommand;onSite:(id:string)=>void;districts:FeatureCollection|null;districtFill:ExpressionSpecification|null;pixels:boolean;tileBounds:[number,number,number,number]|null;
 selected:string;hovered:string;onHover:(id:string)=>void;onDistrict:(id:string)=>void;
 buildings:BuildingLayer;onBuilding:(p:BuildingProps|null)=>void;solar:SolarLayer;onSolarArea:(id:string)=>void;onSolarHover:(id:string)=>void;
 solarCity:SolarCityLayer;onCityPick:(hit:CityHit)=>void;onCityHover:(id:string)=>void;onCityImagery:(state:CityImagery)=>void;onZoomBand:(detailVisible:boolean)=>void;tooltip:(properties:Record<string,unknown>,kind:TipKind)=>ReactNode}){
 const container=useRef<HTMLDivElement>(null),map=useRef<Map|null>(null);
 const solarMin=solar.tiles?solarDetail(solar.tiles.pv.minzoom):null,solarLive=solar.live,cityLive=solarCity.live;
 const city={cityLive,cityUnit:solarCity.unit,cityHovered:solarCity.hovered,onCityPick,onCityHover,onCityImagery};
 const current=useRef({lens,onSite,onHover,onDistrict,onBuilding,onSolarArea,onSolarHover,onZoomBand,hovered,solarHovered:solar.hovered,solarLive,solarMin,threeD:buildings.threeD,...city});
 current.current={lens,onSite,onHover,onDistrict,onBuilding,onSolarArea,onSolarHover,onZoomBand,hovered,solarHovered:solar.hovered,solarLive,solarMin,threeD:buildings.threeD,...city};
 const recheckBand=useRef<()=>void>(()=>{}),recheckImagery=useRef<()=>void>(()=>{});
 const [ready,setReady]=useState(false),[classesReady,setClassesReady]=useState(false),[tilesReady,setTilesReady]=useState(false),[solarReady,setSolarReady]=useState(false),[cityReady,setCityReady]=useState(false),[error,setError]=useState(''),[tip,setTip]=useState<{x:number;y:number;properties:Record<string,unknown>;kind:TipKind}|null>(null);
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
  // A new map starts without the lazily added building and solar layers.
  map.current=m;setReady(false);setClassesReady(false);setTilesReady(false);setSolarReady(false);setCityReady(false);m.addControl(new maplibregl.ScaleControl({unit:'metric'}),'top-right');
  // Detail (footprints, or solar imagery and PV) draws from zoom 14, or from the solar tiles' minimum zoom.
  let band=false;const zoomBand=(force=false)=>{const c=current.current,min=c.lens==='solar'&&c.cityLive?CITY_DETAIL:c.lens==='solar'&&c.solarLive&&c.solarMin!=null?c.solarMin:BUILDING_MINZOOM,z=m.getZoom()>=min;if(force||z!==band){band=z;c.onZoomBand(z)}};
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
  // Buildings are pickable from zoom 14; below that the planning districts are.
  const buildingLayer=()=>m.getZoom()>=BUILDING_MINZOOM&&m.getLayer('building-fill')?current.current.threeD?'building-extrusion':'building-fill':null;
  m.on('click',e=>{const c=current.current;
   if(c.lens==='solar'&&c.cityLive){c.onCityPick(hitSolarCity(m,e.point,c.cityUnit));return}
   if(c.lens==='solar'&&c.solarLive){const f=m.queryRenderedFeatures(e.point,{layers:solarPick(m)})[0];if(f)c.onSolarArea(String(f.properties.id));return}
   if(c.lens==='solar'){const f=m.queryRenderedFeatures(e.point,{layers:['sites']})[0];if(f)c.onSite(String(f.properties.site));return}
   if(c.lens==='vegetation'){const f=m.queryRenderedFeatures(e.point,{layers:['district-fill']})[0];c.onDistrict(f?String(f.properties.id):'');return}
   if(c.lens!=='buildings')return;
   const layer=buildingLayer();
   if(layer){const f=m.queryRenderedFeatures(e.point,{layers:[layer]})[0];c.onBuilding(f?{...f.properties,id:String(f.properties.id)} as BuildingProps:null);return}
   const f=m.queryRenderedFeatures(e.point,{layers:['district-fill']})[0];c.onDistrict(f?String(f.properties.id):'');
  });
  m.on('mousemove',e=>{if(!m.isStyleLoaded())return;const c=current.current;
   if(c.lens==='vegetation'||c.lens==='buildings'){
    const layer=c.lens==='buildings'?buildingLayer():null,f=m.queryRenderedFeatures(e.point,{layers:[layer??'district-fill']})[0];
    if(!layer){const id=f?String(f.properties.id):'';if(id!==c.hovered)c.onHover(id)}else if(c.hovered)c.onHover('');
    setTip(f?{x:e.point.x,y:e.point.y,properties:f.properties,kind:layer?'building':'district'}:null);m.getCanvas().style.cursor=f?'pointer':'';return}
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
  // Building tiles skip empty ground, so a missing tile is not an error.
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
   m.addSource('classes',{type:'raster',tiles:[`${location.origin}${vegetationBase}/tiles/{z}/{x}/{y}.png`],tileSize:256,minzoom:10,maxzoom:15,bounds:tileBounds,attribution:'U-Net classes from 2017 NAIP'});
   m.addLayer({id:'classes',type:'raster',source:'classes',layout:{visibility:'none'},paint:{'raster-resampling':'nearest','raster-opacity':.9}},'district-fill');
  }
  setClassesReady(true);
 },[ready,tileBounds]);
 // Building footprints: one vector source, drawn flat or extruded to their height.
 useEffect(()=>{const m=map.current,t=buildings.tiles;if(!m||!ready||!t)return;
  const add=()=>{if(m.getSource('buildings')){setTilesReady(true);return}if(!m.isStyleLoaded()){m.once('idle',add);return}
  m.addSource('buildings',{type:'vector',tiles:[`${location.origin}${buildings.base}/tiles/{z}/{x}/{y}.pbf`],minzoom:t.minzoom,maxzoom:t.maxzoom,bounds:t.bounds,attribution:'Building footprints: City of Philadelphia'});
  const base={source:'buildings','source-layer':'buildings',minzoom:Math.max(t.minzoom,BUILDING_MINZOOM)};
  m.addLayer({id:'building-fill',type:'fill',...base,layout:{visibility:'none'},paint:{'fill-color':NO_VALUE,'fill-opacity':.8,'fill-outline-color':'#454d57'}},'district-line');
  m.addLayer({id:'building-extrusion',type:'fill-extrusion',...base,layout:{visibility:'none'},paint:{'fill-extrusion-color':NO_VALUE,'fill-extrusion-height':['coalesce',['get','h'],3],'fill-extrusion-base':0,'fill-extrusion-opacity':.9,'fill-extrusion-vertical-gradient':true}},'district-line');
  m.addLayer({id:'building-selection',type:'line',...base,filter:hidden,layout:{visibility:'none'},paint:{'line-color':SELECTED,'line-width':2.5}},'district-line');
  setTilesReady(true);
  };add();return()=>{m.off('idle',add)};
 },[ready,buildings.tiles,buildings.base]);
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
 // Citywide solar: on-demand 2018 imagery, district or block choropleth, predicted PV; footprints reuse the building tiles.
 useEffect(()=>{const m=map.current;if(!m||!ready||!solarCity.imagery)return;
  const add=()=>{if(m.getSource('solarc-areas')){setCityReady(true);return}if(!m.isStyleLoaded()){m.once('idle',add);return}addSolarCity(m,solarCity);setCityReady(true)};
  add();return()=>{m.off('idle',add)};
 },[ready,solarCity.imagery]);
 useEffect(()=>{const m=map.current;if(m&&ready&&cityReady&&tilesReady&&cityLive)addFootprints(m)},[ready,cityReady,tilesReady,cityLive]);
 useEffect(()=>{const m=map.current;if(m&&ready&&cityReady)setSolarCityData(m,solarCity)
 },[ready,cityReady,solarCity.areas,solarCity.grid,solarCity.points,solarCity.detections]);
 useEffect(()=>{const m=map.current;if(m&&ready&&cityReady)highlightSolarCity(m,solarCity)
 },[ready,cityReady,tilesReady,solarCity.unit,solarCity.hovered,solarCity.selected,solarCity.building]);
 useEffect(()=>{recheckBand.current()},[lens,solarLive,solarMin,cityLive]);
 useEffect(()=>{recheckImagery.current()},[lens,cityLive,cityReady]);
 useEffect(()=>{const m=map.current;if(!m||!ready)return;
  // The style can be mutated before imagery finishes loading. A rebuilt map may still lack its layers.
  if(!m.getLayer('district-fill'))return;
   const show=(id:string,on:boolean)=>{if(m.getLayer(id))m.setLayoutProperty(id,'visibility',on?'visible':'none')};
   const cityOn=lens==='solar'&&solarCity.live,veg=lens==='vegetation',bld=lens==='buildings',outline=lens==='satellite'||lens==='solar'&&!cityOn,flat=bld&&!buildings.threeD;
   show('district-fill',veg&&!(pixels&&classesReady)||bld);show('district-line',veg||outline||bld);show('district-labels',veg&&!pixels||lens==='satellite'||bld);show('district-hover',veg||bld);show('district-selection',veg||bld);
   const sol=lens==='solar'&&solar.live;
   show('classes',veg&&pixels);show('sites',lens==='solar'&&!solar.live&&!cityOn);
   showSolarCity(m,cityOn,solarCity,opacity);
   for(const id of ['solar-rgb','solar-area-fill','solar-area-line','solar-area-hover','solar-area-selection','solar-area-points','solar-area-labels'])show(id,sol);
   show('solar-roof-fill',sol&&solar.showRoofs);show('solar-roof-line',sol&&solar.showRoofs);
   show('solar-pv',sol&&solar.showPV);
   if(m.getLayer('solar-pv'))m.setPaintProperty('solar-pv','raster-opacity',opacity/100);
   show('building-fill',flat);show('building-selection',flat);show('building-extrusion',bld&&buildings.threeD);
   if(bld){
    // Districts carry the city view and fade out as buildings take over at zoom 14.
    m.setPaintProperty('district-fill','fill-color',districtFill??'#000');
    m.setPaintProperty('district-fill','fill-opacity',['interpolate',['linear'],['zoom'],BUILDING_MINZOOM-.6,districtFill?opacity/100:.001,BUILDING_MINZOOM,0]);
    m.setPaintProperty('district-labels','text-opacity',['interpolate',['linear'],['zoom'],BUILDING_MINZOOM-.6,1,BUILDING_MINZOOM,0]);
    if(m.getLayer('building-fill')&&buildings.color){
     m.setPaintProperty('building-fill','fill-color',buildings.color);
     if(buildings.opacity!=null)m.setPaintProperty('building-fill','fill-opacity',buildings.opacity);
     m.setPaintProperty('building-extrusion','fill-extrusion-color',['case',['==',['to-string',['get','id']],buildings.selected||''],SELECTED,buildings.color]);
     m.setPaintProperty('building-extrusion','fill-extrusion-opacity',Math.min(1,opacity/100+.1));
     m.setFilter('building-selection',['==',['to-string',['get','id']],buildings.selected||'']);
    }
   }else{
    if(districtFill)m.setPaintProperty('district-fill','fill-color',districtFill);
    m.setPaintProperty('district-fill','fill-opacity',opacity/100);
    m.setPaintProperty('district-labels','text-opacity',1);
   }
   m.setPaintProperty('district-line','line-color',veg&&!pixels?'#0f151e':'#ecf2fa');m.setPaintProperty('district-line','line-opacity',veg&&!pixels?.85:.32);
   if(m.getLayer('classes'))m.setPaintProperty('classes','raster-opacity',Math.min(1,opacity/100+.1));
   // Close in on the citywide solar map, context imagery from another year gives way to a neutral ground wherever 2018 tiles have not arrived.
   const context=satellite?(lens==='satellite'?.9:veg&&pixels?.6:.38):0;
   m.setPaintProperty('imagery','raster-opacity',cityOn?['step',['zoom'],context,CITY_DETAIL,0]:context);
   m.setPaintProperty('imagery','raster-saturation',lens==='satellite'?-.2:-.65);
 },[ready,classesReady,tilesReady,solarReady,cityReady,lens,opacity,satellite,districtFill,pixels,tileBounds,buildings.color,buildings.opacity,buildings.selected,buildings.threeD,solar.live,solar.showPV,solar.showRoofs,solarCity.live,solarCity.unit,solarCity.areaFill,solarCity.gridFill,solarCity.grid]);
 useEffect(()=>{const m=map.current;if(!m||!ready||!m.getLayer('district-hover'))return;m.setFilter('district-hover',['==',['get','id'],hovered||'']);m.setFilter('district-selection',['==',['get','id'],selected||''])},[ready,hovered,selected]);
 useEffect(()=>{if(lens!=='vegetation'&&lens!=='buildings'&&lens!=='solar'||pixels)setTip(null)},[lens,pixels]);
 // 3D tilts the camera and brings the blocks into range; 2D lays it flat again.
 useEffect(()=>{const m=map.current;if(!m||!ready)return;const duration=matchMedia('(prefers-reduced-motion: reduce)').matches?0:700;
  if(lens==='buildings'&&buildings.threeD)m.easeTo({pitch:55,bearing:m.getBearing()||-20,zoom:Math.max(m.getZoom(),BUILDING_MINZOOM+.8),duration});
  else if(m.getPitch()>0)m.easeTo({pitch:0,bearing:0,duration});
 },[ready,lens,buildings.threeD]);
 useEffect(()=>{const m=map.current;if(!m||!ready)return;const duration=matchMedia('(prefers-reduced-motion: reduce)').matches?0:650;
  if(command.action==='in')m.zoomIn({duration});else if(command.action==='out')m.zoomOut({duration});else if(command.action==='north')m.easeTo({bearing:0,duration});
  else if(command.action==='site'&&command.center)m.flyTo({center:command.center,zoom:17,padding:window.innerWidth<1000?{top:220,bottom:300,left:25,right:25}:{top:160,bottom:200,left:60,right:520},duration});
  else if(command.action==='point'&&command.center)m.flyTo({center:command.center,zoom:command.zoom??15.5,duration});
  else if(command.action==='area'&&command.bounds)fitArea(m,command.bounds,duration,command.zoom,command.minZoom);
  else fitCity(m,duration);
 },[command,ready]);
 return <><div ref={container} className="city-map" aria-label="Philadelphia research map"/>
  {tip&&(lens==='buildings'||lens==='vegetation'&&!pixels||lens==='solar'&&(solar.live||solarCity.live))&&<div className={`phl-tooltip ${tip.x+300>(container.current?.clientWidth??0)-(window.innerWidth>=1000?460:0)?'flip':''}`} style={{left:tip.x,top:tip.y}} role="presentation">{tooltip(tip.properties,tip.kind)}</div>}
  {error&&<div className="phl-map-error" role="alert">{error}</div>}</>;
}

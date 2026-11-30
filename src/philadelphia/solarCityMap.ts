// Citywide solar map layers: district or block choropleth at city scale; 2018 imagery, footprints and predicted PV close in.
import type {Map,GeoJSONSource,ExpressionSpecification} from 'maplibre-gl';
import type {FeatureCollection} from 'geojson';
import {CITY_DETAIL,FOOTPRINT_COLOR,type ZoomRange} from './solarCityModel';
import {PV_COLOR} from './solarModel';

export type CityUnit='districts'|'grid';
/** On-demand 2018 imagery in the current detail view; `off` below the detail zoom or on another lens. */
export type CityImagery='off'|'loading'|'ready'|'error';
/** `imageryTileSize` is 512 for services that return 512 px tiles; Philadelphia's PASDA export leaves it at 256. */
export type SolarCityLayer={live:boolean;imagery:string|null;imageryZoom:ZoomRange|null;imageryTileSize?:256|512;bounds:[number,number,number,number]|null;attribution:string;
 areas:FeatureCollection|null;grid:FeatureCollection|null;points:FeatureCollection|null;detections:FeatureCollection|null;
 unit:CityUnit;areaFill:ExpressionSpecification|null;gridFill:ExpressionSpecification|null;selected:string;hovered:string;building:string};
const EMPTY:FeatureCollection={type:'FeatureCollection',features:[]};
const none=['==',['get','id'],''] as ExpressionSpecification;
const SELECTED='#f5ead0';
const D=CITY_DETAIL;
/** Choropleth fades out as imagery and footprints take over. */
const fade=(o:number)=>['interpolate',['linear'],['zoom'],D-1,o,D,0] as ExpressionSpecification;
export const CITY_SOURCES=['solarc-rgb','solarc-areas','solarc-labels','solarc-grid','solarc-points','solarc-detections'];
const CITY_ONLY=['solarc-rgb','solarc-area-line','solarc-area-hover','solarc-area-selection','solarc-labels','solarc-points','solarc-pv-fill','solarc-pv-line','solarc-footprint-fill','solarc-footprint-casing','solarc-footprint-line','solarc-building'];

/** Sources and layers that need only the summary; data arrives through setSolarCityData. */
export function addSolarCity(m:Map,l:SolarCityLayer){
 if(m.getSource('solarc-areas'))return;
 // The export's own imagery joins only where it can be served (a hosted page never draws a local-preview service); every result layer is added regardless.
 if(l.imagery&&l.imageryZoom){
  m.addSource('solarc-rgb',{type:'raster',tiles:[l.imagery],tileSize:l.imageryTileSize??256,minzoom:l.imageryZoom.minzoom,maxzoom:l.imageryZoom.maxzoom,...(l.bounds?{bounds:l.bounds}:{}),attribution:l.attribution});
  m.addLayer({id:'solarc-rgb',type:'raster',source:'solarc-rgb',minzoom:D,layout:{visibility:'none'}},'district-fill');
 }
 for(const id of CITY_SOURCES.slice(1))m.addSource(id,{type:'geojson',data:EMPTY});
 m.addLayer({id:'solarc-grid-fill',type:'fill',source:'solarc-grid',layout:{visibility:'none'},paint:{'fill-color':'rgba(0,0,0,0)','fill-opacity':fade(.8)}});
 m.addLayer({id:'solarc-grid-line',type:'line',source:'solarc-grid',maxzoom:D,layout:{visibility:'none'},paint:{'line-color':'#0f151e','line-width':.4,'line-opacity':.6}});
 m.addLayer({id:'solarc-grid-hover',type:'line',source:'solarc-grid',filter:none,layout:{visibility:'none'},paint:{'line-color':'#ecf2fa','line-width':1.6}});
 m.addLayer({id:'solarc-grid-selection',type:'line',source:'solarc-grid',filter:none,layout:{visibility:'none'},paint:{'line-color':SELECTED,'line-width':2.5}});
 m.addLayer({id:'solarc-area-fill',type:'fill',source:'solarc-areas',layout:{visibility:'none'},paint:{'fill-color':'rgba(0,0,0,0)','fill-opacity':fade(.8)}});
 m.addLayer({id:'solarc-area-line',type:'line',source:'solarc-areas',layout:{visibility:'none'},paint:{'line-color':'#ecf2fa','line-width':['interpolate',['linear'],['zoom'],10,.8,D,1.4],'line-opacity':['interpolate',['linear'],['zoom'],D-1,.55,D,.35]}});
 m.addLayer({id:'solarc-area-hover',type:'line',source:'solarc-areas',filter:none,layout:{visibility:'none'},paint:{'line-color':'#ecf2fa','line-width':2}});
 m.addLayer({id:'solarc-area-selection',type:'line',source:'solarc-areas',filter:none,layout:{visibility:'none'},paint:{'line-color':SELECTED,'line-width':3}});
 m.addLayer({id:'solarc-pv-fill',type:'fill',source:'solarc-detections',minzoom:D,layout:{visibility:'none'},paint:{'fill-color':PV_COLOR,'fill-opacity':.45}});
 m.addLayer({id:'solarc-pv-line',type:'line',source:'solarc-detections',minzoom:D,layout:{visibility:'none'},paint:{'line-color':PV_COLOR,'line-width':['interpolate',['linear'],['zoom'],D,.8,20,2]}});
 // At city scale a building's PV is a few pixels across; a point carries it until the outline is legible. ≥ 1 m² reads larger.
 const big=['>=',['get','pv_m2'],1] as ExpressionSpecification;
 m.addLayer({id:'solarc-points',type:'circle',source:'solarc-points',maxzoom:D,layout:{visibility:'none'},paint:{'circle-color':PV_COLOR,'circle-opacity':.9,
  'circle-radius':['interpolate',['linear'],['zoom'],10,['case',big,2.2,1.3],D,['case',big,4.5,2.6]],'circle-stroke-color':'#1b222b','circle-stroke-width':['interpolate',['linear'],['zoom'],10,.3,D,.8]}});
 m.addLayer({id:'solarc-labels',type:'symbol',source:'solarc-labels',maxzoom:D-1,layout:{visibility:'none','text-field':['get','name'],'text-font':['Noto Sans Regular'],'text-size':12,'text-max-width':8,'text-padding':4},paint:{'text-color':'#ecf2fa','text-halo-color':'#0f151ecc','text-halo-width':1.4}});
}
/** Roof outlines come from a geometry-only solar tile source. */
export function addFootprints(m:Map){
 if(m.getLayer('solarc-footprint-line')||!m.getSource('solar-footprints')||!m.getLayer('solarc-pv-fill'))return;
 const base={source:'solar-footprints','source-layer':'buildings',minzoom:D};
 m.addLayer({id:'solarc-footprint-fill',type:'fill',...base,layout:{visibility:'none'},paint:{'fill-color':'#000','fill-opacity':.001}},'solarc-pv-fill');
 // A dark casing keeps the outline legible on white and silver roofs.
 m.addLayer({id:'solarc-footprint-casing',type:'line',...base,layout:{visibility:'none'},paint:{'line-color':'#0f151e','line-width':['interpolate',['linear'],['zoom'],D,1,18,2.6,20,3.6],'line-opacity':['interpolate',['linear'],['zoom'],D,.15,17,.55]}},'solarc-pv-fill');
 m.addLayer({id:'solarc-footprint-line',type:'line',...base,layout:{visibility:'none'},paint:{'line-color':FOOTPRINT_COLOR,'line-width':['interpolate',['linear'],['zoom'],D,.4,18,1,20,1.6],'line-opacity':.7}},'solarc-pv-fill');
 m.addLayer({id:'solarc-building',type:'line',...base,filter:none,layout:{visibility:'none'},paint:{'line-color':SELECTED,'line-width':2.5}});
}
export function setSolarCityData(m:Map,l:SolarCityLayer){
 const set=(id:string,data:FeatureCollection|null)=>{if(data)(m.getSource(id) as GeoJSONSource|undefined)?.setData(data)};
 set('solarc-areas',l.areas);set('solarc-grid',l.grid);set('solarc-points',l.points);set('solarc-detections',l.detections);
 if(l.areas)set('solarc-labels',{type:'FeatureCollection',features:l.areas.features.map(f=>({type:'Feature',properties:{id:f.properties?.id,name:f.properties?.name},geometry:{type:'Point',coordinates:f.properties?.label}}))});
}
/** Visibility and paint for the current lens state; `on` is false for every other lens. */
export function showSolarCity(m:Map,on:boolean,l:SolarCityLayer,opacity:number){
 const show=(id:string,v:boolean)=>{if(m.getLayer(id))m.setLayoutProperty(id,'visibility',v?'visible':'none')};
 const grid=on&&l.unit==='grid'&&!!l.grid;
 for(const id of CITY_ONLY)show(id,on);
 show('solarc-area-fill',on&&!grid);
 for(const id of ['solarc-grid-fill','solarc-grid-line','solarc-grid-hover','solarc-grid-selection'])show(id,grid);
 if(!on||!m.getLayer('solarc-area-fill'))return;
 const o=opacity/100;
 if(l.areaFill)m.setPaintProperty('solarc-area-fill','fill-color',l.areaFill);
 if(l.gridFill)m.setPaintProperty('solarc-grid-fill','fill-color',l.gridFill);
 m.setPaintProperty('solarc-area-fill','fill-opacity',fade(o));m.setPaintProperty('solarc-grid-fill','fill-opacity',fade(o));
 m.setPaintProperty('solarc-pv-fill','fill-opacity',Math.round(o*55)/100);
}
export function highlightSolarCity(m:Map,l:SolarCityLayer){
 if(!m.getLayer('solarc-area-hover'))return;
 const grid=l.unit==='grid';
 m.setFilter('solarc-area-hover',['==',['get','id'],grid?'':l.hovered]);m.setFilter('solarc-area-selection',['==',['get','id'],grid?'':l.selected]);
 m.setFilter('solarc-grid-hover',['==',['get','id'],grid?l.hovered:'']);m.setFilter('solarc-grid-selection',['==',['get','id'],grid?l.selected:'']);
 if(m.getLayer('solarc-building'))m.setFilter('solarc-building',['==',['to-string',['get','id']],l.building||'']);
}
/** What the pointer is over: close in a PV outline or footprint, otherwise a predicted-PV point or the district / block. */
export type CityHit={kind:'pv'|'footprint'|'point'|'area'|'cell';properties:Record<string,unknown>}|null;
export function hitSolarCity(m:Map,point:{x:number;y:number},unit:CityUnit):CityHit{
 const q=(ids:string[])=>{const layers=ids.filter(id=>m.getLayer(id));return layers.length?m.queryRenderedFeatures([point.x,point.y],{layers})[0]:undefined};
 if(m.getZoom()>=D){
  const pv=q(['solarc-pv-fill']);if(pv)return {kind:'pv',properties:pv.properties};
  const fp=q(['solarc-footprint-fill']);return fp?{kind:'footprint',properties:fp.properties}:null;
 }
 const pt=q(['solarc-points']);if(pt)return {kind:'point',properties:pt.properties};
 const grid=unit==='grid'&&m.getLayer('solarc-grid-fill')&&m.getLayoutProperty('solarc-grid-fill','visibility')==='visible';
 const f=q([grid?'solarc-grid-fill':'solarc-area-fill']);return f?{kind:grid?'cell':'area',properties:f.properties}:null;
}

// Citywide rooftop solar export: types, parsing, formatting and map colours. Pure, so it can be tested in Node.
// Contract: .impeccable/review/solar-citywide/contract.md
import type {ExpressionSpecification} from 'maplibre-gl';
import type {FeatureCollection,Geometry,Point} from 'geojson';
import type {Assessment,AreaProps,Link,SolarSummary} from './solarModel';

export type CityTotals={areas:number;mapped_km2:number;buildings:number;roof_m2:number;pv_m2:number;coverage:number|null;pv_buildings:number;candidate_buildings?:number};
export type Processing={total_blocks:number;completed_blocks:number;imagery_blocks?:number;roofless_blocks?:number;expected_roof_m2?:number;valid_rgb_roof_fraction?:number;prediction_windows?:number;completed_utc?:string};
export type ZoomRange={minzoom:number;maxzoom:number};
export type CitySummary={
 scope:'citywide';status:string;period:string;definition:string;
 imagery:{label:string;date?:string;resolution_m?:number;url?:string;tile_url?:string};
 model:SolarSummary['model']&{initialization?:string;external_pretrained?:boolean;model_version?:string;checkpoint_path?:string};assessment?:Assessment;
 roof_mask:{label?:string;rule?:string;kind?:string};areas_rule?:string;building_allocation?:string;
 totals:CityTotals;processing?:Processing;
 tiles:{bounds:[number,number,number,number];rgb:ZoomRange&{url?:string};roofs?:ZoomRange&{url?:string;source_layer?:string}};
 roof_lookup?:RoofLookup;years?:Record<string,unknown>;sources:Link[];metadata?:Record<string,unknown>;
 /** A retrained-model map names its version; `previous` repeats the published v1 model and totals as exported, never recomputed here. */
 version?:number;model_version?:string;previous?:{version?:number;checkpoint_sha256?:string;threshold?:number;totals?:Partial<CityTotals>};
 retraining?:{base?:string;checkpoint_sha256?:string;review_source?:string};development_overlap?:Record<string,number>;development_overlap_definition?:string;
 /** Reviewed non-PV corrections applied to this map's model output; the model is unchanged and its checks stay baseline. */
 review_revision?:{id?:string;reference?:string;corrected_accuracy?:number|null;baseline_model_evidence?:string}};
/** Observed roof for footprints without predicted PV, split into small files read on demand. A missing id means no observed roof in 2018. */
export type RoofLookup={template:string;buckets:number;pixel_area_m2:number;bucket_rule?:string};
export type RoofBucket=Record<string,number>;
export type DistrictProps=AreaProps&{candidate_buildings?:number;expected_roof_m2?:number;roof_observed_fraction?:number|null};
export type CityDistricts=FeatureCollection<Geometry,DistrictProps>;
/** One feature per building with any predicted PV pixel. `building_id` is the building-tile id; `id` is the footprint objectid. */
/** `district_parts` splits the building's PV by the districts its pixels lie in; `area_id` is the one district that counts the building. */
export type DistrictPart={area_id:string;pv_m2:number;roof_m2:number};
export type DetectionProps={id:string;building_id:string;area_id?:string;area?:string;roof_m2:number;pv_m2:number;coverage:number|null;center?:[number,number];district_parts?:DistrictPart[]};
export type Detections=FeatureCollection<Geometry,DetectionProps>;
export type DetectionPoints=FeatureCollection<Point,DetectionProps>;
export type GridProps={id:string;city_km2:number;roof_m2:number;pv_m2:number;coverage:number|null;status?:string;roof_observed_fraction?:number|null};
export type CityGrid=FeatureCollection<Geometry,GridProps>;
export type Chip={id:string;pv_pixels:number;pv_m2:number;peak?:number;center:[number,number];area_id?:string|null;rgb:string;prediction:string;
 /** v2 only: set when the chip is one of the 408 reviewed v1 cores. */
 review_rank?:number|null;review_class?:string|null;review_source?:'user'|'ai'|null;split?:string|null;pixel_annotated?:boolean|null};
export type Candidates={selection?:string;chips:Chip[]};

/** Below this zoom the map summarises by district or block; from it, imagery, footprints and PV outlines draw. Raster tiles round, so z15 imagery appears here. */
export const CITY_DETAIL=14.5;
/** On-demand imagery is never requested below z15: a coarser tile asks the service to render a whole district. */
export const IMAGERY_MINZOOM=15;
export const IMAGERY_TEMPLATE='https://imagery.pasda.psu.edu/arcgis/rest/services/pasda/PhiladelphiaImagery2018/MapServer/export?f=image&bbox={bbox-epsg-3857}&bboxSR=3857&imageSR=3857&size=256,256&format=png24&layers=show:3&transparent=false';
/** Coverage classes run dark to light amber on the dark map; predicted PV stays pink on top. */
export const SUN=['#4a3b26','#77592c','#a77a32','#d39f45','#f7d27e'];
export const ZERO='#2a2d33';
export const FOOTPRINT_COLOR='#fde047';

const num=(v:unknown):v is number=>typeof v==='number'&&Number.isFinite(v);
const zooms=(t:unknown):t is ZoomRange=>!!t&&num((t as ZoomRange).minzoom)&&num((t as ZoomRange).maxzoom)&&(t as ZoomRange).minzoom<=(t as ZoomRange).maxzoom;

export function parseCitySummary(raw:unknown):CitySummary{
 const s=raw as CitySummary;
 if(!s||typeof s!=='object')throw Error('citywide solar summary: not an object');
 if(s.scope!=='citywide')throw Error('citywide solar summary: scope must be "citywide"');
 const t=s.totals;
 if(!t||!['areas','mapped_km2','buildings','roof_m2','pv_m2'].every(k=>num((t as Record<string,unknown>)[k])))throw Error('citywide solar summary: totals must be numbers');
 if(!s.tiles||!Array.isArray(s.tiles.bounds)||s.tiles.bounds.length!==4||!zooms(s.tiles.rgb))throw Error('citywide solar summary: tiles need bounds and an rgb zoom range');
 return {...s,period:String(s.period??''),definition:String(s.definition??''),imagery:s.imagery??{label:''},model:s.model??{architecture:''},roof_mask:s.roof_mask??{},
  totals:{...t,coverage:t.coverage??null,pv_buildings:t.pv_buildings??0},sources:Array.isArray(s.sources)?s.sources:[]};
}
/** 2 for a retrained-model map, 1 for the original frozen model. */
export const mapVersion=(s:CitySummary)=>s.version===2||!!s.model_version||!!s.model?.model_version?2:1;
/** A v2 map is used only when it is a complete export of every block; anything less falls back to v1. */
export const releasedV2=(s:CitySummary)=>mapVersion(s)===2&&s.status==='complete'&&!!s.processing&&s.processing.completed_blocks===s.processing.total_blocks&&s.processing.total_blocks>0;
export function parseDistricts(raw:unknown):CityDistricts{
 const fc=raw as CityDistricts;
 if(!fc||fc.type!=='FeatureCollection'||!Array.isArray(fc.features)||!fc.features.length)throw Error('citywide districts: FeatureCollection with features expected');
 return {...fc,features:fc.features.map(f=>({...f,properties:{...f.properties,id:String(f.properties.id),coverage:f.properties.coverage??null,pv_buildings:f.properties.pv_buildings??0}}))};
}
/** Ids arrive as text or numbers; the building-tile id is always compared as text. */
export function parseDetections<T extends Detections|DetectionPoints>(raw:unknown):T{
 const fc=raw as T;
 if(!fc||fc.type!=='FeatureCollection'||!Array.isArray(fc.features))throw Error('citywide detections: FeatureCollection expected');
 return {...fc,features:fc.features.map(f=>({...f,properties:{...f.properties,id:String(f.properties.id),building_id:String(f.properties.building_id??''),coverage:f.properties.coverage??null}}))} as T;
}
/** Detection lookup by building-tile id, so a clicked footprint finds its predicted PV. */
export const detectionIndex=(points:DetectionPoints|null)=>new Map((points?.features??[]).filter(f=>f.properties.building_id).map(f=>[f.properties.building_id,f.properties]));

/** The roof file holding a building: h = (31·h + char code) mod buckets over the building-tile id, as the export writes it. */
export function roofBucket(id:string,buckets:number){let h=0;for(let i=0;i<id.length;i++)h=(31*h+id.charCodeAt(i))%buckets;return h}
export const roofLookupOk=(l:RoofLookup|undefined):l is RoofLookup=>!!l&&typeof l.template==='string'&&l.template.includes('{bucket}')&&num(l.buckets)&&l.buckets>0&&num(l.pixel_area_m2)&&l.pixel_area_m2>0;
export const roofPath=(l:RoofLookup,bucket:number)=>l.template.replace('{bucket}',String(bucket));
/** A footprint's roof result. Only a loaded file decides: loading or a failed load is never read as zero. */
export type RoofResult={state:'pv';detection:DetectionProps}|{state:'roof';roof_m2:number}|{state:'none'}|{state:'loading'|'error'|'unknown'};
export function roofResult(id:string,detection:DetectionProps|null|undefined,lookup:RoofLookup|undefined,files:Record<number,RoofBucket|'loading'|'error'>):RoofResult{
 if(detection)return {state:'pv',detection};
 if(!roofLookupOk(lookup))return {state:'unknown'};
 const f=files[roofBucket(id,lookup.buckets)];
 if(f==null)return {state:'unknown'};if(f==='loading'||f==='error')return {state:f};
 const pixels=f[id];return num(pixels)&&pixels>0?{state:'roof',roof_m2:pixels*lookup.pixel_area_m2}:{state:'none'};
}
/** The imagery request template: the export's, else the PASDA default; it must carry the Web Mercator bbox token. */
export function imageryTemplate(s:CitySummary){
 const t=s.imagery.tile_url??s.tiles.rgb.url;
 return t&&t.startsWith('https://')&&t.includes('{bbox-epsg-3857}')?t:IMAGERY_TEMPLATE;
}
export const imageryZoom=(s:CitySummary):ZoomRange=>({minzoom:Math.max(IMAGERY_MINZOOM,s.tiles.rgb.minzoom),maxzoom:Math.max(IMAGERY_MINZOOM,s.tiles.rgb.maxzoom)});

const fmtN=(n:number,d:number)=>n.toLocaleString('en-US',{minimumFractionDigits:d,maximumFractionDigits:d});
/** Predicted PV share. Citywide values are small, so below 1% it keeps two significant figures (0.27%, 0.053%) and districts stay distinguishable. */
export function pvShare(c:number|null|undefined){
 if(c==null||!Number.isFinite(c))return '—';
 const v=c*100;if(v===0)return '0%';if(v<1e-4)return '<0.0001%';
 if(v>=1)return `${fmtN(v,1)}%`;
 const digits=Math.max(2,1-Math.floor(Math.log10(v)));return `${fmtN(Number(v.toPrecision(2)),digits)}%`;
}

/** Up to four quantile cuts, two significant figures, strictly increasing (as the building districts use). */
function quantileBreaks(values:number[]){
 const sorted=[...values].sort((x,y)=>x-y),out:number[]=[];if(!sorted.length)return out;
 for(const q of [.2,.4,.6,.8]){const v=Number(sorted[Math.round(q*(sorted.length-1))].toPrecision(2));if(!out.length||v>out[out.length-1])out.push(v)}
 return out;
}
/** Quantile classes over positive values; zero has its own swatch and a missing value draws nothing. */
export function coverageScale(values:(number|null|undefined)[]){
 const positive=values.filter((v):v is number=>num(v)&&v>0),cuts=quantileBreaks(positive);
 const palette=cuts.map((_,i)=>SUN[Math.round(i*4/Math.max(cuts.length,1))]).concat(SUN[4]);
 const step=['step',['get','coverage'],palette[0],...cuts.flatMap((c,i)=>[c,palette[i+1]])];
 const fill=['case',['!=',['typeof',['get','coverage']],'number'],'rgba(0,0,0,0)',['==',['get','coverage'],0],ZERO,step] as unknown as ExpressionSpecification;
 return {cuts,palette,fill,hasZero:values.some(v=>v===0)};
}

const SHORT_SHA=/^[0-9a-f]{12}/;
export const shortSha=(sha:string|undefined)=>sha&&SHORT_SHA.test(sha)?sha.slice(0,12):null;
/** Processing record as label/value rows, in reading order. */
export function processingRows(p:Processing|undefined):[string,string][]{
 if(!p)return [];
 const n=(v:number|undefined)=>num(v)?v.toLocaleString('en-US'):null;
 return ([
  ['Blocks processed',num(p.completed_blocks)&&num(p.total_blocks)?`${n(p.completed_blocks)} of ${n(p.total_blocks)}`:null],
  ['Blocks with roof imagery',n(p.imagery_blocks)],
  ['Blocks without reference roof',n(p.roofless_blocks)],
  ['Reference roof with valid imagery',num(p.valid_rgb_roof_fraction)?`${fmtN(p.valid_rgb_roof_fraction*100,2)}%`:null],
  ['Prediction windows',n(p.prediction_windows)],
  ['Completed',p.completed_utc?p.completed_utc.slice(0,10):null],
 ] as [string,string|null][]).filter((x):x is [string,string]=>!!x[1]);
}

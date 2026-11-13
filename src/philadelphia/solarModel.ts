// Rooftop solar segmentation export: types, parsing and formatting. Pure, so it can be tested in Node.
// Contract: .impeccable/review/solar-segmentation/contract.md
import type {Feature,FeatureCollection,Geometry} from 'geojson';

export type Link={label:string;url:string};
export type TileSet={minzoom:number;maxzoom:number;format?:'png'|'webp'|'jpg';color?:string};
export type SolarTiles={bounds:[number,number,number,number];pv:TileSet;rgb:TileSet|null};
export type SolarTotals={areas:number;mapped_km2:number;buildings:number;roof_m2:number;pv_m2:number;coverage:number|null;pv_buildings?:number};
export type SolarSummary={
 period:string;definition:string;
 imagery:{label:string;date?:string;resolution_m?:number;url?:string};
 model:{architecture:string;input?:string;trained_on?:string;pretrained?:boolean;threshold?:number|null;post?:string|null;selected_by?:string;best_epoch?:number;checkpoint_sha256?:string};
 assessment?:Assessment;
 roof_mask:{label?:string;rule?:string};areas_rule?:string;
 totals:SolarTotals;tiles:SolarTiles;years?:Record<string,unknown>;sources:Link[];metadata?:Record<string,unknown>};
/** The backend's verdict on this run; `coverage_ready: false` means the totals are raw model output, not a coverage estimate. */
export type Assessment={status:string;coverage_ready:boolean;title?:string;message?:string};
export type AreaProps={id:string;name:string;area_km2:number;buildings:number;roof_m2:number;pv_m2:number;coverage:number|null;pv_buildings:number;label:[number,number]};
export type SolarAreas=FeatureCollection<Geometry,AreaProps>;
/** One observed-roof polygon per footprint; `area_id` links it to its trial area, `area` is that area's name. */
export type RoofProps={id:string;roof_m2:number;pv_m2:number;coverage:number|null;area_id?:string;area?:string};
export type Metrics={iou?:number|null;precision?:number|null;recall?:number|null;f1?:number|null;pv_area_bias?:number|null;tp?:number;fn?:number};
export type QueensTest=Metrics&{tiles?:number;pixels?:number;confusion?:number[][]};
export type SolarExample={id:string;label?:string;rgb:string;reference:string;prediction:string;iou?:number|null};
export type TransferSite=Metrics&{id:string;center?:[number,number];split?:string;reference_coverage?:number|null;predicted_coverage?:number|null};
export type SolarEvaluation={
 queens?:{split?:string;blocks?:{train?:number;validation?:number;test?:number};min_gap_ft?:number;test?:QueensTest;baselines?:(Metrics&{label:string})[];examples?:SolarExample[];examples_rule?:string};
 philadelphia_transfer?:{reference?:string;note?:string;pooled?:Metrics;sites?:TransferSite[];examples?:SolarExample[]}};

/** PV overlay colour when the export does not name one; the export bakes #f472b6 into the PV tiles and overlays. */
export const PV_COLOR='#f472b6';
export const AREA_COLOR='#f4cc75';
export const ROOF_COLOR='#fde047';

const num=(v:unknown)=>typeof v==='number'&&Number.isFinite(v);
const zooms=(t:unknown):t is TileSet=>!!t&&num((t as TileSet).minzoom)&&num((t as TileSet).maxzoom)&&(t as TileSet).minzoom<=(t as TileSet).maxzoom;

export function parseSolarSummary(raw:unknown):SolarSummary{
 const s=raw as SolarSummary;
 if(!s||typeof s!=='object')throw Error('solar summary: not an object');
 const t=s.totals;
 if(!t||!['areas','mapped_km2','buildings','roof_m2','pv_m2'].every(k=>num((t as Record<string,unknown>)[k])))throw Error('solar summary: totals must be numbers');
 if(t.coverage!=null&&!num(t.coverage))throw Error('solar summary: totals.coverage must be a fraction or null');
 if(!s.tiles||!Array.isArray(s.tiles.bounds)||s.tiles.bounds.length!==4||!zooms(s.tiles.pv)||(s.tiles.rgb!=null&&!zooms(s.tiles.rgb)))throw Error('solar summary: tiles need bounds and pv/rgb zoom ranges');
 return {...s,period:String(s.period??''),definition:String(s.definition??''),imagery:s.imagery??{label:''},model:s.model??{architecture:''},roof_mask:s.roof_mask??{},
  totals:{...t,coverage:t.coverage??null},tiles:{bounds:s.tiles.bounds,pv:s.tiles.pv,rgb:s.tiles.rgb??null},sources:Array.isArray(s.sources)?s.sources:[]};
}
export function parseAreas(raw:unknown):SolarAreas{
 const fc=raw as SolarAreas;
 if(!fc||fc.type!=='FeatureCollection'||!Array.isArray(fc.features)||!fc.features.length)throw Error('solar areas: FeatureCollection with features expected');
 return {...fc,features:fc.features.map(f=>({...f,properties:{...f.properties,id:String(f.properties.id),coverage:f.properties.coverage??null,pv_buildings:f.properties.pv_buildings??0}}))};
}
/** Trial areas, highest coverage first; an area without a value goes last. */
export const rankAreas=(areas:SolarAreas|null)=>[...(areas?.features??[])].map(f=>f.properties).sort((a,b)=>(b.coverage??-1)-(a.coverage??-1));

const fmtN=(n:number,d:number)=>n.toLocaleString('en-US',{minimumFractionDigits:d,maximumFractionDigits:d});
export const fmt=(n:number|null|undefined,d=0)=>n==null||!Number.isFinite(n)?'—':fmtN(n,d);
/** Coverage is small: below 1% it keeps two decimals, otherwise one; a non-zero value below 0.01% never reads as zero. */
export function coverage(c:number|null|undefined){
 if(c==null||!Number.isFinite(c))return '—';
 const v=c*100;return v===0?'0%':v<.01?'<0.01%':`${fmtN(v,v<1?2:1)}%`;
}
/** Metrics arrive as fractions; IoU, precision, recall and F1 read as two decimals. */
export const score=(n:number|null|undefined)=>fmt(n,2);
/** PV area bias: predicted ÷ reference PV area − 1, as a signed percentage. */
export function bias(n:number|null|undefined){
 if(n==null||!Number.isFinite(n))return '—';
 const v=Math.round(n*100);return `${v>0?'+':v<0?'−':''}${Math.abs(v)}%`;
}
/** Square metres; below 1 m² two significant figures, so a tiny raw output never reads as zero. */
export const m2=(n:number|null|undefined)=>n==null||!Number.isFinite(n)?'—':n>0&&n<1?`${Number(n.toPrecision(2))} m²`:`${fmtN(n,n>0&&n<10?1:0)} m²`;
/** Coverage is an estimate unless the export says otherwise. */
export const coverageReady=(s:SolarSummary|null|undefined)=>s?.assessment?.coverage_ready!==false;
const SPLITS:Record<string,string>={train:'training',valid:'validation',validation:'validation',test:'test'};
/** A transfer site's split in the earlier experiment, which this model did not use. */
export const earlierSplit=(split:string|undefined)=>split?`Earlier ${SPLITS[split]??split} site`:null;
/** Confusion rows are reference classes; each row reads as shares of that reference. */
/** A confusion share as a whole percentage; a non-zero share under 0.5% reads <1%, not 0%. */
export const sharePct=(v:number)=>v===0?'0%':v<.005?'<1%':v>.995&&v<1?'>99%':`${Math.round(v*100)}%`;
export const shares=(confusion:number[][])=>confusion.map(row=>{const total=row.reduce((a,b)=>a+b,0);return row.map(n=>total?n/total:0)});
export const tileUrl=(base:string,kind:'rgb'|'pv',set:TileSet)=>`${base}/tiles/${kind}/{z}/{x}/{y}.${set.format??'png'}`;
export const hasMetrics=(m:Metrics|null|undefined)=>!!m&&[m.iou,m.precision,m.recall].some(num);

const YEARS:Record<string,string>={imagery:'Philadelphia imagery',queens:'Queens imagery and labels',labels:'Queens labels',footprints:'Building footprints',roof:'Roof reference',roof_reference:'Roof reference'};
/** metadata-style years as label/value rows, in export order. */
export const yearRows=(years:unknown)=>years&&typeof years==='object'?Object.entries(years as Record<string,unknown>).filter(([,v])=>v!=null&&v!=='')
 .map(([k,v])=>[YEARS[k]??k.replaceAll('_',' ').replace(/^./,c=>c.toUpperCase()),String(v)] as [string,string]):[];
export const pretrainedLabel=(p:boolean|undefined)=>p===false?'None · trained from scratch':p===true?'Yes':null;
export const areaOf=(areas:SolarAreas|null,id:string):Feature<Geometry,AreaProps>|undefined=>areas?.features.find(f=>f.properties.id===id);

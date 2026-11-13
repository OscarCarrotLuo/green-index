// Building energy data contract (see .impeccable/review/building-energy-3d/README.md)
// and the pure helpers the map and panel share. No React or MapLibre runtime here,
// so `node --test` can exercise it directly.
import type {ExpressionSpecification} from 'maplibre-gl';

export type BuildingClass={code:number;id:string;label:string;eui_ref:number|null;storey_m:number|null};
export type ClassTotal={code:number;buildings?:number;energy_gwh:number};
export type Totals={buildings:number;modeled_buildings:number;gfa_m2:number;energy_gwh:number;by_class:ClassTotal[]};
export type Link={label:string;url:string};
export type BuildingSummary={period:string;classes:BuildingClass[];city:Totals;breaks:{e:number[];eui:number[]};tiles:{minzoom:number;maxzoom:number;bounds:[number,number,number,number]};sources:Link[];metadata?:Record<string,unknown>};
export type DistrictEnergy={id:string;buildings:number;modeled_buildings:number;gfa_m2:number;energy_gwh:number;energy_gwh_km2:number;eui:number|null;by_class:ClassTotal[];matched_r:number;matched_o:number};
/** `note` states how the comparison set was drawn (e.g. a stratified simulation sample). */
export type Scatter={n:number;median_ape:number|null;spearman:number|null;points:[number,number][];note?:string;mae_mwh?:number|null;bias_pct?:number|null};
export type UseCheck={split?:string;n_test?:number;confusion?:number[][];per_class?:{code:number;precision:number;recall:number;f1:number;support?:number}[];accuracy?:number|null;majority_accuracy?:number|null;macro_f1?:number|null;ece?:number|null};
export type Evaluation={
 use?:UseCheck|null;
 height?:{reference:string;n:number;mae_m:number|null}|null;
 energy?:{disclosure?:Scatter|null;ornl?:Scatter|null;ablation?:{recorded_area?:{median_ape:number|null}|null;height_only?:{median_ape:number|null}|null}|null}|null;
 geometry?:{ornl?:Record<string,number|string|null>|null}|null;
};
/** Vector-tile feature properties. Absent keys mean "no value" (MVT has no null). */
/** `ref_use` is the disclosed use where `r` exists, otherwise the historical land use. `ou`/`oh` are ORNL Model America's building type and height (m). */
export type BuildingProps={id:string;d?:string;name?:string;h?:number;hs?:number;a?:number;fl?:number;gfa?:number;gs?:number;u?:number;c?:number;e?:number;eui?:number;eh?:number;r?:number;o?:number;ref_use?:number;ou?:string;oh?:number;roof_share_2018?:number;[key:string]:string|number|undefined};
export type ColorMode='energy'|'use'|'check';
export type Reference='r'|'o';

export const BUILDING_MINZOOM=14;
// Sequential steps run dark to light on the dark map; neighbours stay visibly apart.
export const ENERGY=['#34405e','#4c5f92','#6b82bf','#98ade0','#d2dcf6'];
// Orange = model lower than the reference, blue = model higher, grey = within ±25%.
export const RATIO=['#c56c21','#d7a57d','#8d939a','#8fbee0','#4493d0'];
export const RATIO_BREAKS=[-1,-.32,.32,1];
export const USE_COLORS=['#e0b36a','#79aee6','#c49be8','#e58f9e','#6cc4b8'];
// Opaque and dark: a translucent fill lets bright roofs read as the top energy class.
export const NO_VALUE='#23282e';
const LN2=Math.LN2;

const num=(v:unknown)=>typeof v==='number'&&Number.isFinite(v)?v:null;
const ascending=(v:unknown)=>Array.isArray(v)&&v.every((x,i)=>typeof x==='number'&&Number.isFinite(x)&&(i===0||x>=v[i-1]));

/** Validates the parts of summary.json the page cannot work without. */
export function parseSummary(raw:unknown):BuildingSummary{
 const s=raw as Partial<BuildingSummary>&{city?:Partial<Totals>};
 if(!s||!Array.isArray(s.classes)||!s.classes.length)throw Error('summary.classes missing');
 if(!s.breaks||!ascending(s.breaks.e)||!ascending(s.breaks.eui))throw Error('summary.breaks.e / eui must be ascending numbers');
 if(!s.tiles||!Array.isArray(s.tiles.bounds)||s.tiles.bounds.length!==4)throw Error('summary.tiles.bounds missing');
 const classes=s.classes.map(c=>({code:Number(c.code),id:String(c.id??c.code),label:String(c.label??c.id),eui_ref:num(c.eui_ref),storey_m:num(c.storey_m)})).sort((a,b)=>a.code-b.code);
 const city:Partial<Totals>=s.city??{};
 return {period:String(s.period??''),classes,breaks:{e:s.breaks.e,eui:s.breaks.eui},tiles:{minzoom:s.tiles.minzoom??BUILDING_MINZOOM,maxzoom:s.tiles.maxzoom??15,bounds:s.tiles.bounds},sources:Array.isArray(s.sources)?s.sources:[],metadata:s.metadata,
  city:{buildings:num(city.buildings)??0,modeled_buildings:num(city.modeled_buildings)??0,gfa_m2:num(city.gfa_m2)??0,energy_gwh:num(city.energy_gwh)??0,by_class:Array.isArray(city.by_class)?city.by_class:[]}};
}
/** districts.json is a list, or {districts:[…]}. */
export function parseDistricts(raw:unknown):DistrictEnergy[]{
 const list=Array.isArray(raw)?raw:Array.isArray((raw as {districts?:unknown})?.districts)?(raw as {districts:unknown[]}).districts:null;
 if(!list)throw Error('districts.json must be a list');
 return (list as Partial<DistrictEnergy>[]).filter(d=>d&&d.id!=null).map(d=>({id:String(d.id),buildings:num(d.buildings)??0,modeled_buildings:num(d.modeled_buildings)??0,gfa_m2:num(d.gfa_m2)??0,energy_gwh:num(d.energy_gwh)??0,energy_gwh_km2:num(d.energy_gwh_km2)??0,eui:num(d.eui),by_class:Array.isArray(d.by_class)?d.by_class:[],matched_r:num(d.matched_r)??0,matched_o:num(d.matched_o)??0}));
}
export const hasPoints=(s:Scatter|null|undefined):s is Scatter=>!!s&&Array.isArray(s.points)&&s.points.some(([x,y])=>x>0&&y>0);

/** Colour for each class: reference uses get a hue in code order; a use without a reference EUI stays grey. */
export function classColors(classes:BuildingClass[]){
 let i=0;return new Map(classes.map(c=>[c.code,c.eui_ref==null?'#8a929b':USE_COLORS[i++%USE_COLORS.length]]));
}
const step=(input:ExpressionSpecification,palette:string[],breaks:number[])=>['step',input,palette[0],...breaks.flatMap((b,i)=>[b,palette[Math.min(i+1,palette.length-1)]])] as ExpressionSpecification;
/** log2(modeled / reference); only where both are positive. */
export const ratioInput=(ref:Reference)=>['/',['ln',['/',['get','e'],['get',ref]]],LN2] as ExpressionSpecification;
const hasRatio=(ref:Reference)=>['all',['has','e'],['has',ref],['>',['get','e'],0],['>',['get',ref],0]] as ExpressionSpecification;

export function buildingColor(mode:ColorMode,summary:BuildingSummary,ref:Reference):ExpressionSpecification{
 if(mode==='use'){const colors=classColors(summary.classes);return ['match',['get','u'],...[...colors].flat(),NO_VALUE] as unknown as ExpressionSpecification}
 if(mode==='check')return ['case',hasRatio(ref),step(ratioInput(ref),RATIO,RATIO_BREAKS),NO_VALUE] as ExpressionSpecification;
 return ['case',['has','e'],step(['get','e'],ENERGY,summary.breaks.e),NO_VALUE] as ExpressionSpecification;
}
/** Fill opacity: use confidence fades low-certainty buildings; elsewhere buildings without a value recede by colour, not transparency. */
export function buildingOpacity(mode:ColorMode,opacity:number,_ref:Reference):ExpressionSpecification|number{
 const o=Math.round(opacity*100)/100;
 if(mode==='use')return ['interpolate',['linear'],['coalesce',['get','c'],50],25,Math.round(o*35)/100,90,o] as ExpressionSpecification;
 return o;
}

/** Up to four quantile cuts for a handful of district values, rounded to two significant figures. */
export function quantileBreaks(values:number[]){
 const sorted=values.filter(Number.isFinite).sort((a,b)=>a-b),out:number[]=[];if(!sorted.length)return out;
 for(const q of [.2,.4,.6,.8]){const v=Number(sorted[Math.round(q*(sorted.length-1))].toPrecision(2));if(!out.length||v>out[out.length-1])out.push(v)}
 return out;
}
export function districtColor(districts:DistrictEnergy[]){
 const cuts=quantileBreaks(districts.map(d=>d.energy_gwh_km2));
 const palette=cuts.map((_,i)=>ENERGY[Math.round(i*4/Math.max(cuts.length,1))]).concat(ENERGY[4]);
 const colorOf=(v:number)=>palette[cuts.filter(b=>v>=b).length];
 const fill=districts.length?['match',['get','id'],...districts.flatMap(d=>[d.id,colorOf(d.energy_gwh_km2)]),NO_VALUE] as unknown as ExpressionSpecification:null;
 return {cuts,palette,colorOf,fill};
}

/** Use probabilities from p1…pN, highest first. */
export function probabilities(p:BuildingProps,classes:BuildingClass[]){
 return classes.map(c=>({code:c.code,label:c.label,pct:num(p[`p${c.code}`])})).filter((x):x is {code:number;label:string;pct:number}=>x.pct!=null).sort((a,b)=>b.pct-a.pct);
}
export const classOf=(classes:BuildingClass[],code:unknown)=>classes.find(c=>c.code===Number(code));
export const HEIGHT_SOURCE:Record<number,string>={0:'Footprint approx_hgt',1:'Footprint max_hgt',2:'LiDAR'};
export const AREA_SOURCE:Record<number,string>={0:'Footprint × floors',1:'Recorded floor area'};

export const fmt=(n:number|null|undefined,d=0)=>n==null||!Number.isFinite(n)?'—':n.toLocaleString('en-US',{minimumFractionDigits:d,maximumFractionDigits:d});
/** Two to three significant figures for headline energy values. */
export const fmtEnergy=(n:number|null|undefined)=>n==null||!Number.isFinite(n)?'—':fmt(n,Math.abs(n)>=100?0:Math.abs(n)>=10?1:2);
/** A log2 ratio as a multiplier: −1 → 0.5×, 1 → 2×. */
export const ratioLabel=(log2:number)=>{const x=2**log2;return `${x>=10?Math.round(x):Math.round(x*20)/20}×`};
export const ratio=(e:number|undefined,ref:number|undefined)=>e&&ref&&e>0&&ref>0?Math.log2(e/ref):null;
/** Errors, proportions and ECE arrive as fractions (0.35 = 35%); an error can exceed 100%. */
export const percent=(n:number|null|undefined,d=0)=>n==null||!Number.isFinite(n)?'—':`${fmt(n*100,d)}%`;
const GEOMETRY:Record<string,string>={n:'Footprints matched',n_use:'With a use label',matches:'One-to-one matches',iou_threshold:'IoU threshold',mean_iou:'Mean IoU',median_iou:'Median IoU',height_mae_m:'Height MAE',height_median_absolute_difference_m:'Height, median difference',height_median_ape:'Height median error',area_median_ape:'Floor area median error',footprint_median_ape:'Footprint area median error',floors_agreement:'Floors agreement',use_agreement:'Use agreement'};
export const geometryLabel=(k:string)=>GEOMETRY[k]??k.replace(/_m$/,'').replace(/_ape$/,'_error').replaceAll('_',' ').replace(/^./,c=>c.toUpperCase());
export const geometryValue=(k:string,v:number|string|null)=>typeof v!=='number'?String(v??'—'):/ape|agreement|share|fraction|rate/.test(k)?percent(v):k.endsWith('_m')?`${fmt(v,1)} m`:fmt(v,Number.isInteger(v)?0:2);
const YEARS:Record<string,string>={imagery:'NAIP imagery',labels:'Use labels',disclosure:'Disclosure',height:'Height',ornl:'ORNL'};
/** metadata.years as label/value rows, in export order. */
export const yearRows=(years:unknown)=>years&&typeof years==='object'?Object.entries(years as Record<string,unknown>).filter(([,v])=>v!=null&&v!=='').map(([k,v])=>[YEARS[k]??geometryLabel(k),String(v).replace(/^./,c=>c.toUpperCase())] as [string,string]):[];
const USE_MODEL:[string,string][]=[['architecture','Model'],['pretrained','Pretrained'],['trained','Trained locally'],['input','Input']];
/** summary.metadata.building_use_model: model source, pretrained weights, what was trained on Philadelphia, and the U-Net baseline on the same test buildings. */
export function useModel(meta:Record<string,unknown>|undefined){
 const m=meta?.building_use_model;
 if(!m||typeof m!=='object')return null;
 const o=m as Record<string,unknown>,rows=USE_MODEL.filter(([k])=>typeof o[k]==='string'&&o[k]!=='').map(([k,label])=>[label,String(o[k])] as [string,string]);
 const f1=(o.baseline_test as {macro_f1?:unknown}|null|undefined)?.macro_f1,baseline=typeof f1==='number'&&Number.isFinite(f1)?f1:null;
 return rows.length||baseline!=null?{rows,baseline}:null;
}
/** Expected floors are probability-weighted, so they may be fractional. */
export const fmtFloors=(n:number)=>fmt(n,Number.isInteger(n)?0:1);
/** Reference uses: the classes with a reference EUI, over which q is renormalised. */
export const referenceUses=(classes:BuildingClass[])=>classes.filter(c=>c.eui_ref!=null);
/** What the panel says when a building has no energy estimate: the reason if it is the use, otherwise the inputs it does have. */
export function unavailable(p:BuildingProps,classes:BuildingClass[]){
 const c=classOf(classes,p.u);
 if(c&&c.eui_ref==null)return `${c.label} has no reference EUI`;
 return [p.h!=null?`Height ${fmt(p.h,1)} m`:null,typeof p.roof_share_2018==='number'?`2018 roof pixels ${percent(p.roof_share_2018)}`:null].filter(Boolean).join(' · ');
}

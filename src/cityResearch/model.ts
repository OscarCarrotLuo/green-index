// Five-city research exports (outputs/multicity_2026-11-29/FRONTEND_CONTRACT.md).
// Pure parsing and gating only, so it runs under the node test runner. A component publishes
// citywide numbers only when research.json marks it complete; every other state shows progress.
import {parseNaipRegistration,type NaipRegistration} from './naipSource.ts';
import type {ExpressionSpecification} from 'maplibre-gl';
import type {Feature,FeatureCollection,Geometry} from 'geojson';
import {parseCitySummary,type CitySummary,type Detections,type DetectionPoints} from '../philadelphia/solarCityModel.ts';

export {RESEARCH_CITIES,isResearchCity} from './cities.ts';

export type Bounds4=[number,number,number,number];
/** `paused`: stopped by instruction, nothing pending. `review`: a scan finished but no measured value is published (candidates under review). */
export type Status='running'|'complete'|'source_check'|'paused'|'review'|'unavailable'|'preliminary'|'error';
export type ComponentKey='vegetation'|'solar';
export type Component={status:Status;base:string;completed_blocks?:number;total_blocks?:number;message?:string};
export type Research={schema_version:1;id:string;name:string;scope:string;bounds:Bounds4;view_bounds?:Bounds4;components:Record<ComponentKey,Component>};
export type Link={label:string;url:string};

const num=(v:unknown):v is number=>typeof v==='number'&&Number.isFinite(v);
const str=(v:unknown):v is string=>typeof v==='string';
const obj=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const STATUSES:Status[]=['running','complete','source_check','paused','review','unavailable','preliminary','error'];
export const isBounds=(b:unknown):b is Bounds4=>Array.isArray(b)&&b.length===4&&b.every(num)&&b[0]<b[2]&&b[1]<b[3];
/** An application-root relative folder: no scheme, no parent steps, no leading slash. */
const safeBase=(b:unknown):b is string=>str(b)&&b.length>0&&!/^[a-z]+:|^\/|(^|\/)\.\.(\/|$)/i.test(b);

function parseComponent(raw:unknown,key:ComponentKey):Component{
 // A component the export does not mention yet is still being prepared, never complete.
 if(raw==null)return {status:'source_check',base:''};
 if(!obj(raw))throw Error(`research.json: components.${key} must be an object`);
 const status=STATUSES.includes(raw.status as Status)?raw.status as Status:'error';
 if(status==='complete'&&!safeBase(raw.base))throw Error(`research.json: components.${key}.base must be an application-relative folder`);
 const c:Component={status,base:safeBase(raw.base)?raw.base.replace(/\/+$/,''):''};
 if(num(raw.completed_blocks)&&raw.completed_blocks>=0)c.completed_blocks=raw.completed_blocks;
 if(num(raw.total_blocks)&&raw.total_blocks>0)c.total_blocks=raw.total_blocks;
 if(str(raw.message)&&raw.message.trim())c.message=raw.message.trim();
 else if(status==='error'&&!STATUSES.includes(raw.status as Status))c.message=`Unrecognised status “${String(raw.status)}”`;
 return c;
}
/** research.json for one city; throws when it is malformed or belongs to another city. */
export function parseResearch(raw:unknown,cityId:string):Research{
 if(!obj(raw))throw Error('research.json: not an object');
 if(raw.schema_version!==1)throw Error('research.json: schema_version must be 1');
 if(raw.id!==cityId)throw Error(`research.json: id “${String(raw.id)}” does not match ${cityId}`);
 if(!str(raw.name)||!str(raw.scope))throw Error('research.json: name and scope must be strings');
 if(!isBounds(raw.bounds))throw Error('research.json: bounds must be [west, south, east, north]');
 const c=obj(raw.components)?raw.components:{};
 const r:Research={schema_version:1,id:raw.id,name:raw.name,scope:raw.scope,bounds:raw.bounds,components:{vegetation:parseComponent(c.vegetation,'vegetation'),solar:parseComponent(c.solar,'solar')}};
 if(isBounds(raw.view_bounds))r.view_bounds=raw.view_bounds;
 return r;
}
/** Bounds the map frames: an optional view extent (for limits with remote islands), else the city bounds. */
export const frameBounds=(r:Research):[[number,number],[number,number]]=>{const b=r.view_bounds??r.bounds;return [[b[0],b[1]],[b[2],b[3]]]};

/** The published export a component points to: only a complete component has one, and a different city or folder is a different export.
 *  Loaded data is shown only while its key is still current, so a component that leaves `complete`, or moves folder, never shows the previous export. */
export const exportKey=(cityId:string,c:Component)=>c.status==='complete'&&c.base?`${cityId}|${c.base}`:null;
export const currentExport=<T extends {key:string}>(loaded:T|null,key:string|null):T|null=>key&&loaded&&loaded.key===key?loaded:null;
/** What a component may show. Progress carries block counts only, never partial totals. */
export type ComponentView={kind:'complete'}|{kind:'progress';status:'running'|'source_check';label:string;fraction:number|null;blocks:string|null;message?:string}|{kind:'paused';message:string}|{kind:'review';message:string}|{kind:'unavailable';message:string}|{kind:'error';message:string};
export function componentView(c:Component):ComponentView{
 if(c.status==='complete')return {kind:'complete'};
 if(c.status==='error')return {kind:'error',message:c.message??'This component could not be completed.'};
 // A pause or a finished candidate scan is a resting state: its own message, no progress and no promise of results.
 if(c.status==='paused')return {kind:'paused',message:c.message??'Paused. No results are published for this layer.'};
 if(c.status==='review')return {kind:'review',message:c.message??'Scan complete; results are under review and no measured value is published.'};
 // A preliminary product has its own map and panel; where a progress view is asked for, it reads as a review state with its label.
 if(c.status==='preliminary')return {kind:'review',message:c.message??'Preliminary map; no citywide coverage is published.'};
 // Not part of this study for the city (new study areas have vegetation only): never inferred from another layer.
 if(c.status==='unavailable')return {kind:'unavailable',message:c.message??'This layer is not part of the study for this city.'};
 const total=c.total_blocks,done=c.completed_blocks;
 const known=c.status==='running'&&total!=null&&done!=null;
 const fraction=known?Math.min(1,Math.max(0,done!/total!)):null;
 // Before mapping, the export's own message (queued, paused, under review) is the state itself, so it heads the block and is not repeated.
 if(c.status!=='running')return {kind:'progress',status:c.status,label:c.message??'Checking sources',fraction:null,blocks:null};
 // Every block mapped but not yet published (tiles, tract tables): finishing, not mapping.
 const label=known&&done!>=total!?'Preparing results':'Mapping the city';
 return {kind:'progress',status:c.status,label,fraction,
  blocks:known?`${Math.min(done!,total!).toLocaleString('en-US')} of ${total!.toLocaleString('en-US')} blocks`:null,...(c.message?{message:c.message}:{})};
}

/** The local browsing unit an export declares in summary.division: council or supervisorial districts, wards, planning districts.
 *  `label` is the plural local name shown to readers. `features` is the area file (or, as a number, the feature count, with the default file);
 *  `csv` the table download. An export without a division has no area browsing: tracts are never shown as the unit. */
export type Division={kind:string;label:string;features:string;csv:string|null;count:number|null;vintage:string|null;assigned_pct:number|null;sources:Link[]};
export function parseDivision(raw:unknown,totals:unknown,defaultFeatures:string):Division|null{
 if(!obj(raw)||!str(raw.kind)||!str(raw.label)||!raw.label.trim())return null;
 const t=obj(totals)?totals:{};
 const path=(v:unknown):v is string=>str(v)&&v.length>0&&!/^[a-z]+:|^\/|(^|\/)\.\.(\/|$)/i.test(v);
 const count=num(raw.features)?raw.features:num(raw.count)?raw.count:num(t.districts)?t.districts:null;
 const assigned=num(t.district_assignment_pct)&&t.district_assignment_pct>=0&&t.district_assignment_pct<=100?t.district_assignment_pct:null;
 return {kind:raw.kind,label:raw.label.trim(),features:path(raw.features)?raw.features:defaultFeatures,csv:path(raw.csv)?raw.csv:null,count:count!=null?Math.round(count):null,
  vintage:str(raw.boundary_vintage)&&raw.boundary_vintage.trim()?raw.boundary_vintage.trim():null,assigned_pct:assigned,sources:links(raw.sources)};
}

// Vegetation: transferred U-Net predictions only. No local Official, Difference or held-out accuracy.
export type Metric='vegetation'|'tree'|'low_vegetation';
export const METRICS:Record<Metric,string>={vegetation:'All vegetation',tree:'Tree canopy',low_vegetation:'Grass / shrub'};
export type VegTotals={tracts?:number;districts?:number;land_m2:number;observed_land_m2:number;tree_m2:number;low_vegetation_m2:number;vegetation_m2:number;tree_pct:number;low_vegetation_pct:number;vegetation_pct:number;source_coverage_pct:number};
export type VegExample={id:string;rgb:string;prediction:string;center:[number,number]};
export type VegClass={label:string;color:string};
/** A published local test. `raster`: agreement with a local classified raster on held-out sites (NYC, LA, Chicago).
 *  `points`: an image-interpreted point check (SF, DFW), with its annotation provenance; never presented as raster accuracy or user-reviewed truth. */
export type VegEvaluation={kind:'raster'|'points';mean_iou:number|null;land_mean_iou:number|null;vegetation_iou:number|null;class_iou:[string,number][];
 test_sites:number|null;test_patches:number|null;test_points:number|null;annotation_source:string|null;annotation_status:string|null;scope:string|null};
export type VegSummary={schema_version:1;city:string;name:string;period:string;scope:string;
 model:{name:string;architecture?:string;checkpoint_sha256?:string;training?:string};
 totals:VegTotals;tiles:{url:string;minzoom:number;maxzoom:number;bounds:Bounds4};denominator:string;sources:Link[];examples:VegExample[];classes:VegClass[];imagery_dates:string[];evaluation:VegEvaluation|null;division:Division|null;aggregation:string|null;imagery:VegImagery|null};
/** The historical imagery native inference read (summary.imagery), drawn beneath the classes and districts. */
/** Source-year NAIP: a frozen registration the page resolves at load (durable), or a legacy fixed tile URL. */
export type VegImagery={url:string|null;registration:NaipRegistration|null;tileSize:256|512;minzoom:number;maxzoom:number;label:string;attribution:string};
export type VegAreaProps={id:string;name:string;area_km2:number;observed_land_m2:number;model_tree_pct:number|null;model_low_vegetation_pct:number|null;model_vegetation_pct:number|null;source_coverage_pct:number|null;label:[number,number]};
export type VegAreas=FeatureCollection<Geometry,VegAreaProps>;

// Same sequential greens and pixel classes as Philadelphia's U-Net view.
export const VEG_SEQ=['#325033','#48764a','#5f9e61','#7fc581','#aee9af'];
export const VEG_CLASSES:VegClass[]=[{label:'Tree canopy',color:'#28734c'},{label:'Grass / shrub',color:'#afc76b'}];
const TOTAL_KEYS:(keyof VegTotals)[]=['land_m2','observed_land_m2','tree_m2','low_vegetation_m2','vegetation_m2','tree_pct','low_vegetation_pct','vegetation_pct','source_coverage_pct'];
const point=(p:unknown):p is [number,number]=>Array.isArray(p)&&p.length===2&&p.every(num);
function links(v:unknown):Link[]{return Array.isArray(v)?v.filter((x):x is Link=>obj(x)&&str(x.label)&&str(x.url)&&/^https:\/\//.test(x.url)):[]}
const relPath=(p:unknown):p is string=>str(p)&&p.length>0&&!/^[a-z]+:|^\/|(^|\/)\.\.(\/|$)/i.test(p);

export function parseVegSummary(raw:unknown,cityId:string):VegSummary{
 if(!obj(raw))throw Error('vegetation summary: not an object');
 if(raw.schema_version!==1)throw Error('vegetation summary: schema_version must be 1');
 if(raw.city!==cityId)throw Error(`vegetation summary: city “${String(raw.city)}” does not match ${cityId}`);
 const t=raw.totals;
 if(!obj(t)||!TOTAL_KEYS.every(k=>num(t[k])))throw Error('vegetation summary: totals must be numbers');
 const m=obj(raw.model)?raw.model:{};
 if(!str(m.name))throw Error('vegetation summary: model.name is required');
 const tiles=raw.tiles;
 if(!obj(tiles)||!relPath(tiles.url)||!String(tiles.url).includes('{z}')||!num(tiles.minzoom)||!num(tiles.maxzoom)||!isBounds(tiles.bounds))throw Error('vegetation summary: tiles need a relative url, zoom range and bounds');
 const examples=Array.isArray(raw.examples)?raw.examples.filter((x):x is VegExample=>obj(x)&&str(x.id)&&relPath(x.rgb)&&relPath(x.prediction)&&point(x.center)):[];
 const classes=Array.isArray(raw.classes)?raw.classes.filter((x):x is VegClass=>obj(x)&&str(x.label)&&str(x.color)&&/^#[0-9a-f]{6}$/i.test(x.color)):[];
 return {schema_version:1,city:cityId,name:str(raw.name)?raw.name:cityId,period:str(raw.period)?raw.period:'',scope:str(raw.scope)?raw.scope:'',
  model:{name:m.name,...(str(m.architecture)?{architecture:m.architecture}:{}),...(str(m.checkpoint_sha256)?{checkpoint_sha256:m.checkpoint_sha256}:{}),...(str(m.training)?{training:m.training}:{})},
  totals:t as unknown as VegTotals,tiles:{url:tiles.url as string,minzoom:tiles.minzoom as number,maxzoom:tiles.maxzoom as number,bounds:tiles.bounds as Bounds4},
  denominator:str(raw.denominator)?raw.denominator:'',sources:links(raw.sources),examples,classes:classes.length?classes:VEG_CLASSES,
  imagery_dates:Array.isArray(raw.imagery_dates)?raw.imagery_dates.filter((d):d is string=>str(d)&&!Number.isNaN(Date.parse(d))).sort():[],evaluation:parseEvaluation(raw.evaluation),division:parseDivision(raw.division,t,'districts.geojson'),aggregation:str(raw.aggregation)&&raw.aggregation.trim()?raw.aggregation.trim():null,
  imagery:parseVegImagery(raw.imagery,str(raw.period)?raw.period:'')};
}
/** summary.imagery when it is an https XYZ template with a sane zoom range; otherwise the map keeps its context imagery. Labelled “NAIP YEAR”. */
export function parseVegImagery(raw:unknown,period:string):VegImagery|null{
 if(!obj(raw))return null;
 // A frozen registration (exact item ids) is preferred over a fixed search URL, which expires.
 const registration=parseNaipRegistration(raw.registration);
 const fixed=str(raw.tile_url)?raw.tile_url.trim():'',zoom=(v:unknown,d:number)=>num(v)&&v>=0&&v<=24?v:d;
 const url=fixed.startsWith('https://')&&['{z}','{x}','{y}'].every(k=>fixed.includes(k))?fixed:null;
 if(!registration&&!url)return null;
 const minzoom=zoom(raw.minzoom,0),maxzoom=zoom(raw.maxzoom,18);if(minzoom>maxzoom)return null;
 const year=(str(raw.period)&&raw.period.trim()?raw.period.trim():period.trim()),label=year?`NAIP ${year}`:'NAIP';
 // The attribution row stays one short line: “NAIP YEAR”, linked to the dataset page (which credits USDA FSA) when the export names one.
 const esc=(t:string)=>t.replace(/[&<>"']/g,c=>`&#${c.charCodeAt(0)};`),page=str(raw.url)&&/^https:\/\/[^\s"<>]+$/.test(raw.url)?raw.url:null;
 return {url,registration,tileSize:raw.tile_size===512?512:256,minzoom,maxzoom,label,attribution:page?`<a href="${esc(page)}" target="_blank" rel="noopener">${esc(label)}</a>`:esc(label)};
}
const nullableNum=(v:unknown)=>num(v)?v:null;
const share=(v:unknown)=>num(v)&&v>=0&&v<=1?v:null;
const count=(v:unknown)=>num(v)&&v>=0?Math.round(v):null;
const text=(v:unknown)=>str(v)&&v.trim()?v.trim():null;
/** summary.evaluation, when it carries at least one IoU in [0, 1]; otherwise no local test is shown. */
export function parseEvaluation(raw:unknown):VegEvaluation|null{
 if(!obj(raw))return null;
 const mean_iou=share(raw.mean_iou),land_mean_iou=share(raw.land_mean_iou),vegetation_iou=share(raw.vegetation_iou);
 if(mean_iou==null&&land_mean_iou==null&&vegetation_iou==null)return null;
 const class_iou=obj(raw.class_iou)?Object.entries(raw.class_iou).filter((e):e is [string,number]=>share(e[1])!=null):[];
 const test_points=count(raw.test_points);
 return {kind:raw.reference_kind==='interpreted_points'||test_points!=null?'points':'raster',mean_iou,land_mean_iou,vegetation_iou,class_iou,
  test_sites:count(raw.test_sites),test_patches:count(raw.test_patches),test_points,annotation_source:text(raw.annotation_source),annotation_status:text(raw.annotation_status),scope:text(raw.scope)};
}
/** Tract polygons with model shares; features without an id or label point are dropped. */
export function parseVegAreas(raw:unknown):VegAreas{
 if(!obj(raw)||raw.type!=='FeatureCollection'||!Array.isArray(raw.features))throw Error('tracts.geojson: not a FeatureCollection');
 const features=(raw.features as Feature[]).filter(f=>f&&f.geometry&&obj(f.properties)&&f.properties.id!=null&&point(f.properties.label)).map(f=>{const p=f.properties as Record<string,unknown>;
  return {...f,properties:{id:String(p.id),name:str(p.name)?p.name:String(p.id),area_km2:num(p.area_km2)?p.area_km2:0,observed_land_m2:num(p.observed_land_m2)?p.observed_land_m2:0,
   model_tree_pct:nullableNum(p.model_tree_pct),model_low_vegetation_pct:nullableNum(p.model_low_vegetation_pct),model_vegetation_pct:nullableNum(p.model_vegetation_pct),source_coverage_pct:nullableNum(p.source_coverage_pct),label:p.label as [number,number]}}});
 if(!features.length)throw Error('tracts.geojson: no usable tracts');
 return {type:'FeatureCollection',features};
}
export const areaField=(m:Metric)=>`model_${m}_pct` as const;
export const areaValue=(p:VegAreaProps,m:Metric)=>p[areaField(m)];
export const cityValue=(t:VegTotals,m:Metric)=>t[`${m}_pct`];

/** Up to four quantile cuts over the tracts' shares, whole percents, strictly increasing. */
export function vegBreaks(values:(number|null)[]){
 const sorted=values.filter(num).sort((a,b)=>a-b),out:number[]=[];
 if(!sorted.length)return out;
 for(const q of [.2,.4,.6,.8]){const v=Math.round(sorted[Math.round(q*(sorted.length-1))]);if(!out.length||v>out[out.length-1])out.push(v)}
 return out;
}
export function vegScale(tracts:VegAreas,m:Metric){
 const cuts=vegBreaks(tracts.features.map(f=>areaValue(f.properties,m)));
 const palette=cuts.map((_,i)=>VEG_SEQ[Math.round(i*4/Math.max(cuts.length,1))]).concat(VEG_SEQ[4]);
 const field=areaField(m);
 const step=['step',['get',field],palette[0],...cuts.flatMap((c,i)=>[c,palette[i+1]])];
 // A tract without observed land has no share and draws nothing.
 const fill=['case',['!=',['typeof',['get',field]],'number'],'rgba(0,0,0,0)',step] as unknown as ExpressionSpecification;
 const colorOf=(v:number|null)=>v==null?'transparent':palette[cuts.filter(c=>v>=c).length];
 return {cuts,palette,fill,colorOf};
}
export const pct=(v:number|null|undefined,d=1)=>v==null||!Number.isFinite(v)?'—':v.toLocaleString('en-US',{minimumFractionDigits:d,maximumFractionDigits:d});
export const km2=(m2:number|null|undefined)=>m2==null||!Number.isFinite(m2)?'—':`${(m2/1e6).toLocaleString('en-US',{minimumFractionDigits:1,maximumFractionDigits:1})} km²`;
/** First and last imagery dates as one range, e.g. “Jul 23 – Aug 4, 2018”. */
export function dateRange(dates:string[]){
 if(!dates.length)return null;
 const f=(d:string,year:boolean)=>new Date(d).toLocaleDateString('en-US',{month:'short',day:'numeric',...(year?{year:'numeric'}:{}),timeZone:'UTC'});
 const a=dates[0],b=dates[dates.length-1];
 return a.slice(0,10)===b.slice(0,10)?f(a,true):`${f(a,a.slice(0,4)!==b.slice(0,4))} – ${f(b,true)}`;
}
export const shortHash=(sha:string|undefined)=>sha&&/^[0-9a-f]{12}/.test(sha)?sha.slice(0,12):null;
export const joinPath=(base:string,path:string)=>`${base.replace(/\/+$/,'')}/${path.replace(/^\/+/,'')}`;

// Solar: the citywide solar export's field names (Philadelphia's parser), with this city's own imagery and identity.
/** A published solar test against image-interpreted PV polygons on held-out sites: diagnostic, never a citywide accuracy or user-confirmed truth. */
export type SolarEvaluation={iou:number;precision:number|null;recall:number|null;bias:number|null;test_sites:number|null;test_patches:number|null;reference:string|null;scope:string|null};
/** summary.display_geometry: map outlines simplified for the web only; areas stay native pixel counts, and the full outlines are a separate file. */
export type DisplayGeometry={simplification_m:number|null;native_file:string|null;area_values:string|null};
/** summary.review of a reviewed-correction export: its version and any reviewed PV outside the mapped roofs, kept out of the roof coverage. */
export type SolarReview={version:string|null;supplemental:string|null;supplemental_m2:number|null};
export type TargetSolarSummary=CitySummary&{division:Division|null;aggregation:string|null;evaluation:SolarEvaluation|null;display_geometry:DisplayGeometry|null;
 /** The frozen model's own test, shown as baseline evidence when the corrected map itself has not been evaluated. */
 baseline:SolarEvaluation|null;evaluation_note:string|null;review:SolarReview|null;
 /** Share of mapped footprint area the source imagery covers; the rest is unknown, never zero. Null when the export does not declare one. */
 source_coverage:SourceCoverage|null;
 /** Positive pixels outside mapped footprints: candidates only, outside the roof numerator and denominator. */
 outside_candidates_m2:number|null;
 /** False when the export publishes no PV outline file, only per-footprint markers: no outlines are requested or linked. */
 pv_outlines:boolean;
 /** Exact native-cell PV geometry in block shards (roof PV, off-footprint candidates, unknown coverage), loaded by viewport. Null when not published. */
 pv_geometry:PvGeometry|null;
 /** Member cities of a multi-city page (DFW: Dallas, Fort Worth), as exported; the unassigned accounting row is left out. */
 municipalities:Municipality[]};
export type PvGeometry={index:string;candidates:boolean;unknown:boolean};
/** summary.pv_geometry: a local block index beside the summary. Candidate and unknown layers are drawn only when the export declares them. */
export function parsePvGeometry(raw:unknown):PvGeometry|null{
 if(!obj(raw)||!relPath(raw.index)||!/\.json$/.test(raw.index))return null;
 // Roof PV must be declared; candidate and unknown layers count only when they hold polygons (an empty layer adds no legend entry or requests).
 const layers=obj(raw.layers)?raw.layers:{},n=(k:string)=>obj(layers[k])?count((layers[k] as Record<string,unknown>).polygons):null;
 return n('roof_pv')!=null?{index:raw.index,candidates:(n('outside_candidates')??0)>0,unknown:(n('unknown_coverage')??0)>0}:null;
}
export type SourceCoverage={observed_fraction:number;expected_m2:number|null;unobserved_m2:number|null};
export type Municipality={id:string;name:string;coverage:number|null;roof_observed_fraction:number|null};
export function parseSourceCoverage(raw:unknown):SourceCoverage|null{
 if(!obj(raw))return null;
 const f=share(raw.observed_fraction);if(f==null)return null;
 return {observed_fraction:f,expected_m2:num(raw.expected_m2)&&raw.expected_m2>=0?raw.expected_m2:null,unobserved_m2:num(raw.unobserved_m2)&&raw.unobserved_m2>=0?raw.unobserved_m2:null};
}
function parseMunicipalities(raw:unknown):Municipality[]{
 return Array.isArray(raw)?raw.filter((m):m is Record<string,unknown>=>obj(m)&&str(m.id)&&str(m.name)&&m.id!=='unassigned')
  .map(m=>({id:m.id as string,name:m.name as string,coverage:share(m.coverage),roof_observed_fraction:share(m.roof_observed_fraction)})):[];
}
/** An observed share of mapped footprint area, rounded down so a partly observed area never reads 100%. */
export const observedShare=(f:number)=>`${(Math.floor(f*1000+1e-9)/10).toLocaleString('en-US',{minimumFractionDigits:1,maximumFractionDigits:1})}%`;
/** Only a partly observed area carries the note: full coverage, or an export that declares none, shows nothing. */
export const partlyObserved=(f:unknown):f is number=>num(f)&&f>=0&&f<1;
/** A reviewed export's supplemental layer must be a local GeoJSON beside the summary and must stay outside the roof numerator. */
export function parseSolarReview(raw:unknown):SolarReview|null{
 if(!obj(raw))return null;
 const geo=typeof raw.supplemental_geometry==='string'&&relPath(raw.supplemental_geometry)&&/\.geojson$/.test(raw.supplemental_geometry)&&raw.supplemental_in_numerator!==true?raw.supplemental_geometry:null;
 return {version:text(raw.version),supplemental:geo,supplemental_m2:geo&&num(raw.supplemental_m2)&&raw.supplemental_m2>=0?raw.supplemental_m2:null};
}
export function parseDisplayGeometry(raw:unknown):DisplayGeometry|null{
 if(!obj(raw))return null;
 const native_file=relPath(raw.native_file)?raw.native_file:null,simplification_m=num(raw.simplification_m)&&raw.simplification_m>=0?raw.simplification_m:null;
 return native_file||simplification_m!=null?{simplification_m,native_file,area_values:text(raw.area_values)}:null;
}
/** summary.evaluation of a solar export, when it carries a PV IoU in [0, 1]; otherwise no test is shown. */
export function parseSolarEvaluation(raw:unknown):SolarEvaluation|null{
 if(!obj(raw))return null;
 const iou=share(raw.iou);if(iou==null)return null;
 return {iou,precision:share(raw.precision),recall:share(raw.recall),bias:num(raw.pv_area_bias_fraction)&&Math.abs(raw.pv_area_bias_fraction)<=10?raw.pv_area_bias_fraction:null,
  test_sites:count(raw.test_sites),test_patches:count(raw.test_patches),reference:text(raw.reference),scope:text(raw.scope)};
}
/** Parse a target city's citywide solar summary: it must name this city (when it names one) and bring its own imagery template. */
export function parseSolarSummary(raw:unknown,cityId:string):TargetSolarSummary{
 // A district export counts districts and separates administrative from land area; the citywide parser expects `areas` and `mapped_km2`.
 const r=obj(raw)?raw:{},t=obj(r.totals)?r.totals:null;
 const totals=t?{...t,areas:num(t.areas)?t.areas:num(t.districts)?t.districts:0,mapped_km2:num(t.mapped_km2)?t.mapped_km2:num(t.land_km2)?t.land_km2:num(t.admin_km2)?t.admin_km2:0}:t;
 const evaluation=parseSolarEvaluation(r.evaluation),ev=obj(r.evaluation)?r.evaluation:null;
 // A corrected map with no test of its own: the frozen model's test stays visible, labelled as baseline; no corrected accuracy is implied.
 const unevaluated=!evaluation&&ev?.status==='not_evaluated';
 const s={...parseCitySummary({...r,totals}),division:parseDivision(r.division,t,'areas.geojson'),aggregation:text(r.aggregation),evaluation,display_geometry:parseDisplayGeometry(r.display_geometry),
  baseline:unevaluated?parseSolarEvaluation(r.baseline_model_evaluation):null,evaluation_note:unevaluated?text(ev?.scope):null,review:parseSolarReview(r.review),
  source_coverage:parseSourceCoverage(r.source_coverage),
  outside_candidates_m2:obj(r.outside_candidates)&&num(r.outside_candidates.m2)&&r.outside_candidates.m2>=0?r.outside_candidates.m2:null,
  pv_outlines:r.pv_outlines!==false,pv_geometry:parsePvGeometry(r.pv_geometry),municipalities:parseMunicipalities(r.municipalities)};
 const city=(raw as Record<string,unknown>).city;
 if(city!=null&&city!==cityId)throw Error(`solar summary: city “${String(city)}” does not match ${cityId}`);
 // The template must be valid somewhere: https anywhere, or this city's exact loopback service. On a hosted page the loopback service is
 // simply not drawn (targetImagery is null there) and the accepted areas, outlines and grid stay on the current context imagery.
 if(!targetImagery(s,true))throw Error('solar summary: an https imagery template for this city (or its local-preview tile service) is required');
 return s;
}
/** The only non-https imagery a page may use: the backend's loopback tile service, per city, exact template. */
export const LOCAL_PREVIEW_IMAGERY:Readonly<Record<string,string>>={'dallas-fort-worth':'http://127.0.0.1:8767/tiles/dfw/2015/{z}/{x}/{y}.png'};
/** True only when this page is itself served from this machine, so a loopback tile service is reachable and private to it. */
export const isLocalPreview=(host=(globalThis as {location?:{hostname?:string}}).location?.hostname??'')=>['127.0.0.1','localhost','[::1]','::1'].includes(host);
/** The export's own imagery: an https XYZ or Web Mercator export template. Never another city's default.
 *  In a local preview, and only there, the city's exact loopback template from LOCAL_PREVIEW_IMAGERY is also accepted. */
export function targetImagery(s:CitySummary,localPreview=isLocalPreview()){
 const t=s.imagery.tile_url??s.tiles.rgb.url;
 if(!t)return null;
 if(t.startsWith('http://')){const city=(s as {city?:unknown}).city;return localPreview&&typeof city==='string'&&Object.hasOwn(LOCAL_PREVIEW_IMAGERY,city)&&LOCAL_PREVIEW_IMAGERY[city]===t?t:null}
 return t.startsWith('https://')&&(t.includes('{bbox-epsg-3857}')||(t.includes('{z}')&&t.includes('{x}')&&t.includes('{y}')))?t:null;
}
/** Zoom range of that imagery: summary.imagery.minzoom/maxzoom when the export states a sane pair, else the tile pyramid's own range from z15. */
export function imageryZoom(s:CitySummary):{minzoom:number;maxzoom:number}{
 const im=s.imagery as Record<string,unknown>,ok=(v:unknown):v is number=>typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=24;
 if(ok(im.minzoom)&&ok(im.maxzoom)&&im.minzoom<=im.maxzoom)return {minzoom:im.minzoom,maxzoom:im.maxzoom};
 return {minzoom:Math.max(15,s.tiles.rgb.minzoom),maxzoom:Math.max(15,s.tiles.rgb.maxzoom)};
}
/** The solar denominator the export declares, and how its counts read. An explicit roof_mask.kind decides (reference_roof: a reference roof class, even when clipped
 *  to footprints; building_footprint: footprints); without one, the label, rule or definition naming footprints does. A footprint inventory also maps roofed
 *  parking and canopies, so its counts are mapped footprints, not occupied buildings. Philadelphia's own panel keeps its roof class. */
export function solarDenominator(s:CitySummary){
 const kind=s.roof_mask.kind;
 const footprint=kind==='reference_roof'?false:kind==='building_footprint'?true:/footprint/i.test([s.roof_mask.label,s.roof_mask.rule,s.definition].filter(Boolean).join(' '));
 return footprint?{area:'observed building-footprint area',buildings:'mapped footprints',none:'No observed footprint',one:'observed building footprint',pvOne:'footprint',pvMany:'footprints'}
  :{area:'observed roof area',buildings:'buildings with observed roof',none:'No observed roof',one:'observed roof',pvOne:'building',pvMany:'buildings'};
}
/** Imagery tile size: 512 for services that return 512 px tiles (tilejson scale 2), else the 256 px default. */
export const imageryTileSize=(s:CitySummary):256|512=>(s.imagery as Record<string,unknown>).tile_size===512?512:256;
/** City-scale PV markers: the export's points when published, else each outline's centre. */
export function pointsFromDetections(d:Detections):DetectionPoints{
 return {type:'FeatureCollection',features:d.features.filter(f=>point(f.properties.center)).map(f=>({type:'Feature',properties:f.properties,geometry:{type:'Point',coordinates:f.properties.center as [number,number]}}))};
}

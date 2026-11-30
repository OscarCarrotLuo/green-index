import {useState,type KeyboardEvent,type ReactNode} from 'react';
import {ArrowUpRight,Download,MapPin,X} from 'lucide-react';
import {Segmented} from '../philadelphia/Vegetation';
import {Scale} from '../philadelphia/MapScale';
import {fmt,m2,PV_COLOR} from '../philadelphia/solarModel';
import {pvShare,shortSha,ZERO} from '../philadelphia/solarCityModel';
import {componentView,METRICS,cityValue,areaValue,pct,km2,shortHash,joinPath,dateRange,solarDenominator,observedShare,partlyObserved,type Component,type Metric,type VegAreaProps,type VegExample,type VegEvaluation,type Division,type SolarEvaluation} from './model';
import type {VegetationExport,SolarExport} from './data';
import {CANDIDATE_COLOR} from './pvShards';

const PAGE=12;
const VEG_TITLE='Vegetation & tree canopy',VEG_MEASURE='Share of observed non-water land';
// A complete export's own roof_mask decides the solar denominator (footprints or a reference roof class); before then the head names none.
const SOLAR_TITLE='Rooftop solar',SOLAR_MEASURE='Model-predicted rooftop PV coverage',SOLAR_VALUE='model-predicted PV coverage';
/** An area with mapped footprints but no source imagery is unknown, not footprint-free: it says so instead of the export's “no observed footprint”. */
const noValue=(none:string,observed:number|null|undefined,period:string)=>observed===0?`No ${period?`${period} `:''}imagery`:none;

/** Tabs with arrow-key movement, as on Philadelphia's panels. */
function Tabs<T extends string>({id,label,tabs,value,onChange}:{id:string;label:string;tabs:Record<T,string>;value:T;onChange:(t:T)=>void}){
 const order=Object.keys(tabs) as T[];
 const key=(e:KeyboardEvent<HTMLButtonElement>,t:T)=>{if(e.key!=='ArrowRight'&&e.key!=='ArrowLeft')return;e.preventDefault();const next=order[(order.indexOf(t)+(e.key==='ArrowRight'?1:order.length-1))%order.length];onChange(next);(e.currentTarget.parentElement?.querySelector(`#${id}-${next}`) as HTMLElement)?.focus()};
 return <div className="veg-tabs" role="tablist" aria-label={label}>{order.map(t=><button key={t} role="tab" id={`${id}-${t}`} aria-selected={value===t} aria-controls={`${id}-panel`} tabIndex={value===t?0:-1} onClick={()=>onChange(t)} onKeyDown={e=>key(e,t)}>{tabs[t]}</button>)}</div>;
}

/** Running, source-check and error states: block counts only, never partial or borrowed totals. */
export function ProgressPanel({kind,c}:{kind:'vegetation'|'solar';c:Component}){
 const v=componentView(c);
 const head=<header className="veg-head"><h2>{kind==='vegetation'?VEG_TITLE:SOLAR_TITLE}</h2><p>{kind==='vegetation'?VEG_MEASURE:SOLAR_MEASURE}</p></header>;
 if(v.kind==='complete')return head;
 if(v.kind==='error')return <>{head}<section className="cr-progress cr-error" role="alert"><b>Not available yet</b><p>{v.message}</p></section></>;
 // Paused or in review: a still statement, with no bar, no live region and no promise that values are coming.
 if(v.kind==='paused'||v.kind==='review'||v.kind==='unavailable')return <>{head}<section className="cr-progress cr-rest"><div className="cr-progress-top"><b>{v.kind==='paused'?'Paused':v.kind==='review'?'In review':'Not available'}</b></div><p>{v.message}</p></section></>;
 return <>{head}<section className="cr-progress" role="status" aria-live="polite">
  <div className="cr-progress-top"><b>{v.label}</b>{v.blocks&&<span>{v.blocks}</span>}</div>
  {v.fraction!=null&&<div className="cr-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(v.fraction*100)} aria-label={v.label}><i style={{width:`${v.fraction*100}%`}}/></div>}
  {v.message&&<p>{v.message}</p>}
  <p className="veg-note">Citywide values appear when this export is complete.</p>
 </section></>;
}
/** Closing the details shrinks the panel, which would otherwise stay scrolled with its heading cut off: return to the top,
 *  keeping the disclosure itself in view if the panel still overflows. */
function settleClosed(e:{currentTarget:HTMLDetailsElement}){
 const d=e.currentTarget,panel=d.closest('.phl-results');if(d.open||!panel)return;
 panel.scrollTop=0;d.querySelector('summary')?.scrollIntoView({block:'nearest'});
}
export function LoadState({error,onRetry,label}:{error:string;onRetry:()=>void;label:string}){
 return <div className="phl-empty" role="status">{error||label}{error&&<button className="veg-action" onClick={onRetry}>Try again</button>}</div>;
}

// Vegetation: U-Net predictions. A local test, when published, comes from summary.evaluation; there are no full-city Official or Difference views.
/** `naipShown`: the source-year NAIP is actually drawn; otherwise the legend names no imagery year (context imagery is credited on the map). */
export function VegetationLegend({v,naipShown=false}:{v:VegetationExport;naipShown?:boolean}){
 if(!v.summary)return null;
 if(v.pixels)return <div className="phl-legend"><p>U-Net classes · 1 m{naipShown&&v.summary.imagery?` · ${v.summary.imagery.label}`:''}</p><div className="phl-legend-classes">{v.summary.classes.map(c=><span key={c.label}><i style={{background:c.color}}/>{c.label}</span>)}</div></div>;
 if(!v.scale)return null;
 return <div className="phl-legend"><p>{METRICS[v.metric]} · % of land</p>{v.scale.cuts.length>0&&<Scale palette={v.scale.palette} cuts={v.scale.cuts} labels={c=>String(c)}/>}</div>;
}
export function AreaTooltip({v,properties}:{v:VegetationExport;properties:Record<string,unknown>}){
 const p=v.areas?.features.find(f=>f.properties.id===String(properties.id))?.properties;if(!p)return null;
 const value=areaValue(p,v.metric);
 return <><b>{p.name}</b><span>{km2(p.observed_land_m2)} observed land</span>{value==null?<strong className="research-na">No observed land</strong>:<><strong>{pct(value)}<small>%</small></strong><em>{METRICS[v.metric]} · U-Net prediction</em></>}</>;
}
/** Districts (or wards) as the export names them; an export without a declared division shows citywide values and 1 m pixels only. */
export function VegetationPanel({v,legend,onArea,onExample,onData}:{v:VegetationExport;legend:ReactNode;onArea:(id:string)=>void;onExample:(x:VegExample)=>void;onData:()=>void}){
 if(!v.summary)return <><ProgressPanel kind="vegetation" c={{status:'complete',base:v.base}}/><LoadState error={v.error} onRetry={()=>v.setRetry(n=>n+1)} label="Loading vegetation results…"/></>;
 const s=v.summary,t=s.totals,div=v.areas?v.division:null,p=v.tract,metric:Metric=div&&v.pixels?'vegetation':v.metric,value=p?areaValue(p,metric):cityValue(t,metric);
 const count=div?div.count??v.areas!.features.length:null;
 const tabs:Record<string,string>=div?{areas:div.label,model:'Model',examples:'Examples'}:{model:'Model',examples:'Examples'};
 const tab=div||v.tab!=='areas'?v.tab:'model';
 return <>
  <header className="veg-head"><h2>{VEG_TITLE}</h2><p>{VEG_MEASURE}{s.period&&` · ${s.period}`}</p></header>
  {(!v.pixels||!div)&&<Segmented label="Measure" value={v.metric} options={METRICS} onChange={v.setMetric}/>}
  {div&&<Segmented label="Map" value={v.pixels?'pixels':'areas'} options={{areas:div.label,pixels:'1 m pixels'}} onChange={mode=>{if(mode==='pixels')v.setMetric('vegetation');v.setPixels(mode==='pixels')}}/>}
  {legend}
  <section className="veg-figure" aria-live="polite">
   <div className="veg-figure-top"><div><b>{p?p.name:'Citywide'}</b><span>{p?`${km2(p.observed_land_m2)} observed land`:[div&&count!=null?`${fmt(count)} ${div.label.toLowerCase()}`:null,`${km2(t.observed_land_m2)} observed land`].filter(Boolean).join(' · ')}</span></div>{p&&<button aria-label="Back to citywide" onClick={()=>onArea('')}><X size={16}/></button>}</div>
   {value==null?<strong className="research-na">No observed land</strong>:<strong>{pct(value)}<small>%</small></strong>}
  </section>
  {/* The collapsed card keeps the value, its land denominator and year; the model/test line opens with the details. */}
  <details className="city-analysis" onToggle={settleClosed}><summary>{div?`${div.label}, model & examples`:'Model & examples'}</summary>
   <div className="cr-extra"><p className="veg-note">{METRICS[metric]} · {s.model.name} prediction · {testNote(s.evaluation)}</p></div>
   <Tabs id="crveg" label="Vegetation results" tabs={tabs} value={tab} onChange={k=>v.setTab(k as typeof v.tab)}/>
   <div id="crveg-panel" role="tabpanel" aria-labelledby={`crveg-${tab}`} className="veg-tabpanel">
    {tab==='areas'&&div?<AreaList v={v} label={div.label} csv={div.csv} features={div.features} metric={metric} onArea={onArea}/>:tab==='examples'?<Examples v={v} onExample={onExample}/>:<VegModel v={v} onData={onData}/>}
   </div>
  </details>
 </>;
}
function AreaList({v,label,csv,features,metric,onArea}:{v:VegetationExport;label:string;csv:string|null;features:string;metric:Metric;onArea:(id:string)=>void}){
 const [shown,setShown]=useState(PAGE);
 const top=Math.max(...v.ranked.map(p=>areaValue(p,metric)??0),1);
 const row=(p:VegAreaProps)=>{const value=areaValue(p,metric);
  return <li key={p.id}><button aria-pressed={v.selected===p.id} className={v.hovered===p.id?'hover':''} onMouseEnter={()=>v.setHovered(p.id)} onMouseLeave={()=>v.setHovered('')} onFocus={()=>v.setHovered(p.id)} onBlur={()=>v.setHovered('')} onClick={()=>onArea(v.selected===p.id?'':p.id)}>
   <span className="veg-bar-name">{p.name}</span>
   <span className="veg-bar"><i style={{width:`${(value??0)/top*100}%`,background:v.scale?.colorOf(value)}}/></span>
   <b>{pct(value)}</b></button></li>};
 return <>
  <h3 className="veg-h">{METRICS[metric]} · {label.toLowerCase()}, highest first</h3>
  <ol className="veg-bars" aria-label={`${METRICS[metric]} by ${label.toLowerCase()}`}>{v.ranked.slice(0,shown).map(row)}</ol>
  {shown<v.ranked.length&&<button className="veg-action sol-more" onClick={()=>setShown(n=>n+PAGE*2)}>Show {fmt(Math.min(PAGE*2,v.ranked.length-shown))} more · {fmt(v.ranked.length-shown)} left</button>}
  <div className="veg-links">
   {csv&&<a href={joinPath(v.base,csv)} download><Download size={14}/>{label} (CSV)</a>}
   <a href={joinPath(v.base,features)} download><Download size={14}/>{label} (GeoJSON)</a>
  </div>
 </>;
}
/** How the figure describes its test, from summary.evaluation. */
const testNote=(e:VegEvaluation|null)=>!e?'no local test published':e.kind==='points'?'image-interpreted point check':'tested on local held-out sites';
const iou=(n:number|null)=>n==null?'—':fmt(n,3);
/** A published local test, in Philadelphia's three-decimal IoU. A point check is named as such, with its annotation provenance verbatim. */
function LocalTest({e}:{e:VegEvaluation}){
 const points=e.kind==='points';
 // A point check reports the land-class IoU (other land, canopy, grass/shrub): small point sets may hold no water points, so their four-class mean is not comparable.
 const bars:[string,number|null][]=points?[['Vegetation IoU',e.vegetation_iou],['Land-class IoU',e.land_mean_iou],...e.class_iou]:[['Vegetation IoU',e.vegetation_iou],['Mean IoU',e.mean_iou],...e.class_iou];
 const rows=(points?[['Test points',e.test_points!=null?fmt(e.test_points):null],['Annotation source',e.annotation_source],['Annotation status',e.annotation_status]]
  :[['Held-out test',[e.test_sites!=null?`${fmt(e.test_sites)} sites`:null,e.test_patches!=null?`${fmt(e.test_patches)} patches`:null].filter(Boolean).join(' · ')]]).filter((r):r is [string,string]=>!!r[1]);
 return <>
  <h3 className="veg-h first-h">{points?'Image-interpreted point check':'Local held-out test'}</h3>
  <ul className="research-probs">{bars.filter(([,x])=>x!=null).map(([k,x],i)=><li key={k} className={i<2?'top':''}><span>{k}</span><span className="research-prob"><i style={{width:`${(x??0)*100}%`,background:'var(--lens-color)'}}/></span><b>{iou(x)}</b></li>)}</ul>
  {rows.length>0&&<dl className="phl-facts research-model">{rows.map(([k,x])=><div key={k}><dt>{k}</dt><dd>{x}</dd></div>)}</dl>}
  {e.scope&&<p className="veg-note">{e.scope}</p>}
 </>;
}
/** Where the district boundaries come from and how pixels are counted in them, as the export states. */
function DivisionFacts({d,aggregation,listed,assigned='Assigned land',unit='observed land'}:{d:Division;aggregation:string|null;listed:string[];assigned?:string;unit?:string}){
 const own=d.sources.filter(x=>!listed.includes(x.url));
 const rows=([['Boundaries',d.vintage],[assigned,d.assigned_pct!=null?`${pct(d.assigned_pct,2)}% of ${unit}; the rest counts citywide`:null]] as [string,string|null][]).filter((r):r is [string,string]=>!!r[1]);
 return <>
  <h3 className="veg-h">{d.label}</h3>
  {rows.length>0&&<dl className="phl-facts research-model">{rows.map(([k,x])=><div key={k}><dt>{k}</dt><dd>{x}</dd></div>)}</dl>}
  {aggregation&&<p className="veg-note">{aggregation}</p>}
  {own.length>0&&<ul className="research-sources">{own.map(x=><li key={x.url}><SourceLink link={x}/></li>)}</ul>}
 </>;
}
function VegModel({v,onData}:{v:VegetationExport;onData:()=>void}){
 const s=v.summary!,t=s.totals,fromPhiladelphia=/philadelphia/i.test(s.model.training??'');
 const rows=([['Model',s.model.name],['Architecture',s.model.architecture],['Trained on',s.model.training],['Checkpoint',shortHash(s.model.checkpoint_sha256)],['Imagery',dateRange(s.imagery_dates)??s.period],
  ['Observed land',`${km2(t.observed_land_m2)} of ${km2(t.land_m2)} land`],['Source coverage',`${pct(t.source_coverage_pct)}% of land`],['Scope',s.scope]] as [string,string|null|undefined][]).filter((r):r is [string,string]=>!!r[1]);
 return <>
  {s.evaluation?<LocalTest e={s.evaluation}/>:<p className="veg-note first">No local test has been published for this city yet.</p>}
  {s.evaluation&&<h3 className="veg-h">Model and data</h3>}
  <dl className="phl-facts research-model">{rows.map(([k,x])=><div key={k}><dt>{k}</dt><dd>{x}</dd></div>)}</dl>
  {s.denominator&&<p className="veg-note">{s.denominator}</p>}
  {s.division&&<DivisionFacts d={s.division} aggregation={s.aggregation} listed={s.sources.map(x=>x.url)}/>}
  {s.sources.length>0&&<><h3 className="veg-h">Sources</h3><ul className="research-sources">{s.sources.map(x=><li key={x.url+x.label}><SourceLink link={x}/></li>)}</ul></>}
  <div className="veg-links">
   <a href={`${v.base}/provenance.json`} download><Download size={14}/>Provenance (JSON)</a>
   {s.evaluation&&<a href={`${v.base}/evaluation.json`} download><Download size={14}/>Evaluation (JSON)</a>}
   {fromPhiladelphia&&<a href="#/method/philadelphia">Philadelphia benchmark · source model<ArrowUpRight size={13}/></a>}
   <button onClick={onData}>All data sources<ArrowUpRight size={13}/></button>
  </div>
 </>;
}
function Examples({v,onExample}:{v:VegetationExport;onExample:(x:VegExample)=>void}){
 const [index,setIndex]=useState(0),[overlay,setOverlay]=useState<'prediction'|'none'>('prediction');
 const list=v.summary!.examples,x=list[Math.min(index,list.length-1)];
 if(!x)return <p className="veg-note first">No inference examples were published for this city.</p>;
 const src=(path:string)=>joinPath(v.base,path);
 return <>
  <p className="veg-note first">Model inference on this city's {v.summary!.period?`${v.summary!.period} `:''}imagery. These are not held-out truth.</p>
  <div className="veg-thumbs">{list.map((e,i)=><button key={e.id} aria-pressed={index===i} aria-label={`Example ${i+1}`} onClick={()=>setIndex(i)}><img src={src(e.rgb)} alt="" loading="lazy"/></button>)}</div>
  <Segmented label="Overlay" value={overlay} options={{prediction:'Prediction',none:'Image only'}} onChange={setOverlay}/>
  <figure className="veg-diff sol-review"><div><img src={src(x.rgb)} alt={`Example ${index+1} of ${list.length}`}/>{overlay==='prediction'&&<img src={src(x.prediction)} alt=""/>}</div>
   <figcaption><span className="veg-legend-row">{v.summary!.classes.map(c=><span key={c.label}><i style={{background:c.color}}/>{c.label}</span>)}</span></figcaption></figure>
  <div className="veg-links"><button onClick={()=>onExample(x)}><MapPin size={13}/>Show on map</button></div>
 </>;
}

/** A source link; a tile template (with {z} placeholders) is named but not linked, since it is not a page. */
function SourceLink({link}:{link:{label:string;url:string}}){
 return link.url.includes('{')?<span className="research-source-text">{link.label}</span>:<a href={link.url} target="_blank" rel="noreferrer">{link.label}<ArrowUpRight size={13}/></a>;
}

// Solar: the citywide solar export's fields; areas are the declared division (districts or wards).
/** In the panel the heading and the Map switch already name the measure and the areas, so the scale goes uncaptioned; on the map it keeps its caption. */
/** Close in, the legend names the imagery actually drawn: the export's own (`source`), or the current context imagery until the export's begins.
 *  An export without PV outlines marks each footprint with predicted PV by a dot. */
export function SolarLegend({s,zoomed,source=true,sourceAvailable=true,inPanel=false}:{s:SolarExport;zoomed:boolean;source?:boolean;sourceAvailable?:boolean;inPanel?:boolean}){
 if(!s.summary)return null;
 const pg=s.summary.pv_geometry,scale=s.unit==='grid'&&s.gridScale?s.gridScale:s.areaScale,outlines=s.summary.pv_outlines||!!pg,period=s.summary.period;
 // Without the export's own imagery (a hosted page and a local-preview service) the context basemap is named as current imagery, never as the source year.
 if(zoomed)return <div className="phl-legend"><p>{source?s.summary.imagery.label||'Imagery':!sourceAvailable?`Current context imagery${period?`, not the ${period} source imagery`:''}`:`Current context imagery${period?` · ${period} imagery closer in`:''}`}{outlines?' · model prediction':''}</p>
  <div className="phl-legend-classes"><span>{outlines?<i style={{background:PV_COLOR}}/>:<i className="sol-dot" style={{background:PV_COLOR}}/>}{outlines?'Predicted PV':'Footprint with predicted PV'}</span>
   {pg?.candidates&&<span><i style={{background:`${CANDIDATE_COLOR}33`,boxShadow:'none',outline:`1.5px dashed ${CANDIDATE_COLOR}`,outlineOffset:-1.5}}/>Candidate off footprints</span>}
   {pg?.unknown&&<span><i style={{background:'repeating-linear-gradient(135deg,#c8ced5d0 0 1.5px,transparent 1.5px 4.5px)'}}/>No {period||'source'} imagery</span>}</div></div>;
 return <div className="phl-legend">{!inPanel&&<p>Predicted PV coverage · {s.unit==='grid'||!s.division?'grid blocks':s.division.label.toLowerCase()}</p>}
  {scale.cuts.length>0&&<div className="sol-scale"><Scale palette={scale.palette} cuts={scale.cuts} labels={pvShare}/></div>}
  <div className="phl-legend-classes">{scale.hasZero&&<span><i style={{background:ZERO}}/>0%</span>}<span><i className="sol-dot" style={{background:PV_COLOR}}/>Predicted PV</span></div></div>;
}
export function SolarTooltip({s,properties}:{s:SolarExport;properties:Record<string,unknown>}){
 if(!s.summary)return null;
 const kind=properties.__hit,id=String(properties.id),d=solarDenominator(s.summary);
 if(kind==='area'){const a=s.areas?.features.find(f=>f.properties.id===id)?.properties;if(!a)return null;
  return <><b>{a.name}</b>{a.buildings!=null&&<span>{fmt(a.buildings)} {d.buildings}</span>}{a.coverage==null?<strong className="research-na">{noValue(d.none,a.roof_observed_fraction,s.summary.period)}</strong>:<><strong>{pvShare(a.coverage)}<small>{SOLAR_VALUE}</small></strong><em>PV {m2(a.pv_m2)} of {m2(a.roof_m2)} {d.area}</em>{partlyObserved(a.roof_observed_fraction)&&<em>{observedShare(a.roof_observed_fraction)} of footprint area observed</em>}</>}</>}
 if(kind==='cell'){const g=s.grid?.features.find(f=>f.properties.id===id)?.properties;if(!g)return null;
  return <><b>Grid block {g.id}</b><span>{fmt(g.city_km2,2)} km² of city</span>{g.coverage==null?<strong className="research-na">{noValue(d.none,g.roof_observed_fraction,s.summary.period)}</strong>:<><strong>{pvShare(g.coverage)}<small>{SOLAR_VALUE}</small></strong><em>PV {m2(g.pv_m2)} of {m2(g.roof_m2)} {d.area}</em>{partlyObserved(g.roof_observed_fraction)&&<em>{observedShare(g.roof_observed_fraction)} of footprint area observed</em>}</>}</>}
 // Reviewed PV outside the mapped roofs reports only its own area; it is not part of any roof coverage.
 if(kind==='supplemental'){const area=Number(properties.reviewed_area_m2);return <><b>Reviewed PV outside mapped roofs</b><strong>{Number.isFinite(area)?`${fmt(area,1)} m²`:'—'}<small>reviewed array</small></strong><em>Not counted in roof coverage</em></>}
 // Native-cell shards: a connected patch of 0.30 m cells within one block, not an installation.
 const cells=Number(properties.native_pixels),cellLine=Number.isFinite(cells)&&cells>0?<em>{fmt(cells)} native 0.30 m {cells===1?'cell':'cells'}</em>:null;
 if(kind==='candidate')return <><b>PV candidate outside mapped footprints</b><strong>{m2(Number(properties.native_m2))}<small>candidate</small></strong><em>Not counted in roof coverage</em></>;
 if(kind==='unknown')return <><b>No {s.summary.period||'source'} imagery</b><strong className="research-na">Unknown</strong><em>Not measured, not zero</em></>;
 if(kind==='pv'&&properties.class==='roof_pv')return <><b>Predicted PV</b><strong>{m2(Number(properties.native_m2))}<small>predicted PV</small></strong>{cellLine}</>;
 const pv=Number(properties.pv_m2),roof=Number(properties.roof_m2);
 return <><b>Predicted PV</b>{typeof properties.area==='string'&&<span>{properties.area}</span>}<strong>{m2(pv)}<small>predicted PV</small></strong>{Number.isFinite(roof)&&roof>0&&<em>on {m2(roof)} of {d.one}</em>}</>;
}
/** Districts (or wards) as the export declares them, with native grid blocks as the alternative; a tract-era export without a division shows the grid only. */
export function SolarPanel({s,legend,onArea,onData}:{s:SolarExport;legend:ReactNode;onArea:(id:string)=>void;onData:()=>void}){
 if(!s.summary)return <><ProgressPanel kind="solar" c={{status:'complete',base:s.base}}/><LoadState error={s.error} onRetry={()=>s.setRetry(n=>n+1)} label="Loading solar results…"/></>;
 const sum=s.summary,t=sum.totals,a=s.selectedArea,g=s.selectedCell,d=solarDenominator(sum),div=s.areas?s.division:null;
 // One line in the collapsed card: the share of mapped footprint area the source imagery covers, the rest named unknown.
 const unknownNote=(f:number)=>`${sum.period?`${sum.period} imagery`:'Imagery'} covers ${observedShare(f)} of footprint area; rest unknown`;
 const clear=()=>{if(g)s.setCell('');else onArea('')};
 // Administrative areas can include water, so heads count districts and mapped footprints (or buildings) rather than km².
 // The collapsed card keeps the value, its denominator, year and source coverage; counts and explanations open with the details.
 let head:[string,string],body:ReactNode,extra:string[]=[];
 if(g){head=[`Grid block ${g.id}`,`${fmt(g.city_km2,2)} km² of city`];
  body=g.coverage==null?<strong className="research-na">{noValue(d.none,g.roof_observed_fraction,sum.period)}</strong>:<><strong>{pvShare(g.coverage)}<small>{SOLAR_VALUE}</small></strong><p>PV {m2(g.pv_m2)} of {m2(g.roof_m2)} {d.area}</p>{partlyObserved(g.roof_observed_fraction)&&<p className="sol-raw">{unknownNote(g.roof_observed_fraction)}</p>}</>}
 else{const x=a??t,count=div?div.count??s.areas!.features.length:null;
  head=a?[a.name,a.buildings!=null?`${fmt(a.buildings)} ${d.buildings}`:'']:['Citywide',[div&&count!=null?`${fmt(count)} ${div.label.toLowerCase()}`:null,`${fmt(t.buildings)} ${d.buildings}`].filter(Boolean).join(' · ')];
  // Unknown source coverage is said, never shown as zero; off-footprint candidates stay a separate line outside the coverage.
  const cover=a?a.roof_observed_fraction:sum.source_coverage?.observed_fraction,towns=!a&&sum.municipalities.length>1?sum.municipalities:[];
  body=x.coverage==null?<strong className="research-na">{noValue(d.none,cover,sum.period)}</strong>:<><strong>{pvShare(x.coverage)}<small>{SOLAR_VALUE}</small></strong><p>PV {m2(x.pv_m2)} of {m2(x.roof_m2)} {d.area}</p>{partlyObserved(cover)&&<p className="sol-raw">{unknownNote(cover)}</p>}</>;
  if(x.coverage!=null)extra=[x.buildings!=null?`${fmt(x.pv_buildings)} ${x.pv_buildings===1?d.pvOne:d.pvMany} with ≥ 1 m² predicted PV`:'',towns.map(m=>`${m.name} ${pvShare(m.coverage)}`).join(' · '),
   !a?sum.assessment?.message??'':'',!a&&sum.review?.supplemental_m2!=null&&sum.review.supplemental_m2>0?`Reviewed PV outside mapped roofs: ${fmt(sum.review.supplemental_m2,1)} m²`:'',
   !a&&sum.outside_candidates_m2!=null&&sum.outside_candidates_m2>0?`PV candidates outside mapped footprints: ${m2(sum.outside_candidates_m2)}, not counted`:''].filter(Boolean)}
 return <>
  <header className="veg-head"><h2>{SOLAR_TITLE}</h2><p>Predicted PV / {d.area}{sum.period&&` · ${sum.period}`}</p></header>
  {div&&s.grid&&<Segmented label="Map" value={s.unit} options={{districts:div.label,grid:'Grid'}} onChange={s.setUnit}/>}
  {legend}
  <section className="veg-figure" aria-live="polite">
   <div className="veg-figure-top"><div><b>{head[0]}</b><span>{head[1]}</span></div>{(a||g)&&<button aria-label="Back one level" onClick={clear}><X size={16}/></button>}</div>
   {body}
  </section>
  <details className="city-analysis" onToggle={settleClosed}><summary>{div?`${div.label} & model details`:'Model details'}</summary>
   {extra.length>0&&<div className="cr-extra">{extra.map(l=><p key={l} className="veg-note">{l}</p>)}</div>}
   {div?<>
    <Tabs id="crsol" label="Solar results" tabs={{areas:div.label,parameters:'Parameters'}} value={s.tab} onChange={s.setTab}/>
    <div id="crsol-panel" role="tabpanel" aria-labelledby={`crsol-${s.tab}`} className="veg-tabpanel">
     {s.tab==='areas'?<SolarAreas s={s} label={div.label} csv={div.csv} features={div.features} onArea={onArea}/>:<SolarParameters s={s} onData={onData}/>}
    </div></>
   :<div className="veg-tabpanel"><SolarParameters s={s} onData={onData}/></div>}
  </details>
 </>;
}
function SolarAreas({s,label,csv,features,onArea}:{s:SolarExport;label:string;csv:string|null;features:string;onArea:(id:string)=>void}){
 const [shown,setShown]=useState(PAGE),grid=s.unit==='grid',d=solarDenominator(s.summary!);
 const top=Math.max(...s.ranked.map(a=>a.coverage??0),1e-12);
 return <>
  <h3 className="veg-h">Predicted PV coverage · {label.toLowerCase()}, highest first</h3>
  <ol className="veg-bars sol-bars" aria-label={`Predicted PV coverage by ${label.toLowerCase()}`}>{s.ranked.slice(0,shown).map(a=><li key={a.id}><button aria-pressed={!grid&&s.area===a.id} className={!grid&&s.hovered===a.id?'hover':''} onMouseEnter={()=>!grid&&s.setHovered(a.id)} onMouseLeave={()=>!grid&&s.setHovered('')} onFocus={()=>!grid&&s.setHovered(a.id)} onBlur={()=>!grid&&s.setHovered('')} onClick={()=>onArea(s.area===a.id?'':a.id)}>
   <span className="veg-bar-name">{a.name}<small>PV {m2(a.pv_m2)} of {m2(a.roof_m2)} {d.area}{a.buildings!=null&&` · ${fmt(a.pv_buildings)} ${a.pv_buildings===1?d.pvOne:d.pvMany} with PV`}</small></span>
   <span className="veg-bar"><i style={{width:`${(a.coverage??0)/top*100}%`,background:s.areaScale.palette.at(-1)}}/></span>
   <b>{pvShare(a.coverage)}</b></button></li>)}</ol>
  {shown<s.ranked.length&&<button className="veg-action sol-more" onClick={()=>setShown(n=>n+PAGE*2)}>Show {fmt(Math.min(PAGE*2,s.ranked.length-shown))} more · {fmt(s.ranked.length-shown)} left</button>}
  <div className="veg-links">
   {csv&&<a href={joinPath(s.base,csv)} download><Download size={14}/>{label} (CSV)</a>}
   <a href={joinPath(s.base,features)} download><Download size={14}/>{label} (GeoJSON)</a>
   {s.summary!.pv_outlines?<a href={`${s.base}/detections.geojson`} download><Download size={14}/>Predicted PV (GeoJSON)</a>
    :<a href={`${s.base}/detection_points.geojson`} download><Download size={14}/>Footprints with predicted PV (GeoJSON)</a>}
  </div>
 </>;
}
/** The page names the reference briefly; its full qualifications stay in evaluation.json. */
const shortReference=(r:string|null)=>r&&r.split(/[;,]\s*not\s/i)[0].replace(/,\s*with\s+(uncertain regions? (?:were )?ignored)/i,'; $1').trim();
/** A solar check against image-interpreted PV polygons on held-out sites. A baseline check is the frozen model's own test, named as before the review
 *  corrections; its heading carries that, so its scope and the not-evaluated note stay in the downloadable JSON instead of on the page. */
function SolarTest({e,baseline=false}:{e:SolarEvaluation;baseline?:boolean}){
 const bars:[string,number|null][]=[['PV IoU',e.iou],['Precision',e.precision],['Recall',e.recall]];
 const rows=([['Held-out test',[e.test_sites!=null?`${fmt(e.test_sites)} sites`:null,e.test_patches!=null?`${fmt(e.test_patches)} patches`:null].filter(Boolean).join(' · ')],
  ['PV area bias',e.bias!=null?`${e.bias>0?'+':''}${pct(e.bias*100,1)}% vs reference`:null],['Reference',shortReference(e.reference)]] as [string,string|null][]).filter((r):r is [string,string]=>!!r[1]);
 return <>
  <h3 className="veg-h">{baseline?'Baseline model check · before review corrections':'Image-interpreted polygon check'}</h3>
  <ul className="research-probs">{bars.filter(([,x])=>x!=null).map(([k,x],i)=><li key={k} className={i<1?'top':''}><span>{k}</span><span className="research-prob"><i style={{width:`${(x??0)*100}%`,background:'var(--lens-color)'}}/></span><b>{iou(x)}</b></li>)}</ul>
  {rows.length>0&&<dl className="phl-facts research-model">{rows.map(([k,x])=><div key={k}><dt>{k}</dt><dd>{x}</dd></div>)}</dl>}
  {!baseline&&e.scope&&<p className="veg-note">{e.scope}</p>}
 </>;
}
function SolarParameters({s,onData}:{s:SolarExport;onData:()=>void}){
 const sum=s.summary!,m=sum.model,d=solarDenominator(sum),res=sum.imagery.resolution_m;
 // Initialization only when the export states a lineage (a pretrained encoder); course U-Net exports leave the row out.
 const rows=([['Model',m.architecture],['Initialization',m.initialization],['Trained on',m.trained_on],['Selection',m.selected_by],['Input',m.input],['Probability threshold',m.threshold!=null?fmt(m.threshold,2):null],['Post-processing',m.post],['Checkpoint',shortSha(m.checkpoint_sha256)],
  ['Imagery',[sum.imagery.label,res!=null?(res<1?`${fmt(res*100,0)} cm`:`${fmt(res,1)} m`):null].filter(Boolean).join(' · ')]] as [string,string|null|undefined][]).filter((r):r is [string,string]=>!!r[1]);
 return <>
  {sum.assessment?.title&&<div className="sol-verdict" role="note"><b>{sum.assessment.title}</b>{sum.assessment.message&&<p>{sum.assessment.message}</p>}</div>}
  <div className="research-formula"><span>S</span>= predicted PV area / {d.area}</div>
  {sum.definition&&<p className="veg-note">{sum.definition}</p>}
  {sum.roof_mask.rule&&<p className="veg-note">{sum.roof_mask.rule}</p>}
  <dl className="phl-facts research-model">{rows.map(([k,x])=><div key={k}><dt>{k}</dt><dd>{x}</dd></div>)}</dl>
  {sum.display_geometry?.simplification_m!=null&&<p className="veg-note">Map outlines are simplified by {fmt(sum.display_geometry.simplification_m*100,0)} cm for display; PV areas are native pixel counts, unchanged by the simplification.</p>}
  {sum.evaluation?<SolarTest e={sum.evaluation}/>:sum.baseline&&<SolarTest e={sum.baseline} baseline/>}
  {s.division&&<DivisionFacts d={s.division} aggregation={sum.aggregation} listed={sum.sources.map(x=>x.url)} assigned="Assigned area" unit={d.area}/>}
  {sum.sources.length>0&&<><h3 className="veg-h">Sources</h3><ul className="research-sources">{sum.sources.map(x=><li key={x.url+x.label}><SourceLink link={x}/></li>)}</ul></>}
  <div className="veg-links"><a href={`${s.base}/provenance.json`} download><Download size={14}/>Provenance (JSON)</a>{(sum.evaluation||sum.baseline)&&<a href={`${s.base}/evaluation.json`} download><Download size={14}/>Evaluation (JSON)</a>}{sum.display_geometry?.native_file&&<a href={joinPath(s.base,sum.display_geometry.native_file)} download><Download size={14}/>Full PV outlines ({sum.display_geometry.native_file.split('.').pop()?.toUpperCase()})</a>}<button onClick={onData}>All data sources<ArrowUpRight size={13}/></button></div>
 </>;
}

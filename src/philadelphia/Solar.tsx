import {useEffect,useMemo,useState,type KeyboardEvent} from 'react';
import {ArrowUpRight,Download,X} from 'lucide-react';
import type {FeatureCollection,Geometry} from 'geojson';
import {solarBase} from './assets';
import {Segmented} from './Vegetation';
import {parseSolarSummary,parseAreas,rankAreas,areaOf,coverage,coverageReady,earlierSplit,score,bias,m2,fmt,shares,sharePct,hasMetrics,yearRows,pretrainedLabel,PV_COLOR,AREA_COLOR,ROOF_COLOR,
 type SolarSummary,type SolarAreas,type SolarEvaluation,type SolarExample,type RoofProps,type AreaProps,type Metrics,type Assessment} from './solarModel';

type Tab='areas'|'model'|'parameters';
type Layer='imagery'|'roofs'|'pv';
const tabs:Record<Tab,string>={areas:'Trial areas',model:'Model check',parameters:'Parameters'};
const RAW='Raw model output';

/** Loads the solar export. `missing` means nothing is published yet, so the earlier development panel stays. */
export function useSolar(active:boolean,withRoofs:boolean){
 const [summary,setSummary]=useState<SolarSummary|null>(null),[areas,setAreas]=useState<SolarAreas|null>(null),[evaluation,setEvaluation]=useState<SolarEvaluation|null>(null);
 const [roofs,setRoofs]=useState<FeatureCollection<Geometry,RoofProps>|null>(null),[missing,setMissing]=useState(false),[error,setError]=useState(''),[retry,setRetry]=useState(0);
 const [picked,setLayer]=useState<Layer|null>(null),[tab,setTab]=useState<Tab>('areas'),[selected,setSelected]=useState(''),[hovered,setHovered]=useState('');
 const loaded=!!summary&&!!areas,ready=coverageReady(summary);
 // Without a coverage estimate the map opens on imagery and roofs; the raw PV layer stays one click away.
 const layer=picked??(ready?'pv':'roofs'),needRoofs=withRoofs&&layer!=='imagery';
 // A dev server answers a missing file with the app shell, so non-JSON counts as not published.
 const get=(url:string,signal:AbortSignal)=>fetch(url,{signal}).then(r=>{if(!r.ok||!r.headers.get('content-type')?.includes('json'))throw Object.assign(Error(url),{status:r.ok?404:r.status});return r.json()});
 useEffect(()=>{if(!active||loaded||missing)return;const abort=new AbortController();setError('');
  Promise.all([get(`${solarBase}/summary.json`,abort.signal),get(`${solarBase}/areas.geojson`,abort.signal),get(`${solarBase}/evaluation.json`,abort.signal).catch(e=>{if(e.name==='AbortError')throw e;return null})])
   .then(([s,a,ev])=>{setSummary(parseSolarSummary(s));setAreas(parseAreas(a));setEvaluation(ev)})
   .catch(e=>{if(e.name==='AbortError')return;if(e.status===404)setMissing(true);else setError('Solar results could not load.')});
  return()=>abort.abort()},[active,loaded,missing,retry]);
 // Roof polygons are large; they load the first time the solar map is close enough to draw them.
 useEffect(()=>{if(!needRoofs||!loaded||roofs)return;const abort=new AbortController();
  get(`${solarBase}/roofs.geojson`,abort.signal).then(setRoofs).catch(()=>{});return()=>abort.abort()},[needRoofs,loaded,roofs]);
 const ranked=useMemo(()=>ready?rankAreas(areas):(areas?.features??[]).map(f=>f.properties),[areas,ready]);
 const area=areaOf(areas,selected)?.properties??null;
 return {summary,areas,evaluation,roofs,missing,error,setRetry,ready,layer,setLayer,showPV:layer==='pv',showRoofs:layer!=='imagery',tab,setTab,selected,setSelected,hovered,setHovered,ranked,area,
  pvColor:summary?.tiles.pv.color??PV_COLOR};
}
export type SolarState=ReturnType<typeof useSolar>;

export function SolarTooltip({s,properties,kind}:{s:SolarState;properties:Record<string,unknown>;kind:'area'|'roof'}){
 if(kind==='area'){const a=areaOf(s.areas,String(properties.id))?.properties;if(!a)return null;
  return <><b>{a.name}</b><span>{fmt(a.area_km2,2)} km² · {fmt(a.buildings)} roofs observed</span>
   {s.ready?<><strong>{coverage(a.coverage)}<small>of observed roof</small></strong><em>PV {m2(a.pv_m2)} · {fmt(a.pv_buildings)} of {fmt(a.buildings)} buildings with PV</em></>
   :<><strong>{m2(a.roof_m2)}<small>observed roof</small></strong><em>{RAW}: PV {m2(a.pv_m2)}</em></>}</>}
 const r=properties as RoofProps,name=(r.area_id!=null?areaOf(s.areas,String(r.area_id))?.properties.name:null)??r.area;
 return <><b>Building {String(r.id)}</b>{name&&<span>{String(name)}</span>}
  {s.ready?<><strong>{coverage(r.coverage)}<small>PV of observed roof</small></strong><em>PV {m2(r.pv_m2)} of {m2(r.roof_m2)} roof</em></>
  :<><strong>{m2(r.roof_m2)}<small>observed roof</small></strong><em>{RAW}: PV {m2(r.pv_m2)}</em></>}</>;
}

export function SolarLegend({s,zoomed}:{s:SolarState;zoomed:boolean}){
 if(!s.summary)return null;
 return <div className="phl-legend">
  <p>{s.showPV?(s.ready?'PV prediction':`${RAW} · PV`):'Imagery'} · {s.summary.period}</p>
  <div className="phl-legend-classes">
   {s.showPV&&<span><i style={{background:s.pvColor}}/>{s.ready?'PV prediction':'Raw PV'}</span>}
   {s.showRoofs&&<span><i className="sol-outline" style={{'--c':ROOF_COLOR} as React.CSSProperties}/>Observed roof</span>}
   <span><i className="sol-outline" style={{'--c':AREA_COLOR} as React.CSSProperties}/>Trial area</span>
  </div>
  {!zoomed&&<p className="research-legend-hint">Imagery and roofs appear as you zoom in</p>}
 </div>;
}

export function SolarPanel({s,legend,onArea,onData}:{s:SolarState;legend?:React.ReactNode;onArea:(id:string)=>void;onData:()=>void}){
 if(!s.summary||!s.areas)return <div className="phl-empty" role="status">{s.error||'Loading solar results…'}{s.error&&<button className="veg-action" onClick={()=>s.setRetry(n=>n+1)}>Try again</button>}</div>;
 const sum=s.summary,a=s.area,t=a??sum.totals,layers:Record<Layer,string>={imagery:'Imagery',roofs:'Roofs',pv:s.ready?'PV prediction':'Raw PV'};
 return <>
  <header className="veg-head"><h2>Rooftop solar</h2><p>PV share of observed roof · {sum.period}</p></header>
  <Segmented label="Map" value={s.layer} options={layers} onChange={s.setLayer}/>
  {legend}
  <section className="veg-figure" aria-live="polite">
   <div className="veg-figure-top"><div><b>{a?a.name:'Trial areas'}</b><span>{a?`${fmt(a.area_km2,2)} km² · ${fmt(a.buildings)} roofs observed`:`${fmt(sum.totals.areas)} areas · ${fmt(sum.totals.mapped_km2,2)} km² mapped`}</span></div>{a&&<button aria-label="Back to all trial areas" onClick={()=>onArea('')}><X size={16}/></button>}</div>
   {s.ready?<><strong>{coverage(t.coverage)}<small>of observed roof</small></strong><p>PV {m2(t.pv_m2)} of {m2(t.roof_m2)} observed roof</p></>
   :<><strong className="research-na">Coverage not estimated</strong>{sum.assessment?.title&&<p>{sum.assessment.title}</p>}<p className="sol-raw">{RAW}: PV {m2(t.pv_m2)} of {m2(t.roof_m2)} observed roof</p></>}
  </section>
  <details className="city-analysis"><summary>Study areas & model details</summary>
  <div className="veg-tabs" role="tablist" aria-label="Solar results">{(Object.keys(tabs) as Tab[]).map(k=><button key={k} role="tab" id={`sol-tab-${k}`} aria-selected={s.tab===k} aria-controls="sol-tabpanel" tabIndex={s.tab===k?0:-1} onClick={()=>s.setTab(k)} onKeyDown={(e:KeyboardEvent<HTMLButtonElement>)=>{if(e.key!=='ArrowRight'&&e.key!=='ArrowLeft')return;e.preventDefault();const order=Object.keys(tabs) as Tab[],next=order[(order.indexOf(k)+(e.key==='ArrowRight'?1:order.length-1))%order.length];s.setTab(next);(e.currentTarget.parentElement?.querySelector(`#sol-tab-${next}`) as HTMLElement)?.focus()}}>{tabs[k]}</button>)}</div>
  <div id="sol-tabpanel" role="tabpanel" aria-labelledby={`sol-tab-${s.tab}`} className="veg-tabpanel">
   {s.tab==='areas'?<AreaList s={s} onArea={onArea} onData={onData}/>:s.tab==='model'?<ModelCheck s={s}/>:<Parameters s={s} onData={onData}/>}
  </div>
  </details>
 </>;
}

function AreaList({s,onArea,onData}:{s:SolarState;onArea:(id:string)=>void;onData:()=>void}){
 const top=Math.max(...s.ranked.map(a=>a.coverage??0),1e-9);
 return <>
  <h3 className="veg-h">{s.ready?'PV share of observed roof':'Observed roof · coverage not estimated'}</h3>
  <ol className="veg-bars" aria-label={s.ready?'PV share of observed roof, by trial area':'Trial areas'}>{s.ranked.map((a:AreaProps)=><li key={a.id}><button aria-pressed={s.selected===a.id} className={s.hovered===a.id?'hover':''} onMouseEnter={()=>s.setHovered(a.id)} onMouseLeave={()=>s.setHovered('')} onFocus={()=>s.setHovered(a.id)} onBlur={()=>s.setHovered('')} onClick={()=>onArea(s.selected===a.id?'':a.id)}>
   <span className="veg-bar-name">{a.name}<small>{s.ready?`PV ${m2(a.pv_m2)} · ${fmt(a.pv_buildings)} of ${fmt(a.buildings)} buildings with PV`:`${fmt(a.buildings)} roofs · ${m2(a.roof_m2)}`}</small></span>
   <span className="veg-bar">{s.ready&&<i style={{width:`${(a.coverage??0)/top*100}%`,background:AREA_COLOR}}/>}</span>
   <b>{s.ready?coverage(a.coverage):'—'}</b></button></li>)}</ol>
  <div className="veg-links">
   <a href={`${solarBase}/areas.csv`} download><Download size={14}/>Trial areas (CSV)</a>
   <a href={`${solarBase}/roofs.geojson`} download><Download size={14}/>Roofs (GeoJSON)</a>
   <button onClick={onData}>All data sources<ArrowUpRight size={13}/></button>
   <a href="#/method/philadelphia">Method<ArrowUpRight size={13}/></a>
  </div>
 </>;
}

function Stats({m}:{m:Metrics}){
 return <div className="research-stats"><div><b>{score(m.iou)}</b><span>PV IoU</span></div><div><b>{score(m.precision)}</b><span>Precision</span></div><div><b>{score(m.recall)}</b><span>Recall</span></div></div>;
}

/** Thumbnails with their labels, and the selected example with a prediction or reference overlay. */
function Gallery({examples,rule,pvColor,reference,place,base}:{examples:SolarExample[];rule?:string;pvColor:string;reference:string;place:string;base:string}){
 const [index,setIndex]=useState(0),[overlay,setOverlay]=useState<'prediction'|'reference'>('prediction'),current=examples[Math.min(index,examples.length-1)];
 if(!current)return null;
 const name=(x:SolarExample)=>x.label??x.id;
 return <>
  {rule&&<p className="veg-note">{rule}</p>}
  <div className="veg-thumbs sol-thumbs">{examples.map((x,i)=><button key={x.id} aria-pressed={index===i} aria-label={name(x)} onClick={()=>setIndex(i)}><img src={`${base}/${x.rgb}`} alt="" loading="lazy"/><small>{name(x)}</small></button>)}</div>
  <Segmented label="Overlay" value={overlay} options={{prediction:'Prediction',reference}} onChange={setOverlay}/>
  <figure className="veg-diff"><div><img src={`${base}/${current.rgb}`} alt={`${place}: ${name(current)}`}/><img src={`${base}/${current[overlay]}`} alt=""/></div>
   <figcaption><span><i style={{background:pvColor}}/>{overlay==='prediction'?'Predicted PV':`${reference} PV`}</span><b>{[name(current),current.iou!=null?`IoU ${score(current.iou)}`:null].filter(Boolean).join(' · ')}</b></figcaption></figure>
 </>;
}

function ModelCheck({s}:{s:SolarState}){
 return <EvaluationCheck evaluation={s.evaluation} base={solarBase} pvColor={s.pvColor} architecture={s.summary?.model.architecture} verdict={s.ready?null:s.summary?.assessment}/>;
}

/** Queens test and Philadelphia transfer from an evaluation export; `base` resolves its gallery files. */
export function EvaluationCheck({evaluation,base,pvColor,architecture,verdict}:{evaluation:SolarEvaluation|null;base:string;pvColor:string;architecture?:string;verdict?:Assessment|null}){
 const q=evaluation?.queens,test=q?.test,tr=evaluation?.philadelphia_transfer;
 if(!hasMetrics(test)&&!hasMetrics(tr?.pooled)&&!tr?.sites?.length)return <p className="veg-note first">Evaluation results are not available yet.</p>;
 const classes=['Background','PV'],labelled=tr?.pooled&&tr.pooled.tp!=null&&tr.pooled.fn!=null?tr.pooled.tp+tr.pooled.fn:null;
 const models=test&&q?.baselines?.length?[{label:architecture||'U-Net',iou:test.iou},...q.baselines]:[];
 const top=Math.max(...models.map(x=>x.iou??0),1e-9);
 return <>
  {verdict&&<div className="sol-verdict" role="note"><b>{verdict.title}</b>{verdict.message&&<p>{verdict.message}</p>}</div>}
  {test&&hasMetrics(test)&&<>
   <h3 className="veg-h">Queens test{test.tiles?` · ${fmt(test.tiles)} tiles`:''}</h3>
   <Stats m={test}/>
   <p className="research-metrics">{test.f1!=null&&<span>F1 {score(test.f1)}</span>}{test.pv_area_bias!=null&&<span>PV area bias {bias(test.pv_area_bias)}</span>}{test.pixels!=null&&<span>{fmt(test.pixels)} pixels</span>}</p>
   {models.length>0&&<div className="veg-models research-ablation">{models.map(x=><div key={x.label}><span>{x.label}</span><span className="veg-meter"><i style={{width:`${(x.iou??0)/top*100}%`}}/><b>{score(x.iou)}</b></span></div>)}</div>}
   {test.confusion?.length===2&&<div className="veg-matrix research-matrix" role="table" aria-label="PV confusion matrix, share of each reference class" style={{'--cols':2} as React.CSSProperties}>
    <div role="row"><span role="columnheader">Reference ↓ · model →</span>{classes.map(c=><span key={c} role="columnheader">{c}</span>)}</div>
    {shares(test.confusion).map((row,i)=><div role="row" key={i}><span role="rowheader">{classes[i]}</span>{row.map((v,j)=><span role="cell" key={j} className={i===j?'hit':''} style={{background:`rgba(${i===j?'143,190,224':'236,242,250'},${(.08+v*.62).toFixed(3)})`}}>{sharePct(v)}</span>)}</div>)}
   </div>}
   {(q?.split||q?.blocks)&&<p className="veg-note">{[q?.split?.replace(/\.?$/,'.'),q?.blocks&&`Images: ${fmt(q.blocks.train)} training · ${fmt(q.blocks.validation)} validation · ${fmt(q.blocks.test)} test.`].filter(Boolean).join(' ')}</p>}
  </>}
  {q?.examples?.length?<Gallery examples={q.examples} rule={q.examples_rule} pvColor={pvColor} reference="Labelled" place="Queens test example" base={base}/>:null}
  {tr&&(hasMetrics(tr.pooled)||!!tr.sites?.length)&&<>
   <h3 className="veg-h">Philadelphia transfer · {tr.reference??'AI labels'}</h3>
   {tr.pooled&&hasMetrics(tr.pooled)&&<><Stats m={tr.pooled}/><p className="research-metrics">{labelled!=null&&<span>{fmt(labelled)} labelled PV pixels · {fmt(tr.pooled.tp)} detected</span>}{tr.pooled.pv_area_bias!=null&&<span>PV area bias {bias(tr.pooled.pv_area_bias)}</span>}{tr.sites&&<span>{fmt(tr.sites.length)} sites</span>}</p></>}
   {tr.sites&&tr.sites.length>0&&<div className="veg-models"><div className="veg-models-head"><span/><span>IoU</span><span>Coverage · labels → model</span></div>
    {tr.sites.map(x=><div key={x.id}><span>{x.id}{earlierSplit(x.split)&&<small className="research-support">{earlierSplit(x.split)}</small>}</span><span className="veg-meter"><i style={{width:`${(x.iou??0)*100}%`}}/><b>{score(x.iou)}</b></span><span className="research-pr">{coverage(x.reference_coverage)} → {coverage(x.predicted_coverage)}</span></div>)}</div>}
   {tr.examples?.length?<Gallery examples={tr.examples} pvColor={pvColor} reference="AI-labelled" place="Philadelphia review site" base={base}/>:null}
   {tr.note&&<p className="veg-note">{tr.note}</p>}
  </>}
  <div className="veg-links"><a href={`${base}/evaluation.json`} download><Download size={14}/>Evaluation (JSON)</a></div>
 </>;
}

function Parameters({s,onData}:{s:SolarState;onData:()=>void}){
 const sum=s.summary!,m=sum.model,years=yearRows(sum.years),pre=pretrainedLabel(m.pretrained);
 const rows=([['Model',m.architecture],['Pretrained',pre],['Trained on',m.trained_on],['Input',m.input],['Selection',m.selected_by],['Selected epoch',m.best_epoch!=null?fmt(m.best_epoch):null],['Probability threshold',m.threshold!=null?fmt(m.threshold,2):null],['Post-processing',m.post],
  ['Imagery',[sum.imagery.label,sum.imagery.resolution_m!=null?`${fmt(sum.imagery.resolution_m,4)} m pixels`:null].filter(Boolean).join(' · ')]] as [string,string|null|undefined][]).filter((x):x is [string,string]=>!!x[1]);
 return <>
  <div className="research-formula"><span>S</span>= PV area / observed roof area</div>
  {sum.roof_mask.rule&&<p className="veg-note">Observed roof: {sum.roof_mask.rule.replace(/^./,c=>c.toLowerCase())}</p>}
  <dl className="phl-facts research-model">{rows.map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
  {sum.areas_rule&&<><h3 className="veg-h">Trial areas</h3><p className="veg-note first">{sum.areas_rule}</p></>}
  {years.length>0&&<><h3 className="veg-h">Data years</h3><dl className="phl-facts research-years">{years.map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl></>}
  {sum.sources.length>0&&<><h3 className="veg-h">Sources</h3><ul className="research-sources">{sum.sources.map(x=><li key={x.url}><a href={x.url} target="_blank" rel="noreferrer">{x.label}<ArrowUpRight size={13}/></a></li>)}</ul></>}
  <div className="veg-links"><button onClick={onData}>All data sources<ArrowUpRight size={13}/></button><a href="#/method/philadelphia">Method<ArrowUpRight size={13}/></a></div>
 </>;
}

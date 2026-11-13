import {useEffect,useMemo,useState,type KeyboardEvent} from 'react';
import {ArrowUpRight,Download,X} from 'lucide-react';
import type {FeatureCollection,Geometry} from 'geojson';
import {researchAsset,vegetationBase} from './assets';
import {Segmented} from './Vegetation';
import {parseSummary,parseDistricts,buildingColor,buildingOpacity,districtColor,classColors,probabilities,classOf,hasPoints,ratio,ratioLabel,fmt,fmtEnergy,percent,geometryLabel,geometryValue,referenceUses,unavailable,yearRows,useModel,fmtFloors,
 ENERGY,RATIO,RATIO_BREAKS,NO_VALUE,HEIGHT_SOURCE,AREA_SOURCE,
 type BuildingSummary,type DistrictEnergy,type Evaluation,type BuildingProps,type ColorMode,type Reference,type Scatter} from './buildingModel';

export const buildingBase=researchAsset('data/philadelphia/buildings-3d');
type Shape={id:string;name:string;places?:string;label?:[number,number]};
type Tab='districts'|'model'|'parameters';
const modes:Record<ColorMode,string>={energy:'Annual energy',use:'Use',check:'Comparison'};
const references:Record<Reference,string>={r:'Disclosed',o:'ORNL'};
const referenceName:Record<Reference,string>={r:'disclosed',o:'ORNL'};

export function useBuildings(active:boolean){
 const [summary,setSummary]=useState<BuildingSummary|null>(null),[districts,setDistricts]=useState<DistrictEnergy[]|null>(null),[evaluation,setEvaluation]=useState<Evaluation|null>(null);
 const [shapes,setShapes]=useState<FeatureCollection<Geometry,Shape>|null>(null),[error,setError]=useState(''),[retry,setRetry]=useState(0);
 const [mode,setMode]=useState<ColorMode>('energy'),[reference,setReference]=useState<Reference>('r'),[tab,setTab]=useState<Tab>('districts');
 const [selected,setSelected]=useState(''),[hovered,setHovered]=useState(''),[building,setBuilding]=useState<BuildingProps|null>(null);
 const loaded=!!summary&&!!districts&&!!shapes;
 useEffect(()=>{if(!active||loaded)return;const abort=new AbortController();setError('');
  // A dev server answers a missing file with the app shell, so non-JSON counts as not published.
  const get=(url:string)=>fetch(url,{signal:abort.signal}).then(r=>{if(!r.ok||!r.headers.get('content-type')?.includes('json'))throw Object.assign(Error(url),{status:r.ok?404:r.status});return r.json()});
  // The evaluation may arrive after the map data; the page works without it.
  Promise.all([get(`${buildingBase}/summary.json`),get(`${buildingBase}/districts.json`),get(`${vegetationBase}/districts.geojson`),get(`${buildingBase}/evaluation.json`).catch(e=>{if(e.name==='AbortError')throw e;return null})])
   .then(([s,d,g,ev])=>{setSummary(parseSummary(s));setDistricts(parseDistricts(d));setShapes(g);setEvaluation(ev)})
   .catch(e=>{if(e.name!=='AbortError')setError(e.status===404?'Building results are not published yet.':'Building results could not load.')});
  return()=>abort.abort()},[active,loaded,retry]);
 const choropleth=useMemo(()=>districtColor(districts??[]),[districts]);
 const hasOrnl=!!districts?.some(d=>d.matched_o>0)||hasPoints(evaluation?.energy?.ornl);
 const ref:Reference=hasOrnl?reference:'r';
 const color=useMemo(()=>summary?buildingColor(mode,summary,ref):null,[summary,mode,ref]);
 const shape=(id:string)=>shapes?.features.find(f=>f.properties.id===id)?.properties;
 const ranked=useMemo(()=>[...(districts??[])].sort((a,b)=>b.energy_gwh_km2-a.energy_gwh_km2),[districts]);
 const district=districts?.find(d=>d.id===selected)??null;
 return {summary,districts,evaluation,shapes,error,setRetry,mode,setMode,reference:ref,setReference,hasOrnl,tab,setTab,selected,setSelected,hovered,setHovered,building,setBuilding,
  color,opacity:(o:number)=>buildingOpacity(mode,o,ref),choropleth,shape,ranked,district};
}
export type BuildingState=ReturnType<typeof useBuildings>;

const labelOf=(b:BuildingState,p:BuildingProps)=>classOf(b.summary!.classes,p.u)?.label??'Building';
const title=(p:BuildingProps)=>p.name?String(p.name):`Building ${p.id}`;

export function BuildingTooltip({b,properties,kind}:{b:BuildingState;properties:Record<string,unknown>;kind:'building'|'district'}){
 if(kind==='district'){const d=b.districts?.find(x=>x.id===properties.id);return <><b>{String(properties.name)}</b><span>{String(properties.places??'')}</span><strong>{fmtEnergy(d?.energy_gwh)}<small>GWh/yr</small></strong><em>{fmt(d?.energy_gwh_km2,1)} GWh/km² · {fmt(d?.modeled_buildings)} modeled buildings</em></>}
 const p=properties as BuildingProps,value=b.mode==='check'?ratio(p.e,p[b.reference] as number|undefined):null;
 return <><b>{title(p)}</b><span>{labelOf(b,p)}{p.c!=null?` · ${fmt(p.c)}%`:''}</span>
  {b.mode==='check'?<strong>{value==null?'No reference':ratioLabel(value)}{value!=null&&<small>of {referenceName[b.reference]}</small>}</strong>:<strong>{p.e==null?'Estimate unavailable':fmtEnergy(p.e)}{p.e!=null&&<small>MWh/yr</small>}</strong>}
  {p.h!=null&&<em>{fmt(p.h,1)} m tall{p.fl!=null?` · ${p.fl} floors`:''}</em>}</>;
}

export function Scale({palette,cuts,labels}:{palette:string[];cuts:number[];labels?:(n:number)=>string}){
 const n=palette.length;
 return <div className="phl-legend-scale"><div>{palette.map((color,i)=><i key={i} style={{background:color}}/>)}</div><div>{cuts.map((c,i)=><span key={i} style={{left:`${(i+1)/n*100}%`}}>{labels?labels(c):fmt(c,c<10&&c%1?1:0)}</span>)}</div></div>;
}
export function BuildingLegend({b,zoomed,threeD}:{b:BuildingState;zoomed:boolean;threeD:boolean}){
 if(!b.summary)return null;
 const classes=classColors(b.summary.classes);
 let body;
 if(b.mode==='energy'&&!zoomed)body=<><p>Modeled annual energy · GWh/km²</p><Scale palette={b.choropleth.palette} cuts={b.choropleth.cuts}/></>;
 else if(b.mode==='energy')body=<><p>Modeled annual energy · MWh/yr</p><Scale palette={ENERGY} cuts={b.summary.breaks.e}/><div className="phl-legend-classes"><span><i style={{background:NO_VALUE}}/>No estimate</span></div></>;
 else if(b.mode==='use')body=<><p>Most likely use · fainter = less certain</p><div className="phl-legend-classes">{b.summary.classes.map(c=><span key={c.code}><i style={{background:classes.get(c.code)}}/>{c.label}</span>)}</div></>;
 else body=<><p>Modeled ÷ {referenceName[b.reference]} annual energy</p><Scale palette={RATIO} cuts={RATIO_BREAKS} labels={ratioLabel}/><div className="phl-legend-ends"><span>Model lower</span><span>Model higher</span></div><div className="phl-legend-classes"><span><i style={{background:NO_VALUE}}/>No {referenceName[b.reference]} value</span></div></>;
 return <div className="phl-legend glass">{body}{!zoomed?<p className="bld-legend-hint">Buildings appear as you zoom in</p>:threeD?<p className="bld-legend-hint">Block height = building height</p>:null}</div>;
}

export function BuildingPanel({b,onDistrict,onBuilding,onData}:{b:BuildingState;onDistrict:(id:string)=>void;onBuilding:(p:BuildingProps|null)=>void;onData:()=>void}){
 if(!b.summary||!b.districts||!b.shapes)return <div className="phl-empty" role="status">{b.error||'Loading building results…'}{b.error&&<button className="veg-action" onClick={()=>b.setRetry(n=>n+1)}>Try again</button>}</div>;
 const s=b.summary,p=b.building,d=b.district,shape=d&&b.shape(d.id),tabs:Record<Tab,string>={districts:'Districts',model:'Model check',parameters:'Parameters'};
 const totals=d??s.city;
 return <>
  <header className="veg-head"><h2>Building energy</h2><p>Modeled annual energy · {s.period}</p></header>
  <Segmented label="Colour" value={b.mode} options={modes} onChange={b.setMode}/>
  {b.mode==='check'&&(b.hasOrnl?<Segmented label="Against" value={b.reference} options={references} onChange={b.setReference}/>:<p className="bld-against">Against disclosed annual energy</p>)}
  <section className="veg-figure" aria-live="polite">
   {p?<><div className="veg-figure-top"><div><b>{title(p)}</b><span>{labelOf(b,p)}{p.c!=null?` · ${fmt(p.c)}% likely`:''}</span></div><button aria-label="Close building" onClick={()=>onBuilding(null)}><X size={16}/></button></div>
     {p.e!=null?<strong>{fmtEnergy(p.e)}<small>MWh/yr</small></strong>:<strong className="bld-na">Energy estimate unavailable</strong>}
     {(()=>{const text=p.e!=null?(p.eui!=null&&p.gfa!=null?`${fmt(p.eui)} kWh/m²/yr × ${fmt(p.gfa)} m² floor area`:''):unavailable(p,s.classes);return text?<p>{text}</p>:null})()}</>
   :<><div className="veg-figure-top"><div><b>{shape?shape.name:'Citywide'}</b>{shape&&<span>{shape.places}</span>}</div>{d&&<button aria-label="Back to citywide" onClick={()=>onDistrict('')}><X size={16}/></button>}</div>
     <strong>{fmtEnergy(totals.energy_gwh)}<small>GWh/yr</small></strong>
     <p>{fmt(totals.modeled_buildings)} of {fmt(totals.buildings)} buildings modeled{d?` · ${fmt(d.energy_gwh_km2,1)} GWh/km²`:''}</p></>}
  </section>
  {p&&<BuildingDetail b={b} p={p}/>}
  <details className="city-analysis"><summary>Districts & model details</summary>
  <div className="veg-tabs" role="tablist" aria-label="Building results">{(Object.keys(tabs) as Tab[]).map(t=><button key={t} role="tab" id={`bld-tab-${t}`} aria-selected={b.tab===t} aria-controls="bld-tabpanel" tabIndex={b.tab===t?0:-1} onClick={()=>b.setTab(t)} onKeyDown={(e:KeyboardEvent<HTMLButtonElement>)=>{if(e.key!=='ArrowRight'&&e.key!=='ArrowLeft')return;e.preventDefault();const order=Object.keys(tabs) as Tab[],next=order[(order.indexOf(t)+(e.key==='ArrowRight'?1:order.length-1))%order.length];b.setTab(next);(e.currentTarget.parentElement?.querySelector(`#bld-tab-${next}`) as HTMLElement)?.focus()}}>{tabs[t]}</button>)}</div>
  <div id="bld-tabpanel" role="tabpanel" aria-labelledby={`bld-tab-${b.tab}`} className="veg-tabpanel">
   {b.tab==='districts'?<DistrictList b={b} onDistrict={onDistrict} onData={onData}/>:b.tab==='model'?<ModelCheck b={b}/>:<Parameters b={b} onData={onData}/>}
  </div>
  </details>
 </>;
}

function BuildingDetail({b,p}:{b:BuildingState;p:BuildingProps}){
 const s=b.summary!,probs=probabilities(p,s.classes),colors=classColors(s.classes);
 const toR=ratio(p.e,p.r),toO=ratio(p.e,p.o),refUse=p.ref_use==null?null:classOf(s.classes,p.ref_use)?.label??String(p.ref_use);
 return <section className="bld-detail" aria-label="Selected building">
  {probs.length>0&&<ul className="bld-probs" aria-label="Use probability">{probs.map(x=><li key={x.code} className={x.code===Number(p.u)?'top':''}><span>{x.label}</span><span className="bld-prob"><i style={{width:`${x.pct}%`,background:colors.get(x.code)}}/></span><b>{fmt(x.pct)}%</b></li>)}</ul>}
  <dl className="phl-facts">
   {p.h!=null&&<div><dt>Height</dt><dd>{fmt(p.h,1)} m{p.hs!=null&&HEIGHT_SOURCE[p.hs]&&<small>{HEIGHT_SOURCE[p.hs]}</small>}</dd></div>}
   {p.fl!=null&&<div><dt>Floors</dt><dd>{fmtFloors(p.fl)}</dd></div>}
   {p.a!=null&&<div><dt>Footprint</dt><dd>{fmt(p.a)} m²</dd></div>}
   {typeof p.roof_share_2018==='number'&&<div><dt>Roof pixels, 2018</dt><dd>{percent(p.roof_share_2018)}{typeof p.observed_pixels==='number'&&<small>of {fmt(p.observed_pixels)} observed pixels</small>}</dd></div>}
   {p.gfa!=null&&<div><dt>Floor area</dt><dd>{fmt(p.gfa)} m²{p.gs!=null&&AREA_SOURCE[p.gs]&&<small>{AREA_SOURCE[p.gs]}</small>}</dd></div>}
   {p.e!=null&&<div><dt>Modeled annual energy</dt><dd>{fmt(p.e)} MWh/yr{p.eui!=null&&<small>{fmt(p.eui)} kWh/m²/yr</small>}</dd></div>}
   {p.eh!=null&&<div><dt>Height-only estimate</dt><dd>{fmt(p.eh)} MWh/yr</dd></div>}
   {p.r!=null&&<div><dt>Disclosed annual energy</dt><dd>{fmt(p.r)} MWh/yr{toR!=null&&<small>Model {ratioLabel(toR)}</small>}</dd></div>}
   {refUse&&<div><dt>{p.r!=null?'Disclosed use':'Historical land use'}</dt><dd>{refUse}</dd></div>}
   {p.o!=null&&<div><dt>ORNL annual energy</dt><dd>{fmt(p.o)} MWh/yr{toO!=null&&<small>Model {ratioLabel(toO)}</small>}</dd></div>}
   {p.ou!=null&&<div><dt>ORNL building type</dt><dd>{String(p.ou)}</dd></div>}
   {typeof p.oh==='number'&&<div><dt>ORNL height</dt><dd>{fmt(p.oh,1)} m</dd></div>}
   <div><dt>Building ID</dt><dd>{p.id}</dd></div>
  </dl>
 </section>;
}

function DistrictList({b,onDistrict,onData}:{b:BuildingState;onDistrict:(id:string)=>void;onData:()=>void}){
 const top=Math.max(...b.ranked.map(d=>d.energy_gwh_km2),1e-9);
 return <>
  <h3 className="veg-h">Modeled annual energy per km² of land</h3>
  <ol className="veg-bars" aria-label="Modeled annual energy per square kilometre, by planning district">{b.ranked.map(d=>{const shape=b.shape(d.id);
   return <li key={d.id}><button aria-pressed={b.selected===d.id} className={b.hovered===d.id?'hover':''} onMouseEnter={()=>b.setHovered(d.id)} onMouseLeave={()=>b.setHovered('')} onFocus={()=>b.setHovered(d.id)} onBlur={()=>b.setHovered('')} onClick={()=>onDistrict(b.selected===d.id?'':d.id)}>
    <span className="veg-bar-name">{shape?.name??d.id}<small>{fmtEnergy(d.energy_gwh)} GWh/yr · {fmt(d.modeled_buildings)} buildings</small></span>
    <span className="veg-bar"><i style={{width:`${d.energy_gwh_km2/top*100}%`,background:b.choropleth.colorOf(d.energy_gwh_km2)}}/></span>
    <b>{fmt(d.energy_gwh_km2,1)}</b></button></li>})}</ol>
  <div className="veg-links">
   <a href={`${buildingBase}/buildings.csv`} download><Download size={14}/>Buildings (CSV)</a>
   <a href={`${buildingBase}/districts.json`} download><Download size={14}/>Districts (JSON)</a>
   <button onClick={onData}>All data sources<ArrowUpRight size={13}/></button>
   <a href="#/method/philadelphia">Method<ArrowUpRight size={13}/></a>
  </div>
 </>;
}

const pct=percent;
function LogScatter({s,label,reference}:{s:Scatter;label:string;reference:string}){
 const pts=s.points.filter(([x,y])=>x>0&&y>0),all=pts.flat();
 const lo=Math.floor(Math.log10(Math.min(...all))),hi=Math.max(lo+1,Math.ceil(Math.log10(Math.max(...all))));
 const W=344,H=244,L=40,B=30,T=8,R=8,span=hi-lo;
 const sx=(v:number)=>L+(Math.log10(v)-lo)/span*(W-L-R),sy=(v:number)=>H-B-(Math.log10(v)-lo)/span*(H-B-T);
 const tick=(e:number)=>{const v=10**e;return v>=1e6?`${v/1e6}M`:v>=1e3?`${v/1e3}k`:String(v)};
 const ticks=Array.from({length:span+1},(_,i)=>lo+i),a=10**lo,z=10**hi;
 return <>
  <svg className="veg-scatter bld-scatter" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${label}: modeled against ${reference} annual energy for ${pts.length} buildings, log scale`}>
   {ticks.map(e=><g key={e}><line x1={L} x2={W-R} y1={sy(10**e)} y2={sy(10**e)} className="grid"/><text x={L-8} y={sy(10**e)+4} textAnchor="end">{tick(e)}</text><text x={sx(10**e)} y={H-B+18} textAnchor="middle">{tick(e)}</text></g>)}
   <line x1={sx(a)} y1={sy(a*2)} x2={sx(z/2)} y2={sy(z)} className="band"/><line x1={sx(a*2)} y1={sy(a)} x2={sx(z)} y2={sy(z/2)} className="band"/>
   <line x1={sx(a)} y1={sy(a)} x2={sx(z)} y2={sy(z)} className="diagonal"/>
   {pts.map(([x,y],i)=><circle key={i} cx={sx(x)} cy={sy(y)} r={2.6}/>)}
  </svg>
  <div className="veg-axes"><span>{reference}, MWh/yr</span><span>Modeled, MWh/yr ↑</span></div>
  <p className="bld-metrics"><span>{fmt(s.n)} buildings</span>{s.median_ape!=null&&<span>Median error {pct(s.median_ape)}</span>}{s.bias_pct!=null&&<span>Bias {s.bias_pct>0?'+':s.bias_pct<0?'−':''}{fmt(Math.abs(s.bias_pct))}%</span>}{s.mae_mwh!=null&&<span>MAE {fmt(s.mae_mwh)} MWh/yr</span>}{s.spearman!=null&&<span>Spearman {fmt(s.spearman,2)}</span>}</p>
  {s.note&&<p className="veg-note">{s.note}</p>}
 </>;
}

function ModelCheck({b}:{b:BuildingState}){
 const ev=b.evaluation,s=b.summary!,use=ev?.use,energy=ev?.energy,height=ev?.height,geometry=ev?.geometry?.ornl,ablation=energy?.ablation;
 const order=use?.per_class?.map(c=>c.code)??s.classes.map(c=>c.code),label=(code:number)=>classOf(s.classes,code)?.label??String(code);
 const abl=[['Recorded floor area',ablation?.recorded_area?.median_ape],['Height only',ablation?.height_only?.median_ape]].filter((x):x is [string,number]=>typeof x[1]==='number');
 const ablTop=Math.max(...abl.map(x=>x[1]),1e-9);
 const model=useModel(s.metadata);
 const any=use||model||hasPoints(energy?.disclosure)||hasPoints(energy?.ornl)||abl.length||(height&&height.mae_m!=null)||geometry;
 if(!any)return <p className="veg-note first">Evaluation results are not available yet.</p>;
 return <>
  {(use||model)&&<h3 className="veg-h">Use classification{use?.n_test?` · ${fmt(use.n_test)} test buildings`:''}</h3>}
  {model&&model.rows.length>0&&<dl className="phl-facts bld-model">{model.rows.map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>}
  {use&&<>
   <div className="bld-stats">{use.macro_f1!=null&&<div><b>{fmt(use.macro_f1,2)}</b><span>Macro F1{model?.baseline!=null?` · U‑Net baseline ${fmt(model.baseline,2)}`:''}</span></div>}{use.accuracy!=null&&<div><b>{pct(use.accuracy,1)}</b><span>Accuracy{use.majority_accuracy!=null?` · majority class ${pct(use.majority_accuracy,1)}`:''}</span></div>}{use.ece!=null&&<div><b>{pct(use.ece,1)}</b><span>Calibration error (ECE)</span></div>}</div>
   {use.per_class&&<div className="veg-models"><div className="veg-models-head"><span/><span>F1</span><span>Precision · recall</span></div>
    {use.per_class.map(c=><div key={c.code}><span>{label(c.code)}{c.support!=null&&<small className="bld-support">{fmt(c.support)} test buildings</small>}</span><span className="veg-meter"><i style={{width:`${c.f1*100}%`}}/><b>{fmt(c.f1,2)}</b></span><span className="bld-pr">{fmt(c.precision,2)} · {fmt(c.recall,2)}</span></div>)}</div>}
   {use.confusion&&<div className="veg-matrix bld-matrix" role="table" aria-label="Use confusion matrix, share of each reference class" style={{'--cols':order.length} as React.CSSProperties}>
    <div role="row"><span role="columnheader">Reference ↓ · model →</span>{order.map(code=><span key={code} role="columnheader">{label(code)}</span>)}</div>
    {use.confusion.map((row,i)=>{const total=row.reduce((x,y)=>x+y,0);return <div role="row" key={i}><span role="rowheader">{label(order[i])}</span>{row.map((n,j)=>{const share=total?n/total:0;return <span role="cell" key={j} className={i===j?'hit':''} style={{background:`rgba(${i===j?'143,190,224':'236,242,250'},${(.08+share*.62).toFixed(3)})`}}>{fmt(share*100)}%</span>})}</div>})}
   </div>}
   {use.split&&<p className="veg-note">{use.split}</p>}
  </>}
  {hasPoints(energy?.disclosure)&&<><h3 className="veg-h">Modeled vs disclosed annual energy</h3><LogScatter s={energy!.disclosure!} label="Disclosure check" reference="Disclosed"/></>}
  {hasPoints(energy?.ornl)&&<><h3 className="veg-h">Modeled vs ORNL Model America</h3><LogScatter s={energy!.ornl!} label="ORNL check" reference="ORNL"/></>}
  {abl.length>0&&<><h3 className="veg-h">Floor area source · median error against disclosed</h3>
   <div className="veg-models bld-ablation">{abl.map(([name,v])=><div key={name}><span>{name}</span><span className="veg-meter"><i style={{width:`${v/ablTop*100}%`}}/><b>{pct(v)}</b></span></div>)}</div></>}
  {height&&height.mae_m!=null&&<><h3 className="veg-h">Height vs {height.reference}</h3><p className="bld-metrics"><span>Mean absolute error {fmt(height.mae_m,1)} m</span><span>{fmt(height.n)} buildings</span></p></>}
  {geometry&&<><h3 className="veg-h">Geometry vs ORNL Model America</h3><dl className="phl-facts">{Object.entries(geometry).filter(([k,v])=>v!=null&&k!=='note').map(([k,v])=><div key={k}><dt>{geometryLabel(k)}</dt><dd>{geometryValue(k,v)}</dd></div>)}</dl>{typeof geometry.note==='string'&&<p className="veg-note">{geometry.note}</p>}</>}
  <div className="veg-links"><a href={`${buildingBase}/evaluation.json`} download><Download size={14}/>Evaluation (JSON)</a></div>
 </>;
}

function Parameters({b,onData}:{b:BuildingState;onData:()=>void}){
 const s=b.summary!,colors=classColors(s.classes),unmodeled=s.classes.filter(c=>c.eui_ref==null).map(c=>c.label),refs=referenceUses(s.classes).map(c=>c.label);
 const meta=(s.metadata??{}) as {eligibility?:string;calibration?:{eligibility?:string};years?:unknown},rule=meta.eligibility??meta.calibration?.eligibility;
 const eligibility=rule?`Estimated when: ${rule.replace(/\.?$/,'.').replace(/^./,c=>c.toLowerCase())}`:null,years=yearRows(meta.years);
 return <>
  <div className="bld-formula"><span>E (MWh/yr)</span>= Σ (q × EUI × footprint × floors) / 1000</div>
  <div className="bld-formula"><span>With recorded floor area</span>E = floor area × Σ (q × EUI) / 1000</div>
  <p className="veg-note">q renormalises the use probabilities over {refs.join(', ').replace(/, ([^,]*)$/,' and $1')}. EUI in kWh/m²/yr, footprint in m²; floors = max(1, round(height ÷ storey height)).</p>
  <table className="bld-params"><thead><tr><th>Use</th><th>Reference EUI<small>kWh/m²/yr</small></th><th>Storey<small>m</small></th></tr></thead>
   <tbody>{s.classes.map(c=><tr key={c.code}><td><i style={{background:colors.get(c.code)}}/>{c.label}</td><td>{c.eui_ref==null?'—':fmt(c.eui_ref)}</td><td>{c.storey_m==null?'—':fmt(c.storey_m,1)}</td></tr>)}</tbody></table>
  <p className="veg-note">{eligibility??`${unmodeled.length?`${unmodeled.join(', ')} ${unmodeled.length>1?'have':'has'} no reference EUI. `:''}Buildings without a height or enough 2018 roof pixels have no estimate.`}</p>
  {years.length>0&&<><h3 className="veg-h">Data years</h3><dl className="phl-facts bld-years">{years.map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl></>}
  {s.sources.length>0&&<><h3 className="veg-h">Sources</h3><ul className="bld-sources">{s.sources.map(x=><li key={x.url}><a href={x.url} target="_blank" rel="noreferrer">{x.label}<ArrowUpRight size={13}/></a></li>)}</ul></>}
  <div className="veg-links"><button onClick={onData}>All data sources<ArrowUpRight size={13}/></button><a href="#/method/philadelphia">Method<ArrowUpRight size={13}/></a></div>
 </>;
}

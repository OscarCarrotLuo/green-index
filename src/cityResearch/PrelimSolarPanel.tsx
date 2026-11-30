import {useEffect,useState} from 'react';
import {X} from 'lucide-react';
import {researchAsset} from '../philadelphia/assets';
import {parsePrelimSolar,PRELIM_DIR,type PrelimSolar,type PrelimScene} from './preliminarySolar';
import {PRELIM_COLORS,prelimRole} from './prelimSolarMap';

/** The preliminary product's metadata, loaded the first time the solar lens opens (and kept for the page). */
export function usePrelimSolar(city:string,active:boolean){
 const base=researchAsset(`data/${city}/${PRELIM_DIR}`);
 const [s,setS]=useState<{data:PrelimSolar|null;error:string}>({data:null,error:''});
 useEffect(()=>{if(!active||s.data)return;const abort=new AbortController();
  fetch(`${base}/metadata.json`,{signal:abort.signal}).then(r=>{if(!r.ok||!/json/.test(r.headers.get('content-type')??''))throw Error('Preliminary solar map is not published.');return r.json()})
   .then(raw=>setS({data:parsePrelimSolar(raw,city),error:''})).catch(e=>{if(e.name!=='AbortError')setS({data:null,error:(e as Error).message})});
  return()=>abort.abort()},[active,base,city,s.data]);
 return {...s,base};
}

/** Simple labels: what was predicted, where, and from which imagery; no citywide coverage value for a preliminary map. */
const fmt=(n:number)=>n.toLocaleString('en-US');
const pctOf=(v:number|null)=>v==null?null:`${(v*100).toFixed(1)}%`;
export function PrelimSolarPanel({p,base,error,scene,onScene,onFrame,shown,onShown}:{p:PrelimSolar|null;base:string;error:string;scene:PrelimScene|null;onScene:(s:PrelimScene|null)=>void;onFrame:()=>void;shown:string[];onShown:(id:string,on:boolean)=>void}){
 if(!p)return <div className="phl-empty" role="status">{error||'Loading preliminary solar map…'}</div>;
 return <>
  <header className="veg-head"><h2>Rooftop solar</h2><p><span className="prelim-badge">Preliminary</span>{p.imageryYear!=null&&` · ${p.imageryYear}`}</p></header>
  <section className="veg-figure">
   <div className="veg-figure-top"><div><b>{scene?scene.label:p.label}</b>{scene?.note&&<span>{scene.note[0].toUpperCase()+scene.note.slice(1)}</span>}</div>{scene&&<button aria-label="Back to the whole product" onClick={()=>{onScene(null);onFrame()}}><X size={16}/></button>}</div>
   {scene?scene.pixels!=null&&<strong>{fmt(scene.pixels)}<small> flagged pixels</small></strong>:p.headline&&<p className="prelim-headline">{p.headline}</p>}
  </section>
  {p.preview&&!scene&&<figure className="prelim-preview"><img src={`${base}/${p.preview.path}`} alt={p.preview.label||'Preliminary prediction example'} loading="lazy"/>{p.preview.label&&<figcaption>{p.preview.label}</figcaption>}</figure>}
  <div className="phl-legend"><div className="phl-legend-classes">{p.layers.filter(l=>l.defaultVisible||shown.includes(l.id)).map(l=>{const r=prelimRole(l.id),c=PRELIM_COLORS[r];
   return <span key={l.id} title={l.meaning||undefined}><i style={/district/.test(l.id)?{background:`linear-gradient(90deg,#2a2f36,${PRELIM_COLORS.pv})`}:r==='site'?{background:'transparent',boxShadow:`inset 0 0 0 2px ${c}`,borderRadius:'50%'}:r==='coverage'?{background:`${c}22`,outline:`1.5px dashed ${c}`,outlineOffset:-1.5}:{background:c}}/>{l.label}</span>})}</div>
   {p.layers.filter(l=>!l.defaultVisible).map(l=><button key={l.id} className="prelim-toggle" aria-pressed={shown.includes(l.id)} onClick={()=>onShown(l.id,!shown.includes(l.id))}>{shown.includes(l.id)?'Hide':'Show'} {l.label.toLowerCase()}</button>)}
   {p.layers.some(l=>l.minZoom>=12)&&<small className="phl-legend-note">Some layers appear closer in: {p.layers.filter(l=>l.minZoom>=12).map(l=>`${l.label} from zoom ${l.minZoom}`).join(' · ')}.</small>}</div>
  {p.scenes.length>0&&<details className="city-analysis" open={p.scenes.length<=12}><summary>{p.scenes.length===1?'Sample':`${p.scenes.length} sample places`}</summary>
   <div className="prelim-scenes">{p.scenes.map(s=><button key={s.id} aria-pressed={scene?.id===s.id} onClick={()=>onScene(scene?.id===s.id?null:s)}>{s.label}</button>)}</div>
   {scene&&(scene.credit||!scene.image)&&<small className="phl-legend-note">{scene.image?scene.credit:'No original photo for this sample; its outlines sit on the context imagery.'}</small>}</details>}
  <details className="city-analysis"><summary>Scope and model</summary>
   {p.interpretation&&<p className="veg-note first">{p.interpretation} Not a citywide coverage measure.</p>}
   {p.metrics&&<p className="prelim-metrics">{p.metrics.scope||'Held-out sample'}: precision {pctOf(p.metrics.precision)}{p.metrics.recall!=null&&`, recall ${pctOf(p.metrics.recall)}`}{p.metrics.iou!=null&&`, IoU ${p.metrics.iou.toFixed(2)}`}. Not comparable with the citywide maps.</p>}
   <ul className="prelim-facts">{[...p.model,...p.coverage].map((x,i)=><li key={i}>{x}</li>)}</ul>{p.credit&&<small className="phl-legend-note">Imagery: {p.credit}</small>}</details>
 </>;
}

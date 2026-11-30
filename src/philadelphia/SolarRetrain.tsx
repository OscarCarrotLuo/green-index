import {useEffect,useRef,useState,type FormEvent} from 'react';
import {ChevronLeft,ChevronRight,Download,MapPin} from 'lucide-react';
import {solarRetrainBase as base} from './assets';
import {Segmented} from './Vegetation';
import {fmt,m2,PV_COLOR} from './solarModel';
import {shortSha} from './solarCityModel';
import {parseRetrainSummary,parseReview,parseRetrainEvaluation,filterReview,countBy,indexOfRank,pageOf,pageCount,usage,usageCounts,developmentChips,reasonLabel,metric,signedPct,
 CLASS_LABEL,SOURCE_LABEL,USAGE_LABEL,ALL,
 type RetrainSummary,type RetrainEvaluation,type ErrorReduction,type ReviewChip,type ReviewFilter,type ReviewClass,type ReviewSource,type RunMetrics,type Run} from './solarRetrainModel';

const PAGE=12;
type Detail={review:ReviewChip[];evaluation:RetrainEvaluation;reduction:ErrorReduction|null;pixelLabels:string|null};

/** The retrained-model comparison, published apart from any citywide map. The summary loads with the panel; the rest with Model check. */
export function useSolarRetraining(active:boolean,detail:boolean){
 const [summary,setSummary]=useState<RetrainSummary|null>(null),[missing,setMissing]=useState(false),[data,setData]=useState<Detail|null>(null),[error,setError]=useState('');
 // A dev server answers a missing file with the app shell, so non-JSON counts as not published.
 const get=(url:string,signal:AbortSignal)=>fetch(url,{signal}).then(r=>{if(!r.ok||!r.headers.get('content-type')?.includes('json'))throw Object.assign(Error(url),{status:r.ok?404:r.status});return r.json()});
 useEffect(()=>{if(!active||summary||missing)return;const abort=new AbortController();
  get(`${base}/summary.json`,abort.signal).then(s=>setSummary(parseRetrainSummary(s))).catch(e=>{if(e.name!=='AbortError')setMissing(true)});return()=>abort.abort()},[active,summary,missing]);
 useEffect(()=>{if(!detail||!summary||data)return;const abort=new AbortController();setError('');const optional=(url:string)=>get(url,abort.signal).catch(e=>{if(e.name==='AbortError')throw e;return null});
  Promise.all([get(`${base}/review.json`,abort.signal),get(`${base}/evaluation.json`,abort.signal),optional(`${base}/error_reduction.json`),optional(`${base}/annotation_protocol.json`)])
   .then(([r,e,x,p])=>setData({review:parseReview(r),evaluation:parseRetrainEvaluation(e),reduction:x,pixelLabels:typeof p?.pixel_annotator==='string'?p.pixel_annotator:null}))
   .catch(e=>{if(e.name!=='AbortError')setError('The model comparison could not load.')});
  return()=>abort.abort()},[detail,summary,data]);
 return {summary:missing?null:summary,data,error};
}
export type Retraining=ReturnType<typeof useSolarRetraining>;

/** Which published model the map uses, by checkpoint. */
export function mapModel(r:Retraining,checkpoint:string|undefined){
 const e=r.data?.evaluation;
 if(!r.summary||!checkpoint)return null;
 if(checkpoint===r.summary.model.checkpoint_sha256)return 'v2';
 return !e||checkpoint===e.baseline.checkpoint_sha256?'v1':null;
}

function Rows({v1,v2}:{v1:RunMetrics;v2:RunMetrics}){
 const top=Math.max(v1.iou??0,v2.iou??0,1e-9);
 return <div className="veg-models sol-compare"><div className="veg-models-head"><span/><span>IoU</span><span>Precision · Recall · PV area bias</span></div>
  {([['v1','Queens-trained',v1],['v2','Philadelphia-tuned',v2]] as const).map(([k,label,m])=><div key={k} className={k==='v2'?'chosen':undefined}>
   <span>{k}<small className="research-support">{label}</small></span>
   <span className="veg-meter"><i style={{width:`${(m.iou??0)/top*100}%`}}/><b>{metric(m.iou)}</b></span>
   <span className="research-pr">{metric(m.precision)} · {metric(m.recall)} · {signedPct(m.pv_area_bias_fraction)}</span></div>)}
 </div>;
}

/** v1 against v2 on what was actually evaluated, with how each benchmark relates to training. */
export function RetrainComparison({r,checkpoint,overlap,reviewed}:{r:Retraining;checkpoint?:string;overlap?:{pv_m2:number;total_m2:number};reviewed?:boolean}){
 const s=r.summary!,d=r.data!,e=d.evaluation,v1:Run=e.baseline,v2:Run=e.retrained,dev=developmentChips(e,d.review),use=usageCounts(d.review),map=mapModel(r,checkpoint);
 const users=d.review.filter(x=>x.review_source==='user').length,test=d.reduction?.local_test_non_pv,all=d.reduction?.all_reviewed_non_pv;
 const rows=([['v1 · Queens-trained',`${shortSha(v1.checkpoint_sha256)} · threshold ${fmt(v1.threshold,2)}${map==='v1'?' · current map':''}`],
  ['v2 · Philadelphia-tuned',`${shortSha(v2.checkpoint_sha256)} · threshold ${fmt(v2.threshold,2)}${s.model.selected_epoch!=null?` · epoch ${fmt(s.model.selected_epoch)}`:''}${map==='v2'?' · current map':''}`],
  ['Training','Fine-tuned from v1 on Philadelphia labels, with Queens replay'],
  ['Object labels',`${fmt(users)} by the author · ${fmt(d.review.length-users)} by AI review`],
  ['Pixel labels',d.pixelLabels?'AI-assisted outlines':null],
  ['Trained or selected on',`${fmt(dev.reviewedFit)} cores (${fmt(use.fit)} train · ${fmt(use.selection)} validation) + ${fmt(dev.otherFit)} earlier sites`],
  ['Map PV on those cores',overlap?`${m2(overlap.pv_m2)} of ${m2(overlap.total_m2)}`:null],
  ['Not trained on',`${fmt(use.object_only)} without pixel labels · ${fmt(use.excluded)} uncertain`]] as [string,string|null|undefined][]).filter((x):x is [string,string]=>!!x[1]);
 const still=test?.cores_still_predicted_ge_1m2??0;
 return <>
  <div className="sol-verdict" role="note">{map==='v2'&&reviewed?<><b>The map shows the retrained v2 model, with reviewed corrections</b><p>Author-rejected non-PV features (AI-traced boundaries) were removed from its output; the model was not retrained. Scores below are baseline, measured before these corrections, and compare v1 on v1's 408 detections.</p></>
   :map==='v2'?<><b>The map shows the retrained v2 model</b><p>Compared below with v1 on v1's 408 detections.</p></>
   :<><b>The map shows the v1 model</b><p>A retrained v2 is compared below; its citywide map is not published yet.</p></>}</div>
  <h3 className="veg-h">Model change</h3>
  <dl className="phl-facts research-model">{rows.map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
  <h3 className="veg-h">Philadelphia development test · {fmt(dev.testChips)} chips</h3>
  <Rows v1={v1.local.test.metrics} v2={v2.local.test.metrics}/>
  <p className="veg-note">{fmt(dev.reviewedTest)} cores and {fmt(dev.otherTest)} sites held out from training. Earlier runs scored them too, so this is not a blind test. Scores cover labelled pixels only, not citywide accuracy.</p>
  <h3 className="veg-h">Queens fixed benchmark · reused</h3>
  <Rows v1={v1.queens_fixed_benchmark} v2={v2.queens_fixed_benchmark}/>
  {(test||all)&&<><h3 className="veg-h">v1 false positives removed</h3>
   <p className="research-metrics">{test&&<span>{fmt(test.cores)} test cores: {fmt(test.original_false_positive_pixels)} → {fmt(test.retained_original_false_positive_pixels)} pixels{still>0&&`; ${fmt(still)} ${still===1?'core still has':'cores still have'} ≥ 1 m² of new PV elsewhere`}</span>}
    {all&&<span>All {fmt(all.cores)} non-PV cores, training included: {fmt(all.removed_fraction*100,1)}% removed</span>}</p></>}
 </>;
}

type Overlay='retrained'|'baseline'|'none';
/** All 408 reviewed cores in their original rank order: filters, direct jumps by rank, v1/v2 overlays. */
export function ReviewGallery({r,where,onShow,request}:{r:Retraining;where:(area:string|null|undefined)=>string;onShow:(x:{center:[number,number]})=>void;request?:{rank:number;n:number}|null}){
 const s=r.summary!,chips=r.data!.review;
 const [filter,setFilter]=useState<ReviewFilter>(ALL),[page,setPage]=useState(0),[rank,setRank]=useState(1),[overlay,setOverlay]=useState<Overlay>('retrained'),[go,setGo]=useState('');
 const list=filterReview(chips,filter),pages=pageCount(list.length,PAGE),shown=list.slice(page*PAGE,page*PAGE+PAGE);
 // The selection is always on the visible page: the chosen rank when it is there, otherwise the page's first core; none when nothing matches.
 const current:ReviewChip|null=shown.find(x=>x.rank===rank)??shown[0]??null,classes=countBy(chips,x=>x.class_name),sources=countBy(chips,x=>x.review_source);
 const goPage=(n:number)=>{setPage(n);const first=list[n*PAGE];if(first)setRank(first.rank)};
 const change=(patch:Partial<ReviewFilter>)=>{setFilter(f=>({...f,...patch}));setPage(0)};
 // A jump clears the filters so the rank is always on screen.
 const jump=(n:number)=>{if(indexOfRank(chips,n)<0)return;setFilter(ALL);setPage(pageOf(n-1,PAGE));setRank(n);setGo('')};
 const submit=(e:FormEvent)=>{e.preventDefault();jump(Number(go))};
 // A chip elsewhere on the page can open its review here.
 const head=useRef<HTMLHeadingElement>(null);
 useEffect(()=>{if(!request)return;jump(request.rank);head.current?.scrollIntoView({block:'start',behavior:'smooth'})},[request]);
 const named=[s.user_confirmed_positive_rank,s.excluded_uncertain_rank].filter((n):n is number=>typeof n==='number'&&n>=1&&n<=chips.length);
 const image=!current?null:overlay==='retrained'?current.retrained:overlay==='baseline'?current.baseline:null,user=current?.review_source==='user';
 return <>
  <h3 className="veg-h" ref={head}>Review of the {fmt(chips.length)} v1 detections</h3>
  <p className="veg-note">In original rank order. Each label describes the original detected object only.</p>
  <Segmented label="Judgement" value={filter.judgement} options={{all:`All ${fmt(chips.length)}`,pv_visible:`PV ${fmt(classes.pv_visible??0)}`,non_pv_visible:`Not PV ${fmt(classes.non_pv_visible??0)}`,uncertain:`Uncertain ${fmt(classes.uncertain??0)}`} as Record<'all'|ReviewClass,string>} onChange={j=>change({judgement:j})}/>
  <Segmented label="Review" value={filter.source} options={{all:'All',user:`Author ${fmt(sources.user??0)}`,ai:`AI ${fmt(sources.ai??0)}`} as Record<'all'|ReviewSource,string>} onChange={x=>change({source:x})}/>
  <form className="sol-jump" onSubmit={submit}>
   <label>Go to #<input type="number" inputMode="numeric" min={1} max={chips.length} value={go} onChange={e=>setGo(e.target.value)} aria-label={`Review rank, 1 to ${chips.length}`}/></label>
   <button type="submit" disabled={!go}>Go</button>
   {named.map(n=><button type="button" key={n} aria-pressed={rank===n} onClick={()=>jump(n)}>#{n} · {CLASS_LABEL[chips[n-1].class_name]}</button>)}
  </form>
  {shown.length?<div className="veg-thumbs sol-thumbs sol-review-thumbs">{shown.map(x=><button key={x.id} aria-pressed={x.rank===current?.rank} aria-label={`Rank ${x.rank}, ${CLASS_LABEL[x.class_name]}, ${SOURCE_LABEL[x.review_source]}`} onClick={()=>setRank(x.rank)}>
   <img src={`${base}/${x.rgb}`} alt="" loading="lazy"/><small>#{x.rank} · {CLASS_LABEL[x.class_name]}{x.review_source==='user'&&<em> · Author</em>}</small></button>)}</div>
   :<p className="veg-note">No reviewed cores match these filters.</p>}
  <div className="sol-pager"><button aria-label="Previous page" disabled={page===0} onClick={()=>goPage(page-1)}><ChevronLeft size={15}/></button>
   <span>{list.length?`#${shown[0]?.rank}–#${shown.at(-1)?.rank} · page ${fmt(page+1)} of ${fmt(pages)} · ${fmt(list.length)} ${list.length===1?'core':'cores'}`:'0 cores'}</span>
   <button aria-label="Next page" disabled={page>=pages-1} onClick={()=>goPage(page+1)}><ChevronRight size={15}/></button></div>
  {current&&<>
  <Segmented label="Overlay" value={overlay} options={{retrained:'v2',baseline:'v1',none:'Image only'}} onChange={setOverlay}/>
  <figure className="veg-diff sol-review"><div><img src={`${base}/${current.rgb}`} alt={`Reviewed core #${current.rank}, ${where(current.area_id)}`}/>{image&&<img src={`${base}/${image}`} alt=""/>}</div>
   <figcaption><span>{image&&<><i style={{background:PV_COLOR}}/>Predicted PV · {overlay==='retrained'?'v2':'v1'}</>}</span><b>#{current.rank} · {where(current.area_id)}</b></figcaption></figure>
  <dl className="phl-facts sol-review-facts">
   <div><dt>Judgement</dt><dd>{user?CLASS_LABEL[current.class_name]:`${CLASS_LABEL[current.class_name]} · ${reasonLabel(current.reason)}`}</dd></div>
   <div><dt>Review</dt><dd>{SOURCE_LABEL[current.review_source]}</dd></div>
   <div><dt>In v2</dt><dd>{USAGE_LABEL[usage(current)]}</dd></div>
   <div><dt>Predicted PV here</dt><dd>v1 {m2(current.old_m2)} → v2 {m2(current.new_m2)}</dd></div>
  </dl>
  {/* The author's decision is already in the facts above, so only the AI's own note is shown; for author-reviewed cores it is the earlier reading. */}
  {!user&&current.note&&<p className="veg-note">{current.note}</p>}
  {user&&<p className="veg-note sol-earlier-note">Earlier AI review: {reasonLabel(current.reason).toLowerCase()}{current.original_ai_note?`. ${current.original_ai_note}`:''}</p>}
  </>}
  <div className="veg-links">{current&&<button onClick={()=>onShow(current)}><MapPin size={13}/>Show on map</button>}
   <a href={`${base}/candidate_comparison.csv`} download><Download size={14}/>Review (CSV)</a>
   <a href={`${base}/evaluation.json`} download><Download size={14}/>Evaluation (JSON)</a>
   <a href={`${base}/Solar_Retraining_Philadelphia.ipynb`} download><Download size={14}/>Notebook</a></div>
 </>;
}

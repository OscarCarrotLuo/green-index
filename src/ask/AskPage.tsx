import {useEffect,useRef,useState,type FormEvent} from 'react';
import {ArrowUpRight,MapPin,RotateCcw} from 'lucide-react';
import {actionHref,formatValue,rowLayout,siteHref,type Answer,type FollowUp,type MapAction,type Preset,type Presets,type Row} from './askModel';
import {ask,loadPresets,type HistoryTurn} from './agent';
import {requestMap,setDraft,updateSession,useDraft,useFocusTick,useSession,type Turn} from './store';

// Ask Atlas (#/ask): one question field, suggested questions and the answers below it, newest first. Each answer carries a compact comparison,
// its sources and links into the maps. The page is in English; a question typed in Chinese is still understood and answered in English. The
// conversation and the draft live in the shared store, so they survive a visit to a map and the header field shows the same draft.
const BASE=import.meta.env.BASE_URL;
const ERROR:Record<NonNullable<Turn['error']>,string>={
 offline:'This question needs the Ask Atlas service, which is not connected here. Try a suggested question:',
 model:'This question needs the language model, which is not set up on this server. Try a suggested question:',
 timeout:'Ask Atlas took too long to answer. Ask again, or try a suggested question:',
 empty:'Ask Atlas could not form an answer to that. Try a suggested question:',
 busy:'Ask Atlas is busy. Try again shortly, or choose a suggested question:',
 limited:'Today’s model limit has been reached. Suggested questions and common data queries still work:',
};
let handledFocus=0;
const patch=(id:number,p:Partial<Turn>)=>updateSession(s=>({...s,turns:s.turns.map(t=>t.id===id?{...t,...p}:t)}));

export default function AskPage(){
 const draft=useDraft(),focusTick=useFocusTick(),{turns,context}=useSession();
 const [presets,setPresets]=useState<Presets|null|undefined>(undefined);
 const field=useRef<HTMLInputElement>(null),results=useRef<HTMLElement>(null),ctrls=useRef(new Set<AbortController>());
 useEffect(()=>{loadPresets().then(setPresets)},[]);
 // The header field asks for focus here (once per request), with the caret after what was typed; a direct visit does not grab focus.
 useEffect(()=>{if(focusTick===handledFocus)return;handledFocus=focusTick;const el=field.current;if(!el)return;el.focus({preventScroll:true});const n=el.value.length;el.setSelectionRange(n,n)},[focusTick]);

 const run=(o:{question?:string;presetId?:string;text:string})=>{
  const id=Date.now()+Math.random(),c=new AbortController();ctrls.current.add(c);
  const history:HistoryTurn[]=turns.flatMap(t=>t.answer?[{role:'user',content:t.text},{role:'assistant',content:t.answer.answer}] as HistoryTurn[]:[]);
  updateSession(s=>({...s,turns:[...s.turns,{id,text:o.text,status:'loading'}]}));
  requestAnimationFrame(()=>results.current?.scrollIntoView({block:'start',behavior:'smooth'}));
  // The session store keeps the result even if the page was left meanwhile.
  ask({question:o.question,presetId:o.presetId,language:'en',context,history,signal:c.signal}).then(r=>{ctrls.current.delete(c);if(c.signal.aborted)return;
   if('answer' in r){const a=r.answer;updateSession(s=>({...s,context:a.context,turns:s.turns.map(t=>t.id===id?{...t,status:'done',answer:a}:t)}))}
   else patch(id,{status:'error',error:r.error})});
 };
 const submit=(e:FormEvent)=>{e.preventDefault();const t=draft.trim();if(!t)return;setDraft('');run({question:t,text:t})};
 const preset=(p:Preset)=>run({presetId:p.id,question:p.question.en,text:p.question.en});
 const follow=(f:FollowUp)=>{const p=f.presetId?presets?.items.find(x=>x.id===f.presetId):undefined;if(p)preset(p);else run({question:f.question,text:f.question})};
 const reset=()=>{ctrls.current.forEach(c=>c.abort());ctrls.current.clear();updateSession(()=>({turns:[]}));field.current?.focus()};
 // A map action asks the city map to apply its metric and districts, then opens it; a page action (Data, Methodology) opens that page.
 const go=(a:MapAction)=>{if(a.city)requestMap({city:a.city,layer:a.layer??'vegetation',metric:a.metric,districtIds:a.districtIds??[],bounds:a.bounds});location.hash=actionHref(a)};
 const chips=(list?:Preset[])=>list&&<ul className="ask-chips">{list.map(p=><li key={p.id}><button type="button" className="ask-chip" onClick={()=>preset(p)}>{p.question.en}</button></li>)}</ul>;

 return <main className="page ask-page">
  <section className="ask-hero" aria-labelledby="ask-h">
   <h1 id="ask-h">Ask Atlas</h1>
   <p className="ask-lede">Greenery, tree canopy and rooftop solar in 16 U.S. study areas.</p>
   <form className="ask-form frost-smoke" onSubmit={submit}>
    <input ref={field} value={draft} onChange={e=>setDraft(e.target.value)} placeholder="Ask a question" aria-label="Your question" maxLength={300} enterKeyHint="send" autoComplete="off"/>
    <button type="submit" disabled={!draft.trim()}>Ask</button>
   </form>
   {presets===undefined?<p className="ask-wait">Loading questions…</p>:presets?chips(presets.items):<p className="ask-note">Suggested questions are not available here.</p>}
   <p className="ask-foot">Answers draw on the atlas's published measures. <a href="#/data">Or open a city map.</a></p>
  </section>
  {turns.length>0&&<section ref={results} className="ask-results" aria-label="Answers" aria-live="polite">
   <div className="ask-results-head"><button type="button" className="ask-reset" onClick={reset}><RotateCcw size={14}/>Start over</button></div>
   <ol className="ask-turns">{[...turns].reverse().map(t=><li key={t.id} className="ask-turn">
    <p className="ask-q">{t.text}</p>
    {t.status==='loading'&&<p className="ask-wait" role="status">Looking it up…</p>}
    {t.status==='error'&&<div className="ask-error"><p>{ERROR[t.error!]}</p>{chips(presets?.items.slice(0,4))}</div>}
    {t.answer&&<AnswerCard a={t.answer} onAction={go} onFollow={follow}/>}
   </li>)}</ol>
  </section>}
 </main>;
}

function AnswerCard({a,onAction,onFollow}:{a:Answer;onAction:(x:MapAction)=>void;onFollow:(f:FollowUp)=>void}){
 return <article className="ask-answer">
  <h2>{a.title}</h2>
  {a.answer.split(/\n+/).filter(Boolean).map((p,i)=><p key={i}>{p}</p>)}
  <Rows rows={a.rows}/>
  {a.sources.length>0&&<p className="ask-sources"><span>Sources</span>{a.sources.map(s=>{const internal=s.href.startsWith('#/');
   return <a key={s.href+s.label} href={siteHref(BASE,s.href)} {...internal?{}:{target:'_blank',rel:'noreferrer'}}>{s.label}{s.year?`, ${s.year}`:''}{!internal&&<ArrowUpRight size={12}/>}</a>})}</p>}
  {a.actions.length>0&&<div className="ask-actions">{a.actions.map(x=><button key={x.href+x.label} type="button" onClick={()=>onAction(x)}>{x.href.startsWith('#/city/')?<MapPin size={14}/>:<ArrowUpRight size={14}/>}{x.label}</button>)}</div>}
  {a.followUps.length>0&&<ul className="ask-chips ask-follow">{a.followUps.map(f=><li key={f.label}><button type="button" className="ask-chip" onClick={()=>onFollow(f)}>{f.label}</button></li>)}</ul>}
 </article>;
}

/** The answer's comparison: bars for one shared measure, a small table for several. */
function Rows({rows}:{rows:Row[]}){
 const l=rowLayout(rows);
 if(l.kind==='none')return null;
 if(l.kind==='bars')return <figure className="ask-bars"><figcaption>{l.label}</figcaption><ol>{rows.map(r=>{const m=r.metrics[0];if(!m)return null;
  return <li key={r.id}><span>{r.label}</span><span className="bar-track"><i style={{width:`${l.max>0?Math.max(2,m.value/l.max*100):0}%`}}/></span><b>{formatValue(m)}</b></li>})}</ol></figure>;
 return <div className="ask-table-wrap"><table className="ask-table"><thead><tr><th scope="col"><span className="sr-only">Area</span></th>{l.metrics.map(m=><th key={m.key} scope="col">{m.label}</th>)}</tr></thead>
  <tbody>{rows.map(r=><tr key={r.id}><th scope="row">{r.label}</th>{l.metrics.map(k=>{const m=r.metrics.find(x=>x.key===k.key);return <td key={k.key}>{m?formatValue(m):'—'}</td>})}</tr>)}</tbody></table></div>;
}

import {asAnswer,parsePresets,type Answer,type Context,type Knowledge,type Lang,type Presets,type QueryModule} from './askModel';

// Where answers come from: a preset's published answer, then Codex's browser-safe query module over knowledge.json, then the local API
// (only for questions the data cannot answer). On a hosted page without an API, presets and local answers still work.
const BASE=import.meta.env.BASE_URL;
const ENDPOINT=(import.meta.env.VITE_ATLAS_AGENT_URL as string|undefined)||'/api/atlas';
// Codex publishes agent/query.mjs; until it exists the glob is empty and typed questions go to the API.
const QUERY=import.meta.glob('../../agent/query.mjs') as Record<string,()=>Promise<QueryModule>>;

let presets:Promise<Presets|null>|null=null,knowledge:Promise<Knowledge|null>|null=null,query:Promise<QueryModule|null>|null=null;
const json=(path:string)=>fetch(`${BASE}${path}`).then(r=>r.ok?r.json():null).catch(()=>null);
export const loadPresets=()=>presets??=json('data/agent/presets.json').then(parsePresets);
const loadKnowledge=()=>knowledge??=json('data/agent/knowledge.json');
const loadQuery=()=>query??=(Object.values(QUERY)[0]?.().catch(()=>null)??Promise.resolve(null));

export type HistoryTurn={role:'user'|'assistant';content:string};
export type Result={answer:Answer}|{error:'offline'|'model'|'timeout'|'empty'|'busy'|'limited'};
/** One question: a preset id answers from the published preset; a typed question is answered locally when the data can, else by the API. */
export async function ask({question,presetId,language,context,history,signal}:{question?:string;presetId?:string;language:Lang;context?:Context;history:HistoryTurn[];signal:AbortSignal}):Promise<Result>{
 if(presetId){const p=(await loadPresets())?.items.find(x=>x.id===presetId);if(p)return {answer:p.answers[language]}}
 const [k,q]=await Promise.all([loadKnowledge(),loadQuery()]);
 if(k&&q){try{const a=asAnswer(q.answerQuestion(k,{question,presetId,language,context}));if(a)return {answer:a}}catch{/* fall through to the API */}}
 // The API, with a 20 s limit; the caller's signal also cancels it (a newer question or closing the panel).
 const ctrl=new AbortController(),t=setTimeout(()=>ctrl.abort('timeout'),20000),stop=()=>ctrl.abort('cancel');signal.addEventListener('abort',stop);
 try{
  const r=await fetch(`${ENDPOINT}/ask`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({question,presetId,language,context,history:history.slice(-6)}),signal:ctrl.signal});
  if(r.status===429){const error=await r.json().catch(()=>({}));return {error:error.error==='daily_model_limit'?'limited':'busy'}}
  if(r.status===503)return {error:'model'};if(!r.ok)return {error:'offline'};
  const a=asAnswer(await r.json().catch(()=>null));return a?{answer:a}:{error:'empty'};
 }catch{return {error:ctrl.signal.reason==='timeout'?'timeout':'offline'}}
 finally{clearTimeout(t);signal.removeEventListener('abort',stop)}
}

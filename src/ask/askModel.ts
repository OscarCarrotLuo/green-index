// Ask Atlas: the shared answer contract (outputs/ask_atlas_2026-12-01/FRONTEND_HANDOFF.md) and the pure helpers the panel uses. No React
// here, so tests read the real preset file. Answers come from Codex's presets, its browser-safe query module, or its local API.

export type Lang='en'|'zh';
export type Context={city?:string;districtIds?:string[];metric?:string};
export type Metric={key:string;label:string;value:number;unit:string};
export type Row={id:string;label:string;city:string;metrics:Metric[]};
export type Source={label:string;href:string;year?:string};
export type MapAction={label:string;href:string;city?:string;layer?:'vegetation'|'solar';metric?:string;districtIds?:string[];bounds?:[[number,number],[number,number]]};
export type FollowUp={label:string;question:string;presetId?:string};
export type Answer={version:1;title:string;answer:string;language:Lang;rows:Row[];sources:Source[];actions:MapAction[];followUps:FollowUp[];context:Context;engine:'preset'|'data'|'ai'};
export type Preset={id:string;category:string;question:{en:string;zh:string};answers:{en:Answer;zh:Answer}};
export type Presets={version:1;updatedAt:string;items:Preset[]};
export type Knowledge=Record<string,unknown>;
/** The browser-safe query module Codex publishes at agent/query.mjs. */
export type QueryModule={answerQuestion:(k:Knowledge,q:{question?:string;presetId?:string;language?:Lang;context?:Context})=>Answer|null};

const isObj=(v:unknown):v is Record<string,any>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const str=(v:unknown)=>typeof v==='string';

/** An answer the panel can draw: the required fields present, lists defaulting to empty. Anything else is refused (null). */
export function asAnswer(raw:unknown):Answer|null{
 if(!isObj(raw)||!str(raw.title)||!str(raw.answer))return null;
 const list=(v:unknown)=>Array.isArray(v)?v:[];
 const rows=list(raw.rows).filter((r:any)=>isObj(r)&&str(r.label)&&Array.isArray(r.metrics)).map((r:any)=>({...r,metrics:r.metrics.filter((m:any)=>isObj(m)&&str(m.label)&&typeof m.value==='number'&&Number.isFinite(m.value))}));
 return {version:1,title:raw.title,answer:raw.answer,language:raw.language==='zh'?'zh':'en',rows,
  sources:list(raw.sources).filter((s:any)=>isObj(s)&&str(s.label)&&str(s.href)&&safeHref(s.href)),
  actions:list(raw.actions).filter((a:any)=>isObj(a)&&str(a.label)&&str(a.href)&&a.href.startsWith('#/')),
  followUps:list(raw.followUps).filter((f:any)=>isObj(f)&&str(f.label)&&str(f.question)),
  context:isObj(raw.context)?raw.context as Context:{},engine:raw.engine==='ai'||raw.engine==='data'?raw.engine:'preset'};
}
/** The preset file, or null when it is missing or malformed. Items without both languages are left out. */
export function parsePresets(raw:unknown):Presets|null{
 if(!isObj(raw)||!Array.isArray(raw.items))return null;
 const items=raw.items.filter((p:any)=>isObj(p)&&str(p.id)&&isObj(p.question)&&str(p.question.en)&&str(p.question.zh)&&isObj(p.answers)&&asAnswer(p.answers.en)&&asAnswer(p.answers.zh))
  .map((p:any)=>({...p,answers:{en:asAnswer(p.answers.en)!,zh:asAnswer(p.answers.zh)!}}));
 return {version:1,updatedAt:str(raw.updatedAt)?raw.updatedAt:'',items};
}
/** Links an answer may show: site routes, published data paths and https pages. Script, data and protocol-relative URLs are refused. */
export const safeHref=(h:string)=>/^#\//.test(h)||/^https:\/\//.test(h)||/^(data|research|fonts)\//.test(h);
/** A site link: data paths sit under the site base; routes and https pages are used as they are. */
export const siteHref=(base:string,h:string)=>/^(data|research|fonts)\//.test(h)?`${base}${h}`:h;

/** Preserve small rooftop-PV shares to three decimals; ordinary vegetation and other values retain their existing format. */
export function formatValue(m:{key?:string;value:number;unit:string}){
 const u=m.unit?.trim()??'',digits=m.key==='solar_cover_pct'?3:1,v=Math.abs(m.value)>=1000?Math.round(m.value).toLocaleString('en-US'):m.value.toFixed(digits);
 return !u?v:u==='%'?`${v}%`:`${v} ${u}`;
}
/** How to draw an answer's rows: one shared metric as bars, several metrics as a small table, nothing when there are no rows. */
export function rowLayout(rows:Row[]):{kind:'none'}|{kind:'bars';key:string;label:string;max:number}|{kind:'table';metrics:{key:string;label:string}[]}{
 if(!rows.length)return {kind:'none'};
 const keys=[...new Set(rows.flatMap(r=>r.metrics.map(m=>m.key)))];
 if(keys.length===1){const ms=rows.map(r=>r.metrics[0]).filter(Boolean);return {kind:'bars',key:keys[0],label:ms[0]?.label??keys[0],max:Math.max(...ms.map(m=>m.value),0)}}
 return {kind:'table',metrics:keys.map(k=>({key:k,label:rows.flatMap(r=>r.metrics).find(m=>m.key===k)?.label??k}))};
}

/* ---------- Map actions: carried in the address so the view survives navigation and reload ---------- */
export type MapRequest={city:string;layer:'vegetation'|'solar';metric?:string;districtIds:string[];bounds?:[[number,number],[number,number]]};
const okBounds=(b:unknown):b is [[number,number],[number,number]]=>Array.isArray(b)&&b.length===2&&b.every(p=>Array.isArray(p)&&p.length===2&&p.every(n=>typeof n==='number'&&Number.isFinite(n)));
/** The address for a map action: the published link as it is, or its route plus ?metric=…&district=…&bounds=… (only what the action sets). */
export function actionHref(a:MapAction){
 if(a.href.includes('?'))return a.href;
 const q=new URLSearchParams();
 if(a.metric)q.set('metric',a.metric);if(a.districtIds?.length)q.set('district',a.districtIds.join(','));if(okBounds(a.bounds))q.set('bounds',a.bounds.flat().map(n=>+n.toFixed(5)).join(','));
 const s=q.toString();return s?`${a.href}?${s}`:a.href;
}
/** The map request in an address such as #/city/philadelphia/vegetation?metric=tree&district=STH,LS ("districts" also read), or null without one. */
export function parseMapRequest(hash:string):MapRequest|null{
 const [path,query]=hash.split('?');if(!query)return null;
 const m=/^#\/city\/([a-z-]+)(?:\/(vegetation|solar))?/.exec(path);if(!m)return null;
 const q=new URLSearchParams(query),metric=q.get('metric')??undefined,districtIds=(q.get('district')??q.get('districts')??'').split(',').map(s=>s.trim()).filter(Boolean);
 const nums=(q.get('bounds')??'').split(',').map(Number),bounds=nums.length===4&&nums.every(Number.isFinite)?[[nums[0],nums[1]],[nums[2],nums[3]]] as [[number,number],[number,number]]:undefined;
 if(!metric&&!districtIds.length&&!bounds)return null;
 return {city:m[1],layer:(m[2]??'vegetation') as 'vegetation'|'solar',metric,districtIds,bounds};
}
/** The smallest box around several [[w,s],[e,n]] boxes. */
export function unionBounds(list:([[number,number],[number,number]]|undefined)[]):[[number,number],[number,number]]|undefined{
 const b=list.filter(okBounds);if(!b.length)return undefined;
 return [[Math.min(...b.map(x=>x[0][0])),Math.min(...b.map(x=>x[0][1]))],[Math.max(...b.map(x=>x[1][0])),Math.max(...b.map(x=>x[1][1]))]];
}

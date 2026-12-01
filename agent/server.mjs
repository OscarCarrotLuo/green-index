import http from 'node:http';
import {readFile} from 'node:fs/promises';
import {existsSync,readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {answerQuestion,resolveQuery,findCities,QUERY_INTENTS,QUERY_METRICS} from './query.mjs';
import {createModelBudget} from './budget.mjs';
const ROOT=fileURLToPath(new URL('../',import.meta.url));
export function loadConfig(){
 const vars={};const file=resolve(ROOT,'.env.agent.local');
 if(existsSync(file))for(const line of readFileSync(file,'utf8').split(/\r?\n/)){
  const m=line.match(/^\s*(?:export\s+)?([A-Z_][A-Z0-9_]*)\s*=\s*(.*?)\s*$/);if(!m)continue;
  vars[m[1]]=m[2].replace(/^(['"])(.*)\1$/,'$2');
 }
 const get=(key,fallback)=>vars[key]||process.env[key]||fallback;
 return {key:get('OPENAI_API_KEY',''),model:get('OPENAI_MODEL','gpt-6-luna'),port:Number(get('ATLAS_PORT','8769')),
 host:get('ATLAS_HOST','127.0.0.1'),origins:get('ATLAS_ALLOWED_ORIGINS','https://oscarcarrotluo.github.io').split(',').map(x=>x.trim()),
 dailyLimit:Math.max(0,Number.parseInt(get('ATLAS_DAILY_MODEL_LIMIT','1000'),10)||0),
 usageFile:resolve(ROOT,get('ATLAS_USAGE_FILE','.atlas-state/model-usage.json')),release:get('ATLAS_RELEASE','local')};
}
function validInput(raw){
 if(!raw||typeof raw!=='object'||Array.isArray(raw))throw Error('invalid_input');
 const question=typeof raw.question==='string'?raw.question.trim():'';
 const presetId=typeof raw.presetId==='string'?raw.presetId:undefined;
 if((!question&&!presetId)||question.length>1600)throw Error('invalid_question');
 const context=raw.context&&typeof raw.context==='object'&&!Array.isArray(raw.context)?raw.context:{};
 return {question,presetId,language:raw.language==='zh'?'zh':raw.language==='en'?'en':undefined,
  context:{city:typeof context.city==='string'?context.city:undefined,cities:Array.isArray(context.cities)?context.cities.filter(x=>typeof x==='string').slice(0,3):undefined,
   districtIds:Array.isArray(context.districtIds)?context.districtIds.filter(x=>typeof x==='string').slice(0,8):undefined,metric:typeof context.metric==='string'?context.metric:undefined,intent:typeof context.intent==='string'?context.intent:undefined},
  history:Array.isArray(raw.history)?raw.history.filter(x=>x&&['user','assistant'].includes(x.role)&&typeof x.content==='string').slice(-6).map(x=>({role:x.role,content:x.content.slice(0,1200)})):[]};
}
export async function routeWithModel(k,input,config,fetcher=fetch){
 if(!config.key){const e=Error('model_not_configured');e.status=503;throw e}
 const cityIds=k.cities.map(c=>c.id),mentioned=findCities(k,input.question);
 const relevantIds=mentioned.length?mentioned:input.context.cities?.length?input.context.cities:input.context.city?[input.context.city]:['philadelphia'];
 const relevantCities=k.cities.filter(c=>relevantIds.includes(c.id));
 const instructions=[
  'You route simple American Green Index questions to one read-only data query. Call query_atlas exactly once.',
  'The study contains 16 municipal study areas, with Dallas and Fort Worth combined. Use only the registered cities and district names.',
  'Never invent measurements, additional places, park accessibility, housing quality or live/current imagery.',
  'Use rank_cities for national comparisons across this cohort; default metric green_score. Use green_cover_pct for how much land is green, tree_cover_pct for trees, green_m2_per_resident for greenery per person, and green_area_km2 only for absolute area.',
  'For neighbourhood or district questions use the named/current city and rank_districts, district_summary or compare_districts. The default for all district comparisons, including north_south, is green_cover_pct, not green_score. District per-capita/score are unavailable; only retain these if the user explicitly requested that measure, so the data layer can explain.',
  'For North versus South Philadelphia use north_south. Explicit grouping is South+Lower South versus Lower North+North+Upper North; do not include Northeast/Northwest.',
  'Use score_method for scoring explanation; accuracy for model accuracy; solar_improvement for solar errors/training; solar_availability for which cities have maps; solar_ranking for solar coverage ranking; solar_summary for one city.',
  'For unavailable constraints such as park walking access, housing prices or income-adjusted ranks, use help. Do not silently discard the constraint or substitute a different place.',
  'Keep follow-up context: a question like "only trees?" retains the previous comparison/ranking and changes metric. Use help if outside this dataset or unclear.',
  'Use language zh for a Chinese question, otherwise en unless explicitly requested. limit defaults to 3. sort desc except lowest/least requests.',
  'Cities: '+JSON.stringify(k.cities.map(c=>({id:c.id,name:c.name,aliases:c.aliases}))),
  'Current context: '+JSON.stringify(input.context),
  'District names: '+JSON.stringify(relevantCities.map(c=>({city:c.id,districts:c.districts.map(d=>({id:d.id,name:d.name}))})))
 ].join('\n');
 const parameters={type:'object',additionalProperties:false,properties:{
  intent:{type:'string',enum:QUERY_INTENTS},cities:{type:'array',items:{type:'string',enum:cityIds},maxItems:3},
  districts:{type:'array',items:{type:'string'},maxItems:8},metric:{type:'string',enum:QUERY_METRICS},
  limit:{type:'integer',minimum:1,maximum:5},sort:{type:'string',enum:['asc','desc']},language:{type:'string',enum:['en','zh']}
 },required:['intent','cities','districts','metric','limit','sort','language']};
 const response=await fetcher('https://api.openai.com/v1/responses',{
  method:'POST',headers:{Authorization:'Bearer '+config.key,'Content-Type':'application/json'},
  body:JSON.stringify({model:config.model,store:false,instructions,input:[...input.history,{role:'user',content:input.question}],
   tools:[{type:'function',name:'query_atlas',description:'Read published city and district vegetation or rooftop solar data and produce the requested comparison.',strict:true,parameters}],
   tool_choice:{type:'function',name:'query_atlas'},parallel_tool_calls:false,max_output_tokens:700}),
  signal:AbortSignal.timeout(25000)});
 const payload=await response.json();
 if(!response.ok){const e=Error(response.status===401?'model_auth_error':response.status===429?'model_rate_limit':'model_unavailable');e.status=503;throw e}
 const call=payload.output?.find(x=>x.type==='function_call'&&x.name==='query_atlas');
 if(!call){const e=Error('model_no_query');e.status=502;throw e}
 let q;try{q=JSON.parse(call.arguments)}catch{const e=Error('model_invalid_query');e.status=502;throw e}
 if(!QUERY_INTENTS.includes(q.intent)||!QUERY_METRICS.includes(q.metric)||!Array.isArray(q.cities)||q.cities.some(id=>!cityIds.includes(id)))throw Error('model_invalid_query');
 return {...resolveQuery(k,q,input.language??q.language),engine:'ai'};
}
export async function createAtlasServer(options={}){
 const k=options.knowledge??JSON.parse(await readFile(resolve(ROOT,'public/data/agent/knowledge.json'),'utf8'));
 const initial=options.config??loadConfig(),budget=options.budget??createModelBudget({file:initial.usageFile});
 const rates=new Map();let inFlight=0;
 const server=http.createServer(async(req,res)=>{
  const cfg=options.config??loadConfig(),origin=req.headers.origin;
  const allowed=!origin||cfg.origins.includes(origin)||(/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin));
  const send=(status,body)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff',...(origin&&allowed?{'Access-Control-Allow-Origin':origin,Vary:'Origin'}:{})});res.end(JSON.stringify(body))};
  if(!allowed){send(403,{error:'origin_not_allowed'});return}
  if(req.method==='OPTIONS'){res.writeHead(204,{'Access-Control-Allow-Origin':origin??'*','Access-Control-Allow-Methods':'GET, POST, OPTIONS','Access-Control-Allow-Headers':'Content-Type',Vary:'Origin'});res.end();return}
  const path=(req.url??'').split('?')[0].replace(/\/$/,'');
  if(req.method==='GET'&&path==='/api/atlas/health'){send(200,{ok:true,modelEnabled:!!cfg.key,release:cfg.release??'local'});return}
  if(req.method!=='POST'||path!=='/api/atlas/ask'){send(404,{error:'not_found'});return}
  const ip=req.socket.remoteAddress??'local',now=Date.now(),rate=rates.get(ip);
  if(!rate||rate.reset<now)rates.set(ip,{count:1,reset:now+60000});else if(++rate.count>40){send(429,{error:'too_many_requests'});return}
  if(rates.size>1000)for(const [key,v]of rates)if(v.reset<now)rates.delete(key);
  try{
   let body='';for await(const chunk of req){body+=chunk;if(Buffer.byteLength(body)>16000){send(413,{error:'request_too_large'});return}}
   let raw;try{raw=JSON.parse(body)}catch{send(400,{error:'invalid_json'});return}
   const input=validInput(raw),local=answerQuestion(k,input);
   if(local){send(200,local);return}
   if(inFlight>=3){send(429,{error:'busy'});return}
   if(cfg.key&&!budget.reserve(cfg.dailyLimit??1000)){send(429,{error:'daily_model_limit'});return}
   inFlight++;
   try{const result=await routeWithModel(k,input,cfg,options.fetcher);send(200,result)}finally{inFlight--}
  }catch(e){
   const status=e.status??(e.message?.startsWith('invalid_')?400:e.name==='TimeoutError'?504:502);
   const known=['invalid_input','invalid_question','model_not_configured','model_auth_error','model_rate_limit','model_unavailable','model_no_query','model_invalid_query'];
   send(status,{error:known.includes(e.message)?e.message:e.name==='TimeoutError'?'model_timeout':'request_failed'});
  }
 });
 server.requestTimeout=30000;server.headersTimeout=35000;
 return server;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 const cfg=loadConfig(),server=await createAtlasServer();
 server.listen(cfg.port,cfg.host,()=>console.log(JSON.stringify({service:'Ask Atlas',host:cfg.host,port:cfg.port,modelEnabled:!!cfg.key})));
}


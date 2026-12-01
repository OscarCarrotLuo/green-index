import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {once} from 'node:events';
import {answerQuestion,resolveQuery,PRESET_DEFINITIONS} from '../agent/query.mjs';
import {createAtlasServer,routeWithModel} from '../agent/server.mjs';
import {createModelBudget} from '../agent/budget.mjs';
test('model budget survives restart and resets on the next UTC day',()=>{
 const dir=mkdtempSync(join(tmpdir(),'ask-budget-')),file=join(dir,'usage.json');
 let now=new Date('2026-12-01T12:00:00Z');const clock=()=>now;
 try{
  const a=createModelBudget({file,clock});assert.equal(a.reserve(1),true);assert.equal(a.reserve(1),false);
  const b=createModelBudget({file,clock});assert.equal(b.reserve(1),false);
  now=new Date('2026-12-02T00:00:00Z');assert.equal(b.reserve(1),true);
 }finally{rmSync(dir,{recursive:true,force:true})}
});
test('daily cap stops model calls while source-backed presets stay available',async()=>{
 let calls=0;
 const fake=async()=>{calls++;return {ok:true,json:async()=>({output:[{type:'function_call',name:'query_atlas',arguments:JSON.stringify({intent:'rank_cities',cities:[],districts:[],metric:'green_m2_per_resident',limit:3,sort:'desc',language:'en'})}]})}};
 const server=await createAtlasServer({knowledge:k,config:{key:'test-only',model:'test',origins:[],dailyLimit:1},fetcher:fake});
 server.listen(0,'127.0.0.1');await once(server,'listening');const base='http://127.0.0.1:'+server.address().port;
 const post=body=>fetch(base+'/api/atlas/ask',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
 try{
  const first=await post({question:'Which locality offers leaves to inhabitants proportionately?'});assert.equal(first.status,200);
  const second=await post({question:'Which locality offers leaves to inhabitants proportionately?'});assert.equal(second.status,429);assert.equal((await second.json()).error,'daily_model_limit');
  const preset=await post({presetId:'greenest-cities'});assert.equal(preset.status,200);assert.equal(calls,1);
 }finally{server.closeAllConnections();await new Promise(resolve=>server.close(resolve))}
});
const k=JSON.parse(readFileSync(new URL('../public/data/agent/knowledge.json',import.meta.url),'utf8'));
test('all published preset answers are bilingual, finite and source-linked',()=>{
 for(const p of PRESET_DEFINITIONS)for(const language of ['en','zh']){
  const a=answerQuestion(k,{presetId:p.id,language});assert.ok(a.answer.length>15);assert.equal(a.language,language);assert.equal(a.engine,'preset');
  for(const r of a.rows)for(const m of r.metrics)assert.ok(Number.isFinite(m.value));
  for(const s of a.sources)if(s.href.startsWith('data/'))assert.ok(existsSync(new URL('../public/'+s.href,import.meta.url)),s.href);
 }
});
test('published cohort preserves ties and distinguishes total greenery from canopy',()=>{
 const a=answerQuestion(k,{question:'Which city is greenest?'});assert.equal(a.rows[0].label,'Atlanta');assert.equal(a.rows[1].label,'Orlando');assert.equal(a.rows[0].metrics[0].value,95);
 const b=resolveQuery(k,{intent:'rank_cities',metric:'green_cover_pct'});assert.equal(b.rows[0].label,'Orlando');
 const c=resolveQuery(k,{intent:'rank_cities',metric:'tree_cover_pct'});assert.equal(c.rows[0].label,'Atlanta');
});
test('a new national question overrides previous Philadelphia context',()=>{
 const first=answerQuestion(k,{presetId:'philly-north-south',language:'en'});
 const next=answerQuestion(k,{question:'哪个城市树冠最多？',language:'en',context:first.context});
 assert.equal(next.language,'en');assert.equal(next.context.intent,'rank_cities');assert.equal(next.rows[0].label,'Atlanta');
 assert.ok(!next.answer.includes('绿化'));
});
test('metric-only follow-up preserves the city comparison',()=>{
 const a=answerQuestion(k,{presetId:'philly-nyc'});
 const b=answerQuestion(k,{question:'And if I only compare tree canopy?',context:a.context});
 assert.equal(b.context.intent,'compare_cities');assert.equal(b.context.metric,'tree_cover_pct');
 assert.deepEqual(b.rows.map(r=>r.city),['philadelphia','new-york']);assert.match(b.title,/New York/);
});
test('equal city scores remain a tie in a comparison',()=>{
 const a=resolveQuery(k,{intent:'compare_cities',cities:['atlanta','orlando'],metric:'green_score'},'en');
 assert.match(a.title,/are tied/);assert.doesNotMatch(a.title,/higher/);
});
test('constraints and a missing comparison city are sent for interpretation',()=>{
 assert.equal(answerQuestion(k,{question:'Is Portland greener than NYC?'}),null);
 assert.equal(answerQuestion(k,{question:'在这些研究城市中，如果把居住人数考虑进去，哪里能分到的绿化最多？'}),null);
});
test('North South grouping uses area-weighted district totals and explicit boundaries',()=>{
 const a=answerQuestion(k,{question:'我住南费城还是北费城绿化比较好',language:'en'});
 assert.equal(a.context.intent,'north_south');
 assert.ok(Math.abs(a.rows[0].metrics[0].value-21.205753716253042)<1e-8);
 assert.ok(Math.abs(a.rows[1].metrics[0].value-33.72253503131315)<1e-8);
 assert.equal(a.actions[0].districtIds.length,2);assert.equal(a.actions[1].districtIds.length,3);
 assert.match(a.answer,/Lower South/);assert.doesNotMatch(a.answer,/Northwest/);
});
test('local geography uses longest matching district names and bilingual questions',()=>{
 const a=answerQuestion(k,{question:'Compare Lower North and Upper North in Philadelphia',language:'en'});
 assert.deepEqual(new Set(a.rows.map(r=>r.label)),new Set(['Lower North','Upper North']));
 const b=answerQuestion(k,{question:'纽约哪个district最多树',language:'en'});
 assert.equal(b.context.intent,'rank_districts');assert.equal(b.rows[0].city,'new-york');assert.equal(b.rows[0].metrics[0].key,'tree_cover_pct');
});
test('unavailable district population is never substituted by city or coverage values',()=>{
 const a=resolveQuery(k,{intent:'rank_districts',cities:['philadelphia'],metric:'green_m2_per_resident'},'en');
 assert.equal(a.rows.length,0);assert.match(a.answer,/whole cities/);
});
test('solar comparison excludes preliminary products and carries source years',()=>{
 const a=answerQuestion(k,{presetId:'most-solar'});
 assert.deepEqual(new Set(a.rows.map(r=>r.city)),new Set(['philadelphia','san-francisco','dallas-fort-worth']));
 assert.equal(a.rows[0].city,'san-francisco');assert.equal(a.sources.length,3);assert.ok(a.sources.every(s=>s.year));
 const b=resolveQuery(k,{intent:'solar_summary',cities:['los-angeles']});assert.equal(b.rows.length,0);assert.match(b.answer,/preliminary/);
});
test('unknown questions are left for model interpretation',()=>{
 assert.equal(answerQuestion(k,{question:'I value greenery relative to how many neighbours share it. Which study area stands out?'}),null);
});
test('model routing returns data-derived values, never text supplied by a model',async()=>{
 const fake=async()=>({ok:true,json:async()=>({output:[{type:'function_call',name:'query_atlas',arguments:JSON.stringify({intent:'rank_cities',cities:[],districts:[],metric:'green_m2_per_resident',limit:3,sort:'desc',language:'en'})}]})});
 const a=await routeWithModel(k,{question:'Plants per neighbour?',context:{},history:[]},{key:'test-only',model:'test'},fake);
 assert.equal(a.engine,'ai');assert.equal(a.rows[0].label,'Orlando');assert.equal(a.rows[0].metrics[0].value,810.0306140955421);
});
test('HTTP presets work without a key, model questions report setup, and malformed requests are rejected',async()=>{
 const server=await createAtlasServer({knowledge:k,config:{key:'',model:'test',origins:['https://oscarcarrotluo.github.io']}});
 server.listen(0,'127.0.0.1');await once(server,'listening');const base='http://127.0.0.1:'+server.address().port;
 try{
  const health=await fetch(base+'/api/atlas/health').then(r=>r.json());assert.equal(health.modelEnabled,false);
  const a=await fetch(base+'/api/atlas/ask',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({presetId:'greenest-cities'})});assert.equal(a.status,200);assert.equal((await a.json()).rows[0].label,'Atlanta');
  const b=await fetch(base+'/api/atlas/ask',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({question:'Which locality offers leaves to inhabitants proportionately?'})});assert.equal(b.status,503);assert.equal((await b.json()).error,'model_not_configured');
  const c=await fetch(base+'/api/atlas/ask',{method:'POST',body:'not json'});assert.equal(c.status,400);
  const d=await fetch(base+'/api/atlas/health',{headers:{Origin:'https://unrelated.invalid'}});assert.equal(d.status,403);
 }finally{await new Promise(resolve=>server.close(resolve));server.closeAllConnections()}
});


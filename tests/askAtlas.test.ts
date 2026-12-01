// Ask Atlas frontend: the answer contract helpers, map requests carried in the address, the published presets, and the entry points.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {asAnswer,parsePresets,safeHref,siteHref,formatValue,rowLayout,actionHref,parseMapRequest,unionBounds,type Answer} from '../src/ask/askModel.ts';

const src=(p:string)=>readFileSync(new URL(`../src/${p}`,import.meta.url),'utf8');
const answer=(o:Partial<Answer>={}):Answer=>({version:1,title:'T',answer:'A',language:'en',rows:[],sources:[],actions:[],followUps:[],context:{},engine:'preset',...o});

test('the page is in English: English suggestions and answers, no language switch',()=>{
 const page=src('ask/AskPage.tsx');
 assert.doesNotMatch(page,/[\u3400-\u9fff]/,'no Chinese interface text');assert.doesNotMatch(page,/setLang|ask-lang/);
 assert.match(page,/language:'en'/);assert.match(page,/p\.question\.en/);assert.match(page,/placeholder="Ask a question"/);
});

test('answers keep only safe links and finite values; malformed answers are refused',()=>{
 assert.equal(asAnswer({answer:'no title'}),null);assert.equal(asAnswer(null),null);
 const a=asAnswer(answer({sources:[{label:'Method',href:'#/method/index'},{label:'Feed',href:'data/municipal_scores.json'},{label:'Census',href:'https://www.census.gov/'},{label:'x',href:'javascript:alert(1)'},{label:'y',href:'//evil.example'}],
  actions:[{label:'Open',href:'#/city/philadelphia/vegetation'},{label:'Bad',href:'https://example.com'}],
  rows:[{id:'a',label:'A',city:'a',metrics:[{key:'green_score',label:'Score',value:Number.NaN,unit:''},{key:'green_cover_pct',label:'Cover',value:43.3,unit:'%'}]}]}))!;
 assert.deepEqual(a.sources.map(s=>s.label),['Method','Feed','Census']);assert.deepEqual(a.actions.map(x=>x.label),['Open']);assert.deepEqual(a.rows[0].metrics.map(m=>m.key),['green_cover_pct']);
 assert.ok(!safeHref('data:text/html,x'));assert.equal(siteHref('/green-index/','data/x.json'),'/green-index/data/x.json');assert.equal(siteHref('/green-index/','#/method'),'#/method');
});

test('values and comparisons are drawn compactly',()=>{
 assert.equal(formatValue({value:62.34,unit:'%'}),'62.3%');assert.equal(formatValue({value:456.5,unit:'m²'}),'456.5 m²');assert.equal(formatValue({value:95,unit:''}),'95.0');assert.equal(formatValue({value:23897,unit:'tiles'}),'23,897 tiles');
 const one=[{id:'a',label:'A',city:'a',metrics:[{key:'k',label:'K',value:2,unit:'%'}]},{id:'b',label:'B',city:'b',metrics:[{key:'k',label:'K',value:4,unit:'%'}]}];
 assert.deepEqual(rowLayout(one),{kind:'bars',key:'k',label:'K',max:4});
 assert.equal(rowLayout([{id:'a',label:'A',city:'a',metrics:[{key:'k',label:'K',value:1,unit:''},{key:'j',label:'J',value:2,unit:''}]}]).kind,'table');assert.equal(rowLayout([]).kind,'none');
});

test('published nonzero solar shares remain visible and distinguishable',()=>{
 assert.equal(formatValue({key:'solar_cover_pct',value:0.04393234909239332,unit:'%'}),'0.044%');
 assert.equal(formatValue({key:'solar_cover_pct',value:0.046856151318798285,unit:'%'}),'0.047%');
 assert.equal(formatValue({key:'solar_cover_pct',value:0.713217158,unit:'%'}),'0.713%');
 assert.equal(formatValue({key:'green_cover_pct',value:21.205753716253042,unit:'%'}),'21.2%');
});

test('a map action rides in the address and comes back intact',()=>{
 const href=actionHref({label:'Open',href:'#/city/philadelphia/vegetation',metric:'tree',districtIds:['SOUTH','LS'],bounds:[[-75.25,39.87],[-75.13,39.95]]});
 assert.equal(href,'#/city/philadelphia/vegetation?metric=tree&district=SOUTH%2CLS&bounds=-75.25%2C39.87%2C-75.13%2C39.95');
 assert.deepEqual(parseMapRequest(href),{city:'philadelphia',layer:'vegetation',metric:'tree',districtIds:['SOUTH','LS'],bounds:[[-75.25,39.87],[-75.13,39.95]]});
 // Published links keep their own query, written as Codex's query module writes it.
 const published='#/city/philadelphia/vegetation?district=STH%2CLS&metric=vegetation';
 assert.equal(actionHref({label:'Open',href:published,districtIds:['STH','LS']}),published);
 assert.deepEqual(parseMapRequest(published)!.districtIds,['STH','LS']);assert.deepEqual(parseMapRequest('#/city/philadelphia/vegetation?districts=A,B')!.districtIds,['A','B']);
 assert.equal(parseMapRequest('#/city/philadelphia/vegetation'),null);assert.equal(parseMapRequest('#/data?x=1'),null);
 assert.equal(parseMapRequest('#/city/new-york/solar?districts=1')!.layer,'solar');
 assert.deepEqual(unionBounds([[[0,0],[1,1]],undefined,[[-1,0.5],[0.5,2]]]),[[-1,0],[1,2]]);assert.equal(unionBounds([undefined]),undefined);
});

test('Ask Atlas is its own page, entered from the header field and from the closing screen',()=>{
 const main=src('main.tsx'),closing=src('story/ClosingStep.tsx'),store=src('ask/store.ts'),steps=src('story/AgentSteps.tsx');
 assert.match(main,/parts\[1\]==='ask'\|\|parts\[1\]==='agent'\?'ask'/);assert.ok(main.includes("page==='ask'?<Suspense fallback={<main className=\"page\"/>}><AskPage/></Suspense>"),'the #/ask page');
 assert.match(main,/<input value=\{draft\} onChange=\{e=>setDraft\(e\.target\.value\)\} onFocus=\{enterAsk\}/,'the header field keeps the draft and enters #/ask');
 assert.doesNotMatch(main,/Find a city/);assert.doesNotMatch(main,/AskHost|openAsk|ask-panel/,'no drawer');
 assert.match(store,/if\(!\/\^#\\\/\(ask\|agent\)\\b\/\.test\(location\.hash\)\)location\.hash='\/ask'/,'already on #/ask: focus only, no navigation');
 for(const h of ['#/data','#/method','#/ask'])assert.ok(closing.includes(`href:'${h}'`),h);
 assert.doesNotMatch(steps,/story-actions/,'One more thing keeps its own content');
 // No icons on the closing screen, on Ask Atlas or on the Atlas link; the last scroll continues into #/ask.
 assert.doesNotMatch(closing,/Database|BookOpen|MessageCircle|closing-card|glass/);assert.doesNotMatch(main,/Globe2|MessageCircleQuestion/);assert.doesNotMatch(src('ask/AskPage.tsx'),/MessageCircle/);
 assert.match(src('Deck.tsx'),/if\(d>0&&stepRef\.current===n-1&&end\.current\)\{end\.current\(\);return\}/);assert.match(src('Home.tsx'),/onEnd=\{toAsk\}/);assert.match(src('Home.tsx'),/const toAsk=\(\)=>\{location\.hash='\/ask'\}/);
 assert.match(src('DataPage.tsx'),/placeholder="Find a city"/,'city search stays on the Data page');
});

const PRESETS=new URL('../public/data/agent/presets.json',import.meta.url);
test('the published presets parse in both languages, with safe sources and map links',{skip:!existsSync(PRESETS)&&'presets.json not published yet'},()=>{
 const raw=JSON.parse(readFileSync(PRESETS,'utf8')),p=parsePresets(raw)!;
 assert.ok(p,'presets parse');assert.equal(p.items.length,raw.items.length,'every preset has both languages and valid answers');assert.ok(p.items.length>=10);
 for(const it of p.items){
  assert.ok(it.question.en.trim(),it.id);assert.equal(it.answers.en.language,'en',it.id);
  for(const a of [it.answers.en,it.answers.zh]){
   assert.equal(a.sources.length,raw.items.find((x:any)=>x.id===it.id).answers[a.language].sources.length,`${it.id}: every source link is a site path, a route or https`);
   for(const x of a.actions)assert.match(x.href,/^#\/(city\/[a-z-]+\/(vegetation|solar)|method(\/[a-z-]+)?|data)(\?|$)/,`${it.id}: ${x.href}`);
   for(const x of a.actions.filter(x=>x.href.startsWith('#/city/')))assert.ok(x.city&&x.href.startsWith(`#/city/${x.city}/`),`${it.id}: map action names its city`);
  }
 }
});

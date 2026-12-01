import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync,readdirSync,statSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {STORY_STEPS,parseSolarStory,parseVegStory,parseWorkflow,parseEfficiency,solarAsset,vegAsset,SOLAR_STORY_PATH,VEG_STORY_PATH,WORKFLOW_PATH,EFFICIENCY_PATH,type Asset} from '../src/story/storyModel.ts';
import {SOLAR_STATES} from '../src/solarAvailability.ts';
import {vegBase,VEG_FILES,SOLAR_PRODUCTS} from '../src/dataProducts.ts';
import {cities} from '../src/data.ts';

const pub=(p:string)=>new URL(`../public/${p}`,import.meta.url);
const json=(p:string)=>JSON.parse(readFileSync(pub(p),'utf8'));
const sha=(p:string)=>createHash('sha256').update(readFileSync(pub(p))).digest('hex');
/** The published file behind a story asset exists and is byte-identical to the manifest's checksum. */
const checkAsset=(url:string,a:Asset)=>{const p=url.replace(/^\//,'');assert.ok(existsSync(pub(p)),p);if(a.sha256)assert.equal(sha(p),a.sha256,p)};

test('the homepage has seventeen steps with short unique labels; only the ranking chart and table share their text',()=>{
 assert.equal(STORY_STEPS.length,17);
 assert.equal(new Set(STORY_STEPS.map(s=>s.label)).size,17);
 assert.ok(STORY_STEPS.every(s=>s.label.length<=20));
 const keys=STORY_STEPS.map(s=>s.text);
 assert.deepEqual(keys.map((k,i)=>keys.indexOf(k)!==i?i:-1).filter(i=>i>=0),[3]);assert.equal(keys[2],keys[3]);
 assert.equal(STORY_STEPS[7].label,'Vegetation in 3D');
 assert.deepEqual(STORY_STEPS.slice(11,13).map(s=>s.label),['Review and labels','Vision model pilot']);
 assert.deepEqual(STORY_STEPS.slice(-2).map(s=>s.label),['Agent workflow','Keep exploring']);
});

test('Home renders the steps in the story order, with the one 3D tour after validation',()=>{
 const src=readFileSync(new URL('../src/Home.tsx',import.meta.url),'utf8');
 const order=['<section ref={hero}','<CityArchive','<CityRanking','<VegetationTable','<Story name="image-to-district"','<Story name="cities"','<Story name="validation"','<TourSection/>',
  '<Story name="solar"','<Story name="places"','<Story name="errors"','<Story name="labels"','<Story name="vlm"','<Story name="before-after"','<Story name="efficiency"','<Story name="agents"','<Story name="closing"'];
 const at=order.map(s=>src.indexOf(s));
 assert.ok(at.every(i=>i>0),String(at));assert.deepEqual([...at].sort((a,b)=>a-b),at);
 assert.equal(src.split('<TourSection/>').length,2,'one tour');
});

test('the solar story is ready, every picture matches its checksum, and the chapters hold the required real cases',()=>{
 const s=parseSolarStory(json(SOLAR_STORY_PATH));assert.ok(s);
 for(const c of s.cases.values())for(const a of Object.values(c.assets))checkAsset(solarAsset('/',a),a);
 assert.deepEqual(s.chapters.solar_results,['phl-measured-array','sf-measured-array','dfw-measured-array']);
 // Accepted results are exactly the measured cities; the other places are the preliminary ones.
 assert.deepEqual(s.cities.map(m=>m.city).sort(),Object.keys(SOLAR_STATES).filter(c=>SOLAR_STATES[c]==='measured').sort());
 for(const id of s.chapters.solar_places){const c=s.cases.get(id)!;assert.ok(SOLAR_STATES[c.city],id)}
 const ann=s.chapters.solar_annotation.map(id=>s.cases.get(id)!);
 assert.ok(ann.some(c=>c.review_rank===404&&c.object_decision==='pv_visible'&&c.reviewer==='user'));
 assert.ok(ann.some(c=>c.review_rank===337&&c.object_decision==='uncertain'));
 assert.ok(ann.some(c=>c.object_decision==='non_pv_visible'&&c.assets.label_overlay));
 const vlm=s.cases.get(s.vlm.case)!;assert.equal(vlm.model_decision,'PV');assert.match(vlm.reference??'',/non-PV/);
 assert.equal(s.vlm.changed_labels,false);
 // Before/after: the Philadelphia pair is one chip with both frozen outputs; the DFW numbers are the held-out test.
 const ba=s.cases.get(s.beforeAfter.image_case)!;assert.ok(ba.assets.v1_overlay&&ba.assets.v2_overlay&&ba.assets.label_overlay);
 assert.equal(ba.assets.v1_overlay.width,ba.assets.v2_overlay.width);assert.equal(ba.split_assignment,'test');
 const r=(x:number)=>Math.round(x*10000)/100,[b,l]=s.dfw.series;
 assert.deepEqual([r(b.precision),r(b.recall),r(b.iou)],[83.82,31.2,29.42]);assert.deepEqual([r(l.precision),r(l.recall),r(l.iou)],[89.31,64.22,59.64]);
 assert.equal(s.dfw.sites,12);assert.equal(s.dfw.test_used_for_selection,false);
});

test('the vegetation story uses the selected registered samples and the unchanged validation numbers',()=>{
 const v=parseVegStory(json(VEG_STORY_PATH));assert.ok(v);
 for(const c of v.cases)for(const a of Object.values(c.assets))checkAsset(vegAsset('/',a),a);
 for(const x of v.samples)for(const a of Object.values(x.assets))checkAsset(vegAsset('/',a),a);
 assert.equal(v.cases[0].id,'p_12416_10368');assert.ok(v.cases.every(c=>c.split==='test'));
 assert.deepEqual(v.samples.map(x=>`${x.city}:${x.id}`),['philadelphia:p_12416_10368','new-york:185_1460','atlanta:238_1215','san-francisco:177_1360']);
 // Sample metrics are the accepted feed's own values.
 const feed=json('data/municipal_scores.json');const rows=JSON.stringify(feed);
 for(const x of v.samples)assert.ok(rows.includes(String(x.city_metrics.green_cover_pct)),x.city);
 const q=v.quality;
 assert.equal(q.official.vegetation_pct.toFixed(2),'43.53');assert.equal(q.unet.vegetation_pct.toFixed(2),'43.33');assert.equal(q.test_spatial_blocks,24);
 const iou=Object.fromEntries(q.binary_vegetation_iou.map(x=>[x.name,x.value.toFixed(4)]));assert.deepEqual(iou,{'NDVI':'0.8245','Random Forest':'0.8108','U-Net':'0.8198'});
 const miou=Object.fromEntries(q.four_class_mean_iou.map(x=>[x.name,x.value.toFixed(4)]));assert.deepEqual(miou,{'Random Forest':'0.6110','U-Net':'0.6884'});
 // The same numbers as the Philadelphia test report.
 const t=json('data/philadelphia/vegetation-2d/test_report.json');assert.equal(t.test_spatial_blocks,q.test_spatial_blocks);assert.equal(t.test_patches,q.test_patches);
});

test('the workflow and efficiency records parse; the published story files carry no private paths',()=>{
 const w=parseWorkflow(json(WORKFLOW_PATH)),e=parseEfficiency(json(EFFICIENCY_PATH));assert.ok(w&&e);
 assert.ok(w.nodes.some(n=>n.id==='human')&&w.devices.length===2);
 assert.equal(e.measured_batch.regions,10);assert.equal(e.measured_batch.native_blocks,999);assert.equal(e.measured_batch.elapsed_label,'2 h 24 min');
 const walk=(d:string):string[]=>readdirSync(d).flatMap(f=>{const p=`${d}/${f}`;return statSync(p).isDirectory()?walk(p):[p]});
 for(const f of walk(fileURLToPath(new URL('../public/data/home-story',import.meta.url))).filter(f=>f.endsWith('.json')))
  assert.doesNotMatch(readFileSync(f,'utf8'),/\/Users\/|[A-Z]:\\\\|carrot|@gmail/i,f);
});

test('the story parsers refuse unready or unsafe manifests',()=>{
 const raw=json(SOLAR_STORY_PATH);
 assert.equal(parseSolarStory({...raw,ready:false}),null);
 const bad=structuredClone(raw);bad.cases[0].assets.rgb.path='/etc/x.webp';assert.throws(()=>parseSolarStory(bad));
 const bad2=structuredClone(raw);bad2.chapters.solar_errors.push('nope');assert.throws(()=>parseSolarStory(bad2));
 const veg=json(VEG_STORY_PATH),bv=structuredClone(veg);bv.multicity_samples[1].assets.prediction.width=100;assert.throws(()=>parseVegStory(bv));
 const wf=json(WORKFLOW_PATH);assert.throws(()=>parseWorkflow({...wf,edges:[...wf.edges,{from:'human',to:'ghost'}]}));
 assert.equal(parseEfficiency({...json(EFFICIENCY_PATH),status:'draft'}),null);
});

test('every Data-page download exists; solar products are exactly the six measured and preliminary cities',()=>{
 for(const c of cities)for(const [f] of VEG_FILES(c.id))assert.ok(existsSync(pub(`${vegBase(c.id)}/${f}`)),`${c.id} ${f}`);
 assert.deepEqual(Object.keys(SOLAR_PRODUCTS).sort(),Object.keys(SOLAR_STATES).sort());
 for(const [city,p] of Object.entries(SOLAR_PRODUCTS)){
  assert.ok(p.base.includes(SOLAR_STATES[city]==='preliminary'?'solar-preliminary':'solar-'),city);
  for(const [f] of p.files)assert.ok(existsSync(pub(`${p.base}/${f}`)),`${city} ${f}`);
 }
 assert.equal(cities.length,16);
});

test('the published weight-sensitivity file matches the accepted score feed',()=>{
 const ix=json('data/home-story/methodology/index.json').index,feed=json('data/municipal_scores.json');
 const rank=Object.fromEntries(feed.cities.map((c:any)=>[c.city,c.vegetation.green_rank]));
 const sc=ix.sensitivity.results;
 assert.equal(Object.keys(sc.scenarios).length,8);
 for(const [city,r] of Object.entries(sc.city_rank_range as Record<string,any>)){assert.equal(r.equal_rank,rank[city],city);assert.ok(r.best_rank<=r.equal_rank&&r.equal_rank<=r.worst_rank,city)}
 for(const v of Object.values(sc.scenarios as Record<string,any>))assert.ok(Math.abs(Object.values(v.weights as Record<string,number>).reduce((a,b)=>a+b,0)-1)<1e-9);
 assert.deepEqual(ix.weights,{green_cover_pct:.25,tree_cover_pct:.25,urban_green_cover_pct:.25,green_m2_per_resident:.25});
});

test('step 12 draws the actual label chain; the VLM pilot is its own step 13; step 10 names its overlay accurately',()=>{
 const src=readFileSync(new URL('../src/story/SolarSteps.tsx',import.meta.url),'utf8');
 const chain=/aria-label="Label chain">([\s\S]*?)<\/ol>/.exec(src)?.[1]??'';
 assert.match(chain,/U-Net candidate[\s\S]*Object decision[\s\S]*Pixel label[\s\S]*Local training and evaluation/);
 assert.doesNotMatch(chain,/language model|VLM/i,'the pilot is not a step of the label chain');
 const labels=src.slice(src.indexOf('export const SolarLabels'),src.indexOf('function SolarLabelsText'));
 assert.doesNotMatch(labels,/vlm-|Model said/,'step 12 holds no pilot');
 const pilot=src.slice(src.indexOf('export const SolarVlm'),src.indexOf('function SolarVlmText'));
 assert.match(pilot,/Labels and maps unchanged/);assert.match(pilot,/v\.exact_matches[\s\S]*v\.escalated[\s\S]*v\.clear_non_pv_accepted_as_pv/);
 assert.doesNotMatch(src,/'Model output'/);assert.match(src,/\['out','PV overlay'\]/);
 // The pilot changed no labels or maps, as the manifest records.
 const s=json(SOLAR_STORY_PATH);assert.equal(s.vlm_pilot.changed_labels,false);assert.equal(s.vlm_pilot.changed_city_results,false);
});

test('the homepage agent steps name roles and stages, not AI models, machines or storage',async()=>{
 const {mergedFlow,roles,ROLE}=await import('../src/story/agentModel.ts');
 const w=parseWorkflow(json(WORKFLOW_PATH))!,e=parseEfficiency(json(EFFICIENCY_PATH))!;
 const brand=/Codex|Claude|GPT|Gemini|Luna|RTX|Apple|M1 Pro|Windows|laptop|OneDrive|\bMac\b/i;
 for(const n of w.nodes)assert.ok(ROLE[n.id],`generic role for ${n.id}`);
 for(const r of roles(w))assert.doesNotMatch(`${r.label} ${r.detail}`,brand,r.id);
 const flow=mergedFlow(e);
 assert.deepEqual(flow.map(x=>x.label),['Prepare','Map at scale','Prioritize review','Inspect difficult cases','Targeted labels and update','Evaluate and release']);
 assert.deepEqual(flow.filter(x=>x.next).map(x=>x.n),[3,5]);assert.equal(flow[4].loop,2);
 for(const x of flow)assert.doesNotMatch(x.detail,brand,x.label);
});

test('site text joins parts without middle dots and shows no MSA codes',()=>{
 const files=['Home.tsx','CityArchive.tsx','CityRanking.tsx','DataPage.tsx','MethodPage.tsx','method/MethodSections.tsx','story/VegetationSteps.tsx','story/SolarSteps.tsx','story/AgentSteps.tsx',
  'cityResearch/Panels.tsx','cityResearch/PrelimSolarPanel.tsx','philadelphia/Vegetation.tsx','philadelphia/Solar.tsx','philadelphia/SolarCity.tsx','philadelphia/SolarRetrain.tsx','archiveFace.ts','Workspace.tsx'];
 for(const f of files){
  const code=readFileSync(new URL(`../src/${f}`,import.meta.url),'utf8').split('\n').filter(l=>!/^\s*(\/\/|\/\*|\*)/.test(l)&&!/split\(' · '\)|\\s\*·\\s\*/.test(l)).join('\n');
  assert.doesNotMatch(code,/·/,`${f} joins text with a middle dot`);
  assert.doesNotMatch(code,/MSA \{|MSA \$\{/,`${f} shows an MSA code`);
 }
});

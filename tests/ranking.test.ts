import test from 'node:test';
import assert from 'node:assert/strict';
import {rankCities} from '../src/ranking.ts';
import type {ResearchRow} from '../src/research.ts';
const codes=['35620','37980','16980'];
const row=(msa_code:string,index_equal:number|null,extra:Partial<ResearchRow>={}):ResearchRow=>({scope_id:msa_code,index_components:['solar','vegetation'],msa_code,year:2026,scope_type:'pilot_footprint',footprint_id:msa_code,reference_id:'frozen-reference',score_status:'conditional_pilot',solar_share:null,vegetation_share:null,solar_coverage:null,vegetation_coverage:null,index_equal,...extra});
test('empty exports leave every city unranked',()=>{assert.deepEqual(rankCities(codes,[]).entries.map(e=>[e.score,e.rank]),[[null,null],[null,null],[null,null]])});
test('comparable scores sort descending and preserve ties',()=>{const result=rankCities(codes,[row(codes[0],62),row(codes[1],81),row(codes[2],81)]);assert.equal(result.comparable,true);assert.deepEqual(result.entries.map(e=>[e.msaCode,e.rank]),[[codes[1],1],[codes[2],1],[codes[0],3]])});
test('a different reference or year prevents ranking',()=>{for(const extra of [{reference_id:'other'},{year:2025},{scope_type:'other'},{reference_id:''}])assert.equal(rankCities(codes,[row(codes[0],62),row(codes[1],81,extra)]).comparable,false)});
test('duplicate scopes are withheld, not aggregated',()=>{const result=rankCities(codes,[row(codes[0],62),row(codes[0],81),row(codes[1],71)]);assert.equal(result.entries[0].score,null);assert.equal(result.comparable,false)});
test('ineligible and non-finite scores cannot rank',()=>{const result=rankCities(codes,[row(codes[0],80,{score_status:'insufficient_data'}),row(codes[1],NaN),row(codes[2],102)]);assert.equal(result.scored,0)});
test('zero is a real score, missing stays missing',()=>{const result=rankCities(codes,[row(codes[0],0),row(codes[1],50),row(codes[2],null)]);assert.deepEqual(result.entries.map(e=>[e.score,e.rank]),[[50,1],[0,2],[null,null]])});

test('legacy energy-inclusive scores cannot enter the two-component index',()=>{
 for(const index_components of [undefined,['solar','energy','vegetation'],['solar','solar']])
  assert.equal(rankCities(codes,[row(codes[0],99,{index_components}),row(codes[1],50)]).entries[0].score,null);
});

import {readFileSync} from 'node:fs';
import {parseScores,competitionRanks,pctLabel,GREEN_MEASURES} from '../src/municipalScores.ts';
const COHORT16=['new-york','los-angeles','chicago','dallas-fort-worth','houston','atlanta','washington','miami','philadelphia','boston','san-francisco','detroit','seattle','san-diego','denver','orlando'];
// The actual published feed (copied unchanged from the producer by scripts/sync-municipal-scores.py).
const FEED=JSON.parse(readFileSync(new URL('../public/data/municipal_scores.json',import.meta.url),'utf8'));
const clone=()=>JSON.parse(JSON.stringify(FEED));
// An unreleased copy with Houston awaiting, whatever stage the real feed has reached (it is released once all 16 are accepted).
const prerelease=()=>{const f=clone();f.status.greenery_ranking_ready=false;f.status.pending_regions=['houston'];f.status.greenery_rows_with_four_measures=15;
 for(const c of f.cities){const v=c.vegetation;v.green_score=null;v.green_rank=null;for(const k of GREEN_MEASURES)v[`${k}_percentile`]=null;
  if(c.city==='houston'){v.measurement_status='awaiting accepted vegetation';v.imagery_year=null;for(const k of GREEN_MEASURES)v[k]=null}}
 return f};
test('the actual feed: the original six stay measured, progress adds up to 16, and no score or rank appears before release',async()=>{
 const {cities}=await import('../src/data.ts');
 const s=parseScores(FEED,cities);
 // The feed advances as accepted cities arrive; these invariants hold at every step until all 16 are measured.
 for(const id of ['chicago','dallas-fort-worth','los-angeles','new-york','philadelphia','san-francisco'])assert.ok(s.rows.find(r=>r.city===id)!.accepted,id);
 assert.equal(s.measured+s.pending.length,16);assert.ok(s.measured>=6);
 assert.equal(s.ready,s.measured===16&&FEED.status.greenery_ranking_ready===true);
 if(!s.ready)assert.ok(s.rows.every(r=>r.score===null&&r.rank===null));
 else assert.deepEqual(s.rows.map(r=>r.rank),competitionRanks(s.rows.map(r=>r.score!)));
 const pending=s.rows.filter(r=>!r.accepted);assert.ok(pending.every(r=>GREEN_MEASURES.every(k=>r.measures[k]===null)&&r.imageryYear===null));
 // Percent fields are already 0–100: shown with a sign, never multiplied again.
 const dfw=s.rows.find(r=>r.city==='dallas-fort-worth')!;assert.ok(dfw.measures.green_cover_pct!>1&&dfw.measures.green_cover_pct!<100);
 assert.equal(pctLabel(dfw.measures.green_cover_pct),`${dfw.measures.green_cover_pct!.toFixed(1)}%`);
 assert.deepEqual(s.solar.map(x=>x.city).sort(),['dallas-fort-worth','philadelphia','san-francisco']);
 const phl=s.solar.find(x=>x.city==='philadelphia')!;assert.equal(phl.score,0);assert.ok(phl.pvM2PerResident>0);
 assert.equal(pctLabel(phl.roofUtilizationPct,true),`${phl.roofUtilizationPct.toFixed(4)}%`);
 assert.deepEqual(s.solar.map(x=>x.imageryYear).sort(),[2015,2018,2022]);
});
test('null is unavailable and zero is a value; percent labels do not rescale',()=>{
 assert.equal(pctLabel(null),'—');assert.equal(pctLabel(0),'0.0%');assert.equal(pctLabel(0.0469,true),'0.0469%');assert.equal(pctLabel(43.3),'43.3%');
 assert.deepEqual(competitionRanks([80,95,80,10]),[2,1,2,4]);
});
test('the cohort gate: no early scores, no removed or repeated regions, ranks match the catalog, and releases must be consistent',async()=>{
 const {cities}=await import('../src/data.ts');
 assert.equal(parseScores(prerelease(),cities).measured,15);
 const early=prerelease();early.cities[0].vegetation.green_score=50;assert.throws(()=>parseScores(early,cities),/before the ranking is released/);
 const removed=prerelease();removed.cities[15].city='phoenix';assert.throws(()=>parseScores(removed,cities),/unexpected or repeated/);
 const rank=prerelease();rank.cities.find((c:{city:string})=>c.city==='boston').national_msa_population_rank=10;assert.throws(()=>parseScores(rank,cities),/national rank/);
 const count=prerelease();count.status.greenery_rows_with_four_measures=16;assert.throws(()=>parseScores(count,cities),/progress counts/);
 const early_ready=prerelease();early_ready.status.greenery_ranking_ready=true;assert.throws(()=>parseScores(early_ready,cities),/before all regions are measured/);
 // A complete synthetic release exists only here: every region measured, percentiles and ranks published by the "feed".
 const full=clone();full.status.pending_regions=[];full.status.greenery_rows_with_four_measures=16;full.status.greenery_ranking_ready=true;
 full.cities.forEach((c:{vegetation:Record<string,unknown>},i:number)=>{const v=c.vegetation;v.measurement_status='accepted';v.imagery_year=2018;
  GREEN_MEASURES.forEach((k,j)=>{v[k]=10+i+j;v[`${k}_percentile`]=100*i/15});v.green_score=100*i/15;v.green_rank=16-i});
 const ok=parseScores(full,cities);assert.equal(ok.ready,true);assert.equal(ok.rows.find(r=>r.rank===1)?.city,'orlando');
 const tampered=JSON.parse(JSON.stringify(full));tampered.cities[0].vegetation.green_rank=1;assert.throws(()=>parseScores(tampered,cities),/inconsistent/);
 const solar=clone();solar.cities.find((c:{city:string})=>c.city==='philadelphia').solar.solar_reference_score=10;assert.throws(()=>parseScores(solar,cities),/solar reference/);
});
import {cities,populationSource} from '../src/data.ts';
test('the atlas lists the 16 selected study areas, keeps national population ranks, and never calls them the 16 largest',()=>{
 assert.deepEqual([...cities.map(c=>c.id)].sort(),[...COHORT16].sort());
 for(const id of ['tampa','minneapolis','riverside','phoenix'])assert.ok(!cities.some(c=>c.id===id));
 assert.deepEqual(cities.map(c=>c.populationRank),[1,2,3,4,5,6,7,8,9,11,13,14,15,18,19,20]);
 assert.ok(!/16 largest/i.test(populationSource.selection.replace('(not the 16 largest)','')));
});

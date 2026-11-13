import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {parseRetrainSummary,parseReview,parseRetrainEvaluation,usage,usageCounts,filterReview,indexOfRank,pageOf,pageCount,developmentChips,reasonLabel,metric,signedPct,ALL,type ReviewChip} from '../src/philadelphia/solarRetrainModel.ts';

const chip=(rank:number,o:Partial<ReviewChip>={}):ReviewChip=>({rank,id:`c${rank}`,split:'train',class_name:'non_pv_visible',reason:'blue_cover',review_source:'ai',pixel_annotated:true,excluded_from_training:false,
 original_pixels:4,new_pixels:0,old_m2:2,new_m2:0,center:[-75.16,39.95],building_ids:[],rgb:'',baseline:'',retrained:'',...o});
const chips=[chip(1),chip(2,{class_name:'pv_visible',review_source:'user',split:'valid'}),chip(3,{class_name:'uncertain',review_source:'user',split:'test',pixel_annotated:false,excluded_from_training:true}),
 chip(4,{class_name:'pv_visible',split:'valid',pixel_annotated:false}),chip(5,{split:'test'})];

test('only a retraining comparison with its model is accepted',()=>{
 assert.throws(()=>parseRetrainSummary({scope:'citywide'}),/scope/);
 assert.equal(parseRetrainSummary({scope:'retraining_comparison',status:'complete',model:{checkpoint_sha256:'e',threshold:.96},counts:{pv_visible:1,non_pv_visible:2,uncertain:1},user_reviewed:2}).model.threshold,.96);
});
test('review keeps its original ranks, in order',()=>{
 assert.equal(parseReview({chips}).length,5);
 assert.throws(()=>parseReview({chips:[chips[1],chips[0]]}),/rank 1/);
});
test('a split is not training use: only pixel-labelled cores fit or select v2',()=>{
 assert.deepEqual(chips.map(usage),['fit','selection','excluded','object_only','test']);
 assert.deepEqual(usageCounts(chips),{fit:1,selection:1,test:1,object_only:1,excluded:1});
});
test('filters combine judgement and review source; ranks locate their page',()=>{
 assert.deepEqual(filterReview(chips,{judgement:'pv_visible',source:'all'}).map(x=>x.rank),[2,4]);
 assert.deepEqual(filterReview(chips,{judgement:'all',source:'user'}).map(x=>x.rank),[2,3]);
 assert.equal(filterReview(chips,ALL).length,5);
 assert.equal(indexOfRank(chips,4),3);assert.equal(indexOfRank(chips,99),-1);
 assert.equal(pageOf(403,12),33);assert.equal(pageOf(-1,12),0);assert.equal(pageCount(408,12),34);assert.equal(pageCount(0,12),1);
});
test('development chips beyond the reviewed cores come from the evaluation counts',()=>{
 const run=(n:[number,number,number])=>({threshold:.5,checkpoint_sha256:'x',queens_fixed_benchmark:{iou:0,precision:0,recall:0,tp:0,fp:0,fn:0},
  local:{train:{chips:n[0],groups:1,metrics:{iou:0,precision:0,recall:0,tp:0,fp:0,fn:0}},valid:{chips:n[1],groups:1,metrics:{iou:0,precision:0,recall:0,tp:0,fp:0,fn:0}},test:{chips:n[2],groups:2,metrics:{iou:0,precision:0,recall:0,tp:0,fp:0,fn:0}}}});
 const e=parseRetrainEvaluation({baseline:run([3,2,2]),retrained:run([3,2,2])});
 assert.deepEqual(developmentChips(e,chips),{fitChips:5,reviewedFit:2,otherFit:3,testChips:2,testGroups:2,reviewedTest:1,otherTest:1});
});
test('labels and numbers read plainly',()=>{
 assert.equal(reasonLabel('lettering'),'Roof lettering');assert.equal(reasonLabel('new_kind'),'New kind');
 assert.equal(metric(.41762),'0.42');assert.equal(metric(null),'—');
 assert.equal(signedPct(-.5424),'−54%');assert.equal(signedPct(.1),'+10%');assert.equal(signedPct(0),'0%');
});
const published=new URL('../public/data/philadelphia/solar-retraining/',import.meta.url);
test('published review: 325 reviewed cores fit or selected v2, not 343',{skip:!existsSync(new URL('review.json',published))},()=>{
 const review=parseReview(JSON.parse(readFileSync(new URL('review.json',published),'utf8')));
 const evaluation=parseRetrainEvaluation(JSON.parse(readFileSync(new URL('evaluation.json',published),'utf8')));
 assert.deepEqual(usageCounts(review),{fit:237,selection:88,test:59,object_only:23,excluded:1});
 assert.deepEqual(developmentChips(evaluation,review),{fitChips:333,reviewedFit:325,otherFit:8,testChips:62,testGroups:45,reviewedTest:59,otherTest:3});
 assert.equal(review[403].class_name,'pv_visible');assert.equal(review[403].review_source,'user');
 assert.equal(review[336].class_name,'uncertain');assert.equal(review[336].excluded_from_training,true);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {parseSolarSummary,parseAreas,rankAreas,coverage,score,bias,m2,shares,tileUrl,hasMetrics,yearRows,pretrainedLabel,coverageReady,earlierSplit,sharePct} from '../src/philadelphia/solarModel.ts';

const summary={period:'2018',definition:'PV area / observed roof area',imagery:{label:'Imagery',resolution_m:.1524},model:{architecture:'U-Net',pretrained:false},roof_mask:{rule:'Footprint ∩ roof'},
 totals:{areas:2,mapped_km2:.78,buildings:3,roof_m2:300,pv_m2:30,coverage:.1},tiles:{bounds:[-75.3,39.8,-74.9,40.2],pv:{minzoom:15,maxzoom:20},rgb:{minzoom:15,maxzoom:20}},sources:[]};
const square={type:'Polygon',coordinates:[[[0,0],[1,0],[1,1],[0,1],[0,0]]]};
const areas={type:'FeatureCollection',features:[
 {type:'Feature',geometry:square,properties:{id:'STH',name:'South',area_km2:.39,buildings:1,roof_m2:100,pv_m2:5,coverage:.05,pv_buildings:1,label:[0,0]}},
 {type:'Feature',geometry:square,properties:{id:'CTR',name:'Central',area_km2:.39,buildings:2,roof_m2:200,pv_m2:25,coverage:.125,label:[0,0]}},
 {type:'Feature',geometry:square,properties:{id:'UNW',name:'Upper Northwest',area_km2:.39,buildings:0,roof_m2:0,pv_m2:0,coverage:null,pv_buildings:0,label:[0,0]}}]};

test('summary needs numeric totals and zoom ranges for both tile sets',()=>{
 const s=parseSolarSummary(summary);
 assert.equal(s.totals.coverage,.1);assert.equal(s.tiles.rgb?.maxzoom,20);assert.equal(s.model.pretrained,false);
 assert.throws(()=>parseSolarSummary({...summary,totals:{...summary.totals,roof_m2:'x'}}),/totals/);
 assert.throws(()=>parseSolarSummary({...summary,tiles:{...summary.tiles,pv:{minzoom:20,maxzoom:15}}}),/tiles/);
});
test('areas keep string ids, rank by coverage and put a missing value last',()=>{
 const a=parseAreas(areas);
 assert.equal(a.features[1].properties.pv_buildings,0);
 assert.deepEqual(rankAreas(a).map(x=>x.id),['CTR','STH','UNW']);
 assert.throws(()=>parseAreas({type:'FeatureCollection',features:[]}),/features/);
});
test('coverage keeps two decimals below 1%, one above, and zero stays plain',()=>{
 assert.equal(coverage(.0183),'1.8%');assert.equal(coverage(4.02e-7),'<0.01%');assert.equal(coverage(.0001),'0.01%');assert.equal(coverage(.0027),'0.27%');assert.equal(coverage(0),'0%');assert.equal(coverage(null),'—');assert.equal(coverage(.125),'12.5%');
});
test('scores, PV area bias and areas',()=>{
 assert.equal(score(.6827),'0.68');assert.equal(score(null),'—');
 assert.equal(bias(-.199),'−20%');assert.equal(bias(.04),'+4%');assert.equal(bias(0),'0%');assert.equal(bias(undefined),'—');
 assert.equal(m2(12345.6),'12,346 m²');assert.equal(m2(4.25),'4.3 m²');assert.equal(m2(0),'0 m²');assert.equal(m2(.2787102),'0.28 m²');assert.equal(m2(.0123),'0.012 m²');
});
test('confusion rows read as shares of each reference class',()=>{
 assert.equal(sharePct(5149/199853814),'<1%');assert.equal(sharePct(199848665/199853814),'>99%');assert.equal(sharePct(0),'0%');assert.equal(sharePct(.2188),'22%');
 assert.deepEqual(shares([[80,20],[5,15]]),[[.8,.2],[.25,.75]]);assert.deepEqual(shares([[0,0],[1,3]]),[[0,0],[.25,.75]]);
});
test('tile URLs follow the declared format, PNG by default',()=>{
 assert.equal(tileUrl('/s','pv',{minzoom:15,maxzoom:20}),'/s/tiles/pv/{z}/{x}/{y}.png');
 assert.equal(tileUrl('/s','rgb',{minzoom:15,maxzoom:20,format:'webp'}),'/s/tiles/rgb/{z}/{x}/{y}.webp');
});
test('metrics, years and pretraining labels',()=>{
 assert.equal(hasMetrics({iou:null,precision:null}),false);assert.equal(hasMetrics({iou:0}),true);
 assert.deepEqual(yearRows({imagery:2018,footprints:'2026-11-06',roof_reference:2018,empty:''}),[['Philadelphia imagery','2018'],['Building footprints','2026-11-06'],['Roof reference','2018']]);
 assert.equal(pretrainedLabel(false),'None · trained from scratch');assert.equal(pretrainedLabel(undefined),null);
});
test('an assessment with coverage_ready false turns coverage off; transfer splits name the earlier experiment',()=>{
 const s=parseSolarSummary(summary);
 assert.equal(coverageReady(s),true);
 assert.equal(coverageReady({...s,assessment:{status:'transfer_not_ready',coverage_ready:false,title:'t',message:'m'}}),false);
 assert.equal(earlierSplit('valid'),'Earlier validation site');assert.equal(earlierSplit('train'),'Earlier training site');assert.equal(earlierSplit(undefined),null);
});

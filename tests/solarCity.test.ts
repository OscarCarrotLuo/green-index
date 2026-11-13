import test from 'node:test';
import assert from 'node:assert/strict';
import {parseCitySummary,mapVersion,releasedV2,parseDetections,detectionIndex,imageryTemplate,imageryZoom,pvShare,coverageScale,processingRows,shortSha,roofBucket,roofResult,roofPath,IMAGERY_TEMPLATE,ZERO,SUN} from '../src/philadelphia/solarCityModel.ts';

const summary={scope:'citywide',status:'complete',period:'2018',definition:'d',imagery:{label:'Philadelphia aerial imagery 2018',resolution_m:.1524},model:{architecture:'U-Net'},roof_mask:{},
 totals:{areas:18,mapped_km2:368.9,buildings:500000,roof_m2:5e7,pv_m2:2.5e4,coverage:5e-4,pv_buildings:900},tiles:{bounds:[-75.3,39.8,-74.9,40.2],rgb:{minzoom:15,maxzoom:20}},sources:[]};

test('summary must be the citywide scope with numeric totals and an imagery zoom range',()=>{
 assert.equal(parseCitySummary(summary).totals.coverage,5e-4);
 assert.throws(()=>parseCitySummary({...summary,scope:'trial'}),/scope/);
 assert.throws(()=>parseCitySummary({...summary,totals:{...summary.totals,pv_m2:null}}),/totals/);
 assert.throws(()=>parseCitySummary({...summary,tiles:{bounds:[0,0,1,1]}}),/rgb/);
});
test('imagery uses the export template only when it carries the bbox token, and never below z15',()=>{
 const s=parseCitySummary(summary);
 assert.equal(imageryTemplate(s),IMAGERY_TEMPLATE);
 const own='https://imagery.example/export?bbox={bbox-epsg-3857}&f=image';
 assert.equal(imageryTemplate({...s,imagery:{...s.imagery,tile_url:own}}),own);
 assert.equal(imageryTemplate({...s,imagery:{...s.imagery,tile_url:'http://imagery.example/export?bbox={bbox-epsg-3857}'}}),IMAGERY_TEMPLATE);
 assert.deepEqual(imageryZoom({...s,tiles:{...s.tiles,rgb:{minzoom:10,maxzoom:20}}}),{minzoom:15,maxzoom:20});
});
test('model-predicted PV share keeps two significant figures below 1%',()=>{
 assert.equal(pvShare(.0532),'5.3%');assert.equal(pvShare(.0027),'0.27%');assert.equal(pvShare(5.32e-4),'0.053%');assert.equal(pvShare(7.1e-5),'0.0071%');
 assert.equal(pvShare(4e-7),'<0.0001%');assert.equal(pvShare(0),'0%');assert.equal(pvShare(null),'—');assert.equal(pvShare(.001),'0.10%');
});
test('coverage classes ignore zero and missing values, which keep their own fill',()=>{
 const s=coverageScale([0,null,1e-4,2e-4,3e-4,4e-4,5e-4,6e-4]);
 assert.ok(s.cuts.length>0&&s.cuts.every((c,i)=>i===0||c>s.cuts[i-1]));
 assert.equal(s.palette.length,s.cuts.length+1);assert.equal(s.palette.at(-1),SUN[4]);assert.equal(s.hasZero,true);
 assert.ok(JSON.stringify(s.fill).includes(ZERO));
 assert.deepEqual(coverageScale([null,0]).cuts,[]);
});
test('detections join footprints by building-tile id, as text',()=>{
 const fc=parseDetections({type:'FeatureCollection',features:[{type:'Feature',geometry:{type:'Point',coordinates:[0,0]},properties:{id:12,building_id:1427154,roof_m2:100,pv_m2:2,coverage:.02}}]});
 const index=detectionIndex(fc as never);
 assert.equal(index.get('1427154')?.id,'12');assert.equal(index.size,1);
 assert.throws(()=>parseDetections({type:'Feature'}),/FeatureCollection/);
});
test('processing rows and checkpoint read plainly',()=>{
 assert.deepEqual(processingRows({total_blocks:1105,completed_blocks:1105,imagery_blocks:900,valid_rgb_roof_fraction:.99876,completed_utc:'2026-11-07T10:00:00+00:00'}),
  [['Blocks processed','1,105 of 1,105'],['Blocks with roof imagery','900'],['Reference roof with valid imagery','99.88%'],['Completed','2026-11-07']]);
 assert.equal(shortSha('3dbaa0c83c8fcc152af2fc3546cbfc2dfafaaf8f9cf8508ab94bfe7cc5e6c3b0'),'3dbaa0c83c8f');assert.equal(shortSha(undefined),null);
});
test('roof lookup: same bucket as the export, and only a loaded file decides',()=>{
 assert.equal(roofBucket('b1',64),(31*98+49)%64);assert.equal(roofBucket('phl-12',64),[...'phl-12'].reduce((h,ch)=>(31*h+ch.charCodeAt(0))%64,0));
 const lookup={template:'roof_counts/{bucket}.json',buckets:64,pixel_area_m2:.0232258529};
 assert.equal(roofPath(lookup,7),'roof_counts/7.json');
 const b=roofBucket('1427154',64),d={id:'1',building_id:'1427154',roof_m2:100,pv_m2:2,coverage:.02};
 assert.equal(roofResult('1427154',d,lookup,{}).state,'pv');
 assert.deepEqual(roofResult('1427154',null,lookup,{}),{state:'unknown'});
 assert.deepEqual(roofResult('1427154',null,lookup,{[b]:'loading'}),{state:'loading'});
 assert.deepEqual(roofResult('1427154',null,lookup,{[b]:'error'}),{state:'error'});
 assert.deepEqual(roofResult('1427154',null,lookup,{[b]:{}}),{state:'none'});
 const r=roofResult('1427154',null,lookup,{[b]:{'1427154':1000}});assert.equal(r.state,'roof');assert.ok(r.state==='roof'&&Math.abs(r.roof_m2-23.2258529)<1e-9);
 assert.deepEqual(roofResult('1427154',null,undefined,{[b]:{'1427154':1000}}),{state:'unknown'});
});
test('a v2 map is used only when it is a complete export; otherwise the page stays on v1',()=>{
 const v1=parseCitySummary(summary);
 assert.equal(mapVersion(v1),1);assert.equal(releasedV2(v1),false);
 const v2={...v1,version:2,model_version:'balanced-replay',processing:{total_blocks:1105,completed_blocks:1105}};
 assert.equal(mapVersion(v2),2);assert.equal(releasedV2(v2),true);
 assert.equal(releasedV2({...v2,processing:{total_blocks:1105,completed_blocks:177}}),false);
 assert.equal(releasedV2({...v2,status:'running'}),false);
 assert.equal(mapVersion({...v1,model:{...v1.model,model_version:'x'}}),2);
});

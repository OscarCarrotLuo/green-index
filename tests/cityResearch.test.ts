import test from 'node:test';
import assert from 'node:assert/strict';
import {parseDivision,parseEvaluation,solarDenominator,exportKey,currentExport,imageryTileSize,parseResearch,componentView,frameBounds,dateRange,parseVegSummary,parseVegImagery,parseVegAreas,vegBreaks,vegScale,cityValue,areaValue,parseSolarSummary,parsePvGeometry,parseSolarEvaluation,parseDisplayGeometry,targetImagery,imageryZoom,isLocalPreview,LOCAL_PREVIEW_IMAGERY,pointsFromDetections,joinPath,isResearchCity,VEG_CLASSES,parseSolarReview,parseSourceCoverage,observedShare,partlyObserved} from '../src/cityResearch/model.ts';
import {parseShardIndex,blocksIn,shardJSON} from '../src/cityResearch/pvShards.ts';
import {parseNaipRegistration,naipKey,PC_REGISTER,attachNaip,type NaipState} from '../src/cityResearch/naipSource.ts';
import {gzipSync} from 'node:zlib';

// Synthetic fixtures for parsing rules only: not any city's results.
const research=(components:Record<string,unknown>,extra:Record<string,unknown>={})=>({schema_version:1,id:'san-francisco',name:'San Francisco',scope:'City limits',bounds:[-123.2,37.6,-122.3,37.9],components,...extra});
const running={status:'running',base:'data/san-francisco/vegetation',completed_blocks:18,total_blocks:98};

test('every selected study area but Philadelphia (own loader) can open a research export; removed regions never do',()=>{
 for(const id of ['new-york','los-angeles','san-francisco','chicago','dallas-fort-worth','houston','atlanta','washington','miami','boston','detroit','seattle','san-diego','denver','orlando'])assert.ok(isResearchCity(id));
 for(const id of ['philadelphia','phoenix','tampa','minneapolis','riverside'])assert.ok(!isResearchCity(id));
});
test('research.json must be schema 1 for this city with valid bounds',()=>{
 assert.equal(parseResearch(research({vegetation:running,solar:{status:'source_check',base:''}}),'san-francisco').components.vegetation.total_blocks,98);
 assert.throws(()=>parseResearch(research({}),'chicago'),/does not match/);
 assert.throws(()=>parseResearch({...research({}),schema_version:2},'san-francisco'),/schema_version/);
 assert.throws(()=>parseResearch({...research({}),bounds:[1,2,0,3]},'san-francisco'),/bounds/);
});
test('a missing component is still being prepared; an unknown status is an error, never complete',()=>{
 const r=parseResearch(research({vegetation:{status:'finished',base:'data/x'}}),'san-francisco');
 assert.equal(r.components.solar.status,'source_check');
 assert.equal(r.components.vegetation.status,'error');
 assert.match(r.components.vegetation.message??'',/finished/);
});
test('a complete component needs an application-relative base',()=>{
 assert.throws(()=>parseResearch(research({vegetation:{status:'complete',base:'https://elsewhere.example/v'}}),'san-francisco'),/base/);
 assert.throws(()=>parseResearch(research({vegetation:{status:'complete',base:'../philadelphia/vegetation-2d'}}),'san-francisco'),/base/);
 assert.equal(parseResearch(research({vegetation:{status:'complete',base:'data/san-francisco/vegetation/'}}),'san-francisco').components.vegetation.base,'data/san-francisco/vegetation');
});
test('progress shows block counts only, and only complete may show values',()=>{
 const v=componentView(parseResearch(research({vegetation:running}),'san-francisco').components.vegetation);
 assert.equal(v.kind,'progress');
 if(v.kind==='progress'){assert.equal(v.blocks,'18 of 98 blocks');assert.ok(Math.abs((v.fraction??0)-18/98)<1e-9);assert.equal(v.label,'Mapping the city')}
 const check=componentView({status:'source_check',base:'',message:'Locating 2018 roof imagery'});
 assert.deepEqual(check,{kind:'progress',status:'source_check',label:'Locating 2018 roof imagery',fraction:null,blocks:null});
 assert.equal((componentView({status:'source_check',base:''}) as {label:string}).label,'Checking sources');
 assert.equal(componentView({status:'error',base:''}).kind,'error');
 assert.deepEqual(componentView({status:'complete',base:'data/x'}),{kind:'complete'});
 // Counts past the total never read as more than complete.
 const over=componentView({status:'running',base:'',completed_blocks:120,total_blocks:98});
 if(over.kind==='progress'){assert.equal(over.fraction,1);assert.equal(over.blocks,'98 of 98 blocks');assert.equal(over.label,'Preparing results')}
});
test('framing prefers an optional view extent over the full city bounds',()=>{
 assert.deepEqual(frameBounds(parseResearch(research({}),'san-francisco')),[[-123.2,37.6],[-122.3,37.9]]);
 assert.deepEqual(frameBounds(parseResearch(research({},{view_bounds:[-122.52,37.70,-122.35,37.83]}),'san-francisco')),[[-122.52,37.70],[-122.35,37.83]]);
});

const totals={tracts:3,land_m2:3e6,observed_land_m2:2.9e6,tree_m2:6e5,low_vegetation_m2:3e5,vegetation_m2:9e5,tree_pct:20.7,low_vegetation_pct:10.3,vegetation_pct:31,source_coverage_pct:96.7};
const vegSummary={schema_version:1,city:'san-francisco',name:'San Francisco',period:'2018',scope:'City limits',model:{name:'U-Net',architecture:'U-Net, 4 bands'},totals,
 tiles:{url:'tiles/{z}/{x}/{y}.png',minzoom:10,maxzoom:15,bounds:[-122.5,37.7,-122.35,37.8]},denominator:'Share of observed non-water land',
 sources:[{label:'NAIP 2018',url:'https://example.org/naip'},{label:'bad',url:'javascript:alert(1)'}],examples:[{id:'e1',rgb:'examples/e1.webp',prediction:'examples/e1.png',center:[-122.4,37.75]},{id:'bad',rgb:'/abs.webp',prediction:'p.png',center:[0,0]}]};
test('vegetation summary must belong to this city, with numeric totals and relative tiles',()=>{
 const s=parseVegSummary(vegSummary,'san-francisco');
 assert.equal(cityValue(s.totals,'tree'),20.7);
 assert.deepEqual(s.sources.map(x=>x.label),['NAIP 2018']);
 assert.deepEqual(s.examples.map(x=>x.id),['e1']);
 assert.deepEqual(s.classes,VEG_CLASSES);
 assert.throws(()=>parseVegSummary({...vegSummary,city:'philadelphia'},'san-francisco'),/does not match/);
 assert.throws(()=>parseVegSummary({...vegSummary,totals:{...totals,tree_pct:null}},'san-francisco'),/totals/);
 assert.throws(()=>parseVegSummary({...vegSummary,tiles:{...vegSummary.tiles,url:'https://x/{z}/{x}/{y}.png'}},'san-francisco'),/tiles/);
});
const tract=(id:string,v:number|null,label:unknown=[-122.4,37.75])=>({type:'Feature',geometry:{type:'Polygon',coordinates:[[[0,0],[1,0],[1,1],[0,0]]]},properties:{id,name:`Tract ${id}`,area_km2:1,observed_land_m2:1e6,model_tree_pct:v,model_low_vegetation_pct:v,model_vegetation_pct:v,source_coverage_pct:100,label}});
test('imagery dates read as one range',()=>{
 assert.equal(dateRange(['2018-08-04T00:00:00Z','2018-07-23T00:00:00Z'].sort()),'Jul 23 – Aug 4, 2018');
 assert.equal(dateRange(['2018-07-23T00:00:00Z']),'Jul 23, 2018');
 assert.equal(dateRange([]),null);
 assert.deepEqual(parseVegSummary({...vegSummary,imagery_dates:['2018-08-04T00:00:00Z','bad','2018-07-23T00:00:00Z']},'san-francisco').imagery_dates,['2018-07-23T00:00:00Z','2018-08-04T00:00:00Z']);
});
test('tracts keep model shares, drop unlabeled features, and leave missing shares empty',()=>{
 const t=parseVegAreas({type:'FeatureCollection',features:[tract('1',12.4),tract('2',null),tract('3',40,null)]});
 assert.deepEqual(t.features.map(f=>f.properties.id),['1','2']);
 assert.equal(areaValue(t.features[1].properties,'vegetation'),null);
 assert.throws(()=>parseVegAreas({type:'FeatureCollection',features:[]}),/no usable/);
});
test('tract classes are whole-percent quantiles, strictly increasing',()=>{
 assert.deepEqual(vegBreaks([1,2,3,4,5,6,7,8,9,10,null]),[3,5,6,8]);
 assert.deepEqual(vegBreaks([5,5,5,5]),[5]);
 const scale=vegScale(parseVegAreas({type:'FeatureCollection',features:[tract('1',10),tract('2',20),tract('3',30),tract('4',40),tract('5',50)]}),'tree');
 assert.equal(scale.palette.length,scale.cuts.length+1);
 assert.equal(scale.colorOf(null),'transparent');
 assert.equal(scale.colorOf(50),scale.palette.at(-1));
});

const solarSummary={scope:'citywide',status:'complete',period:'2018',definition:'d',city:'san-francisco',imagery:{label:'SF 2018 orthoimagery',tile_url:'https://imagery.example/tile/{z}/{y}/{x}'},model:{architecture:'U-Net'},roof_mask:{},
 totals:{areas:3,mapped_km2:1,buildings:10,roof_m2:1000,pv_m2:10,coverage:.01,pv_buildings:1},tiles:{bounds:[-122.5,37.7,-122.35,37.8],rgb:{minzoom:15,maxzoom:20}},sources:[]};
test('solar summary needs this city and its own https imagery, never a fallback',()=>{
 assert.equal(targetImagery(parseSolarSummary(solarSummary,'san-francisco')),'https://imagery.example/tile/{z}/{y}/{x}');
 assert.throws(()=>parseSolarSummary({...solarSummary,city:'philadelphia'},'san-francisco'),/does not match/);
 assert.throws(()=>parseSolarSummary({...solarSummary,imagery:{label:'x'}},'san-francisco'),/imagery template/);
 assert.throws(()=>parseSolarSummary({...solarSummary,imagery:{label:'x',tile_url:'http://imagery.example/{z}/{x}/{y}'}},'san-francisco'),/imagery template/);
});
test('PV markers come from outline centres when no point file exists',()=>{
 const pts=pointsFromDetections({type:'FeatureCollection',features:[
  {type:'Feature',geometry:{type:'Polygon',coordinates:[]},properties:{id:'a',building_id:'1',roof_m2:10,pv_m2:2,coverage:.2,center:[-122.4,37.75]}},
  {type:'Feature',geometry:{type:'Polygon',coordinates:[]},properties:{id:'b',building_id:'2',roof_m2:10,pv_m2:2,coverage:.2}}]});
 assert.deepEqual(pts.features.map(f=>f.geometry.coordinates),[[-122.4,37.75]]);
 assert.equal(joinPath('/green-index/data/sf/vegetation/','/tiles/{z}/{x}/{y}.png'),'/green-index/data/sf/vegetation/tiles/{z}/{x}/{y}.png');
});

test('an export is current only while its component is complete in the same city and folder',()=>{
 const done={status:'complete' as const,base:'data/new-york/vegetation'};
 const key=exportKey('new-york',done);
 assert.equal(key,'new-york|data/new-york/vegetation');
 const loaded={key:key!,summary:'v1'};
 assert.equal(currentExport(loaded,key),loaded);
 // Withdrawn to source_check or running: no key, so the loaded v1 export is not shown.
 assert.equal(exportKey('new-york',{...done,status:'source_check'}),null);
 assert.equal(currentExport(loaded,exportKey('new-york',{...done,status:'running'})),null);
 // A new folder or another city is a different export, to be read again.
 assert.equal(currentExport(loaded,exportKey('new-york',{...done,base:'data/new-york/vegetation-v2'})),null);
 assert.equal(currentExport(loaded,exportKey('san-francisco',done)),null);
 assert.equal(currentExport(null,key),null);
});
test('the DFW loopback tile service is accepted only in a local preview, exactly, for its own city',()=>{
 const local='http://127.0.0.1:8767/tiles/dfw/2015/{z}/{x}/{y}.png';
 assert.equal(LOCAL_PREVIEW_IMAGERY['dallas-fort-worth'],local);
 const base=parseSolarSummary({...solarSummary,city:'dallas-fort-worth'},'dallas-fort-worth');
 const dfw={...base,imagery:{...base.imagery,tile_url:local}};
 assert.equal(targetImagery(dfw,true),local);
 assert.equal(targetImagery(dfw,false),null);
 assert.equal(targetImagery({...dfw,city:'san-francisco'} as typeof dfw,true),null);
 const {city:_c,...noCity}=dfw as typeof dfw&{city?:string};
 assert.equal(targetImagery(noCity as typeof dfw,true),null);
 for(const t of ['http://127.0.0.1:8767/tiles/dfw/2017/{z}/{x}/{y}.png','http://127.0.0.1:8768/tiles/dfw/2015/{z}/{x}/{y}.png','http://localhost:8767/tiles/dfw/2015/{z}/{x}/{y}.png',local+'?x=1','http://127.0.0.1:8767/tiles/dfw/2015/{z}/{x}/{y}.png#','http://203.0.113.5:8767/tiles/dfw/2015/{z}/{x}/{y}.png'])
  assert.equal(targetImagery({...dfw,imagery:{...dfw.imagery,tile_url:t}},true),null,t);
 // Remote and production imagery stays https, local preview or not.
 assert.equal(targetImagery(base,true),'https://imagery.example/tile/{z}/{y}/{x}');
 assert.equal(targetImagery({...base,imagery:{...base.imagery,tile_url:'http://imagery.example/{z}/{x}/{y}'}},true),null);
 // A hosted page (any non-local host) keeps the accepted export: it parses, and only its local-preview imagery is withheld.
 const hosted=parseSolarSummary({...solarSummary,city:'dallas-fort-worth',imagery:{label:'DFW 2015',tile_url:local}},'dallas-fort-worth');
 assert.equal(hosted.totals.pv_m2,solarSummary.totals.pv_m2);
 assert.equal(targetImagery(hosted,isLocalPreview('greenindex.github.io')),null);
 assert.equal(targetImagery(hosted,isLocalPreview('127.0.0.1')),local);
 // Another loopback template, or plain http elsewhere, is never valid, local or hosted.
 assert.throws(()=>parseSolarSummary({...solarSummary,city:'dallas-fort-worth',imagery:{label:'DFW 2015',tile_url:'http://127.0.0.1:9999/{z}/{x}/{y}.png'}},'dallas-fort-worth'),/imagery template/);
 assert.equal(isLocalPreview('127.0.0.1'),true);assert.equal(isLocalPreview('localhost'),true);assert.equal(isLocalPreview('[::1]'),true);
 assert.equal(isLocalPreview('greenindex.example'),false);assert.equal(isLocalPreview('127.0.0.1.example'),false);assert.equal(isLocalPreview(''),false);
});
test('imagery zoom follows the export when it states a sane range, else the tile pyramid from z15',()=>{
 const s=parseSolarSummary(solarSummary,'san-francisco');
 assert.deepEqual(imageryZoom(s),{minzoom:15,maxzoom:20});
 assert.deepEqual(imageryZoom({...s,imagery:{...s.imagery,minzoom:17,maxzoom:20}} as typeof s),{minzoom:17,maxzoom:20});
 assert.deepEqual(imageryZoom({...s,imagery:{...s.imagery,minzoom:20,maxzoom:17}} as typeof s),{minzoom:15,maxzoom:20});
 assert.deepEqual(imageryZoom({...s,imagery:{...s.imagery,minzoom:'17',maxzoom:20}} as typeof s),{minzoom:15,maxzoom:20});
 assert.deepEqual(imageryZoom({...s,imagery:{...s.imagery,minzoom:-1,maxzoom:30}} as typeof s),{minzoom:15,maxzoom:20});
});
test('imagery tile size is 512 only when the export says so',()=>{
 const s=parseSolarSummary(solarSummary,'san-francisco');
 assert.equal(imageryTileSize(s),256);
 assert.equal(imageryTileSize(parseSolarSummary({...solarSummary,imagery:{...solarSummary.imagery,tile_size:512}},'san-francisco')),512);
 assert.equal(imageryTileSize(parseSolarSummary({...solarSummary,imagery:{...solarSummary.imagery,tile_size:'512'}},'san-francisco')),256);
 assert.equal(targetImagery(parseSolarSummary({...solarSummary,imagery:{label:'SF 2022',tile_url:'https://tile.sf.gov/api/tiles/p2022_rgb8cm/{z}/{x}/{y}',tile_size:512}},'san-francisco')),'https://tile.sf.gov/api/tiles/p2022_rgb8cm/{z}/{x}/{y}');
});

test('a local raster test is read from summary.evaluation; without an IoU there is no test',()=>{
 const e=parseVegSummary({...vegSummary,evaluation:{mean_iou:.7072698303,vegetation_iou:.7840069646,class_iou:{'Other land':.85,'Tree canopy':.58,'Grass / shrub':.49,Water:.9,bad:2},test_sites:21,test_patches:84,scope:'Held-out agreement with a local land-cover product'}},'san-francisco').evaluation;
 assert.equal(e?.kind,'raster');assert.equal(e?.test_sites,21);assert.equal(e?.test_patches,84);
 assert.deepEqual(e?.class_iou.map(([k])=>k),['Other land','Tree canopy','Grass / shrub','Water']);
 assert.equal(parseVegSummary(vegSummary,'san-francisco').evaluation,null);
 assert.equal(parseEvaluation({test_sites:21,scope:'no metrics'}),null);
 assert.equal(parseEvaluation({mean_iou:1.4}),null);
});
test('interpreted points are a point check with their annotation provenance, never a raster test',()=>{
 const p=parseEvaluation({reference_kind:'interpreted_points',vegetation_iou:.61,test_points:400,annotation_source:'Assistant-interpreted NAIP points',annotation_status:'Not reviewed by the user'});
 assert.equal(p?.kind,'points');assert.equal(p?.test_points,400);
 assert.equal(p?.annotation_source,'Assistant-interpreted NAIP points');assert.equal(p?.annotation_status,'Not reviewed by the user');
 // test_points alone also marks a point check.
 assert.equal(parseEvaluation({vegetation_iou:.6,test_points:120})?.kind,'points');
 assert.equal(parseEvaluation({reference_kind:'local_raster',vegetation_iou:.78,test_sites:21})?.kind,'raster');
});
test('five-city solar measures observed building-footprint area; a roof-class export keeps roof wording',()=>{
 const fp=parseSolarSummary({...solarSummary,roof_mask:{label:'Building footprints',rule:'Observed image pixels within building footprints'}},'san-francisco');
 assert.equal(solarDenominator(fp).area,'observed building-footprint area');
 assert.equal(solarDenominator(fp).buildings,'mapped footprints');
 assert.equal(solarDenominator(fp).pvMany,'footprints');
 assert.equal(solarDenominator(parseSolarSummary({...solarSummary,roof_mask:{label:'2018 roof class'},definition:'PV / roof'},'san-francisco')).area,'observed roof area');
});
test('an explicit roof_mask.kind decides the solar denominator over words in the rule',()=>{
 const roof=parseSolarSummary({...solarSummary,roof_mask:{kind:'reference_roof',label:'2017 land-cover roof class within building footprints',rule:'Roof-class pixels intersected with 2026 building footprints'},definition:'PV / observed roof within footprints'},'san-francisco');
 assert.equal(roof.roof_mask.kind,'reference_roof');
 assert.equal(solarDenominator(roof).area,'observed roof area');
 assert.equal(solarDenominator(roof).buildings,'buildings with observed roof');
 assert.equal(solarDenominator(roof).pvMany,'buildings');
 assert.equal(solarDenominator(roof).none,'No observed roof');
 const fp=parseSolarSummary({...solarSummary,roof_mask:{kind:'building_footprint',label:'Observed roof pixels',rule:'Pixels inside the city roof layer'}},'san-francisco');
 assert.equal(solarDenominator(fp).area,'observed building-footprint area');
 // An unknown kind falls back to the wording rule.
 assert.equal(solarDenominator(parseSolarSummary({...solarSummary,roof_mask:{kind:'other',label:'Building footprints'}},'san-francisco')).area,'observed building-footprint area');
});

test('a division names the browsing unit; without one there is no area browsing',()=>{
 const v=parseVegSummary({...vegSummary,totals:{...totals,districts:11},division:{kind:'supervisorial_district',label:'Supervisorial districts',features:'districts.geojson',csv:'districts.csv'}},'san-francisco');
 assert.deepEqual(v.division,{kind:'supervisorial_district',label:'Supervisorial districts',features:'districts.geojson',csv:'districts.csv',count:11,vintage:null,assigned_pct:null,sources:[]});
 assert.equal(parseVegSummary(vegSummary,'san-francisco').division,null);
 // `features` may be the feature count, with the default file; unsafe paths are refused.
 assert.deepEqual(parseDivision({kind:'ward',label:'Wards',features:50},{},'districts.geojson'),{kind:'ward',label:'Wards',features:'districts.geojson',csv:null,count:50,vintage:null,assigned_pct:null,sources:[]});
 // Boundary vintage, assigned share and https sources are carried for the Model tab.
 const w=parseDivision({kind:'wards',label:'Wards',features:'districts.geojson',boundary_vintage:'May 2023 ward boundaries',sources:[{label:'Chicago Wards',url:'https://data.cityofchicago.org/x'},{label:'local',url:'outputs/x.json'}]},{district_assignment_pct:99.77},'districts.geojson');
 assert.equal(w?.vintage,'May 2023 ward boundaries');assert.equal(w?.assigned_pct,99.77);assert.deepEqual(w?.sources.map(x=>x.label),['Chicago Wards']);
 assert.equal(parseDivision({kind:'ward',label:'Wards',features:'../philadelphia/x.geojson'},{},'districts.geojson')?.features,'districts.geojson');
 assert.equal(parseDivision({kind:'ward',label:'  '},{},'districts.geojson'),null);
 // A district export needs no tract count.
 const {tracts:_,...noTracts}=totals;
 assert.equal(parseVegSummary({...vegSummary,totals:{...noTracts,districts:11}},'san-francisco').totals.districts,11);
});
test('a district solar export counts districts and may omit mapped km²',()=>{
 const {areas:_a,mapped_km2:_m,...rest}=solarSummary.totals;
 const s=parseSolarSummary({...solarSummary,totals:{...rest,districts:11,land_km2:121.29,admin_km2:600.13},division:{kind:'supervisorial_district',label:'Supervisorial districts',features:'areas.geojson'}},'san-francisco');
 assert.equal(s.totals.areas,11);assert.equal(s.totals.mapped_km2,121.29);
 assert.equal(s.division?.label,'Supervisorial districts');assert.equal(s.division?.count,11);
 assert.equal(parseSolarSummary(solarSummary,'san-francisco').division,null);
});
test('a point check reads the land-class IoU',()=>{
 const p=parseEvaluation({reference_kind:'interpreted_points',land_mean_iou:.66,mean_iou:.5,test_points:240,annotation_source:'Codex-interpreted NAIP points',annotation_status:'Not reviewed by the user'});
 assert.equal(p?.kind,'points');assert.equal(p?.land_mean_iou,.66);assert.equal(p?.test_points,240);
 assert.equal(parseEvaluation({reference_kind:'interpreted_points',land_mean_iou:.66})?.land_mean_iou,.66);
});

test('vegetation historical imagery: an https XYZ template labelled NAIP YEAR, else none',()=>{
 const naip={label:'USDA NAIP 2017',tile_url:'https://imagery.example/mosaic/tiles/WebMercatorQuad/{z}/{x}/{y}?collection=naip',tile_size:256,minzoom:10,maxzoom:18,period:'2017',attribution:'USDA Farm Service Agency',url:'https://imagery.example/dataset/naip'};
 assert.deepEqual(parseVegImagery(naip,'2018'),{url:naip.tile_url,registration:null,tileSize:256,minzoom:10,maxzoom:18,label:'NAIP 2017',attribution:'<a href="https://imagery.example/dataset/naip" target="_blank" rel="noopener">NAIP 2017</a>'});
 assert.equal(parseVegSummary({...vegSummary,imagery:naip},'san-francisco').imagery?.label,'NAIP 2017');
 assert.equal(parseVegSummary(vegSummary,'san-francisco').imagery,null);
 assert.equal(parseVegImagery({...naip,period:undefined},'2018')?.label,'NAIP 2018');
 assert.equal(parseVegImagery({...naip,tile_size:512},'')?.tileSize,512);
 assert.equal(parseVegImagery({...naip,tile_url:'http://imagery.example/{z}/{x}/{y}'},''),null);
 assert.equal(parseVegImagery({...naip,tile_url:'https://imagery.example/{z}/{x}'},''),null);
 assert.equal(parseVegImagery({...naip,minzoom:19},''),null);
 assert.equal(parseVegImagery({...naip,url:undefined},'')?.attribution,'NAIP 2017');
 assert.equal(parseVegImagery({...naip,url:'javascript:alert(1)',period:'<b>2017</b>'},'')?.attribution,'NAIP &#60;b&#62;2017&#60;/b&#62;');
});

test('a solar polygon check is shown only with a PV IoU in [0, 1], with its own reference and scope',()=>{
 const e=parseSolarEvaluation({reference_kind:'image_interpreted_polygons',test_sites:5,test_patches:32,iou:.5697,precision:.7629,recall:.6924,pv_area_bias_fraction:-.0924,reference:'AI image-interpreted PV polygons, not user-confirmed field truth',scope:'Spatially held-out diagnostic ROIs; not a representative citywide accuracy estimate.'});
 assert.equal(e?.iou,.5697);assert.equal(e?.test_sites,5);assert.equal(e?.bias,-.0924);
 assert.match(e?.reference??'',/not user-confirmed/);assert.match(e?.scope??'',/not a representative/);
 assert.equal(parseSolarEvaluation({precision:.8}),null);
 assert.equal(parseSolarEvaluation({iou:1.4}),null);
 assert.equal(parseSolarSummary({...solarSummary,evaluation:{iou:.5}},'san-francisco').evaluation?.iou,.5);
 assert.equal(parseSolarSummary(solarSummary,'san-francisco').evaluation,null);
});

test('display geometry: a relative native outline file and the simplification, else nothing',()=>{
 assert.deepEqual(parseDisplayGeometry({simplification_m:.3048,native_file:'detections-native.parquet',area_values:'Native pixel counts, unchanged by map simplification'}),{simplification_m:.3048,native_file:'detections-native.parquet',area_values:'Native pixel counts, unchanged by map simplification'});
 assert.equal(parseDisplayGeometry({native_file:'https://elsewhere.example/x.parquet'}),null);
 assert.equal(parseDisplayGeometry({native_file:'../x.parquet',simplification_m:.3})?.native_file,null);
 assert.equal(parseDisplayGeometry(null),null);
});

test('a reviewed-correction export keeps the frozen model test as baseline only, and its outside-roof layer apart',()=>{
 const base=parseSolarSummary(solarSummary,'san-francisco');
 assert.equal(base.baseline,null);assert.equal(base.review,null);
 const reviewed=parseSolarSummary({...solarSummary,evaluation:{status:'not_evaluated',scope:'Corrected map accuracy has not been evaluated.'},
  baseline_model_evaluation:{iou:.44,precision:.7,recall:.54,test_sites:12},
  review:{version:'v1',supplemental_geometry:'supplemental_reviewed_arrays.geojson',supplemental_m2:10.5,supplemental_in_numerator:false}},'san-francisco');
 assert.equal(reviewed.evaluation,null,'no corrected accuracy is implied');
 assert.equal(reviewed.baseline?.iou,.44);assert.equal(reviewed.evaluation_note,'Corrected map accuracy has not been evaluated.');
 assert.deepEqual(reviewed.review,{version:'v1',supplemental:'supplemental_reviewed_arrays.geojson',supplemental_m2:10.5});
 // A test of the corrected map itself, when published, is shown as such and the baseline is not.
 assert.equal(parseSolarSummary({...solarSummary,evaluation:{iou:.5},baseline_model_evaluation:{iou:.44}},'san-francisco').baseline,null);
 assert.equal(parseSolarReview({supplemental_geometry:'../x.geojson'})?.supplemental,null);
 assert.equal(parseSolarReview({supplemental_geometry:'a.geojson',supplemental_in_numerator:true})?.supplemental,null);
 assert.equal(parseSolarReview({supplemental_geometry:'a.json'})?.supplemental,null);
});

test('unknown source coverage is declared, never zero; off-footprint candidates and markers-only exports are explicit',()=>{
 const plain=parseSolarSummary(solarSummary,'san-francisco');
 assert.equal(plain.source_coverage,null);assert.equal(plain.outside_candidates_m2,null);assert.equal(plain.pv_outlines,true);assert.deepEqual(plain.municipalities,[]);
 const dfw=parseSolarSummary({...solarSummary,source_coverage:{observed_fraction:.84385,expected_m2:7514.19,unobserved_m2:1173.33},outside_candidates:{m2:25.2},pv_outlines:false,
  municipalities:[{id:'unassigned',name:'Unassigned',coverage:.04},{id:'19000',name:'Dallas',coverage:.0123,roof_observed_fraction:.86},{id:'27000',name:'Fort Worth',coverage:null}]},'san-francisco');
 assert.deepEqual(dfw.source_coverage,{observed_fraction:.84385,expected_m2:7514.19,unobserved_m2:1173.33});
 assert.equal(dfw.outside_candidates_m2,25.2);assert.equal(dfw.pv_outlines,false);
 assert.deepEqual(dfw.municipalities.map(m=>[m.name,m.coverage]),[['Dallas',.0123],['Fort Worth',null]]);
 for(const bad of [{observed_fraction:1.2},{observed_fraction:-0.1},{observed_fraction:'0.9'},{},null])assert.equal(parseSourceCoverage(bad),null);
 assert.equal(parseSolarSummary({...solarSummary,outside_candidates:{m2:-1}},'san-francisco').outside_candidates_m2,null);
});
test('an observed share rounds down, so a partly observed area never reads 100%',()=>{
 assert.equal(observedShare(.99999),'99.9%');assert.equal(observedShare(.84385),'84.3%');assert.equal(observedShare(1),'100.0%');assert.equal(observedShare(0),'0.0%');
 assert.equal(partlyObserved(.5),true);assert.equal(partlyObserved(1),false);assert.equal(partlyObserved(null),false);assert.equal(partlyObserved(undefined),false);assert.equal(partlyObserved(0),true);
});
test('native PV geometry: a local index with roof PV; candidate and unknown layers only when declared',()=>{
 const layers={roof_pv:{polygons:3},outside_candidates:{polygons:2},unknown_coverage:{polygons:1}};
 assert.deepEqual(parsePvGeometry({index:'pv/index.json',layers}),{index:'pv/index.json',candidates:true,unknown:true});
 assert.deepEqual(parsePvGeometry({index:'pv/index.json',layers:{roof_pv:{polygons:0}}}),{index:'pv/index.json',candidates:false,unknown:false});
 for(const bad of [{index:'../pv/index.json',layers},{index:'/pv/index.json',layers},{index:'https://x/index.json',layers},{index:'pv/index.csv',layers},{index:'pv/index.json',layers:{outside_candidates:{polygons:2}}},null])assert.equal(parsePvGeometry(bad),null);
 assert.equal(parseSolarSummary({...solarSummary,pv_outlines:false,pv_geometry:{index:'pv/index.json',layers}},'san-francisco').pv_geometry?.index,'pv/index.json');
 assert.equal(parseSolarSummary(solarSummary,'san-francisco').pv_geometry,null);
});
test('the shard index keeps plain path segments and finite boxes; blocks are chosen by viewport',()=>{
 const files={roof_pv:'roof_pv.geojson.gz',outside_candidates:'outside_candidates.geojson.gz',unknown_coverage:'unknown_coverage.geojson.gz'};
 const idx=parseShardIndex({files,blocks:[{id:'1_-1',bbox:[0,0,1,1],roof:2,outside:0,unknown:1},{id:'../x',bbox:[0,0,1,1],roof:1},{id:'2_-1',bbox:[0,0,'1',1],roof:1},{id:'3_-1',bbox:[2,2,3,3],roof:1,outside:4}]});
 assert.deepEqual(idx.blocks.map(b=>b.id),['1_-1','3_-1']);assert.equal(idx.files.unknown,'unknown_coverage.geojson.gz');
 assert.throws(()=>parseShardIndex({files:{...files,roof_pv:'../roof.gz'},blocks:[]}),/roof_pv/);
 assert.deepEqual(blocksIn(idx.blocks,[0.5,0.5,0.6,0.6]).map(b=>b.id),['1_-1']);
 assert.deepEqual(blocksIn(idx.blocks,[1,1,2,2]).map(b=>b.id),['1_-1','3_-1']);
 assert.deepEqual(blocksIn(idx.blocks,[5,5,6,6]),[]);
});
test('a shard is inflated exactly once: raw gzip here, an already-decoded body as is, never twice',async()=>{
 const fc={type:'FeatureCollection',features:[{type:'Feature',properties:{class:'roof_pv',native_pixels:1},geometry:null}]};
 const text=JSON.stringify(fc),buf=(b:Uint8Array)=>b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength) as ArrayBuffer;
 assert.deepEqual(await shardJSON(buf(gzipSync(text))),fc);
 assert.deepEqual(await shardJSON(buf(new TextEncoder().encode(text))),fc);
 await assert.rejects(shardJSON(buf(gzipSync(gzipSync(text)))));
});
test('a paused layer and a finished scan under review are resting states: their message, no progress, no promise',()=>{
 const r=parseResearch(research({vegetation:{status:'complete',base:'data/x/veg'},solar:{status:'paused',base:'data/x/solar',message:'Paused for this release.'}}),'san-francisco');
 assert.deepEqual(componentView(r.components.solar),{kind:'paused',message:'Paused for this release.'});
 const nyc=parseResearch(research({solar:{status:'review',base:'data/x/solar'}}),'san-francisco');
 assert.equal(componentView(nyc.components.solar).kind,'review');
 assert.equal(exportKey('san-francisco',nyc.components.solar),null);
});
test('NAIP: a frozen registration for the fixed endpoint, NAIP ids and descending-id order; else no registration',()=>{
 const reg={api:PC_REGISTER,query:{collections:['naip'],ids:['ny_m_4007301_se_18_1_20170809_20171207','ny_m_4007302_se_18_1_20170809_20171207'],sortby:[{field:'id',direction:'desc'}]},tile_params:{collection:'naip',assets:'image',asset_bidx:'image|1,2,3',rescale:'0,255'}};
 const ok=parseNaipRegistration(reg);assert.equal(ok?.query.ids.length,2);assert.equal(ok?.params.asset_bidx,'image|1,2,3');
 for(const bad of [{...reg,api:'https://example.com/register'},{...reg,query:{...reg.query,collections:['sentinel-2-l2a']}},{...reg,query:{...reg.query,sortby:[{field:'id',direction:'asc'}]}},
  {...reg,query:{...reg.query,ids:['../x']}},{...reg,tile_params:{...reg.tile_params,expression:'b1*2'}},{...reg,tile_params:{...reg.tile_params,collection:'other'}}])assert.equal(parseNaipRegistration(bad),null);
 const im=parseVegImagery({registration:reg,tile_size:256,minzoom:11,maxzoom:18,period:'2017',url:'https://planetarycomputer.microsoft.com/dataset/naip'},'');
 assert.equal(im?.url,null);assert.equal(im?.registration?.query.ids.length,2);assert.equal(im?.label,'NAIP 2017');
 // A legacy fixed template still parses (it may expire); with neither source there is no NAIP layer.
 assert.equal(parseVegImagery({tile_url:'https://t.example/{z}/{x}/{y}.png'},'2018')?.registration,null);
 assert.equal(parseVegImagery({period:'2017'},'2017'),null);
 assert.notEqual(naipKey({...im!,url:null}),naipKey({...im!,url:null,minzoom:12}));
});
// A minimal map: events, one raster source and its layer, as attachNaip uses them.
class FakeMap{
 handlers=new Map<string,Set<(e:unknown)=>void>>();sources=new Map<string,Record<string,unknown>>();layers=new Map<string,unknown>();fired:string[]=[];
 on(t:string,f:(e:unknown)=>void){if(!this.handlers.has(t))this.handlers.set(t,new Set());this.handlers.get(t)!.add(f)}
 off(t:string,f:(e:unknown)=>void){this.handlers.get(t)?.delete(f)}
 emit(t:string,e:unknown={}){for(const f of this.handlers.get(t)??[])f(e)}
 fire(t:string){this.fired.push(t)}
 addSource(id:string,src:Record<string,unknown>){const s:Record<string,unknown>={...src};s.setTiles=(v:string[])=>{s.tiles=v};this.sources.set(id,s)}
 getSource(id:string){return this.sources.get(id)}
 addLayer(l:{id:string}){this.layers.set(l.id,l)}getLayer(id:string){return this.layers.get(id)}
 removeLayer(id:string){this.layers.delete(id)}removeSource(id:string){this.sources.delete(id)}getStyle(){return {}}
}
test('NAIP is credited only after a delivered tile; a failed view falls back; expiries retry once, never in a loop',async()=>{
 const real=globalThis.fetch;let posts=0,gets=0,tilejson410=0;
 globalThis.fetch=(async(_u:unknown,o:{method?:string}={})=>{
  if(o.method==='POST'){posts++;return Response.json({links:[{rel:'tilejson',href:`https://planetarycomputer.microsoft.com/api/data/v1/mosaic/s${posts}/tilejson.json`}]})}
  gets++;if(tilejson410>0){tilejson410--;return new Response('',{status:410})}
  return Response.json({tiles:[`https://planetarycomputer.microsoft.com/api/data/v1/mosaic/s${posts}/tiles/{z}/{x}/{y}`]})}) as typeof fetch;
 const tick=()=>new Promise(r=>setTimeout(r,0));
 let n=0;const reg=()=>parseNaipRegistration({api:PC_REGISTER,query:{collections:['naip'],ids:[`case_${++n}`],sortby:[{field:'id',direction:'desc'}]},tile_params:{collection:'naip'}})!;
 const open=(r=reg())=>{const m=new FakeMap(),states:NaipState[]=[];attachNaip(m as never,{url:null,registration:r,tileSize:256,minzoom:11,maxzoom:18,bounds:[0,0,1,1],attribution:'NAIP 2017'},()=>'district-fill',s=>states.push(s));return {m,states}};
 const err=(m:FakeMap,status:number)=>m.emit('error',{sourceId:'naip',error:{status}});
 try{
  // Registered and drawing, but no credit until a tile arrives.
  const a=open();await tick();await tick();
  assert.deepEqual(a.states,['loading','pending']);assert.equal(a.m.getSource('naip')?.attribution,undefined);
  a.m.emit('sourcedata',{sourceId:'naip',tile:{state:'loaded'}});
  assert.deepEqual(a.states,['loading','pending','ready']);assert.equal(a.m.getSource('naip')?.attribution,'NAIP 2017');assert.ok(a.m.fired.includes('sourcedata'));
  // A view with some imagery is kept; empty (404) tiles alone are not a failure.
  for(let i=0;i<3;i++)err(a.m,503);a.m.emit('sourcedata',{sourceId:'naip',tile:{state:'loaded'}});a.m.emit('idle');assert.ok(a.m.getLayer('naip'));
  const b=open();await tick();await tick();for(let i=0;i<4;i++)err(b.m,404);b.m.emit('idle');assert.deepEqual(b.states,['loading','pending']);
  // A whole view failing falls back to context imagery; later expiries do nothing.
  const c=open();await tick();await tick();for(let i=0;i<6;i++)err(c.m,503);c.m.emit('idle');
  assert.deepEqual(c.states,['loading','pending','failed']);assert.equal(c.m.getLayer('naip'),undefined);assert.equal(c.m.getSource('naip'),undefined);
  const before=posts;err(c.m,410);await tick();assert.equal(posts,before);
  // A tile 410 renews once; a second within the window fails without another registration.
  const d=open();await tick();await tick();d.m.emit('sourcedata',{sourceId:'naip',tile:{state:'loaded'}});
  const p0=posts;err(d.m,410);err(d.m,410);await tick();await tick();assert.equal(posts,p0+1);assert.match(String((d.m.getSource('naip')?.tiles as string[])[0]),new RegExp(`/s${p0+1}/`));
  err(d.m,410);await tick();assert.equal(d.states.at(-1),'failed');assert.equal(posts,p0+1);
  // A first TileJSON 410 registers once more; a second 410 fails.
  tilejson410=1;const p1=posts,g1=gets;const e=open();await tick();await tick();await tick();
  assert.equal(posts-p1,2);assert.equal(gets-g1,2);assert.deepEqual(e.states,['loading','pending']);
  tilejson410=2;const f=open();for(let i=0;i<6;i++)await tick();assert.deepEqual(f.states,['loading','failed']);
 }finally{globalThis.fetch=real}
});
test('a layer outside the study is unavailable: a still statement, never inferred and never complete',()=>{
 const r=parseResearch(research({vegetation:{status:'complete',base:'data/x/veg'},solar:{status:'unavailable',base:'',message:'Rooftop solar is not part of this study for X.'}}),'san-francisco');
 assert.deepEqual(componentView(r.components.solar),{kind:'unavailable',message:'Rooftop solar is not part of this study for X.'});
 assert.equal(exportKey('san-francisco',r.components.solar),null);
});

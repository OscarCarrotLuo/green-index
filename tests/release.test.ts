import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {parseCityVeg3d,thinTrees,absoluteTemplate,TREE_BUDGET} from '../src/philadelphia/vegetation3dModel.ts';
import {parsePrelimSolar,parseTileIndex,groupsInView,prelimFrame,safePath} from '../src/cityResearch/preliminarySolar.ts';
import {SOLAR_STATES,solarState,cityLenses,shownLens} from '../src/solarAvailability.ts';

const pub=(p:string)=>new URL(`../public/${p}`,import.meta.url);
const json=(p:string)=>JSON.parse(readFileSync(pub(p),'utf8'));
const OTHER15=['new-york','los-angeles','san-francisco','chicago','dallas-fort-worth','houston','atlanta','washington','miami','boston','detroit','seattle','san-diego','denver','orlando'];

test('every other study area has a valid 3D view file over its own published class tiles',()=>{
 for(const city of OTHER15){
  const s=parseCityVeg3d(json(`data/${city}/vegetation-3d.json`),city);
  assert.ok(s,city);
  assert.equal(s.classes.tiles,`data/${city}/vegetation-districts-v1/tiles/{z}/{x}/{y}.png`);
  assert.deepEqual(s.classes.tree,[40,115,76]);assert.equal(s.buildings.kind,'osm');
  const [w,so,e,n]=s.bbox;assert.ok(s.center[0]>=w&&s.center[0]<=e&&s.center[1]>=so&&s.center[1]<=n,city);
  // The view file's research bounds and tiles belong to the current export.
  assert.deepEqual(s.bbox,json(`data/${city}/research.json`).bounds);
 }
 const good=json('data/atlanta/vegetation-3d.json');
 assert.equal(parseCityVeg3d(good,'boston'),null,'another city is refused');
 assert.equal(parseCityVeg3d({...good,classes:{...good.classes,tiles:'https://x/{z}/{x}/{y}.png'}},'atlanta'),null);
 assert.equal(parseCityVeg3d({...good,view:{...good.view,pitch:89}},'atlanta'),null);
 assert.equal(parseCityVeg3d({...good,buildings:{source:'unknown'}},'atlanta'),null);
});

test('the drawn tree set stays within budget: close tiles whole, the outer ring thinned evenly',()=>{
 const tile=(n:number)=>{const a=new Float64Array(n*4);for(let i=0;i<n;i++)a[i*4]=i;return a};
 assert.equal(thinTrees([tile(10)],[tile(10)],100).length/4,20);
 const near=[tile(30000)],far=[tile(60000),tile(60000)],out=thinTrees(near,far);
 assert.ok(out.length/4<=TREE_BUDGET+2,'within budget');
 assert.equal(out.subarray(0,30000*4).filter((_,i)=>i%4===0).every((v,i)=>v===i),true,'every close tree kept');
 assert.ok(thinTrees([tile(TREE_BUDGET*2)],[tile(5)]).length/4<=TREE_BUDGET+1,'a huge close set is thinned too');
 assert.equal(thinTrees([],[]).length,0);
});

const meta={city:'new-york',status:'preliminary_citywide_candidates',label:'Citywide solar candidates',scope_label:'2018 · Citywide model screening',imagery_year:2018,
 model:{architecture:'U-Net',checkpoint:'abc'},coverage:'Model screening of 2,757 candidate blocks',map:{bounds:[-74.26,40.49,-73.7,40.92]},
 layers:[{id:'districts',label:'Districts',type:'geojson',geometry:'Polygon',path:'districts.geojson',min_zoom:0,max_zoom:13},
  {id:'groups',label:'Candidates',type:'tile-index',geometry:'Polygon',path:'group-tile-index.json',min_zoom:13,max_zoom:22},
  {id:'predictions',label:'Predicted PV',type:'geojson',geometry:'Polygon',path:'predictions.geojson'},
  {id:'bad',label:'x',type:'geojson',geometry:'Polygon',path:'../secret.json'}],
 scenes:[{id:'s1',label:'Sample 1',center:[-73.95,40.7],bounds:[-73.96,40.69,-73.94,40.71],corners:[[-73.96,40.71],[-73.94,40.71],[-73.94,40.69],[-73.96,40.69]],image:'scenes/s1.jpg'},
  {id:'s2',label:'Sample 2',center:[-73.9,40.75],bounds:[-73.91,40.74,-73.89,40.76],corners:null,image:null}]};

test('preliminary solar metadata parses to simple layers and scenes, never a citywide coverage value',()=>{
 const p=parsePrelimSolar(meta,'new-york');
 assert.deepEqual(p.layers.map(l=>[l.id,l.type,l.geometry]),[['districts','geojson','polygon'],['groups','tile-index','polygon'],['predictions','geojson','polygon']]);
 assert.equal(p.layers[1].minZoom,13);assert.equal(p.scenes[0].image,'scenes/s1.jpg');assert.equal(p.scenes[1].corners,null);
 assert.deepEqual(p.model,['architecture: U-Net','checkpoint: abc']);
 assert.deepEqual(prelimFrame(p),[-74.26,40.49,-73.7,40.92]);
 assert.throws(()=>parsePrelimSolar(meta,'chicago'),/not chicago/);
 assert.throws(()=>parsePrelimSolar({...meta,coverage:{citywide_pv_coverage_pct:1.2}},'new-york'),/citywide PV coverage/);
 assert.throws(()=>parsePrelimSolar({...meta,layers:[]},'new-york'),/no usable layers/);
 for(const bad of ['../x.json','/abs.json','https://x/y.json','a\\b.json'])assert.equal(safePath(bad),false,bad);
});

test('NYC viewport groups: only groups meeting the view, nearest first, in either index spelling',()=>{
 const idx=parseTileIndex({groups:[{path:'groups/12/1-1.geojson',bounds:[-74,40.7,-73.99,40.71]},{x:5,y:6,bbox:[-73.9,40.8,-73.89,40.81]},{path:'groups/12/far.geojson',bounds:[-75,41,-74.9,41.1]},{path:'../x',bounds:[0,0,1,1]}]});
 assert.deepEqual(idx.map(g=>g.path),['groups/12/1-1.geojson','groups/12/5-6.geojson','groups/12/far.geojson']);
 assert.deepEqual(groupsInView(idx,[-74.05,40.65,-73.85,40.85]).map(g=>g.path),['groups/12/1-1.geojson','groups/12/5-6.geojson']);
 assert.equal(groupsInView(idx,[-74.05,40.65,-73.85,40.85],1).length,1);
});

test('Solar options follow the published exports: measured where research.json is complete, preliminary only with a published product',()=>{
 for(const city of OTHER15){
  const status=json(`data/${city}/research.json`).components.solar.status,state=solarState(city);
  if(status==='complete')assert.equal(state,'measured',city);
  if(state==='measured'&&city!=='philadelphia')assert.equal(status,'complete',city);
  if(state==='preliminary'){assert.ok(existsSync(pub(`data/${city}/solar-preliminary-v1/metadata.json`)),`${city} preliminary metadata`);assert.equal(status,'preliminary',city);
   // The published preliminary product parses and states no citywide coverage.
   const p=parsePrelimSolar(json(`data/${city}/solar-preliminary-v1/metadata.json`),city);assert.ok(p.layers.length>0&&p.scenes.length>0,city)}
  if(status==='preliminary')assert.equal(state,'preliminary',city);
  if(state==='none')assert.deepEqual(cityLenses(city),['satellite','vegetation']);
 }
 assert.equal(SOLAR_STATES.philadelphia,'measured');
 assert.deepEqual(Object.keys(SOLAR_STATES).sort(),['chicago','dallas-fort-worth','los-angeles','new-york','philadelphia','san-francisco']);
 assert.equal(shownLens('atlanta','solar'),'vegetation');assert.equal(shownLens('san-francisco','solar'),'solar');
 for(const removed of ['tampa','minneapolis','riverside','phoenix'])assert.equal(solarState(removed),'none');
});

test('tile templates keep their {z}/{x}/{y} placeholders when made absolute (Philadelphia buildings and class tiles)',()=>{
 const t=absoluteTemplate('/green-index/data/philadelphia/vegetation-3d/buildings/{z}/{x}/{y}.pbf','https://example.github.io/green-index/#/');
 assert.equal(t,'https://example.github.io/green-index/data/philadelphia/vegetation-3d/buildings/{z}/{x}/{y}.pbf');
 assert.ok(!/%7B|%7D/i.test(t));
 assert.equal(absoluteTemplate('data/x/{z}/{x}/{y}.png','http://127.0.0.1:5173/green-index/'),'http://127.0.0.1:5173/green-index/data/x/{z}/{x}/{y}.png');
});

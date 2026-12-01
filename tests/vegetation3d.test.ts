import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {parseVeg3d,nearPilot,treesFromTile,tilesNear,pixelMetres,crown,mul4} from '../src/philadelphia/vegetation3dModel.ts';

// Synthetic fixtures for parsing and placement rules only: not the published data.
const good={name:'Philadelphia',center:[-75.19,39.955],bbox:[-75.28,39.87,-74.95,40.14],
 buildings:{tiles:'data/philadelphia/vegetation-3d/buildings/{z}/{x}/{y}.pbf',layer:'buildings',minzoom:14,maxzoom:14},
 classes:{tiles:'data/philadelphia/vegetation-2d/tiles/{z}/{x}/{y}.png',zoom:15,tree_rgb:[40,115,76]},
 heights:{buildings:'official',tree:'schematic',low:'flat'}};

test('a well-formed summary resolves both tile templates',()=>{
 const s=parseVeg3d(good,p=>`/base/${p}`);
 assert.ok(s);
 assert.equal(s.buildings.tiles,'/base/data/philadelphia/vegetation-3d/buildings/{z}/{x}/{y}.pbf');
 assert.equal(s.classes.tiles,'/base/data/philadelphia/vegetation-2d/tiles/{z}/{x}/{y}.png');
 assert.deepEqual(s.classes.tree,[40,115,76]);
 assert.equal(s.buildings.minzoom,14);
});

test('unexpected tile folders, bad zooms or colours, and a centre outside the box are refused',()=>{
 assert.equal(parseVeg3d({...good,buildings:{...good.buildings,tiles:'https://example.com/{z}/{x}/{y}.pbf'}}),null);
 assert.equal(parseVeg3d({...good,classes:{...good.classes,tiles:'data/philadelphia/vegetation-3d/{z}/{x}/{y}.png'}}),null);
 assert.equal(parseVeg3d({...good,buildings:{...good.buildings,minzoom:15,maxzoom:14}}),null);
 assert.equal(parseVeg3d({...good,classes:{...good.classes,tree_rgb:[40,115]}}),null);
 assert.equal(parseVeg3d({...good,center:[-74,39.95]}),null);
 assert.equal(parseVeg3d(null),null);
});

test('the camera stays put only when it is already over the city and close in',()=>{
 const box:[number,number,number,number]=[-75.2,39.9,-75.1,40.0];
 assert.ok(nearPilot({lng:-75.15,lat:39.95},15,box));
 assert.ok(!nearPilot({lng:-75.15,lat:39.95},13,box));
 assert.ok(!nearPilot({lng:-75.3,lat:39.95},16,box));
});

/** A size×size RGBA tile with the given pixels painted in the tree colour. */
function tile(size:number,paint:(x:number,y:number)=>boolean){
 const a=new Uint8ClampedArray(size*size*4);
 for(let y=0;y<size;y++)for(let x=0;x<size;x++)if(paint(x,y)){const o=(y*size+x)*4;a[o]=40;a[o+1]=115;a[o+2]=76;a[o+3]=240}
 return a;
}

test('trees are placed one per 2×2 canopy cell, inside the canopy, and grow away from its edge',()=>{
 const size=16,t=treesFromTile(tile(size,(x,y)=>x>=4&&x<12&&y>=4&&y<12),size,0,0,15,[40,115,76]);
 assert.equal(t.length/4,16);
 for(let i=0;i<t.length;i+=4){const px=t[i]*2**15*size,py=t[i+1]*2**15*size;assert.ok(px>4&&px<12&&py>4&&py<12)}
 const heights=Array.from({length:t.length/4},(_,i)=>t[i*4+3]);
 assert.ok(Math.max(...heights)>Math.min(...heights),'interior trees are taller than edge trees');
});

test('an isolated canopy pixel gets one small tree; other colours and empty pixels get none',()=>{
 const size=8,a=tile(size,(x,y)=>x===3&&y===3);
 const g=(5*size+5)*4;a[g]=175;a[g+1]=199;a[g+2]=107;a[g+3]=235; // a grass pixel
 const t=treesFromTile(a,size,0,0,15,[40,115,76]);
 assert.equal(t.length/4,1);assert.equal(t[2],2);assert.equal(t[3],6.5);
 assert.equal(treesFromTile(new Uint8ClampedArray(size*size*4),size,0,0,15,[40,115,76]).length,0);
});

test('a tile edge is not treated as a canopy edge',()=>{
 const size=8,full=treesFromTile(tile(size,()=>true),size,0,0,15,[40,115,76]);
 for(let i=3;i<full.length;i+=4)assert.equal(full[i],crown(size*pixelMetres(15,0,size)).h);
});

test('crowns and heights stay within their schematic ranges',()=>{
 assert.deepEqual(crown(0),{r:2.2,h:6});
 assert.deepEqual(crown(100),{r:6,h:18});
 assert.ok(Math.abs(pixelMetres(15,12410)-3.66)<.05);
});

test('nearby tiles come nearest first and stay on the world grid',()=>{
 const t=tilesNear(.5+.1/2**15,.5+.1/2**15,15,1);
 assert.equal(t.length,9);assert.deepEqual(t[0],[2**14,2**14]);
 assert.equal(tilesNear(0,0,15,1).length,4);
});

test('column-major matrix product matches a hand-built translate-then-scale',()=>{
 const T=[1,0,0,0,0,1,0,0,0,0,1,0,5,6,7,1],S=[2,0,0,0,0,3,0,0,0,0,4,0,0,0,0,1],M=mul4(T,S);
 const p=[1,1,1,1],out=[0,1,2,3].map(r=>[0,1,2,3].reduce((s,c)=>s+M[c*4+r]*p[c],0));
 assert.deepEqual(out,[7,9,11,1]);
});

test('the vegetation legend, 3D key included, sits in the results panel at every width, never over the map',()=>{
 for(const p of ['philadelphia/Workspace.tsx','cityResearch/Workspace.tsx']){
  const s=readFileSync(new URL(`../src/${p}`,import.meta.url),'utf8');
  assert.match(s,/inPanel=wide\|\|lens==='vegetation',panelLegend=inPanel\?legend:null/,p);assert.match(s,/\{!inPanel&&legend\}/,p);assert.doesNotMatch(s,/\{!wide&&legend\}/,p);
 }
});

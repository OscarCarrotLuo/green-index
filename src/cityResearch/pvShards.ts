// Exact native PV geometry published as block shards (summary.pv_geometry): roof PV, off-footprint candidates and unknown coverage.
// Only blocks that meet the view are fetched; parsed blocks sit in a bounded cache and the map sources hold the view's blocks only.
import type {Map as MlMap} from 'maplibre-gl';
import type {Feature,FeatureCollection} from 'geojson';

/** Off-footprint candidates: cyan with a dashed edge, outside the roof numerator. Unknown coverage is hatched grey: not measured, not zero. */
export const CANDIDATE_COLOR='#67e8f9';
export type ShardKind='roof'|'outside'|'unknown';
export const SHARD_KINDS:ShardKind[]=['roof','outside','unknown'];
export type ShardBlock={id:string;bbox:[number,number,number,number];roof:number;outside:number;unknown:number};
export type ShardIndex={files:Record<ShardKind,string>;blocks:ShardBlock[]};
const FILE_KEYS:Record<ShardKind,string>={roof:'roof_pv',outside:'outside_candidates',unknown:'unknown_coverage'};
const SAFE=/^[A-Za-z0-9_.-]+$/;
const count=(v:unknown)=>typeof v==='number'&&Number.isInteger(v)&&v>=0?v:0;

/** The block index: file names and block ids are plain path segments; bounding boxes only select blocks. */
export function parseShardIndex(raw:unknown):ShardIndex{
 const r=raw&&typeof raw==='object'?raw as Record<string,unknown>:null;
 if(!r||!Array.isArray(r.blocks)||!r.files||typeof r.files!=='object')throw Error('PV index: blocks and files are required');
 const f=r.files as Record<string,unknown>,files={} as Record<ShardKind,string>;
 for(const k of SHARD_KINDS){const v=f[FILE_KEYS[k]];if(typeof v!=='string'||!SAFE.test(v))throw Error(`PV index: ${FILE_KEYS[k]} file name`);files[k]=v}
 const blocks=r.blocks.flatMap((b):ShardBlock[]=>{
  const x=b&&typeof b==='object'?b as Record<string,unknown>:null,bb=x?.bbox;
  if(!x||typeof x.id!=='string'||!SAFE.test(x.id)||!Array.isArray(bb)||bb.length!==4||!bb.every(v=>typeof v==='number'&&Number.isFinite(v)))return [];
  return [{id:x.id,bbox:bb as [number,number,number,number],roof:count(x.roof),outside:count(x.outside),unknown:count(x.unknown)}]});
 return {files,blocks};
}
/** Blocks whose bounding box meets [west, south, east, north]. */
export const blocksIn=(blocks:ShardBlock[],[w,s,e,n]:[number,number,number,number])=>blocks.filter(b=>b.bbox[0]<=e&&b.bbox[2]>=w&&b.bbox[1]<=n&&b.bbox[3]>=s);
/** Gzip is undone exactly once. A server that sends Content-Encoding: gzip (Vite does for *.gz) has already inflated the body, so no gzip
 *  magic is left; a static host that sends the raw .gz leaves it to be inflated here. A body still gzipped after that is an error, not a second pass. */
export async function shardJSON(body:ArrayBuffer):Promise<unknown>{
 const b=new Uint8Array(body);
 if(b.length>2&&b[0]===0x1f&&b[1]===0x8b){
  const stream=new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip') as unknown as ReadableWritablePair<Uint8Array,Uint8Array>);
  return JSON.parse(await new Response(stream).text());
 }
 return JSON.parse(new TextDecoder().decode(b));
}
const asFeatures=(raw:unknown,id:string,kind:ShardKind):Feature[]=>{
 const fc=raw as FeatureCollection|null;
 if(!fc||fc.type!=='FeatureCollection'||!Array.isArray(fc.features))throw Error(`PV shard ${id} ${kind}: not a FeatureCollection`);
 return fc.features;
};

export type ShardStats={zoom:number;view:number;loaded:number;cached:number;features:Record<ShardKind,number>;fetched:number;failed:number;tooMany:boolean;bytes:number};
type Entry={features:Record<ShardKind,Feature[]>;n:number};
/** Above this many blocks in one view (only on very large screens at the threshold zoom) nothing new is fetched until the view narrows. */
export const MAX_VIEW_BLOCKS=200;
/** Parsed blocks kept for panning back; the least recently shown go first, and never a block in the current view. */
export const CACHE_BLOCKS=240,CACHE_FEATURES=120_000;
const PARALLEL=6;

export type ShardOptions={indexUrl:string;base:string;minzoom:number;kinds:ShardKind[];
 publish:(kind:ShardKind,fc:FeatureCollection)=>void;stats:(s:ShardStats)=>void;fail:(message:string)=>void};
/** One map, one export. `publish` receives the view's features per kind; `stats` reports what is loaded for QA (dataset attribute). */
export class PvShards{
 private m:MlMap;private indexUrl:string;private base:string;private minzoom:number;private kinds:ShardKind[];
 private publish:ShardOptions['publish'];private stats:ShardOptions['stats'];private fail:ShardOptions['fail'];
 private index:ShardIndex|null=null;
 private cache=new Map<string,Entry>();
 private loading=new Set<string>();
 private queue:ShardBlock[]=[];
 private view:ShardBlock[]=[];
 private abort=new AbortController();
 private frame=0;private fetched=0;private failed=0;private bytes=0;private tooMany=false;private stopped=false;
 constructor(m:MlMap,o:ShardOptions){this.m=m;this.indexUrl=o.indexUrl;this.base=o.base;this.minzoom=o.minzoom;this.kinds=o.kinds;this.publish=o.publish;this.stats=o.stats;this.fail=o.fail}
 async start(){
  try{const r=await fetch(this.indexUrl,{signal:this.abort.signal});if(!r.ok)throw Error(`HTTP ${r.status}`);this.index=parseShardIndex(await r.json())}
  catch(e){if(!this.stopped)this.fail(`PV outlines could not load (${(e as Error).message}). District values remain available.`);return}
  if(this.stopped)return;
  this.m.on('moveend',this.update);this.update();
 }
 stop(){this.stopped=true;this.abort.abort();this.m.off('moveend',this.update);cancelAnimationFrame(this.frame)}
 /** Re-send the current view (after the map sources were rebuilt). */
 refresh(){this.render()}
 private bounds():[number,number,number,number]{const b=this.m.getBounds();return [b.getWest(),b.getSouth(),b.getEast(),b.getNorth()]}
 update=()=>{
  if(!this.index||this.stopped)return;
  if(this.m.getZoom()<this.minzoom){this.view=[];this.queue=[];this.tooMany=false;this.schedule();return}
  const view=blocksIn(this.index.blocks,this.bounds());
  this.tooMany=view.length>MAX_VIEW_BLOCKS;
  this.view=this.tooMany?[]:view;
  const c=this.m.getCenter(),d=(b:ShardBlock)=>((b.bbox[0]+b.bbox[2])/2-c.lng)**2+((b.bbox[1]+b.bbox[3])/2-c.lat)**2;
  this.queue=this.view.filter(b=>!this.cache.has(b.id)&&!this.loading.has(b.id)).sort((a,b)=>d(a)-d(b));
  this.pump();this.schedule();
 };
 private pump(){
  while(this.loading.size<PARALLEL&&this.queue.length){const b=this.queue.shift()!;if(!this.cache.has(b.id)&&!this.loading.has(b.id))this.load(b)}
 }
 private async load(b:ShardBlock){
  this.loading.add(b.id);
  const features:Record<ShardKind,Feature[]>={roof:[],outside:[],unknown:[]};
  try{
   await Promise.all(this.kinds.filter(k=>b[k]>0).map(async k=>{
    const r=await fetch(`${this.base}/blocks/${b.id}/${this.index!.files[k]}`,{signal:this.abort.signal});
    if(!r.ok)throw Error(`HTTP ${r.status}`);
    const body=await r.arrayBuffer();this.bytes+=body.byteLength;
    features[k]=asFeatures(await shardJSON(body),b.id,k);
    if(features[k].length!==b[k])throw Error(`PV shard ${b.id} ${k}: ${features[k].length} of ${b[k]} polygons`);
   }));
   this.cache.set(b.id,{features,n:features.roof.length+features.outside.length+features.unknown.length});this.fetched++;
   this.evict();
  }catch(e){if((e as Error).name==='AbortError'||this.stopped)return;this.failed++;console.warn((e as Error).message)}
  finally{this.loading.delete(b.id);if(!this.stopped){this.pump();this.schedule()}}
 }
 private evict(){
  const keep=new Set(this.view.map(b=>b.id));
  let total=0;for(const e of this.cache.values())total+=e.n;
  for(const [id,e] of this.cache){
   if(this.cache.size<=CACHE_BLOCKS&&total<=CACHE_FEATURES)break;
   if(keep.has(id))continue;
   this.cache.delete(id);total-=e.n;
  }
 }
 private schedule(){if(!this.frame)this.frame=requestAnimationFrame(()=>{this.frame=0;this.render()})}
 private render(){
  const out:Record<ShardKind,Feature[]>={roof:[],outside:[],unknown:[]};let loaded=0;
  for(const b of this.view){const e=this.cache.get(b.id);if(!e)continue;loaded++;
   // Touch: re-insert so the map's iteration order is least recently shown first.
   this.cache.delete(b.id);this.cache.set(b.id,e);
   for(const k of SHARD_KINDS)for(const f of e.features[k])out[k].push(f)}
  for(const k of this.kinds)this.publish(k,{type:'FeatureCollection',features:out[k]});
  this.stats({zoom:Math.round(this.m.getZoom()*100)/100,view:this.view.length,loaded,cached:this.cache.size,features:{roof:out.roof.length,outside:out.outside.length,unknown:out.unknown.length},
   fetched:this.fetched,failed:this.failed,tooMany:this.tooMany,bytes:this.bytes});
 }
}

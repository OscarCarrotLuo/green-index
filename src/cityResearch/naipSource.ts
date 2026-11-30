// Source-year NAIP beneath the vegetation classes. Planetary Computer mosaic searches expire, so the export publishes only its frozen
// query (exact item ids, descending id) and the page registers it when the map opens. One registration serves the whole session;
// an expired search (HTTP 410, on TileJSON or tiles) is renewed once. NAIP is credited only after a tile has actually been delivered;
// if NAIP cannot be served, or a whole view of its tiles fails, the layer is removed and the map keeps its labelled context imagery,
// so nothing is attributed to NAIP that is not NAIP. Analysis class tiles and values are separate and untouched.
import type {Map as MlMap,RasterTileSource,MapSourceDataEvent} from 'maplibre-gl';

export const PC_REGISTER='https://planetarycomputer.microsoft.com/api/data/v1/mosaic/register';
const PC_ORIGIN='https://planetarycomputer.microsoft.com/';
export type NaipRegistration={query:{collections:string[];ids:string[];sortby:{field:string;direction:string}[]};params:Record<string,string>};
/** `pending`: registered and drawing, no tile delivered yet (no NAIP credit). `ready`: a NAIP tile has been delivered (credit shown). */
export type NaipState='off'|'loading'|'pending'|'ready'|'failed';
export type NaipSpec={url:string|null;registration:NaipRegistration|null;tileSize:256|512;minzoom:number;maxzoom:number;bounds:[number,number,number,number];attribution:string};

/** Registration only for the fixed endpoint, the NAIP collection, plain item ids and the frozen descending-id order; tile parameters from a fixed list. */
const PARAM_KEYS=['collection','assets','asset_bidx','rescale'];
export function parseNaipRegistration(raw:unknown):NaipRegistration|null{
 const r=raw&&typeof raw==='object'?raw as Record<string,unknown>:null,q=r?.query as Record<string,unknown>|undefined,p=r?.tile_params as Record<string,unknown>|undefined;
 if(!r||r.api!==PC_REGISTER||!q||!p)return null;
 const ids=q.ids,sort=q.sortby;
 if(JSON.stringify(q.collections)!=='["naip"]'||!Array.isArray(ids)||!ids.length||ids.length>2000||!ids.every(i=>typeof i==='string'&&/^[A-Za-z0-9_.-]{1,96}$/.test(i)))return null;
 if(JSON.stringify(sort)!==JSON.stringify([{field:'id',direction:'desc'}]))return null;
 const params:Record<string,string>={};
 for(const [k,v] of Object.entries(p)){if(!PARAM_KEYS.includes(k)||typeof v!=='string')return null;params[k]=v}
 if(params.collection!=='naip')return null;
 return {query:{collections:['naip'],ids:ids as string[],sortby:[{field:'id',direction:'desc'}]},params};
}

const sessions=new Map<string,Promise<string>>();
/** A search can expire between registration and its TileJSON: a first TileJSON 410 registers once more; a second fails. */
async function register(r:NaipRegistration,retried=false):Promise<string>{
 const res=await fetch(PC_REGISTER,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(r.query)});
 if(!res.ok)throw Error(`NAIP registration: HTTP ${res.status}`);
 const reg=await res.json() as {links?:{rel?:string;href?:string}[]};
 const href=reg.links?.find(l=>l.rel==='tilejson')?.href;
 if(typeof href!=='string'||!href.startsWith(PC_ORIGIN))throw Error('NAIP registration: no TileJSON link');
 const url=new URL(href);for(const [k,v] of Object.entries(r.params))url.searchParams.set(k,v);
 const tj=await fetch(url.toString());
 if(tj.status===410&&!retried)return register(r,true);
 if(!tj.ok)throw Error(`NAIP TileJSON: HTTP ${tj.status}`);
 const tile=((await tj.json()) as {tiles?:unknown[]}).tiles?.[0];
 if(typeof tile!=='string'||!tile.startsWith(PC_ORIGIN)||!['{z}','{x}','{y}'].every(k=>tile.includes(k)))throw Error('NAIP TileJSON: no tile template');
 return tile;
}
/** The session's tile template for this query: an active registration is reused; `renew` replaces it. A failure is not cached. */
export function naipTiles(r:NaipRegistration,renew=false):Promise<string>{
 const key=JSON.stringify(r);if(renew)sessions.delete(key);
 let p=sessions.get(key);
 if(!p){const fresh=register(r);p=fresh;sessions.set(key,fresh);fresh.catch(()=>{if(sessions.get(key)===fresh)sessions.delete(key)})}
 return p;
}
/** One renewal per expiry: a further 410 this soon after renewing means the service is refusing, not that the search aged out. */
const RENEW_GAP_MS=10*60_000;
export const naipKey=(n:{url:string|null;registration:NaipRegistration|null;tileSize:number;minzoom:number;maxzoom:number;attribution:string})=>
 [n.url??'',n.registration?JSON.stringify(n.registration):'',n.tileSize,n.minzoom,n.maxzoom,n.attribution].join('|');

/** Add the `naip` raster source and a hidden layer below `before()` once its tiles resolve (state `pending`); credit it on the
 *  first delivered tile (`ready`). Returns a disposer. */
export function attachNaip(m:MlMap,spec:NaipSpec,before:()=>string,onState:(s:NaipState)=>void):()=>void{
 let live=true,done=false,lastRenew=0,renewing=false,delivered=false,viewOk=0,viewFailed=0,settle:ReturnType<typeof setTimeout>|undefined;
 type Settling=MlMap&{triggerRepaint?:()=>void;isSourceLoaded?:(id:string)=>boolean};
 const remove=()=>{if(m.getLayer('naip'))m.removeLayer('naip');if(m.getSource('naip'))m.removeSource('naip')};
 const fail=()=>{if(!live||done)return;done=true;clearTimeout(settle);remove();onState('failed')};
 // Credit only once imagery is on screen: set the source attribution, then let the attribution control re-read it.
 const credit=()=>{const src=m.getSource('naip') as (RasterTileSource&{attribution?:string})|undefined;if(!src)return;src.attribution=spec.attribution;
  (m as MlMap&{fire?:(type:string,data:object)=>void}).fire?.('sourcedata',{dataType:'source',sourceDataType:'metadata',sourceId:'naip'})};
 const onData=(e:{sourceId?:string;tile?:{state?:string}})=>{
  if(!live||done||e.sourceId!=='naip'||e.tile?.state!=='loaded')return;
  viewOk++;if(!delivered){delivered=true;credit();onState('ready')}};
 const onError=(e:{sourceId?:string;error?:{status?:number}})=>{
  if(!live||done||e.sourceId!=='naip')return;
  const status=e.error?.status;
  if(status===410&&spec.registration){
   if(renewing)return;
   if(Date.now()-lastRenew<RENEW_GAP_MS){fail();return}
   renewing=true;lastRenew=Date.now();
   naipTiles(spec.registration,true).then(url=>{renewing=false;viewOk=0;viewFailed=0;if(live&&!done)(m.getSource('naip') as RasterTileSource|undefined)?.setTiles([url])},()=>{renewing=false;fail()});
   return;
  }
  // 404 is an empty tile (no NAIP item there), not a failure; anything else counts against the current view.
  if(status===404)return;
  viewFailed++;
  // MapLibre schedules no frame after a failed tile, so `idle` may not come until the next interaction: ask for one,
  // and check again once the source has settled.
  (m as Settling).triggerRepaint?.();
  clearTimeout(settle);settle=setTimeout(()=>{if(live&&!done&&m.getSource('naip')&&(m as Settling).isSourceLoaded?.('naip'))onIdle()},1500);
 };
 // When a settled view drew no NAIP tile and some failed, the source has failed as a group: fall back to context imagery.
 const onIdle=()=>{if(!live||done||renewing)return;if(viewFailed>0&&viewOk===0){fail();return}viewOk=0;viewFailed=0};
 m.on('sourcedata',onData as (e:MapSourceDataEvent)=>void);m.on('error',onError as (e:MapSourceDataEvent)=>void);m.on('idle',onIdle);
 onState('loading');
 const add=(url:string)=>{if(!live||done)return;remove();
  m.addSource('naip',{type:'raster',tiles:[url],tileSize:spec.tileSize,minzoom:spec.minzoom,maxzoom:spec.maxzoom,bounds:spec.bounds});
  m.addLayer({id:'naip',type:'raster',source:'naip',layout:{visibility:'none'}},before());
  onState('pending')};
 const source=spec.registration?naipTiles(spec.registration):spec.url?Promise.resolve(spec.url):Promise.reject(Error('No NAIP source'));
 source.then(add,e=>{console.warn((e as Error).message);fail()});
 return ()=>{live=false;clearTimeout(settle);m.off('sourcedata',onData as (e:MapSourceDataEvent)=>void);m.off('error',onError as (e:MapSourceDataEvent)=>void);m.off('idle',onIdle);try{if(m.getStyle())remove()}catch{/* map removed */}};
}

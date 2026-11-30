import {shardJSON} from './cityResearch/pvShards';

// Map-only district geometry. Root publishes a simplified, valid display copy beside each district file
// (districts-display.geojson.gz: same features and properties, about a fifth of the size); the original districts.geojson
// stays the download and the fallback. Values never come from the display copy's geometry.
export const displayPath=(featuresPath:string)=>featuresPath.replace(/districts\.geojson$/,'districts-display.geojson.gz');

/** Parsed export files are kept for the page session, so returning to a city or lens reuses them without a new download. */
const cache=new Map<string,Promise<unknown>>();
export function cachedJSON(url:string,load:()=>Promise<unknown>){
 let p=cache.get(url);if(!p){p=load();cache.set(url,p);p.catch(()=>{if(cache.get(url)===p)cache.delete(url)})}
 return p;
}
/** The display copy when published (and the browser can inflate it), else the original file. */
export function mapDistricts(url:string,signal:AbortSignal,original:(url:string,signal:AbortSignal)=>Promise<unknown>):Promise<unknown>{
 const display=displayPath(url);
 if(display===url||typeof DecompressionStream==='undefined')return original(url,signal);
 return cachedJSON(display,()=>fetch(display).then(async r=>{
  if(!r.ok||/text\/html/.test(r.headers.get('content-type')??''))throw Error('no display copy');
  return shardJSON(await r.arrayBuffer());
 })).then(raw=>{const fc=raw as {type?:unknown;features?:unknown};if(fc?.type!=='FeatureCollection'||!Array.isArray(fc.features))throw Error('display copy');return raw})
  .catch(()=>{if(signal.aborted)throw new DOMException('aborted','AbortError');return original(url,signal)});
}

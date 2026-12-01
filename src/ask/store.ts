import {useEffect,useState,useSyncExternalStore} from 'react';
import {parseMapRequest,type Answer,type Context,type MapRequest} from './askModel';

// Ask Atlas state shared by the header question field, the #/ask page and the city maps: the question being typed (the header field and the
// page field show the same draft), a request to focus the page's field, the conversation (kept while moving between pages), and the latest map
// request (from an answer's map action or from the address), which a city map applies once its districts have loaded.
const subs=new Set<()=>void>();const emit=()=>subs.forEach(f=>f());
const subscribe=(f:()=>void)=>{subs.add(f);return()=>{subs.delete(f)}};

let draft='';
export const setDraft=(v:string)=>{draft=v;emit()};
export const useDraft=()=>useSyncExternalStore(subscribe,()=>draft);

let focusTick=0;
/** Asks the #/ask page to focus its question field (now if it is open, else when it opens). */
export const requestAskFocus=()=>{focusTick++;emit()};
export const useFocusTick=()=>useSyncExternalStore(subscribe,()=>focusTick);
/** The header field's entry: open #/ask (unless already there) and focus the page's question field, keeping what was typed. */
export function enterAsk(){requestAskFocus();if(!/^#\/(ask|agent)\b/.test(location.hash))location.hash='/ask'}

export type Turn={id:number;text:string;status:'loading'|'done'|'error';answer?:Answer;error?:'offline'|'model'|'timeout'|'empty'|'busy'|'limited'};
export type Session={turns:Turn[];context?:Context};
let session:Session={turns:[]};
export const useSession=()=>useSyncExternalStore(subscribe,()=>session);
export const updateSession=(f:(s:Session)=>Session)=>{session=f(session);emit()};

let request:(MapRequest&{n:number})|null=null,n=0;const mapSubs=new Set<()=>void>();
export function requestMap(r:MapRequest){request={...r,n:++n};mapSubs.forEach(f=>f())}
/** The latest request for this city and layer (with a counter, so the same request can be applied twice), or null. */
export function useMapRequest(city:string,layer:'vegetation'|'solar'){
 const [r,setR]=useState(()=>request&&request.city===city&&request.layer===layer?request:null);
 useEffect(()=>{const f=()=>{if(request&&request.city===city&&request.layer===layer)setR(request)};f();mapSubs.add(f);return()=>{mapSubs.delete(f)}},[city,layer]);
 return r;
}
/** Reads a map request from the address (#/city/…?metric=…&district=…), e.g. after a reload or a shared link. */
export function requestFromHash(hash:string){const r=parseMapRequest(hash);if(r&&(!request||request.city!==r.city||request.layer!==r.layer||JSON.stringify(request.districtIds)!==JSON.stringify(r.districtIds)||request.metric!==r.metric))requestMap(r)}

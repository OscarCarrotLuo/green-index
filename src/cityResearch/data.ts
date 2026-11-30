import {useEffect,useMemo,useRef,useState} from 'react';
import type {FeatureCollection} from 'geojson';
import {researchAsset} from '../philadelphia/assets';
import {cachedJSON,mapDistricts} from '../displayGeometry';
import {coverageScale,parseDetections,parseDistricts,type CityDistricts,type CityGrid,type CitySummary,type Detections,type DetectionPoints} from '../philadelphia/solarCityModel';
import type {CityUnit} from '../philadelphia/solarCityMap';
import {parseResearch,parseSolarSummary,type TargetSolarSummary,parseVegAreas,parseVegSummary,pointsFromDetections,areaValue,vegScale,joinPath,exportKey,currentExport,
 type Component,type Metric,type Research,type VegAreas,type VegSummary} from './model';

/** A dev server answers a missing file with the app shell, so a 404 or a non-JSON answer means "not published". */
class Missing extends Error{}
async function fetchJSON(url:string,signal:AbortSignal|undefined,cache:RequestCache){
 const r=await fetch(url,{signal,cache});
 if(r.status===404||(r.ok&&!r.headers.get('content-type')?.includes('json')))throw new Missing(url);
 if(!r.ok)throw Error(`${url.split('/').slice(-2).join('/')}: HTTP ${r.status}`);
 return r.json();
}
/** Export files (versioned folders) use normal HTTP caching and a page-session cache of parsed results; a cancelled view simply stops waiting.
 *  research.json is revalidated on each read (no-cache), since it is the switch that publishes or withdraws a component. */
function getJSON(url:string,signal:AbortSignal){
 if(url.endsWith('/research.json'))return fetchJSON(url,signal,'no-cache');
 const p=cachedJSON(url,()=>fetchJSON(url,undefined,'default'));
 return new Promise<any>((resolve,reject)=>{if(signal.aborted)return reject(new DOMException('aborted','AbortError'));const stop=()=>reject(new DOMException('aborted','AbortError'));signal.addEventListener('abort',stop,{once:true});p.then(v=>{signal.removeEventListener('abort',stop);resolve(v)},e=>{signal.removeEventListener('abort',stop);reject(e)})});
}
const optional=(url:string,signal:AbortSignal)=>getJSON(url,signal).catch(e=>{if(e instanceof Missing)return null;throw e});
const POLL_MS=60_000;

export type ResearchState={state:'loading'}|{state:'missing'}|{state:'error';message:string}|{state:'ready';research:Research};
/** research.json for a five-city map, re-read every minute: progress, completion and a component withdrawn from `complete` all reach an open page.
 *  An unchanged file keeps the same state object, so nothing re-renders. */
export function useCityResearch(cityId:string){
 const [s,setS]=useState<ResearchState>({state:'loading'}),[tick,setTick]=useState(0),last=useRef('');
 useEffect(()=>{setS({state:'loading'});last.current=''},[cityId]);
 useEffect(()=>{const abort=new AbortController();
  getJSON(researchAsset(`data/${cityId}/research.json`),abort.signal).then(raw=>{
   const text=JSON.stringify(raw);if(text===last.current)return;
   const research=parseResearch(raw,cityId);last.current=text;setS({state:'ready',research})})
   .catch(e=>{if(e.name==='AbortError')return;last.current='';setS(prev=>e instanceof Missing?{state:'missing'}:prev.state==='ready'?prev:{state:'error',message:e.message})});
  return()=>abort.abort()},[cityId,tick]);
 // Re-reading stops once every component is final (complete, unavailable, paused or in review); a running export keeps the page current.
 const live=s.state!=='ready'||Object.values(s.research.components).some(c=>c.status==='running'||c.status==='source_check');
 useEffect(()=>{if(!live)return;const id=setInterval(()=>setTick(n=>n+1),POLL_MS);return()=>clearInterval(id)},[cityId,live]);
 return s;
}

/** Re-run selection resets whenever the component points at another export (or none): a tract id from the old export means nothing in the new one. */
function useOnKeyChange(key:string|null,reset:()=>void){
 const [seen,setSeen]=useState(key);
 if(seen!==key){setSeen(key);reset()}
}

type VegLoaded={key:string;summary:VegSummary;areas:VegAreas|null};
/** Vegetation export of a complete component: summary and tract shares, loaded the first time the lens opens and again whenever the export changes. */
export function useVegetationExport(cityId:string,c:Component,active:boolean){
 const key=exportKey(cityId,c),base=key?researchAsset(c.base):'';
 const [loaded,setLoaded]=useState<VegLoaded|null>(null),[failure,setFailure]=useState<{key:string;message:string}|null>(null),[retry,setRetry]=useState(0);
 const [metric,setMetric]=useState<Metric>('vegetation'),[pixels,setPixels]=useState(false),[selected,setSelected]=useState(''),[hovered,setHovered]=useState('');
 const [tab,setTab]=useState<'areas'|'model'|'examples'>('areas');
 useOnKeyChange(key,()=>{setLoaded(null);setFailure(null);setSelected('');setHovered('');setPixels(false);setTab('areas')});
 const data=currentExport(loaded,key);
 useEffect(()=>{if(!active||!key||loaded?.key===key)return;const abort=new AbortController();setFailure(null);
  // Districts load only when the summary declares its division; an export without one (tracts) offers citywide values and pixels only.
  getJSON(`${base}/summary.json`,abort.signal).then(async s=>{const summary=parseVegSummary(s,cityId);
   // The map draws the published display copy of the districts when there is one; downloads keep the original file.
   const areas=summary.division?parseVegAreas(await mapDistricts(joinPath(base,summary.division.features),abort.signal,getJSON)):null;
   if(!abort.signal.aborted)setLoaded({key,summary,areas})})
   .catch(e=>{if(e.name==='AbortError')return;setFailure({key,message:e instanceof Missing?'The vegetation export is marked complete but its files are not published yet.':`Vegetation results could not load (${e.message}).`})});
  return()=>abort.abort()},[active,key,base,cityId,retry,loaded?.key]);
 const summary=data?.summary??null,tracts=data?.areas??null,division=summary?.division??null;
 // Without districts the map shows the 1 m classes.
 const showPixels=pixels||!!summary&&!tracts;
 const scale=useMemo(()=>tracts?vegScale(tracts,metric):null,[tracts,metric]);
 const ranked=useMemo(()=>tracts?[...tracts.features].map(f=>f.properties).sort((a,b)=>(areaValue(b,metric)??-1)-(areaValue(a,metric)??-1)):[],[tracts,metric]);
 const tract=selected&&tracts?tracts.features.find(f=>f.properties.id===selected)?.properties??null:null;
 return {complete:!!key,key,base,summary,areas:tracts,division,error:failure?.key===key?failure.message:'',setRetry,metric,setMetric,pixels:showPixels,setPixels,selected,setSelected,hovered,setHovered,tab,setTab,scale,ranked,tract,
  tileUrl:summary?`${location.origin}${joinPath(base,summary.tiles.url)}`:null};
}
export type VegetationExport=ReturnType<typeof useVegetationExport>;

type SolarLoaded={key:string;summary:TargetSolarSummary;areas:CityDistricts|null;grid:CityGrid|null;points:DetectionPoints|null;supplemental:FeatureCollection|null};
type SolarOutlines={key:string;detections:Detections;points:DetectionPoints};
/** Citywide solar export of a complete component, in the citywide solar field names. PV outlines load as the map closes in, unless they are the only source of city-scale markers. */
export function useSolarExport(cityId:string,c:Component,active:boolean,zoomed:boolean){
 const key=exportKey(cityId,c),base=key?researchAsset(c.base):'';
 const [loaded,setLoaded]=useState<SolarLoaded|null>(null),[outlines,setOutlines]=useState<SolarOutlines|null>(null),[failure,setFailure]=useState<{key:string;message:string}|null>(null),[retry,setRetry]=useState(0);
 const [unit,setUnitState]=useState<CityUnit>('districts'),[area,setArea]=useState(''),[cell,setCell]=useState(''),[hovered,setHovered]=useState('');
 const [tab,setTab]=useState<'areas'|'parameters'>('areas');
 useOnKeyChange(key,()=>{setLoaded(null);setOutlines(null);setFailure(null);setUnitState('districts');setArea('');setCell('');setHovered('');setTab('areas')});
 const data=currentExport(loaded,key),lines=currentExport(outlines,key);
 useEffect(()=>{if(!active||!key||loaded?.key===key)return;const abort=new AbortController();setFailure(null);
  // Areas load only for a declared division (districts); a tract-era export offers the citywide value and native grid blocks.
  getJSON(`${base}/summary.json`,abort.signal).then(async raw=>{const summary=parseSolarSummary(raw,cityId);
   // Reviewed PV outside the mapped roofs, when published, is its own layer and never part of the roof totals.
   const supp=summary.review?.supplemental??null;
   const [a,g,p,x]=await Promise.all([summary.division?getJSON(joinPath(base,summary.division.features),abort.signal):null,optional(`${base}/grid.geojson`,abort.signal),optional(`${base}/detection_points.geojson`,abort.signal),supp?optional(joinPath(base,supp),abort.signal):null]);
   const next:SolarLoaded={key,summary,areas:a?parseDistricts(a):null,grid:g as CityGrid|null,points:p?parseDetections<DetectionPoints>(p):null,supplemental:x&&typeof x==='object'&&(x as FeatureCollection).type==='FeatureCollection'?x as FeatureCollection:null};if(!abort.signal.aborted)setLoaded(next)})
   .catch(e=>{if(e.name==='AbortError')return;setFailure({key,message:e instanceof Missing?'The solar export is marked complete but its files are not published yet.':`Solar results could not load (${e.message}).`})});
  return()=>abort.abort()},[active,key,base,cityId,retry,loaded?.key]);
 // Outlines are needed close in, or at once when no point file was published; an export that declares no outline file is never asked.
 // Viewport shards (pv_geometry) replace the whole-city outline file close in.
 const needOutlines=!!data&&data.summary.pv_outlines&&!data.summary.pv_geometry&&(zoomed||!data.points);
 useEffect(()=>{if(!active||!key||!needOutlines||outlines?.key===key)return;const abort=new AbortController();
  getJSON(`${base}/detections.geojson`,abort.signal).then(d=>{const detections=parseDetections<Detections>(d);if(!abort.signal.aborted)setOutlines({key,detections,points:pointsFromDetections(detections)})}).catch(()=>{});
  return()=>abort.abort()},[active,key,base,needOutlines,outlines?.key]);
 const summary=data?.summary??null,supplemental=data?.supplemental??null,areas=data?.areas??null,grid=data?.grid??null,points=data?.points??lines?.points??null,detections=lines?.detections??null;
 const areaScale=useMemo(()=>coverageScale((areas?.features??[]).map(f=>f.properties.coverage)),[areas]);
 const gridScale=useMemo(()=>grid?coverageScale(grid.features.map(f=>f.properties.coverage)):null,[grid]);
 const ranked=useMemo(()=>[...(areas?.features??[])].map(f=>f.properties).sort((a,b)=>(b.coverage??-1)-(a.coverage??-1)),[areas]);
 const division=summary?.division??null;
 // Native PV geometry shards beside the summary (index and its folder); the map loads them by viewport.
 const pg=summary?.pv_geometry??null,pgDir=pg&&pg.index.includes('/')?pg.index.slice(0,pg.index.lastIndexOf('/')):'';
 const geometry=useMemo(()=>pg?{index:joinPath(base,pg.index),base:pgDir?joinPath(base,pgDir):base,candidates:pg.candidates,unknown:pg.unknown}:null,[pg,pgDir,base]);
 // Districts when declared (with the grid as an alternative); otherwise the native grid alone.
 const view:CityUnit=division&&areas?(grid?unit:'districts'):'grid';
 const setUnit=(u:CityUnit)=>{setUnitState(u);setArea('');setCell('');setHovered('')};
 const selectedArea=area?areas?.features.find(f=>f.properties.id===area)?.properties??null:null;
 const selectedCell=cell?grid?.features.find(f=>f.properties.id===cell)?.properties??null:null;
 return {complete:!!key,key,base,summary,supplemental,division,areas,grid,points,detections,geometry,error:failure?.key===key?failure.message:'',setRetry,unit:view,setUnit,area,setArea,cell,setCell,hovered,setHovered,tab,setTab,areaScale,gridScale,ranked,selectedArea,selectedCell};
}
export type SolarExport=ReturnType<typeof useSolarExport>;

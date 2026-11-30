// Preliminary rooftop-solar products (NYC citywide candidates, one calibrated LA block, Chicago test sites), per the root
// SOLAR_INVENTORY.json frontend contract: data/<city>/solar-preliminary-v1/metadata.json with layers and scenes, paths relative to it.
// Pure parsing and geometry helpers; these maps never carry a citywide PV-coverage percentage.
export const PRELIM_DIR='solar-preliminary-v1';
type Box=[number,number,number,number];
type LngLat=[number,number];
export type PrelimLayer={id:string;label:string;type:'geojson'|'tile-index';geometry:'point'|'line'|'polygon';path:string;minZoom:number;maxZoom:number;meaning:string;defaultVisible:boolean};
export type PrelimScene={id:string;label:string;center:LngLat;bounds:Box;corners:[LngLat,LngLat,LngLat,LngLat]|null;image:string|null;pixels:number|null;credit:string|null;note:string|null};
export type PrelimSolar={city:string;status:string;label:string;scopeLabel:string;imageryYear:number|null;model:string[];coverage:string[];interpretation:string;credit:string;headline:string;
 metrics:{precision:number|null;recall:number|null;iou:number|null;scope:string}|null;preview:{path:string;label:string}|null;
 map:{center:LngLat|null;zoom:number|null;bounds:Box|null};layers:PrelimLayer[];scenes:PrelimScene[]};
export type TileGroup={path:string;bounds:Box};

const num=(v:unknown):v is number=>typeof v==='number'&&Number.isFinite(v);
const str=(v:unknown):v is string=>typeof v==='string'&&v.trim().length>0;
const obj=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const lngLat=(v:unknown):v is LngLat=>Array.isArray(v)&&v.length===2&&num(v[0])&&num(v[1])&&v[0]>=-180&&v[0]<=180&&v[1]>=-90&&v[1]<=90;
const box=(v:unknown):v is Box=>Array.isArray(v)&&v.length===4&&v.every(num)&&v[0]<v[2]&&v[1]<v[3]&&v[0]>=-180&&v[2]<=180&&v[1]>=-90&&v[3]<=90;
/** A path relative to the city's solar folder: no scheme, no absolute path, no parent traversal. */
export const safePath=(v:unknown):v is string=>str(v)&&!/^[a-z]+:|^\/|(^|\/)\.\.(\/|$)|\\/i.test(v);
/** Model and coverage may be a sentence, a list, or a small object of named facts; each becomes plain lines, as published. */
const fmtNum=(k:string,x:number)=>/pct|percent/.test(k)?`${x.toLocaleString('en-US',{maximumFractionDigits:4})}%`:/sha|checkpoint/.test(k)?String(x):x.toLocaleString('en-US',{maximumFractionDigits:3});
function lines(v:unknown):string[]{
 if(str(v))return [v.trim()];
 if(Array.isArray(v))return v.flatMap(lines);
 // Named facts read as “key: value”; long hashes are shortened, flags are left out.
 if(obj(v))return Object.entries(v).filter(([,x])=>str(x)||num(x)).map(([k,x])=>`${k.replaceAll('_',' ')}: ${num(x)?fmtNum(k,x):/sha/.test(k)&&String(x).length>16?String(x).slice(0,12)+'…':String(x)}`);
 return [];
}
const GEOMETRY:Record<string,PrelimLayer['geometry']>={point:'point',multipoint:'point',line:'line',linestring:'line',multilinestring:'line',polygon:'polygon',multipolygon:'polygon'};

export function parsePrelimSolar(raw:unknown,city:string):PrelimSolar{
 if(!obj(raw))throw Error('preliminary solar: metadata is not an object');
 if(raw.city!==city)throw Error(`preliminary solar: metadata names “${String(raw.city)}”, not ${city}`);
 if(!str(raw.label)||!str(raw.scope_label))throw Error('preliminary solar: label and scope_label are required');
 // A preliminary map never states citywide coverage; refuse an export that tries to.
 if(num(raw.citywide_pv_coverage_pct)||num(raw.public_citywide_pv_index)||obj(raw.coverage)&&num(raw.coverage.citywide_pv_coverage_pct))throw Error('preliminary solar: no citywide PV coverage may be shown for a preliminary product');
 const layers:PrelimLayer[]=(Array.isArray(raw.layers)?raw.layers:[]).flatMap((l:unknown)=>{
  if(!obj(l)||!str(l.id)||!safePath(l.path))return [];
  // "Polygon/MultiPolygon" reads as polygon; the NYC viewport layer is spelled viewport_geojson_index.
  const geometry=GEOMETRY[String(l.geometry??'').split('/')[0].trim().toLowerCase()],type=['tile-index','tile_index','viewport_geojson_index'].includes(String(l.type))||/index\.json$/.test(l.path)?'tile-index':'geojson';
  if(!geometry)return [];
  const minZoom=num(l.min_zoom)?Math.max(0,Math.min(24,l.min_zoom)):0,maxZoom=num(l.max_zoom)?Math.max(minZoom,Math.min(24,l.max_zoom)):24;
  return [{id:l.id,label:str(l.label)?l.label:l.id,type,geometry,path:l.path,minZoom,maxZoom,meaning:str(l.meaning)?l.meaning:'',defaultVisible:l.default_visible!==false}];
 });
 if(!layers.length)throw Error('preliminary solar: no usable layers');
 const scenes:PrelimScene[]=(Array.isArray(raw.scenes)?raw.scenes:[]).flatMap((s:unknown)=>{
  if(!obj(s)||!str(s.id)||!lngLat(s.center)||!box(s.bounds))return [];
  const corners=Array.isArray(s.corners)&&s.corners.length===4&&s.corners.every(lngLat)?s.corners as PrelimScene['corners']:null;
  const image=corners&&safePath(s.image)?s.image:null;
  const px=[s.candidate_pixels,s.predicted_pixels,s.predicted_rooftop_pixels].find(num);
  return [{id:s.id,label:str(s.label)?s.label:s.id,center:s.center,bounds:s.bounds,corners:image?corners:null,image,pixels:px??null,credit:str(s.image_credit)?s.image_credit:null,
   note:str(s.sampling)?s.sampling.replaceAll('_',' '):str(s.borough)?s.borough:null}];
 });
 const m=obj(raw.map)?raw.map:{};
 // A short scope from the export's own counts: candidate groups and scanned blocks, test sites, or sample blocks.
 const cv=obj(raw.coverage)?raw.coverage:{},n=(k:string)=>num(cv[k])?cv[k] as number:null,f=(x:number)=>x.toLocaleString('en-US'),plural=(x:number,one:string)=>`${f(x)} ${one}${x===1?'':'s'}`;
 const headline=n('native_candidate_groups')!=null?[plural(n('native_candidate_groups')!,'candidate group'),n('completed_blocks')!=null?plural(n('completed_blocks')!,'scanned block'):null].filter(Boolean).join(' · ')
  :n('site_count')!=null?plural(n('site_count')!,'test site'):n('control_blocks')!=null?plural(n('control_blocks')!,'sample block'):'';
 const mt=obj(raw.metrics)?raw.metrics:null,share=(v:unknown)=>num(v)&&v>=0&&v<=1?v:null,pv=obj(raw.preview)&&safePath(raw.preview.path)?raw.preview:null;
 return {city,status:str(raw.status)?raw.status:'preliminary',label:raw.label,scopeLabel:raw.scope_label,imageryYear:num(raw.imagery_year)?raw.imagery_year:null,
  model:lines(raw.model),coverage:lines(raw.coverage),interpretation:str(raw.interpretation)?raw.interpretation:'',credit:str(raw.source_credit)?raw.source_credit:'',headline,
  metrics:mt&&(share(mt.precision)!=null||share(mt.iou)!=null)?{precision:share(mt.precision),recall:share(mt.recall),iou:share(mt.iou),scope:str(mt.scope)?mt.scope:''}:null,
  preview:pv?{path:pv.path as string,label:str(pv.label)?pv.label:''}:null,map:{center:lngLat(m.center)?m.center:null,zoom:num(m.zoom)?m.zoom:null,bounds:box(m.bounds)?m.bounds:null},layers,scenes};
}

/** The tile index of a viewport layer (NYC): entries with WGS84 bounds and a group file path, in any of the contract's spellings. */
export function parseTileIndex(raw:unknown):TileGroup[]{
 const list=Array.isArray(raw)?raw:obj(raw)&&Array.isArray(raw.groups)?raw.groups:obj(raw)&&Array.isArray(raw.tiles)?raw.tiles:[];
 return list.flatMap((g:unknown)=>{
  if(!obj(g))return [];
  const bounds=box(g.bounds)?g.bounds:box(g.bbox)?g.bbox:null;
  const path=safePath(g.path)?g.path:num(g.x)&&num(g.y)?`groups/${num(g.z)?g.z:12}/${g.x}-${g.y}.geojson`:null;
  return bounds&&path?[{path,bounds}]:[];
 });
}
/** Groups whose bounds meet the view, nearest the view centre first, at most `limit`. */
export function groupsInView(groups:TileGroup[],view:Box,limit=60):TileGroup[]{
 const [w,s,e,n]=view,cx=(w+e)/2,cy=(s+n)/2;
 return groups.filter(g=>g.bounds[2]>=w&&g.bounds[0]<=e&&g.bounds[3]>=s&&g.bounds[1]<=n)
  .map(g=>({g,d:((g.bounds[0]+g.bounds[2])/2-cx)**2+((g.bounds[1]+g.bounds[3])/2-cy)**2})).sort((a,b)=>a.d-b.d).slice(0,limit).map(x=>x.g);
}
/** Bounds that frame the whole product: the export's map bounds, else every scene's, else null (the city frame is used). */
export function prelimFrame(p:PrelimSolar):Box|null{
 if(p.map.bounds)return p.map.bounds;
 if(!p.scenes.length)return null;
 return p.scenes.reduce<Box>((b,s)=>[Math.min(b[0],s.bounds[0]),Math.min(b[1],s.bounds[1]),Math.max(b[2],s.bounds[2]),Math.max(b[3],s.bounds[3])],[180,90,-180,-90]);
}

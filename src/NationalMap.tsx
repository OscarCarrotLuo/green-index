import {useEffect,useMemo,useState} from 'react';
import {geoAlbersUsa} from 'd3-geo';
import {cities,type City} from './data';

const projection=geoAlbersUsa().scale(1120).translate([500,260]);
// Each name sits level with its own dot, to the right, so the map reads as one calm list of places.
// In the two western and Gulf clusters a few names read to the left, away from their neighbours,
// and the Northeast corridor lines its four names up in one column over the ocean, with straight leaders.
const LEFT=new Set(['los-angeles','san-diego','tampa','chicago','dallas-fort-worth']);
const COLUMN=new Set(['boston','new-york','philadelphia','washington']);
const COLUMN_X=878,GAP=12,ROW=25;
// On a phone the map is too small for twenty names; these nine show only while they are the selected city.
const MINOR=new Set(['riverside','san-diego','phoenix','detroit','boston','philadelphia','washington','tampa','orlando']);
const COMPACT='(max-width: 760px)',COMPACT_SIZE=28,VIEW_W=1000;
// Column names keep at least one row apart, top to bottom, each as close to its own dot's height as that allows.
const columnY=new Map<string,number>();
cities.filter(c=>COLUMN.has(c.id)).map(c=>({id:c.id,y:projection(c.center)![1]})).sort((a,b)=>a.y-b.y)
  .reduce((prev,c)=>{const y=Math.max(c.y,prev+ROW);columnY.set(c.id,y);return y},-Infinity);

/** Where each city's name goes and whether it shows. On a phone, minor names show only when selected, and a selected name hides any name its box would touch. */
function places(compact:boolean,selected:number){
  const size=COMPACT_SIZE,box=(lx:number,ly:number,left:boolean,name:string)=>{const w=name.length*size*.56,h=size*1.2;return [left?lx-w:lx,ly-h/2,left?lx:lx+w,ly+h/2]};
  const list=cities.map((city,i)=>{
    const [x,y]=projection(city.center)!;
    let left=LEFT.has(city.id),column=COLUMN.has(city.id);
    // A selected phone label that would run off the right edge reads to the left of its dot instead.
    if(compact&&selected===i&&MINOR.has(city.id)&&(column?COLUMN_X:x+GAP)+city.name.length*size*.56>VIEW_W-6){left=true;column=false}
    const lx=column?COLUMN_X:left?x-GAP:x+GAP,ly=column?columnY.get(city.id)??y:y;
    return {city,x,y,lx,ly,left,column,named:!compact||selected===i||!MINOR.has(city.id)};
  });
  const focus=compact?list[selected]:undefined;
  if(focus){const f=box(focus.lx,focus.ly,focus.left,focus.city.name);
    list.forEach((p,i)=>{if(i===selected||!p.named)return;const b=box(p.lx,p.ly,p.left,p.city.name);
      if(Math.min(f[2],b[2])-Math.max(f[0],b[0])>-6&&Math.min(f[3],b[3])-Math.max(f[1],b[1])>-6)p.named=false})}
  return list;
}

function useCompact(){
  const [compact,setCompact]=useState(()=>typeof matchMedia!=='undefined'&&matchMedia(COMPACT).matches);
  useEffect(()=>{const query=matchMedia(COMPACT),change=()=>setCompact(query.matches);change();query.addEventListener('change',change);return()=>query.removeEventListener('change',change)},[]);
  return compact;
}

export default function NationalMap({selected,onSelect,onPreview}:{selected:number;onSelect:(city:City)=>void;onPreview?:(index:number|null)=>void}){
  const [map,setMap]=useState<{dots:[number,number,number][];borders:string}|null>(null);
  const [error,setError]=useState(false);
  const compact=useCompact();
  const base=useMemo(()=>map&&<><path d={map.borders} className="state-borders"/>{map.dots.map(([x,y,r],i)=><circle key={i} cx={x} cy={y} r={r} fill="url(#map-light)" opacity={.45+((i*17)%50)/100}/>)}</>,[map]);
  useEffect(()=>{const controller=new AbortController();fetch(`${import.meta.env.BASE_URL}data/national-map.json`,{signal:controller.signal}).then(r=>{if(!r.ok)throw Error();return r.json()}).then(setMap).catch(e=>{if(e.name!=='AbortError')setError(true)});return()=>controller.abort()},[]);
  return <svg className="usa-map top20-map" viewBox="0 0 1000 530" aria-label="The 20 largest U.S. metropolitan areas by 2025 population. Select a city to open its archive.">
    <defs><radialGradient id="map-light"><stop stopColor="#c6ccd3"/><stop offset="1" stopColor="#60656b"/></radialGradient></defs>

    {base||<text x="500" y="280" textAnchor="middle" fill="#bbc0c8">{error?'Map unavailable — choose a city below.':'Drawing the atlas…'}</text>}
    {places(compact,selected).map(({city,x,y,lx,ly,left,column,named},i)=>{
      const active=selected===i,leader=named&&column&&COLUMN_X-x>GAP+6;
      return <a key={city.id} href={`#/city/${city.id}`} aria-label={`Explore ${city.name}, population rank ${city.populationRank}`} onMouseEnter={()=>onPreview?.(i)} onMouseLeave={()=>onPreview?.(null)} onFocus={()=>onPreview?.(i)} onBlur={()=>onPreview?.(null)} onClick={e=>{e.preventDefault();onSelect(city)}} className={`map-city ${active?'active':''}`}>
        <title>{city.msaName} · {city.population.toLocaleString('en-US')} residents</title>
        {leader&&<path d={`M${x+9},${y} L${COLUMN_X-5},${ly}`} className="marker-leader"/>}
        <circle cx={x} cy={y} r="13" className="marker-aura"/><circle cx={x} cy={y} r="6.5" className="marker-ring"/><circle cx={x} cy={y} r="2.6" className="marker-core"/>
        <circle cx={x} cy={y} r="12" fill="transparent" pointerEvents="all"/>
        {named&&<text x={lx} y={ly} dy=".35em" textAnchor={left?'end':'start'}>{city.name}</text>}
      </a>;
    })}
  </svg>;
}

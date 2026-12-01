import {useEffect,useLayoutEffect,useRef,useState} from 'react';
import {ArrowUpRight,Download,Search} from 'lucide-react';
import {cities,populationSource,satelliteThumbnail} from './data';
import {censusRegion,regionOrder,type Region} from './regions';
import {useScoreFeed} from './useScoreFeed';
import {solarState} from './solarAvailability';
import {cachedJSON} from './displayGeometry';
import {useSolarStory} from './story/useStory';
import {vegBase,VEG_FILES,SOLAR_PRODUCTS} from './dataProducts';
import type {SolarStory} from './story/storyModel';
import type {GreenRow} from './municipalScores';

// Data: the 16-region catalog and download centre. Values come from the accepted score feed; files are the published exports.
const BASE=import.meta.env.BASE_URL;
const fmt=(n:number,d=1)=>n.toLocaleString('en-US',{minimumFractionDigits:d,maximumFractionDigits:d});
const pct=(v:number|null|undefined)=>v==null?'—':`${fmt(v)}%`;
const PRELIM_CASE:Record<string,string>={'new-york':'nyc-candidate','los-angeles':'la-control','chicago':'chi-test-site'};
const file=(path:string,label:string)=><a key={path} href={`${BASE}${path}`} download><Download size={13}/>{label}</a>;

export default function DataPage({focus}:{focus:string}){
 const [query,setQuery]=useState(''),[region,setRegion]=useState<Region|'all'>('all');
 const search=useRef<HTMLInputElement>(null),page=useRef<HTMLElement>(null);
 const feed=useScoreFeed(),rows=feed.state==='ready'?feed.scores.rows:[],solar=useSolarStory(),story=solar.state==='ready'?solar.story:null;
 const [sums,setSums]=useState<Record<string,any>>({});
 useEffect(()=>{let live=true;for(const c of cities){const u=`${BASE}${vegBase(c.id)}/summary.json`;cachedJSON(u,()=>fetch(u).then(r=>{if(!r.ok)throw Error(u);return r.json()})).then(x=>{if(live)setSums(s=>({...s,[c.id]:x}))}).catch(()=>{})}return()=>{live=false}},[]);
 // --lead is the height above the grid (heading and toolbar), used by the snapped card layout.
 useLayoutEffect(()=>{
  const main=page.current;if(!main)return;
  const measure=()=>{const grid=main.querySelector('.city-cards,.data-empty');if(grid)main.style.setProperty('--lead',`${Math.round(grid.getBoundingClientRect().top-main.getBoundingClientRect().top)}px`)};
  measure();const observer=new ResizeObserver(measure);
  main.querySelectorAll('.page-intro,.data-toolbar').forEach(el=>observer.observe(el));
  return()=>observer.disconnect();
 },[]);
 // Runs after the router's scroll reset, and once web fonts have settled the layout.
 useEffect(()=>{let live=true;const t=setTimeout(()=>{if(focus==='find')search.current?.focus({preventScroll:true});else if(focus)document.fonts.ready.then(()=>{if(live)document.getElementById(focus==='downloads'?'data-downloads':`data-${focus}`)?.scrollIntoView({block:'start',behavior:'instant'})})},0);return()=>{live=false;clearTimeout(t)}},[focus]);
 const term=query.trim().toLowerCase();
 const shown=cities.filter(c=>(region==='all'||censusRegion(c)===region)&&(!term||(c.name+c.msaName+c.msaCode+c.region).toLowerCase().includes(term)));
 const solarLine=(id:string)=>{const st=solarState(id);if(st==='none')return null;const m=story?.cities.find(x=>x.city===id),y=m?.year??story?.cases.get(PRELIM_CASE[id])?.year;return `${st==='measured'?'Solar':'Preliminary solar'}${y?` ${y}`:''}`};
 return <main ref={page} className="page data-page">
  <header className="page-intro"><h1>Every city,<br/>with its sources.</h1></header>
  <div className="data-toolbar frost-smoke">
   <label className="search"><Search size={16}/><input ref={search} value={query} onChange={e=>setQuery(e.target.value)} placeholder="Find a city or MSA code" aria-label="Find a city or MSA code"/></label>
   <div className="data-chips" role="group" aria-label="Filter by Census region">{(['all',...regionOrder] as const).map(r=><button key={r} aria-pressed={region===r} onClick={()=>setRegion(r)}>{r==='all'?'All':r}<span>{r==='all'?cities.length:cities.filter(c=>censusRegion(c)===r).length}</span></button>)}</div>
   <button className="data-download" onClick={()=>downloadCatalog(rows,story)}><Download size={16}/>Catalog (JSON)</button>
  </div>
  {shown.length?<ol className="city-cards">{shown.map(c=>{const r=rows.find(x=>x.city===c.id),sl=solarLine(c.id);return <li key={c.id} id={`data-${c.id}`} className={focus===c.id?'focused':''}>
   <a className="data-card" href={`#/city/${c.id}`}>
    <img className="data-card-image" src={satelliteThumbnail(c)} alt="" loading="lazy"/>
    <span className="data-card-top" aria-hidden="true"><span className="data-card-code">{c.short}</span></span>
    <div className="data-card-glass frost"><h2>{c.name}</h2><span className="data-card-meta">{c.region} · {fmt(c.population/1e6,2)} M</span>
     <span className="data-card-status"><i className="veg">Vegetation{r?.imageryYear?` ${r.imageryYear}`:''}</i>{sl&&<i className={solarState(c.id)}>{sl}</i>}</span></div>
   </a></li>})}</ol>:<p className="data-empty">No matching cities. Try “Chicago” or “16980”.</p>}

  <section id="data-downloads" className="d-section" aria-labelledby="d-downloads-h">
   <h2 id="d-downloads-h">Downloads</h2>
   <div className="d-feed">{file('data/municipal_scores.json','Score feed (JSON)')}<span>Accepted vegetation measures, index and ranks for all 16 study areas; 2018 municipal boundaries.</span></div>
   <div className="m-table-wrap"><table className="m-table d-table">
    <thead><tr><th>Study area</th><th>Scope</th><th>Imagery</th><th>Green cover</th><th>Tree canopy</th><th>Index · rank</th><th>Vegetation files</th><th>Rooftop solar</th></tr></thead>
    <tbody>{cities.map(c=>{const r=rows.find(x=>x.city===c.id),s=sums[c.id],st=solarState(c.id),sp=SOLAR_PRODUCTS[c.id],m=story?.cities.find(x=>x.city===c.id);
     const div=c.id==='philadelphia'?'18 planning districts':s?.division?`${s.division.official_count} ${String(s.division.label).toLowerCase()}`:'';
     return <tr key={c.id}><td><a href={`#/city/${c.id}`}>{c.name}</a></td><td>2018 city limits{div&&<small>{div}</small>}</td><td>NAIP {r?.imageryYear??'—'}</td>
      <td>{pct(r?.measures.green_cover_pct)}</td><td>{pct(r?.measures.tree_cover_pct)}</td><td>{r?.score!=null?`${r.score.toFixed(1)} · ${r.rank}`:'—'}</td>
      <td className="d-files">{VEG_FILES(c.id).map(([f,l])=>file(`${vegBase(c.id)}/${f}`,l))}</td>
      <td><div className="d-solar">{st==='none'||!sp?<span className="d-none">Vegetation only</span>:<><span className={`d-status ${st}`}>{st==='measured'?`Accepted · ${m?.year??''} · ${m?.coverage_display??''}`:`Preliminary · ${story?.cases.get(PRELIM_CASE[c.id])?.year??''}`}</span>
       <span className="d-files">{sp.files.map(([f,l])=>file(`${sp.base}/${f}`,l))}</span></>}</div></td></tr>})}</tbody>
   </table></div>
  </section>

  <section className="d-section" aria-labelledby="d-sources-h">
   <h2 id="d-sources-h">Sources</h2>
   <dl className="m-defs">
    <div><dt>Population and rank</dt><dd>U.S. Census Bureau, Vintage 2025 July 1 MSA estimates (metropolitan divisions excluded) <a href={populationSource.url} target="_blank" rel="noreferrer">Census<ArrowUpRight size={13}/></a>; ACS 2014–2018 municipal residents for per-resident measures.</dd></div>
    <div><dt>Vegetation imagery</dt><dd>USDA NAIP, each city's own year <a href="https://planetarycomputer.microsoft.com/dataset/naip" target="_blank" rel="noreferrer">Planetary Computer<ArrowUpRight size={13}/></a></dd></div>
    <div><dt>Boundaries</dt><dd>2018 TIGER/Line municipal limits and area water <a href="https://www.census.gov/geographies/mapping-files/time-series/geo/tiger-line-file.2018.html" target="_blank" rel="noreferrer">Census<ArrowUpRight size={13}/></a>; 2020 Census urban areas; official district layers:</dd></div>
    {cities.map(c=>{const s=sums[c.id],src=s?.division?.source;const href=src?.official_landing_page??s?.sources?.find((x:any)=>!/NAIP|TIGER/i.test(x.label))?.url;return href?<div key={c.id} className="d-src"><dt>{c.name}</dt><dd>{s.division?.label??'Districts'} · {src?.publisher??s.sources?.find((x:any)=>x.url===href)?.label??''} <a href={href} target="_blank" rel="noreferrer">Source<ArrowUpRight size={13}/></a></dd></div>:null})}
    {story&&[...story.cases.values()].filter((x,i,a)=>a.findIndex(y=>(y.source.imagery_url??y.source.imagery)===(x.source.imagery_url??x.source.imagery))===i).map(x=><div key={x.source.imagery}><dt>{cities.find(c=>c.id===x.city)?.name} solar imagery</dt><dd>{x.source.imagery} {x.source.imagery_url&&<a href={x.source.imagery_url} target="_blank" rel="noreferrer">Source<ArrowUpRight size={13}/></a>}</dd></div>)}
   </dl>
   <p className="m-note">Definitions, model routes and evaluation are in <a href="#/method/sources">Methodology</a>.</p>
  </section>
 </main>;
}

/** The catalog file: one record per study area with its accepted vegetation measures, index, solar status and file paths. */
function downloadCatalog(rows:GreenRow[],story:SolarStory|null){
 const payload={status:'accepted_score_feed',scope:'16 selected study areas; 2018 municipal boundaries',population_source:populationSource,score_feed:'data/municipal_scores.json',
  cities:cities.map(c=>{const r=rows.find(x=>x.city===c.id),st=solarState(c.id),m=story?.cities.find(x=>x.city===c.id);return {website_id:c.id,msa_code:c.msaCode,msa_name:c.msaName,population:c.population,population_rank:c.populationRank,
   vegetation:r?{imagery_year:r.imageryYear,green_cover_pct:r.measures.green_cover_pct,tree_cover_pct:r.measures.tree_cover_pct,urban_green_cover_pct:r.measures.urban_green_cover_pct,green_m2_per_resident:r.measures.green_m2_per_resident,index:r.score,rank:r.rank,files:VEG_FILES(c.id).map(([f])=>`${vegBase(c.id)}/${f}`)}:null,
   rooftop_solar:st==='none'?{status:'none'}:{status:st==='measured'?'accepted':'preliminary',imagery_year:m?.year??story?.cases.get(PRELIM_CASE[c.id])?.year??null,coverage_pct:m?.coverage_percent??null,files:SOLAR_PRODUCTS[c.id]?.files.map(([f])=>`${SOLAR_PRODUCTS[c.id].base}/${f}`)??[]}}})};
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(payload,null,2)],{type:'application/json'}));a.download='american-green-index-catalog.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
}

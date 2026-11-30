import {useEffect,useLayoutEffect,useRef,useState} from 'react';
import {ArrowUpRight,Download,Search} from 'lucide-react';
import {cities,populationSource,satelliteThumbnail} from './data';
import {censusRegion,regionOrder,type Region} from './regions';
import {SOURCE_LINKS} from './philadelphia/data';
import {solarCityCurrentBase,solarRetrainBase,vegetationBase} from './philadelphia/assets';

const fmt=(n:number,d=1)=>n.toLocaleString('en-US',{minimumFractionDigits:d,maximumFractionDigits:d});

export default function DataPage({focus}:{focus:string}){
 const [query,setQuery]=useState(''),[region,setRegion]=useState<Region|'all'>('all');
 const search=useRef<HTMLInputElement>(null),page=useRef<HTMLElement>(null);
 // Philadelphia downloads: the current solar map (retrained v2 with reviewed corrections) and the small v1-vs-v2 review files. The six-area trial and the
 // earlier v1/v2 map folders are archived outside the published site.
 // --lead is the height above the grid (heading and toolbar). The snapped layout
 // sizes card rows so the first view holds the lead plus two rows, and every
 // later view three rows.
 useLayoutEffect(()=>{
  const main=page.current;if(!main)return;
  const measure=()=>{const grid=main.querySelector('.city-cards,.data-empty');if(grid)main.style.setProperty('--lead',`${Math.round(grid.getBoundingClientRect().top-main.getBoundingClientRect().top)}px`)};
  measure();const observer=new ResizeObserver(measure);
  main.querySelectorAll('.page-intro,.data-toolbar').forEach(el=>observer.observe(el));
  return()=>observer.disconnect();
 },[]);
 // Runs after the router's scroll reset, and once web fonts have settled the
 // layout, so scroll snapping keeps the focused card's row.
 useEffect(()=>{let live=true;const t=setTimeout(()=>{if(focus==='find')search.current?.focus({preventScroll:true});else if(focus)document.fonts.ready.then(()=>{if(live)document.getElementById(`data-${focus}`)?.scrollIntoView({block:'start',behavior:'instant'})})},0);return()=>{live=false;clearTimeout(t)}},[focus]);
 const term=query.trim().toLowerCase();
 const shown=cities.filter(c=>(region==='all'||censusRegion(c)===region)&&(!term||(c.name+c.msaName+c.msaCode+c.region).toLowerCase().includes(term)));
 return <main ref={page} className="page data-page">
  <header className="page-intro"><h1>Every city,<br/>with its sources.</h1></header>
  <div className="data-toolbar frost-smoke">
   <label className="search"><Search size={16}/><input ref={search} value={query} onChange={e=>setQuery(e.target.value)} placeholder="Find a city or MSA code" aria-label="Find a city or MSA code"/></label>
   <div className="data-chips" role="group" aria-label="Filter by Census region">{(['all',...regionOrder] as const).map(r=><button key={r} aria-pressed={region===r} onClick={()=>setRegion(r)}>{r==='all'?'All':r}<span>{r==='all'?cities.length:cities.filter(c=>censusRegion(c)===r).length}</span></button>)}</div>
   <button className="data-download" onClick={downloadCatalog}><Download size={16}/>City catalog (JSON)</button>
  </div>
  {shown.length?<ol className="city-cards">{shown.map(c=><li key={c.id} id={`data-${c.id}`} className={focus===c.id?'focused':''}>
   <a className={`data-card ${c.id==='philadelphia'?'pilot':''}`} href={`#/city/${c.id}`}>
    <img className="data-card-image" src={satelliteThumbnail(c)} alt="" loading="lazy"/>
    <span className="data-card-top" aria-hidden="true"><span className="data-card-code">{c.short}</span></span>
    <div className="data-card-glass frost"><h2>{c.name}</h2><span className="data-card-meta">{c.region} · {fmt(c.population/1e6,2)} M</span></div>
   </a></li>)}</ol>:<p className="data-empty">No matching cities. Try “Chicago” or “16980”.</p>}
  <section className="data-notes" aria-labelledby="data-notes-title">
   <h2 id="data-notes-title">About the data</h2>
   <div className="data-notes-grid">
    <div className="frost-smoke"><h3>Population catalog</h3><p>Sixteen selected study areas, drawn from the 20 largest U.S. metros; each keeps its national population rank. Census Vintage 2025, July 1 estimates. Metropolitan divisions and counties are excluded. Map centers are navigation anchors, not MSA boundaries.</p><a href={populationSource.url} target="_blank" rel="noreferrer">Census source<ArrowUpRight size={14}/></a></div>
    <div className="frost-smoke"><h3>Research layers</h3><p>Solar: model-predicted PV share of observed roof in Philadelphia, and of observed building-footprint area in the five research cities. Vegetation: tree and grass/shrub share of observed land. A layer stays pending until validated, comparable results exist.</p><a href="#/method">How each layer is measured<ArrowUpRight size={14}/></a></div>
    <div id="data-exports" className="green-surface"><h3>Philadelphia pilot exports</h3><ul>{[[`${vegetationBase}/districts.csv`,'Vegetation by planning district, official and U-Net'],[`${vegetationBase}/districts.geojson`,'Planning district boundaries with vegetation values'],[`${vegetationBase}/test_report.json`,'Vegetation held-out evaluation'],[`${solarCityCurrentBase}/areas.csv`,'Predicted rooftop PV by district (v2, reviewed corrections)'],[`${solarCityCurrentBase}/buildings.csv`,'Predicted rooftop PV by building (v2, reviewed corrections)'],[`${solarCityCurrentBase}/detections.geojson`,'Predicted PV outlines (v2, reviewed corrections)'],[`${solarCityCurrentBase}/provenance.json`,'Reviewed-correction provenance (v2)'],[`${solarRetrainBase}/candidate_comparison.csv`,'Solar review of the 408 v1 detections'],[`${solarRetrainBase}/evaluation.json`,'Solar evaluation, v1 vs v2']].map(([href,label])=><li key={href}><a href={href} download><Download size={14}/>{label}</a></li>)}</ul></div>
    <div className="frost-smoke"><h3>Official sources</h3><ul>{[...SOURCE_LINKS,{label:'Planning districts',url:'https://services.arcgis.com/fLeGjb7u4uXqeF9q/arcgis/rest/services/Planning_Districts/FeatureServer/0'},{label:'2017 NAIP imagery',url:'https://planetarycomputer.microsoft.com/dataset/naip'}].map(s=><li key={s.url}><a href={s.url} target="_blank" rel="noreferrer">{s.label}<ArrowUpRight size={14}/></a></li>)}</ul></div>
   </div>
  </section>
 </main>;
}

function downloadCatalog(){const payload={status:'population_selected_geographies',population_source:populationSource,results_available:false,cities:cities.map(c=>({msa_code:c.msaCode,msa_name:c.msaName,website_id:c.id,navigation_center:c.center,population:c.population,population_rank:c.populationRank,score:null,year:null,scope_type:null})),source:populationSource.download};const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(payload,null,2)],{type:'application/json'}));a.download='american-green-index-city-catalog.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)}

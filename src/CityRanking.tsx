import {memo,useRef,useState} from 'react';
import {cities,type City} from './data';
import {pctLabel,GREEN_MEASURES,type Scores,type GreenRow,type GreenMeasure} from './municipalScores';
import {useScoreFeed} from './useScoreFeed';
import {useAutoAdvance} from './useAutoAdvance';

const GRID=[100,75,50,25,0];
const N=cities.length;
const LABEL:Record<GreenMeasure,string>={green_cover_pct:'Green cover',tree_cover_pct:'Tree canopy',urban_green_cover_pct:'Urban green',green_m2_per_resident:'Green m² / resident'};
const nameOf=(id:string)=>cities.find(c=>c.id===id)!.name;
const fmt=(n:number,d=0)=>n.toLocaleString('en-US',{minimumFractionDigits:d,maximumFractionDigits:d});
const measure=(k:GreenMeasure,v:number|null)=>k==='green_m2_per_resident'?(v===null?'—':`${fmt(v,1)} m²`):pctLabel(v);
const byRank=(s:Scores)=>[...s.rows].sort((a,b)=>a.rank!-b.rank!||cities.findIndex(c=>c.id===a.city)-cities.findIndex(c=>c.id===b.city));

/** Page 3: the ranking itself. Hovering a bar turns it green and shows that city's vegetation measures in the bar below; left alone, the focus
 *  walks down the ranking. Until the feed releases ranks, the measured raw values are listed instead (no estimate is shown). */
export default memo(function CityRanking({onSelect}:{onSelect:(city:City)=>void}){
 const l=useScoreFeed();
 const s=l.state==='ready'?l.scores:null;
 const ranked=s?.ready?byRank(s):[];
 const [focus,setFocus]=useState(0),[hover,setHover]=useState<number|null>(null);
 const section=useRef<HTMLElement>(null);
 useAutoAdvance(section,()=>setFocus(i=>(i+1)%Math.max(1,ranked.length)),{ms:3200,idleMs:6000,enabled:hover===null&&ranked.length>0});
 const shown=hover??focus,row=ranked[shown]??null;
 const status=l.state==='loading'?'Loading scores…':l.state==='error'?'Scores unavailable':s!.ready?`${N} study areas · vegetation only`:`${s!.measured} of ${N} study areas measured · ranking pending`;
 return <section ref={section} className="city-ranking" aria-label="Vegetation ranking">
  <div className="ranking-title"><h2>Vegetation ranking</h2><span className="ranking-status"><span className={`status-dot ${s?.ready?'filled':''}`}/>{status}</span>
   {l.state==='error'&&<p className="ranking-note">The score feed could not be read ({l.message}).</p>}
   {s&&!s.ready&&<p className="ranking-note">Ranks appear only when all {N} study areas have four accepted measures; nothing is estimated in the meantime.</p>}
   {s?.ready&&<p className="ranking-note">Four vegetation measures, 25% each, as percentiles within the {N} selected study areas. A relative score of model estimates, not access or a whole-metro measure.</p>}
  </div>
  {s&&(s.ready?<figure className="ranking-chart glass">
    <figcaption className="chart-head"><span>{N} study areas, ranked</span><span>Index / 100</span></figcaption>
    <div className="chart-plot" onMouseLeave={()=>setHover(null)}>
     {GRID.map(value=><span key={value} className={`chart-grid ${value===0?'base':''}`} style={{bottom:`${value}%`}}><i>{value}</i></span>)}
     <ol className="chart-bars">{ranked.map((r,i)=>{const city=cities.find(c=>c.id===r.city)!,score=r.score!;return <li key={city.id} className={i===shown?'focus':''}><button onClick={()=>onSelect(city)} onMouseEnter={()=>setHover(i)} onFocus={()=>setHover(i)} onBlur={()=>setHover(null)} aria-label={`${city.name}, rank ${r.rank}, vegetation score ${score.toFixed(1)}. Explore city`} style={{'--score':`${score}%`} as React.CSSProperties}><span className="chart-bar"/><span className="chart-label">{city.short}</span></button></li>})}</ol>
    </div>
    {row&&<FocusBar row={row}/>}
   </figure>
   :<figure className="ranking-chart glass score-panel"><figcaption className="chart-head"><span>Measured so far</span><span>{s.measured} of {N}</span></figcaption>
     <Measures rows={s.rows.filter(r=>r.accepted&&GREEN_MEASURES.every(k=>r.measures[k]!==null))}/>
     {s.pending.length>0&&<p className="score-note">Awaiting accepted vegetation ({s.pending.length}): {s.pending.map(nameOf).join(', ')}.</p>}</figure>)}
 </section>;
});

/** The focused city's measures, one line under the chart. */
function FocusBar({row}:{row:GreenRow}){
 return <div className="ranking-focus" aria-live="polite" key={row.city}>
  <span className="focus-city"><b>{nameOf(row.city)}</b><small>Rank {row.rank} · index {row.score!.toFixed(1)}{row.imageryYear!=null&&` · ${row.imageryYear}`}</small></span>
  {GREEN_MEASURES.map(k=><span key={k} className="focus-measure"><small>{LABEL[k]}</small><b>{measure(k,row.measures[k])}</b></span>)}
 </div>;
}

/** Page 4: the same layout as the ranking page, with the full ranked table where the histogram stood (vegetation only; the rooftop solar
 *  reference is not shown on the homepage). Rows open the city. */
export const VegetationTable=memo(function VegetationTable({onSelect}:{onSelect:(city:City)=>void}){
 const l=useScoreFeed();
 if(l.state!=='ready')return null;
 const s=l.scores,rows=s.ready?byRank(s):s.rows;
 return <section className="city-ranking ranking-table-page" aria-label="Vegetation ranking table">
  <div className="ranking-title"><h2>Vegetation ranking</h2><span className="ranking-status"><span className={`status-dot ${s.ready?'filled':''}`}/>{s.ready?`${N} study areas · vegetation only`:`${s.measured} of ${N} study areas measured · ranking pending`}</span>
   <p className="ranking-note">Share of observed non-water land, model estimates; Philadelphia uses its U-Net totals. Select a row to open the city.</p></div>
  <figure className="ranking-chart glass table-panel"><figcaption className="chart-head"><span>{N} study areas{s.ready?', ranked':''}</span><span>Index / 100</span></figcaption>
   <div className="score-scroll"><table className="veg-table">
    <thead><tr>{s.ready&&<th>Rank</th>}<th>Study area</th><th>Imagery</th>{GREEN_MEASURES.map(k=><th key={k}>{LABEL[k]}</th>)}{s.ready&&<th>Index</th>}</tr></thead>
    <tbody>{rows.map(r=>{const city=cities.find(c=>c.id===r.city)!;return <tr key={r.city} onClick={()=>onSelect(city)} title={`Explore ${city.name}`}>
     {s.ready&&<td>{r.rank}</td>}<td className="veg-table-name">{city.name}</td><td>{r.imageryYear??'—'}</td>
     {GREEN_MEASURES.map(k=><td key={k}>{measure(k,r.measures[k])}</td>)}{s.ready&&<td className="veg-table-index">{r.score!=null?r.score.toFixed(1):'—'}</td>}</tr>})}</tbody>
   </table></div></figure>
 </section>;
});

/** Raw vegetation measures in catalog order (never sorted by value, which would read as a rank) while ranks are pending; context opens per region. */
function Measures({rows}:{rows:GreenRow[]}){
 return <div className="score-scroll"><ol className="score-list">
  <li className="score-row score-head" aria-hidden="true"><span>Study area</span>{GREEN_MEASURES.map(k=><span key={k}>{LABEL[k]}</span>)}</li>
  {rows.map(r=><li key={r.city}><details className="score-item"><summary className="score-row"><span>{nameOf(r.city)}{r.imageryYear!==null&&<small>{r.imageryYear}</small>}</span>{GREEN_MEASURES.map(k=><span key={k} aria-label={`${LABEL[k]} ${measure(k,r.measures[k])}`}>{measure(k,r.measures[k])}</span>)}</summary>
   <p className="score-context">{fmt(r.context.population)} residents (ACS 2014–2018) · {fmt(r.context.landM2/1e6,1)} km² land · 2020 urban footprint {fmt(r.context.urbanFootprintKm2,1)} km² · {fmt(r.context.densityPerKm2)} residents/km² · income ${fmt(r.context.incomeUsd)} per resident (context only)</p></details></li>)}
 </ol></div>;
}

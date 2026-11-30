import {memo} from 'react';
import {cities,type City} from './data';
import {pctLabel,GREEN_MEASURES,type Scores,type GreenRow,type GreenMeasure} from './municipalScores';
import {useScoreFeed} from './useScoreFeed';

const GRID=[100,75,50,25,0];
const N=cities.length;
const LABEL:Record<GreenMeasure,string>={green_cover_pct:'Green cover',tree_cover_pct:'Tree canopy',urban_green_cover_pct:'Urban green',green_m2_per_resident:'Green m² / resident'};
const nameOf=(id:string)=>cities.find(c=>c.id===id)!.name;
const fmt=(n:number,d=0)=>n.toLocaleString('en-US',{minimumFractionDigits:d,maximumFractionDigits:d});
const measure=(k:GreenMeasure,v:number|null)=>k==='green_m2_per_resident'?(v===null?'—':`${fmt(v,1)} m²`):pctLabel(v);

/** Raw vegetation measures in catalog order (never sorted by value, which would read as a rank); context opens per region. */
function Measures({rows}:{rows:GreenRow[]}){
 return <div className="score-scroll"><ol className="score-list">
  <li className="score-row score-head" aria-hidden="true"><span>Study area</span>{GREEN_MEASURES.map(k=><span key={k}>{LABEL[k]}</span>)}</li>
  {rows.map(r=><li key={r.city}><details className="score-item"><summary className="score-row"><span>{nameOf(r.city)}{r.imageryYear!==null&&<small>{r.imageryYear}</small>}</span>{GREEN_MEASURES.map(k=><span key={k} aria-label={`${LABEL[k]} ${measure(k,r.measures[k])}`}>{measure(k,r.measures[k])}</span>)}</summary>
   <p className="score-context">{fmt(r.context.population)} residents (ACS 2014–2018) · {fmt(r.context.landM2/1e6,1)} km² land · 2020 urban footprint {fmt(r.context.urbanFootprintKm2,1)} km² · {fmt(r.context.densityPerKm2)} residents/km² · income ${fmt(r.context.incomeUsd)} per resident (context only)</p></details></li>)}
 </ol></div>;
}
/** The separate three-region solar comparison: raw rates beside the relative score; 0 is the lowest of three, not "no PV". */
function SolarReference({s}:{s:Scores}){
 const rows=[...s.solar].sort((a,b)=>a.rank-b.rank||nameOf(a.city).localeCompare(nameOf(b.city)));
 return <figure className="ranking-chart glass score-panel">
  <figcaption className="chart-head"><span>Rooftop solar reference</span><span>{rows.length} regions</span></figcaption>
  <div className="score-scroll"><ol className="score-list score-solar">
   <li className="score-row score-head" aria-hidden="true"><span>Region · imagery</span><span>Roof use</span><span>PV / resident</span><span>Relative score</span></li>
   {rows.map(r=><li key={r.city} className="score-row"><span>{nameOf(r.city)}<small>{r.imageryYear}</small></span><span>{pctLabel(r.roofUtilizationPct,true)}</span><span>{fmt(r.pvM2PerResident,4)} m²</span><span>{fmt(r.score,0)}<small>rank {r.rank} of {rows.length}</small></span></li>)}
  </ol></div>
  <p className="score-note">Within these three only: 50% roof use, 50% PV area per 2018 resident. A score of 0 is the lowest of the three, not an absence of PV. Kept apart from the vegetation ranking.</p>
 </figure>;
}

export default memo(function CityRanking({onSelect}:{onSelect:(city:City)=>void}){
 const l=useScoreFeed();
 const s=l.state==='ready'?l.scores:null;
 const status=l.state==='loading'?'Loading scores…':l.state==='error'?'Scores unavailable':s!.ready?`${N} study areas · vegetation only`:`${s!.measured} of ${N} study areas measured · ranking pending`;
 const measured=s?s.rows.filter(r=>r.accepted&&GREEN_MEASURES.every(k=>r.measures[k]!==null)):[];
 const ranked=s?.ready?[...s.rows].sort((a,b)=>a.rank!-b.rank!||cities.findIndex(c=>c.id===a.city)-cities.findIndex(c=>c.id===b.city)):[];
 return <section className="city-ranking" aria-label="Vegetation ranking">
  <div className="ranking-title"><h2>Vegetation ranking</h2><span className="ranking-status"><span className={`status-dot ${s?.ready?'filled':''}`}/>{status}</span>
   {l.state==='error'&&<p className="ranking-note">The score feed could not be read ({l.message}).</p>}
   {s&&!s.ready&&<p className="ranking-note">Ranks appear only when all {N} study areas have four accepted measures; nothing is estimated in the meantime. Values are model estimates; Philadelphia uses its U-Net totals.</p>}
   {s?.ready&&<p className="ranking-note">Four vegetation measures, 25% each, as percentiles within the {N} selected study areas. A relative score of model estimates, not access or a whole-metro measure.</p>}
  </div>
  {s&&<div className="ranking-panels">
   {s.ready&&<figure className="ranking-chart glass">
    <figcaption className="chart-head"><span>{N} study areas, ranked</span><span>Index / 100</span></figcaption>
    <div className="chart-plot">
     {GRID.map(value=><span key={value} className={`chart-grid ${value===0?'base':''}`} style={{bottom:`${value}%`}}><i>{value}</i></span>)}
     <ol className="chart-bars">{ranked.map(r=>{const city=cities.find(c=>c.id===r.city)!,score=r.score!;return <li key={city.id}><button onClick={()=>onSelect(city)} aria-label={`${city.name}, rank ${r.rank}, vegetation score ${score.toFixed(1)}. Explore city`} style={{'--score':`${score}%`} as React.CSSProperties}><span className="chart-bar"/><span className="chart-tip">{city.name}<b>{score.toFixed(1)}</b></span><span className="chart-label">{city.short}</span></button></li>})}</ol>
    </div>
   </figure>}
   <figure className="ranking-chart glass score-panel">
    {s.ready?<details className="score-all"><summary className="chart-head"><span>Raw measures and context</span><span>{N} study areas</span></summary><Measures rows={s.rows}/></details>
    :<><figcaption className="chart-head"><span>Measured so far</span><span>{s.measured} of {N}</span></figcaption><Measures rows={measured}/>
     {s.pending.length>0&&<p className="score-note">Awaiting accepted vegetation ({s.pending.length}): {s.pending.map(nameOf).join(', ')}.</p>}</>}
   </figure>
   <SolarReference s={s}/>
  </div>}
 </section>;
});

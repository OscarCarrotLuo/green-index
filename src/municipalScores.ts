// The 16-region municipal score feed (municipal_scores.v1; outputs/vegetation_expansion_2026-11-30/context_metrics/FRONTEND_SCORE_HANDOFF.json).
// Pure parsing and gating, so it runs under the node test runner. The page never derives a percentile, score or rank:
// it shows the feed's own values, and only when the feed says the cohort is complete. Null is unavailable; zero is a value.
export const SCORES_FILE='data/municipal_scores.json';
export const SCORES_SCHEMA='municipal_scores.v1';
export const COHORT_ID='selected-municipal-16-2018-v2',COHORT_LABEL='16 selected municipal study regions';
export const SOLAR_COHORT_ID='three-accepted-citywide-solar-v1';
export const GREEN_MEASURES=['green_cover_pct','tree_cover_pct','urban_green_cover_pct','green_m2_per_resident'] as const;
export type GreenMeasure=typeof GREEN_MEASURES[number];

export type GreenRow={city:string;accepted:boolean;imageryYear:number|null;measures:Record<GreenMeasure,number|null>;score:number|null;rank:number|null;
 context:{population:number;landM2:number;urbanFootprintKm2:number;densityPerKm2:number;incomeUsd:number};validation:string|null};
export type SolarRow={city:string;imageryYear:number;roofUtilizationPct:number;pvM2PerResident:number;residents:number;roofObservationPct:number|null;
 utilizationPercentile:number;perResidentPercentile:number;score:number;rank:number};
export type Scores={rows:GreenRow[];measured:number;ready:boolean;pending:string[];solar:SolarRow[];solarComparison:string;geometry:string};

const num=(v:unknown):v is number=>typeof v==='number'&&Number.isFinite(v);
const numOrNull=(v:unknown)=>num(v)?v:null;
const obj=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
/** Competition ranking (1, 2, 2, 4): used only to confirm the feed's own ranks, never to make one. */
export const competitionRanks=(scores:number[])=>scores.map(s=>1+scores.filter(o=>o>s).length);
const SCORE_TOLERANCE=.051;

/** Parse the feed for the site's catalog (id and national MSA rank). Throws on anything outside the contract. */
export function parseScores(raw:unknown,catalog:readonly {id:string;populationRank:number}[]):Scores{
 if(!obj(raw)||raw.schema_version!==SCORES_SCHEMA||raw.cohort_label!==COHORT_LABEL)throw Error('score feed: not a municipal_scores.v1 feed for the 16 selected regions');
 const status=raw.status,list=raw.cities;
 if(!obj(status)||status.cohort_id!==COHORT_ID||status.selected_regions!==catalog.length||!Array.isArray(list)||list.length!==catalog.length)throw Error('score feed: cohort does not match the site');
 const w=status.greenery_weights;if(!obj(w)||!GREEN_MEASURES.every(k=>w[k]===.25))throw Error('score feed: greenery weights are not 25% each');
 const byId=new Map(catalog.map(c=>[c.id,c.populationRank]));const seen=new Set<string>();const rows:GreenRow[]=[];const solar:SolarRow[]=[];
 for(const c of list){
  if(!obj(c)||typeof c.city!=='string'||!byId.has(c.city)||seen.has(c.city))throw Error(`score feed: unexpected or repeated region ${obj(c)?String(c.city):''}`);
  seen.add(c.city);
  // The feed keeps the catalog's national MSA rank; a different rank means a stale or foreign catalog.
  if(c.national_msa_population_rank!==byId.get(c.city))throw Error(`score feed: national rank for ${c.city} differs from the site catalog`);
  const v=c.vegetation;if(!obj(v)||v.city!==c.city||v.cohort_id!==COHORT_ID)throw Error(`score feed: vegetation record for ${c.city}`);
  const measures=Object.fromEntries(GREEN_MEASURES.map(k=>[k,num(v[k])&&v[k]>=0?v[k]:null])) as Record<GreenMeasure,number|null>;
  const ctx={population:v.population,landM2:v.census_land_m2,urbanFootprintKm2:v.urban_footprint_polygon_including_water_km2,densityPerKm2:v.resident_density_per_census_land_km2,incomeUsd:v.per_capita_income_2018_usd_context};
  if(!Object.values(ctx).every(x=>num(x)&&x>=0))throw Error(`score feed: context values for ${c.city}`);
  rows.push({city:c.city,accepted:v.measurement_status==='accepted',imageryYear:numOrNull(v.imagery_year),measures,score:numOrNull(v.green_score),rank:numOrNull(v.green_rank),
   context:ctx as GreenRow['context'],validation:typeof v.validation_scope==='string'?v.validation_scope:null});
  if(c.solar!=null){const s=c.solar;
   if(!obj(s)||s.city!==c.city||s.cohort_id!==SOLAR_COHORT_ID)throw Error(`score feed: solar record for ${c.city}`);
   const f=['imagery_year','roof_utilization_pct','pv_m2_per_2018_resident','acs_2014_2018_residents','roof_utilization_percentile','per_resident_percentile','solar_reference_score','solar_reference_rank'];
   if(!f.every(k=>num(s[k])&&(s[k] as number)>=0))throw Error(`score feed: solar values for ${c.city}`);
   solar.push({city:c.city,imageryYear:s.imagery_year as number,roofUtilizationPct:s.roof_utilization_pct as number,pvM2PerResident:s.pv_m2_per_2018_resident as number,residents:s.acs_2014_2018_residents as number,
    roofObservationPct:numOrNull(s.roof_observation_pct_if_published),utilizationPercentile:s.roof_utilization_percentile as number,perResidentPercentile:s.per_resident_percentile as number,score:s.solar_reference_score as number,rank:s.solar_reference_rank as number});
  }
 }
 const measured=rows.filter(r=>r.accepted&&GREEN_MEASURES.every(k=>r.measures[k]!==null)).length;
 const pending=Array.isArray(status.pending_regions)?status.pending_regions.filter((x):x is string=>typeof x==='string'):[];
 const lacking=rows.filter(r=>!(r.accepted&&GREEN_MEASURES.every(k=>r.measures[k]!==null))).map(r=>r.city);
 if(status.greenery_rows_with_four_measures!==measured||[...pending].sort().join()!==[...lacking].sort().join())throw Error('score feed: progress counts disagree with the rows');
 const percentiles=(r:GreenRow)=>{const v=(list as {city:string;vegetation:Record<string,unknown>}[]).find(c=>c.city===r.city)!.vegetation;return GREEN_MEASURES.map(k=>v[`${k}_percentile`])};
 const ready=status.greenery_ranking_ready===true;
 if(!ready){
  // Until the cohort is complete no percentile, score or rank may appear anywhere.
  if(rows.some(r=>r.score!==null||r.rank!==null||percentiles(r).some(p=>p!==null)))throw Error('score feed: scores present before the ranking is released');
 }else{
  if(measured!==catalog.length||pending.length)throw Error('score feed: ranking released before all regions are measured');
  // Confirm, not compute: each score is the mean of its four published percentiles, and the ranks are competition ranks of the scores.
  const ranks=competitionRanks(rows.map(r=>r.score??NaN));
  if(!rows.every((r,i)=>{const p=percentiles(r);return r.score!==null&&r.score>=0&&r.score<=100&&p.every(num)&&Math.abs((p as number[]).reduce((a,b)=>a+b,0)/4-r.score)<=SCORE_TOLERANCE&&r.rank===ranks[i]}))
   throw Error('score feed: released scores and ranks are inconsistent');
 }
 if(status.solar_reference_count!==3||solar.length!==3)throw Error('score feed: the solar reference needs its three regions');
 const sRanks=competitionRanks(solar.map(s=>s.score));
 if(!solar.every((s,i)=>Math.abs((s.utilizationPercentile+s.perResidentPercentile)/2-s.score)<=SCORE_TOLERANCE&&s.rank===sRanks[i]))throw Error('score feed: solar reference scores are inconsistent');
 return {rows,measured,ready,pending,solar,solarComparison:typeof status.solar_reference_comparison==='string'?status.solar_reference_comparison:'',geometry:typeof status.geometry==='string'?status.geometry:''};
}
/** Percent fields are already 0–100: a sign, never another ×100. Small roof shares keep four decimals. */
export const pctLabel=(v:number|null,small=false)=>v===null?'—':`${v.toFixed(small&&v<1?4:1)}%`;

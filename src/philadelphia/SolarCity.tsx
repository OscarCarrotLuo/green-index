import {useEffect,useMemo,useState,type KeyboardEvent} from 'react';
import {ArrowUpRight,Download,MapPin,X} from 'lucide-react';
import {solarCityCurrentBase as V2_BASE} from './assets';
import {Segmented} from './Vegetation';
import {Scale} from './MapScale';
import {EvaluationCheck} from './Solar';
import {fmt,m2,score,yearRows,pretrainedLabel,PV_COLOR,type SolarEvaluation} from './solarModel';
import {parseCitySummary,releasedV2,mapVersion,parseDistricts,parseDetections,detectionIndex,coverageScale,pvShare,processingRows,shortSha,imageryTemplate,imageryZoom,roofBucket,roofLookupOk,roofPath,roofResult,ZERO,FOOTPRINT_COLOR,
 type RoofBucket,type RoofResult,
 type CitySummary,type CityDistricts,type CityGrid,type Detections,type DetectionPoints,type DetectionProps,type DistrictProps,type Candidates,type Chip} from './solarCityModel';
import type {CityUnit,CityHit,CityImagery,SolarCityLayer} from './solarCityMap';
import {RetrainComparison,ReviewGallery,mapModel,type Retraining} from './SolarRetrain';

type Point={center:[number,number]};

type Tab='districts'|'model'|'parameters';
const tabs:Record<Tab,string>={districts:'Districts',model:'Model check',parameters:'Parameters'};
const VALUE='model-predicted PV coverage';
const PAGE=12;
/** A building picked on the map: its predicted PV when it has any, and the tile's district code otherwise. */
type Picked={id:string;detection:DetectionProps|null;district?:string};

/**
 * Loads the citywide export: the retrained v2 map (currently its reviewed-correction release) when it is published and complete, otherwise v1.
 * Every later file — districts, points, grid, PV outlines, roof lookup, chips, evaluation, downloads — comes from that one folder.
 * `missing` means the current map is not published (the earlier v1/v2 and six-area exports are archived outside the site).
 */
export function useSolarCity(active:boolean,full:boolean,zoomed:boolean){
 const [summary,setSummary]=useState<CitySummary|null>(null),[missing,setMissing]=useState(false),[error,setError]=useState(''),[retry,setRetry]=useState(0),[base,setBase]=useState(V2_BASE);
 const [areas,setAreas]=useState<CityDistricts|null>(null),[grid,setGrid]=useState<CityGrid|null>(null),[points,setPoints]=useState<DetectionPoints|null>(null),[detections,setDetections]=useState<Detections|null>(null);
 const [model,setModel]=useState<{evaluation:SolarEvaluation|null;baseline?:boolean;candidates:Candidates|null}|null>(null),[roofFiles,setRoofFiles]=useState<Record<number,RoofBucket|'loading'|'error'>>({});
 const [tab,setTab]=useState<Tab>('districts'),[unit,setUnitState]=useState<CityUnit>('districts'),[district,setDistrict]=useState(''),[cell,setCell]=useState(''),[hovered,setHovered]=useState(''),[building,setBuilding]=useState<Picked|null>(null);
 // A dev server answers a missing file with the app shell, so non-JSON counts as not published.
 const get=(url:string,signal:AbortSignal)=>fetch(url,{signal}).then(r=>{if(!r.ok||!r.headers.get('content-type')?.includes('json'))throw Object.assign(Error(url),{status:r.ok?404:r.status});return r.json()});
 useEffect(()=>{if(!active||summary||missing)return;const abort=new AbortController();setError('');
  const use=(folder:string,s:CitySummary)=>{setBase(folder);setSummary(s)};
  get(`${V2_BASE}/summary.json`,abort.signal).then(raw=>{const s=parseCitySummary(raw);if(!releasedV2(s))throw Object.assign(Error('current map not complete'),{status:404});use(V2_BASE,s)})
   .catch(e=>{if(e.name==='AbortError')return;if(e.status===404)setMissing(true);else setError('Citywide solar results could not load.')});
  return()=>abort.abort()},[active,summary,missing,retry]);
 // Districts, blocks and predicted-PV points draw the city view; the block grid is optional.
 useEffect(()=>{if(!full||!summary||areas)return;const abort=new AbortController();setError('');
  Promise.all([get(`${base}/areas.geojson`,abort.signal),get(`${base}/detection_points.geojson`,abort.signal),get(`${base}/grid.geojson`,abort.signal).catch(e=>{if(e.name==='AbortError')throw e;return null})])
   .then(([a,p,g])=>{setAreas(parseDistricts(a));setPoints(parseDetections<DetectionPoints>(p));setGrid(g)})
   .catch(e=>{if(e.name!=='AbortError')setError('Citywide solar results could not load.')});
  return()=>abort.abort()},[full,summary,areas,retry]);
 // PV outlines load the first time the map is close enough to draw them.
 useEffect(()=>{if(!full||!zoomed||!summary||detections)return;const abort=new AbortController();
  get(`${base}/detections.geojson`,abort.signal).then(d=>setDetections(parseDetections<Detections>(d))).catch(()=>{});return()=>abort.abort()},[full,zoomed,summary,detections]);
 useEffect(()=>{if(!full||tab!=='model'||!summary||model)return;const abort=new AbortController();const optional=(url:string)=>get(url,abort.signal).catch(e=>{if(e.name==='AbortError')throw e;return null});
  // A corrected release is not re-evaluated: its evaluation.json points at the baseline model's checks, shown as baseline.
  const evaluation=(e:{status?:string;baseline_model_evaluation?:unknown}|null)=>e?.status==='not_evaluated'&&typeof e.baseline_model_evaluation==='string'
   ?optional(`${base}/${e.baseline_model_evaluation}`).then(b=>({evaluation:b,baseline:!!b})):{evaluation:e as SolarEvaluation|null,baseline:false};
  Promise.all([optional(`${base}/evaluation.json`).then(evaluation),optional(`${base}/candidates.json`)]).then(([e,candidates])=>setModel({...e,candidates})).catch(()=>{});return()=>abort.abort()},[full,tab,summary,model]);
 const index=useMemo(()=>detectionIndex(points),[points]);
 const areaScale=useMemo(()=>coverageScale((areas?.features??[]).map(f=>f.properties.coverage)),[areas]);
 const gridScale=useMemo(()=>grid?coverageScale(grid.features.map(f=>f.properties.coverage)):null,[grid]);
 const ranked=useMemo(()=>[...(areas?.features??[])].map(f=>f.properties).sort((a,b)=>(b.coverage??-1)-(a.coverage??-1)),[areas]);
 const districtOf=(id:string|undefined)=>id?areas?.features.find(f=>f.properties.id===id)?.properties??null:null;
 const cellOf=(id:string)=>id?grid?.features.find(f=>f.properties.id===id)?.properties??null:null;
 const view:CityUnit=grid?unit:'districts';
 const setUnit=(u:CityUnit)=>{setUnitState(u);setDistrict('');setCell('');setHovered('')};
 // A footprint without predicted PV reads its observed roof from one small file, fetched on selection and kept; a failed file can be retried.
 const requestRoof=(id:string)=>{const l=summary?.roof_lookup;if(index.has(id)||!roofLookupOk(l))return;const b=roofBucket(id,l.buckets),f=roofFiles[b];if(f&&f!=='error')return;
  setRoofFiles(x=>({...x,[b]:'loading'}));
  get(`${base}/${roofPath(l,b)}`,new AbortController().signal).then((data:RoofBucket)=>setRoofFiles(x=>({...x,[b]:data}))).catch(()=>setRoofFiles(x=>({...x,[b]:'error'})))};
 const pickBuilding=(id:string,district?:string)=>{setBuilding(id?{id,detection:index.get(id)??null,district}:null);if(id)requestRoof(id)};
 const roof=(id:string):RoofResult=>roofResult(id,index.get(id),summary?.roof_lookup,roofFiles);
 return {base,version:summary?mapVersion(summary):null,summary,missing,error,setRetry,areas,grid,points,detections,model,index,roof,tab,setTab,unit:view,setUnit,district,setDistrict,cell,setCell,hovered,setHovered,building,setBuilding,pickBuilding,
  areaScale,gridScale,ranked,districtOf,cellOf,selectedDistrict:districtOf(district),selectedCell:cellOf(cell)};
}
export type SolarCityState=ReturnType<typeof useSolarCity>;

/** Map props for ResearchMap. */
export function cityLayer(c:SolarCityState,live:boolean):SolarCityLayer{
 const s=c.summary;
 return {live:live&&!!s&&!!c.areas,imagery:s?imageryTemplate(s):null,imageryZoom:s?imageryZoom(s):null,bounds:s?.tiles.bounds??null,attribution:`2018 imagery: ${s?.imagery.label||'City of Philadelphia'} via PASDA`,
  areas:c.areas,grid:c.grid,points:c.points,detections:c.detections,unit:c.unit,areaFill:c.areaScale.fill,gridFill:c.gridScale?.fill??null,
  selected:c.unit==='grid'?c.cell:c.district,hovered:c.hovered,building:c.building?.id??''};
}

/** One hover card for every citywide map feature. */
export function SolarCityTooltip({c,hit}:{c:SolarCityState;hit:NonNullable<CityHit>}){
 const p=hit.properties;
 if(hit.kind==='area'){const a=c.districtOf(String(p.id));if(!a)return null;
  return <><b>{a.name}</b><span>{fmt(a.buildings)} buildings with observed roof</span><strong>{pvShare(a.coverage)}<small>{VALUE}</small></strong><em>PV {m2(a.pv_m2)} of {m2(a.roof_m2)} observed roof</em></>}
 if(hit.kind==='cell'){const g=c.cellOf(String(p.id));if(!g)return null;
  return <><b>Grid block {g.id}</b><span>{fmt(g.city_km2,2)} km² of city</span>{g.coverage==null?<strong className="research-na">No observed roof</strong>:<><strong>{pvShare(g.coverage)}<small>{VALUE}</small></strong><em>PV {m2(g.pv_m2)} of {m2(g.roof_m2)} observed roof</em></>}</>}
 const id=String(hit.kind==='footprint'?p.id:p.building_id),r=c.roof(id),district=r.state==='pv'?r.detection.area:c.districtOf(typeof p.d==='string'?p.d:undefined)?.name;
 return <><b>Building {id}</b>{district&&<span>{district}</span>}<RoofFacts r={r} hint/></>;
}
/** Predicted PV for a building, or its observed roof with 0 m² PV; nothing is shown as zero until its roof file has loaded. */
function RoofFacts({r,hint=false}:{r:RoofResult;hint?:boolean}){
 if(r.state==='pv'){const d=r.detection;return <><strong>{pvShare(d.coverage)}<small>{VALUE}</small></strong><Line hint={hint}>PV {m2(d.pv_m2)} of {m2(d.roof_m2)} observed roof</Line></>}
 if(r.state==='roof')return <><strong>0%<small>{VALUE}</small></strong><Line hint={hint}>PV 0 m² of {m2(r.roof_m2)} observed roof</Line></>;
 if(r.state==='none')return <strong className="research-na">No observed roof in 2018</strong>;
 return <Line hint={hint} muted>{r.state==='loading'?'Loading roof result…':r.state==='error'?'Roof result could not load':hint?'Select for roof result':'Roof result unavailable'}</Line>;
}
const Line=({hint,muted,children}:{hint:boolean;muted?:boolean;children:React.ReactNode})=>hint?<em>{children}</em>:<p className={muted?'sol-raw':undefined}>{children}</p>;

export function SolarCityLegend({c,zoomed,imagery,rt}:{c:SolarCityState;zoomed:boolean;imagery:CityImagery;rt?:Retraining}){
 if(!c.summary)return null;
 const version=rt?mapModel(rt,c.summary.model.checkpoint_sha256):null;
 const scale=c.unit==='grid'&&c.gridScale?c.gridScale:c.areaScale;
 return <div className="phl-legend">{zoomed?<>
  <p>2018 imagery · {version?`${version} model`:'model'} prediction</p>
  <div className="phl-legend-classes"><span><i style={{background:PV_COLOR}}/>Predicted PV</span><span><i className="sol-outline" style={{'--c':FOOTPRINT_COLOR} as React.CSSProperties}/>Building footprints</span></div>
  <p className="research-legend-hint" role="status">{imagery==='loading'?'Loading 2018 imagery…':imagery==='error'?'Some 2018 imagery did not load; blank areas have none':'2018 imagery from PASDA'}</p>
 </>:<>
  <p>Predicted PV coverage · {c.unit==='grid'?'grid blocks':'districts'}</p>
  {scale.cuts.length>0&&<div className="sol-scale"><Scale palette={scale.palette} cuts={scale.cuts} labels={pvShare}/></div>}
  <div className="phl-legend-classes">{scale.hasZero&&<span><i style={{background:ZERO}}/>0%</span>}<span><i className="sol-dot" style={{background:PV_COLOR}}/>Predicted PV</span></div>
  
 </>}</div>;
}

export function SolarCityPanel({c,rt,legend,onDistrict,onChip,onData}:{c:SolarCityState;rt:Retraining;legend?:React.ReactNode;onDistrict:(id:string)=>void;onChip:(x:Point)=>void;onData:()=>void}){
 if(!c.summary||!c.areas)return <div className="phl-empty" role="status">{c.error||'Loading citywide solar results…'}{c.error&&<button className="veg-action" onClick={()=>c.setRetry(n=>n+1)}>Try again</button>}</div>;
 const s=c.summary,t=s.totals,b=c.building,d=c.selectedDistrict,g=c.selectedCell,version=mapModel(rt,s.model.checkpoint_sha256);
 // The card follows the narrowest selection: building, then block or district, then the city.
 const clear=()=>{if(b)c.setBuilding(null);else if(g)c.setCell('');else onDistrict('')};
 let head:[string,string],body;
 if(b){const det=b.detection,name=det?.area??c.districtOf(b.district)?.name;head=[`Building ${b.id}`,name?`${name} · building footprint`:'Building footprint'];
  body=<><RoofFacts r={c.roof(b.id)}/>{det?.district_parts&&det.district_parts.length>1&&<p className="sol-raw">PV across {det.district_parts.length} districts; counted in {name}</p>}</>}
 else if(g){head=[`Grid block ${g.id}`,`${fmt(g.city_km2,2)} km² of city`];
  body=g.coverage==null?<strong className="research-na">No observed roof</strong>:<><strong>{pvShare(g.coverage)}<small>{VALUE}</small></strong><p>PV {m2(g.pv_m2)} of {m2(g.roof_m2)} observed roof</p></>}
 else{const x:DistrictProps|null=d;head=x?[x.name,`${fmt(x.area_km2,1)} km² · ${fmt(x.buildings)} buildings with observed roof`]:['Citywide',`${fmt(t.areas)} districts · ${fmt(t.mapped_km2,1)} km² · ${fmt(t.buildings)} buildings with observed roof`];
  const v=x??t;body=<><strong>{pvShare(v.coverage)}<small>{VALUE}</small></strong><p>PV {m2(v.pv_m2)} of {m2(v.roof_m2)} observed roof</p><p className="sol-raw">{fmt(v.pv_buildings)} buildings with ≥ 1 m² predicted PV</p></>}
 return <>
  <header className="veg-head"><h2>Rooftop solar</h2><p>Predicted PV / observed roof · {s.period}{version&&` · ${version}`}{s.review_revision&&' · reviewed corrections'}</p></header>
  {c.grid&&<Segmented label="Map" value={c.unit} options={{districts:'Districts',grid:'Grid'}} onChange={c.setUnit}/>}
  {legend}
  <section className="veg-figure" aria-live="polite">
   <div className="veg-figure-top"><div><b>{head[0]}</b><span>{head[1]}</span></div>{(b||d||g)&&<button aria-label="Back one level" onClick={clear}><X size={16}/></button>}</div>
   {body}
  </section>
  <details className="city-analysis"><summary>Districts & model details</summary>
  <div className="veg-tabs" role="tablist" aria-label="Citywide solar results">{(Object.keys(tabs) as Tab[]).map(k=><button key={k} role="tab" id={`solc-tab-${k}`} aria-selected={c.tab===k} aria-controls="solc-tabpanel" tabIndex={c.tab===k?0:-1} onClick={()=>c.setTab(k)} onKeyDown={(e:KeyboardEvent<HTMLButtonElement>)=>{if(e.key!=='ArrowRight'&&e.key!=='ArrowLeft')return;e.preventDefault();const order=Object.keys(tabs) as Tab[],next=order[(order.indexOf(k)+(e.key==='ArrowRight'?1:order.length-1))%order.length];c.setTab(next);(e.currentTarget.parentElement?.querySelector(`#solc-tab-${next}`) as HTMLElement)?.focus()}}>{tabs[k]}</button>)}</div>
  <div id="solc-tabpanel" role="tabpanel" aria-labelledby={`solc-tab-${c.tab}`} className="veg-tabpanel">
   {c.tab==='districts'?<DistrictList c={c} onDistrict={onDistrict} onData={onData}/>:c.tab==='model'?<CityModelCheck c={c} rt={rt} onChip={onChip}/>:<CityParameters c={c} version={version} onData={onData}/>}
  </div>
  </details>
 </>;
}

function DistrictList({c,onDistrict,onData}:{c:SolarCityState;onDistrict:(id:string)=>void;onData:()=>void}){
 const top=Math.max(...c.ranked.map(a=>a.coverage??0),1e-12),grid=c.unit==='grid';
 return <>
  <h3 className="veg-h">Predicted PV coverage by district</h3>
  <ol className="veg-bars sol-bars" aria-label="Predicted PV coverage by district">{c.ranked.map(a=><li key={a.id}><button aria-pressed={!grid&&c.district===a.id} className={!grid&&c.hovered===a.id?'hover':''} onMouseEnter={()=>!grid&&c.setHovered(a.id)} onMouseLeave={()=>!grid&&c.setHovered('')} onFocus={()=>!grid&&c.setHovered(a.id)} onBlur={()=>!grid&&c.setHovered('')} onClick={()=>onDistrict(c.district===a.id?'':a.id)}>
   <span className="veg-bar-name">{a.name}<small>{m2(a.pv_m2)} · {fmt(a.pv_buildings)} {a.pv_buildings===1?'building':'buildings'} with PV</small></span>
   <span className="veg-bar"><i style={{width:`${(a.coverage??0)/top*100}%`,background:c.areaScale.palette.at(-1)}}/></span>
   <b>{pvShare(a.coverage)}</b></button></li>)}</ol>
  <div className="veg-links">
   <a href={`${c.base}/areas.csv`} download><Download size={14}/>Districts (CSV)</a>
   <a href={`${c.base}/buildings.csv`} download><Download size={14}/>Buildings (CSV)</a>
   <a href={`${c.base}/detections.geojson`} download><Download size={14}/>Predicted PV (GeoJSON)</a>
   <button onClick={onData}>All data sources<ArrowUpRight size={13}/></button>
   <a href="#/method/philadelphia">Method<ArrowUpRight size={13}/></a>
  </div>
 </>;
}

/** Every detection chip, largest predicted PV first, a page at a time; one opens with its overlay and a link to the map. */
function Chips({c,chips,rule,onChip,onReview}:{c:SolarCityState;chips:Chip[];rule?:string;onChip:(x:Point)=>void;onReview?:(rank:number)=>void}){
 const [shown,setShown]=useState(PAGE),[index,setIndex]=useState(0),[overlay,setOverlay]=useState<'prediction'|'none'>('prediction');
 const current=chips[Math.min(index,chips.length-1)];
 if(!current)return <p className="veg-note">No PV was predicted on any observed roof.</p>;
 const where=(x:Chip)=>c.districtOf(x.area_id??undefined)?.name??x.area_id??'';
 return <>
  {rule&&<p className="veg-note">{rule}</p>}
  <div className="veg-thumbs sol-thumbs">{chips.slice(0,shown).map((x,i)=><button key={x.id} aria-pressed={index===i} aria-label={`${where(x)}, PV ${m2(x.pv_m2)}`} onClick={()=>setIndex(i)}><img src={`${c.base}/${x.rgb}`} alt="" loading="lazy"/><small>{m2(x.pv_m2)}{x.review_rank!=null&&<em> · #{x.review_rank}</em>}</small></button>)}</div>
  {shown<chips.length&&<button className="veg-action sol-more" onClick={()=>setShown(n=>n+PAGE)}>Show {fmt(Math.min(PAGE,chips.length-shown))} more · {fmt(chips.length-shown)} left</button>}
  <Segmented label="Overlay" value={overlay} options={{prediction:'Prediction',none:'Image only'}} onChange={setOverlay}/>
  <figure className="veg-diff"><div><img src={`${c.base}/${current.rgb}`} alt={`Detection ${index+1} of ${chips.length}, ${where(current)}`}/>{overlay==='prediction'&&<img src={`${c.base}/${current.prediction}`} alt=""/>}</div>
   <figcaption><span><i style={{background:PV_COLOR}}/>Predicted PV</span><b>{[where(current),`PV ${m2(current.pv_m2)}`,current.peak!=null?`peak p ${score(current.peak)}`:null].filter(Boolean).join(' · ')}</b></figcaption></figure>
  <div className="veg-links"><button onClick={()=>onChip(current)}><MapPin size={13}/>Show on map</button>{onReview&&current.review_rank!=null&&<button onClick={()=>onReview(current.review_rank!)}>Review #{current.review_rank}{current.review_source?` · ${current.review_source==='user'?'author':'AI'}`:''}<ArrowUpRight size={13}/></button>}</div>
 </>;
}

function CityModelCheck({c,rt,onChip}:{c:SolarCityState;rt:Retraining;onChip:(x:Point)=>void}){
 const s=c.summary!,verdict=s.assessment,chips=c.model?.candidates?.chips,[review,setReview]=useState<{rank:number;n:number}|null>(null);
 const v2=c.version===2,fitted=s.development_overlap?.pv_m2_on_fit_or_selection_cores;
 if(!c.model||(rt.summary&&!rt.data&&!rt.error))return <p className="veg-note first" role="status">Loading model check…</p>;
 // With the retraining comparison published, its review of the same 408 cores replaces the plain chip list,
 // and the map model's own checks (Queens test, eleven-site transfer) stay labelled as v1.
 if(rt.summary&&rt.data)return <>
  <RetrainComparison r={rt} checkpoint={s.model.checkpoint_sha256} overlap={v2&&fitted!=null&&!s.review_revision?{pv_m2:fitted,total_m2:s.totals.pv_m2}:undefined} reviewed={!!s.review_revision}/>
  {v2&&chips&&<><h3 className="veg-h">v2 citywide detections · {fmt(chips.length)} chips</h3>
   <Chips c={c} chips={chips} rule={`Largest first${s.review_revision?'; model prediction with targeted corrections':', not reviewed'}. # marks one of the 408 reviewed v1 detections.`} onChip={onChip} onReview={rank=>setReview(x=>({rank,n:(x?.n??0)+1}))}/></>}
  <ReviewGallery r={rt} where={a=>c.districtOf(a??undefined)?.name??a??''} onShow={onChip} request={review}/>
  {/* The v1 map's own checks belong to the v1 export; a v2 map is compared with v1 above and does not mix in v1 files. */}
  {!v2&&<details className="sol-earlier"><summary>v1 map model · original checks</summary>
   <EvaluationCheck evaluation={c.model.evaluation} base={c.base} pvColor={PV_COLOR} architecture={s.model.architecture}/></details>}
 </>;
 return <>
  {rt.error&&<p className="veg-note first" role="status">{rt.error}</p>}
  {verdict?.title&&<div className="sol-verdict" role="note"><b>{verdict.title}</b>{verdict.message&&<p>{verdict.message}</p>}</div>}
  {chips&&<><h3 className="veg-h">Citywide detections · {fmt(chips.length)} chips</h3><Chips c={c} chips={chips} rule={c.model.candidates?.selection} onChip={onChip}/></>}
  {c.model.baseline&&<h3 className="veg-h">Baseline model check · before review corrections</h3>}
  <EvaluationCheck evaluation={c.model.evaluation} base={c.base} pvColor={PV_COLOR} architecture={s.model.architecture}/>
 </>;
}

function CityParameters({c,version,onData}:{c:SolarCityState;version:string|null;onData:()=>void}){
 const s=c.summary!,m=s.model,years=yearRows(s.years),processing=processingRows(s.processing);
 const rows=([['Map model',version==='v1'?'v1 · Queens-trained (a retrained v2 is in Model check)':version==='v2'?'v2 · Philadelphia-tuned':null],['Model',m.architecture],['Initialization',m.initialization],['Pretrained',m.initialization?(m.external_pretrained===false||m.pretrained===false?'No external pretrained weights':pretrainedLabel(m.pretrained)):pretrainedLabel(m.pretrained)],['Trained on',m.trained_on],['Input',m.input],['Selection',m.selected_by],['Selected epoch',m.best_epoch!=null?fmt(m.best_epoch):null],
  ['Probability threshold',m.threshold!=null?fmt(m.threshold,2):null],['Post-processing',m.post],['Checkpoint',shortSha(m.checkpoint_sha256)],
  ['Imagery',[s.imagery.label,s.imagery.resolution_m!=null?`${fmt(s.imagery.resolution_m,4)} m analysis grid`:null].filter(Boolean).join(' · ')]] as [string,string|null|undefined][]).filter((x):x is [string,string]=>!!x[1]);
 return <>
  <div className="research-formula"><span>S</span>= predicted PV area / observed roof area</div>
  <p className="veg-note">Observed roof: building footprints within the 2018 roof class, where imagery is valid. Each building counts once, in the district holding most of its roof.</p>
  <dl className="phl-facts research-model">{rows.map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
  {processing.length>0&&<><h3 className="veg-h">Processing</h3><dl className="phl-facts research-years">{processing.map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl></>}
  {years.length>0&&<><h3 className="veg-h">Data years</h3><dl className="phl-facts research-years">{years.map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl></>}
  {s.sources.length>0&&<><h3 className="veg-h">Sources</h3><ul className="research-sources">{s.sources.map(x=><li key={x.url}><a href={x.url} target="_blank" rel="noreferrer">{x.label}<ArrowUpRight size={13}/></a></li>)}</ul></>}
  <div className="veg-links"><button onClick={onData}>All data sources<ArrowUpRight size={13}/></button><a href="#/method/philadelphia">Method<ArrowUpRight size={13}/></a></div>
 </>;
}

import {useEffect,useState,type ReactNode} from 'react';
import {ArrowUpRight} from 'lucide-react';
import {cities} from '../data';
import {cachedJSON,mapDistricts} from '../displayGeometry';
import {useScoreFeed} from '../useScoreFeed';
import {BASE,useEfficiency,useSolarStory,useVegStory,useWorkflow} from '../story/useStory';
import {int,solarAsset,vegAsset,type Asset,type SolarCase} from '../story/storyModel';
import {Compare,Pair,Seg,Still} from '../story/parts';
import {undot} from '../text';

// Methodology sections: the detailed layer behind each homepage step. Every number is read from a published export or story manifest
// (the same files the homepage uses), so the two pages cannot disagree.

const getJSON=(path:string)=>cachedJSON(`${BASE}${path}`,()=>fetch(`${BASE}${path}`).then(r=>{if(!r.ok)throw Error(path);return r.json()}));
function useJSON<T=any>(path:string|null){
 const [v,setV]=useState<T|null>(null);
 useEffect(()=>{if(!path)return;let live=true;getJSON(path).then(x=>{if(live)setV(x as T)}).catch(()=>{});return()=>{live=false}},[path]);
 return v;
}
const nameOf=(id:string)=>cities.find(c=>c.id===id)?.name??id;
const p1=(v:number|null|undefined,d=1)=>v==null?'—':`${v.toFixed(d)}%`;
const f4=(v:number|null|undefined)=>v==null?'—':v.toFixed(4).replace(/^0/,'');
const ext=(href:string,label:ReactNode)=><a href={href} target="_blank" rel="noreferrer">{label}<ArrowUpRight size={13}/></a>;

export function Section({id,title,lead,children}:{id:string;title:string;lead?:ReactNode;children:ReactNode}){
 return <section id={`method-${id}`} className="m-section" aria-labelledby={`m-${id}-h`}><h2 id={`m-${id}-h`}>{title}</h2>{lead&&<p className="m-lead">{lead}</p>}{children}</section>;
}
function Facts({items}:{items:[string,ReactNode][]}){
 return <dl className="m-facts">{items.map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>;
}

/* ---------- Index ---------- */
const MEASURE:Record<string,string>={green_cover_pct:'Green cover',tree_cover_pct:'Tree canopy',urban_green_cover_pct:'Urban green',green_m2_per_resident:'Green m² / resident'};
const scenarioName=(k:string)=>{const m=/^(double|omit)_(.+)$/.exec(k);return m?`${m[1]==='double'?'Double':'Omit'} ${MEASURE[m[2]]??m[2]}`:k};
export function IndexSection(){
 const ix=useJSON<any>('data/home-story/methodology/index.json')?.index,sens=ix?.sensitivity?.results;
 const order=cities.map(c=>c.id).filter(id=>sens?.city_rank_range?.[id]).sort((a,b)=>sens.city_rank_range[a].equal_rank-sens.city_rank_range[b].equal_rank||a.localeCompare(b));
 return <Section id="index" title="The vegetation index">
  <div className="m-formula">Index = ¼ [ P(green) + P(tree) + P(urban green) + P(green m² per resident) ]</div>
  <Facts items={[
   ['Green cover','Tree plus grass/shrub area over observed municipal land, water excluded'],
   ['Tree canopy','Tree area over observed municipal land'],
   ['Urban green','Green cover on observed land inside the 2020 Census urban area, clipped to the 2018 municipality'],
   ['Green m² per resident','Green area over ACS 2014–2018 residents (B01003) of the whole municipality'],
   ['Percentile P',ix?.percentile_formula?`${ix.percentile_formula}, within the 16 study areas`:'Within the 16 study areas'],
   ['Composite',ix?`${ix.composite}; each weighted 25%`:'Mean of the four percentiles'],
   ['Ties',ix?.ties??'Competition ranks'],
   ['Scope','16 study areas (17 municipal places; Dallas and Fort Worth combined), 2018 boundaries, 254 districts'],
   ['Income','Context column (2018-dollar ACS B19301)'],
   ['Release rule','Ranks publish once all 16 areas have four accepted measures'],
  ]}/>
  <p className="m-text">The index compares model-estimated vegetation across these 16 areas. Rooftop solar has its own three-region reference (Philadelphia 2018, San Francisco 2022, Dallas–Fort Worth 2015 imagery): half roof-use percentile, half PV area per 2018 resident percentile, kept apart from the vegetation ranking.</p>
  {sens&&<><h3>Weight sensitivity</h3>
   <p className="m-text">Each measure doubled to 40% or set to 0%, with the others rescaled, then ranked again from the accepted feed. This tests the weighting choice; the measured values stay fixed.</p>
   <div className="m-split">
    <div className="m-table-wrap"><table className="m-table"><thead><tr><th>Scenario</th><th>Weights G, T, U, R</th><th>Spearman ρ vs equal</th><th>Top three</th></tr></thead>
     <tbody>{Object.entries(sens.scenarios as Record<string,any>).map(([k,v])=><tr key={k}><td>{scenarioName(k)}</td><td>{['green_cover_pct','tree_cover_pct','urban_green_cover_pct','green_m2_per_resident'].map(m=>Math.round(v.weights[m]*100)).join(', ')}</td><td>{v.spearman_vs_equal.toFixed(3)}</td><td>{Object.entries(v.ranks as Record<string,number>).sort((a,b)=>a[1]-b[1]).slice(0,3).map(([c])=>cities.find(x=>x.id===c)?.short??c).join(', ')}</td></tr>)}</tbody></table></div>
    <div className="m-table-wrap"><table className="m-table"><thead><tr><th>Study area</th><th>Equal-weight rank</th><th>Range over 8 scenarios</th><th>Largest shift</th></tr></thead>
     <tbody>{order.map(id=>{const r=sens.city_rank_range[id];return <tr key={id}><td>{nameOf(id)}</td><td>{r.equal_rank}</td><td><span className="m-range"><i style={{left:`${(r.best_rank-1)/15*100}%`,width:`${Math.max(2,(r.worst_rank-r.best_rank)/15*100)}%`}}/></span>{r.best_rank}–{r.worst_rank}</td><td>{r.maximum_absolute_rank_shift}</td></tr>})}</tbody></table></div>
   </div>
   <Facts items={Object.entries(sens.component_correlations as Record<string,number>).map(([k,v])=>{const [a,b]=k.split('__');return [`${MEASURE[a]} × ${MEASURE[b]}`,`ρ ${v.toFixed(2)}`] as [string,ReactNode]})}/>
   <p className="m-note">G green cover, T tree canopy, U urban green, R green m² per resident. Correlations are Spearman ρ between component percentiles across the 16 areas.</p></>}
 </Section>;
}

/* ---------- Vegetation pipeline ---------- */
export function VegetationSection({districtMethod}:{districtMethod:string}){
 const s=useJSON<any>('data/philadelphia/vegetation-2d/summary.json'),t=useJSON<any>('data/philadelphia/vegetation-2d/test_report.json');
 return <Section id="vegetation" title="Vegetation: imagery to districts">
  <ol className="m-steps">
   <li><b>Imagery</b><span>USDA NAIP 2017, red, green, blue and near-infrared, resampled to a 1 m grid.</span></li>
   <li><b>Reference labels</b><span>Philadelphia's official 2018 land cover, merged to four classes: tree canopy, grass/shrub, other land, water.</span></li>
   <li><b>Models</b><span>NDVI threshold (Lab 3, {t?`${t.ndvi.threshold.toFixed(2)}`:'−0.01'}), Random Forest (Lab 6.2) and the Lab 8 U-Net extended to four input bands and four classes.</span></li>
   <li><b>Spatial splits</b><span>{s?`${int(s.training_patches)} training, ${int(s.validation_patches)} validation and ${int(s.test_patches)} test patches; ${s.test_blocks} test blocks at least ${s.minimum_gap_m} m from training.`:'Training, validation and test patches in separate spatial blocks.'} Validation chose the model ({t?.selected_before_test==='unet'?'U-Net':t?.selected_before_test??'U-Net'}) before the test was opened.</span></li>
   <li><b>Citywide map</b><span>One frozen U-Net covers all of Philadelphia, training blocks included; held-out scores come from the test blocks.</span></li>
   <li><b>Districts</b><span>{districtMethod}</span></li>
  </ol>
  <h3>3D view</h3>
  <p className="m-text">Schematic trees are placed in U-Net tree-canopy pixels to show canopy extent. Philadelphia buildings use recorded heights from city footprints where available; other cities use contextual OpenStreetMap buildings.</p>
 </Section>;
}

/* ---------- Validation ---------- */
export function ValidationSection(){
 const t=useJSON<any>('data/philadelphia/vegetation-2d/test_report.json'),vs=useVegStory(),v=vs.state==='ready'?vs.story:null,[i,setI]=useState(0),[d,setD]=useState<any[]|null>(null);
 useEffect(()=>{const ctrl=new AbortController();const url=`${BASE}data/philadelphia/vegetation-2d/districts.geojson`;
  mapDistricts(url,ctrl.signal,u=>cachedJSON(u,()=>fetch(u,{signal:ctrl.signal}).then(r=>r.json()))).then((fc:any)=>setD(fc.features.map((f:any)=>f.properties).sort((a:any,b:any)=>a.name.localeCompare(b.name)))).catch(()=>{});
  return()=>ctrl.abort()},[]);
 const c=v?.cases[i],m=t?.models,a=t?.area_errors,q=v?.quality;
 return <Section id="validation" title="Validation against the official reference" lead={t&&<>{t.test_patches} test patches in {t.test_spatial_blocks} held-out spatial blocks; every model is scored on the same 1 m pixels against Philadelphia's 2018 land cover, a product derived from NAIP and LiDAR.</>}>
  {c&&<div className="m-gallery">
   <div className="m-gallery-panels">{([['rgb','NAIP 2017'],['reference','Reference 2018'],['unet','U-Net'],['random_forest','Random Forest']] as const).map(([k,l])=>{const x=c.assets[k];return <figure key={k}><Still src={vegAsset(BASE,x)} alt={`${l}, held-out block ${c.spatial_block}`} width={x.width} height={x.height} pixel={k!=='rgb'}/><figcaption>{l}</figcaption></figure>})}</div>
   <div className="m-picker" role="group" aria-label="Held-out scene">{v!.cases.map((x,k)=><button key={x.id} type="button" aria-pressed={k===i} className={k===i?'on':''} onClick={()=>setI(k)} aria-label={`Held-out block ${x.spatial_block}`}><Still src={vegAsset(BASE,x.assets.rgb)} alt="" width={256} height={256}/></button>)}<span className="m-note">Test split, block {c.spatial_block}, {c.alignment??'Same 256 × 256 m window in every panel'}</span></div>
  </div>}
  {m&&<div className="m-split">
   <div className="m-table-wrap"><table className="m-table"><caption>Vegetation vs other land</caption><thead><tr><th>Model</th><th>IoU</th><th>F1</th><th>Area error (MAE, bias)</th></tr></thead>
    <tbody>{([['U-Net',m.unet,a.unet],['NDVI',t.ndvi,a.ndvi],['Random Forest',m.random_forest,a.random_forest]] as [string,any,any][]).map(([n,x,ae])=><tr key={n} className={n==='NDVI'?'m-best':''}><td>{n}</td><td>{f4(x.vegetation_iou)}</td><td>{f4(x.vegetation_f1)}</td><td>{ae.vegetation_error_pp.mae_pp.toFixed(2)} pp, {ae.vegetation_error_pp.bias_pp>=0?'+':''}{ae.vegetation_error_pp.bias_pp.toFixed(2)}</td></tr>)}</tbody></table></div>
   <div className="m-table-wrap"><table className="m-table"><caption>Four classes</caption><thead><tr><th>Model</th><th>Mean IoU</th><th>Accuracy</th><th>Tree</th><th>Grass / shrub</th><th>Other</th><th>Water</th></tr></thead>
    <tbody>{([['U-Net',m.unet],['Random Forest',m.random_forest]] as [string,any][]).map(([n,x])=><tr key={n} className={n==='U-Net'?'m-best':''}><td>{n}</td><td>{f4(x.mean_iou)}</td><td>{f4(x.accuracy)}</td><td>{f4(x.class_iou['Tree canopy'])}</td><td>{f4(x.class_iou['Grass / shrub'])}</td><td>{f4(x.class_iou['Other land'])}</td><td>{f4(x.class_iou.Water)}</td></tr>)}</tbody></table></div>
  </div>}
  {m&&<p className="m-note">NDVI (threshold {t.ndvi.threshold.toFixed(2)}) scores vegetation as one class; the highest value in each table is emphasised.</p>}
  {q&&<div className="m-table-wrap"><table className="m-table"><caption>Citywide shares of observed land</caption><thead><tr><th>Class</th><th>Reference 2018</th><th>U-Net</th><th>Difference</th></tr></thead>
   <tbody>{([['Tree canopy',q.official.tree_pct,q.unet.tree_pct],['Grass / shrub',q.official.low_vegetation_pct,q.unet.low_vegetation_pct],['All vegetation',q.official.vegetation_pct,q.unet.vegetation_pct]] as [string,number,number][]).map(([n,o,u])=><tr key={n}><td>{n}</td><td>{o.toFixed(4)}%</td><td>{u.toFixed(4)}%</td><td>{u-o>=0?'+':''}{(u-o).toFixed(2)} pp</td></tr>)}</tbody></table>
   <p className="m-note">The citywide map covers every block, training blocks included.</p></div>}
  {d&&<div className="m-table-wrap"><table className="m-table m-districts"><caption>Planning districts</caption>
   <thead><tr><th>District</th><th>Reference vegetation</th><th>U-Net vegetation</th><th>Difference</th><th>Reference tree</th><th>U-Net tree</th></tr></thead>
   <tbody>{d.map(r=><tr key={r.id}><td>{r.name}</td><td>{p1(r.official_vegetation_pct)}</td><td>{p1(r.model_vegetation_pct)}</td><td><span className={`m-diff ${r.difference_vegetation_pp<0?'neg':'pos'}`}><i style={{width:`${Math.min(100,Math.abs(r.difference_vegetation_pp)*12)}%`}}/>{r.difference_vegetation_pp>=0?'+':''}{r.difference_vegetation_pp.toFixed(1)} pp</span></td><td>{p1(r.official_tree_pct)}</td><td>{p1(r.model_tree_pct)}</td></tr>)}</tbody>
  </table></div>}
 </Section>;
}

/* ---------- Sixteen cities ---------- */
export function CitiesSection(){
 const feed=useScoreFeed(),rows=feed.state==='ready'?feed.scores.rows:[],vs=useVegStory(),q=vs.state==='ready'?vs.story.quality:null;
 const [sums,setSums]=useState<Record<string,any>>({}),[city,setCity]=useState('new-york'),[mode,setMode]=useState<'rgb'|'veg'>('veg');
 useEffect(()=>{let live=true;for(const c of cities)if(c.id!=='philadelphia')getJSON(`data/${c.id}/vegetation-districts-v1/summary.json`).then(x=>{if(live)setSums(s=>({...s,[c.id]:x}))}).catch(()=>{});return()=>{live=false}},[]);
 const sel=sums[city];
 return <Section id="cities" title="Vegetation in sixteen cities" lead="Each city runs the Lab 8 U-Net on its own NAIP year inside its 2018 municipal boundary, adapted and checked on held-out local sites before release.">
  <div className="m-table-wrap"><table className="m-table">
   <thead><tr><th>Study area</th><th>Imagery</th><th>Districts</th><th>Model</th><th>Reference</th><th>Test sample</th><th>Vegetation IoU</th><th>Mean IoU</th><th>Green cover</th><th>Rank</th></tr></thead>
   <tbody>{cities.map(c=>{const r=rows.find(x=>x.city===c.id),s=sums[c.id],ev=s?.evaluation,phl=c.id==='philadelphia';
    return <tr key={c.id}><td><a href={`#/city/${c.id}/vegetation`}>{c.name}</a></td><td>NAIP {r?.imageryYear??s?.imagery?.period??'—'}</td>
     <td>{phl?'18 planning districts':s?`${s.division?.official_count??s.totals?.districts} ${String(s.division?.label??'districts').toLowerCase()}`:'…'}</td>
     <td>{phl?'Trained on the official reference':s?.model?.training==='locally fine-tuned validated'?`Fine-tuned locally, epoch ${s.model.chosen_epoch}`:s?.model?.training??'…'}</td>
     <td title={ev?.scope}>{phl?'Official land cover 2018':ev?(ev.reference_kind==='local_raster'?'Local reference raster':'Interpreted points'):'…'}</td>
     <td>{phl?(q?`${q.test_spatial_blocks} blocks, ${q.test_patches} patches`:'…'):ev?[ev.test_sites!=null&&`${ev.test_sites} sites`,ev.test_points!=null&&`${ev.test_points} points`].filter(Boolean).join(', '):'…'}</td>
     <td>{phl?f4(q?.binary_vegetation_iou.find(x=>x.name==='U-Net')?.value):f4(ev?.vegetation_iou)}</td>
     <td>{phl?f4(q?.four_class_mean_iou.find(x=>x.name==='U-Net')?.value):f4(ev?.mean_iou)}</td>
     <td>{p1(r?.measures.green_cover_pct)}</td><td>{r?.rank??'—'}</td></tr>})}</tbody>
  </table><p className="m-note">Local reference raster: a city land-cover product scored on held-out sites. Interpreted points: AI visual interpretation of held-out NAIP points, uncertain points excluded. Mean IoU uses each city's published class set; hover a reference cell for its full scope.</p></div>
  <div className="m-browser">
   <div className="m-browser-bar"><label className="m-select"><span>City</span><select value={city} onChange={e=>setCity(e.target.value)}>{cities.filter(c=>c.id!=='philadelphia').map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
    <Seg label="Show" value={mode} onChange={setMode} options={[['rgb','Imagery'],['veg','Vegetation']]}/><span className="m-note">{sel?`${sel.examples?.length??0} local samples, ${sel.imagery?.label??''}`:''}</span></div>
   {sel&&<ol className="m-samples">{(sel.examples??[]).map((x:any)=>{const base=`data/${city}/vegetation-districts-v1/`;const a={path:`${base}${x.rgb}`,width:384,height:384},b={path:`${base}${x.prediction}`,width:384,height:384};
    return <li key={x.id}><Pair base={{src:vegAsset(BASE,a),alt:`${nameOf(city)} sample ${x.id}`,width:384,height:384}} over={{src:vegAsset(BASE,b),alt:'Vegetation classes',width:384,height:384,pixel:true}} top={mode==='veg'}/></li>})}</ol>}
  </div>
 </Section>;
}

/* ---------- Solar maps ---------- */
export function SolarSection(){
 const s=useSolarStory();if(s.state!=='ready')return <Section id="solar" title="Rooftop solar maps"><p className="m-text">Loading…</p></Section>;
 const st=s.story;
 return <Section id="solar" title="Rooftop solar maps" lead="Coverage is mapped panel area over observed roof area. Areas are mapped panel surfaces in square metres on the analysis grid.">
  <div className="m-table-wrap"><table className="m-table">
   <thead><tr><th>City</th><th>Imagery</th><th>Release</th><th>Mapped PV</th><th>Observed roof</th><th>Coverage</th><th>Districts</th><th>Map type</th></tr></thead>
   <tbody>{st.cities.map(m=><tr key={m.city}><td><a href={`#/city/${m.city}/solar`}>{nameOf(m.city)}</a></td><td>{m.year}</td><td><code>{m.release}</code></td><td>{int(m.pv_m2)} m²</td><td>{int(m.observed_roof_m2/1e6)} km²</td><td>{m.coverage_display}</td><td>{m.districts}</td><td>{m.measurement_role}</td></tr>)}</tbody>
  </table></div>
  <dl className="m-defs">{st.cities.map(m=><div key={m.city}><dt>{nameOf(m.city)} roof denominator</dt><dd>{m.denominator_en} {ext(m.source.imagery_url??'#',m.source.imagery)}</dd></div>)}</dl>
  <h3>Philadelphia citywide map</h3>
  <p className="m-text">The map uses v2, a U-Net on the course encoder, decoder and skip connections with a 1×1 pixel classifier. v1 was trained from scratch on 40 hand-labelled 2018 Queens images (24 train, 8 validation, 8 test, at least 1,000 ft apart); v2 fine-tunes v1 on reviewed Philadelphia labels with Queens replay, and validation chose the epoch and threshold. One frozen model and threshold cover all 18 planning districts: 1,105 blocks and 368.9 km² of 2018 imagery at about 0.15 m. Predictions count only on observed roof (building footprint within the 2018 roof class, valid imagery). The published map then removes predicted pixels on objects that image review confirmed are not PV, such as skylights and trellises; these corrections are image-review edits to the published map. A building with at least 1 m² of predicted PV counts once, in the district holding most of its roof.</p>
 </Section>;
}

export function RoutesSection(){
 const s=useSolarStory(),prelim=s.state==='ready'?['nyc-candidate','la-control','chi-test-site'].map(id=>s.story.cases.get(id)).filter(Boolean) as SolarCase[]:[];
 return <Section id="solar-routes" title="Model routes and preliminary products">
  <RouteTable/>
  <p className="m-text">Vegetation and the Philadelphia and San Francisco solar maps use the Lab 8 course U-Net; both solar models start from our own Queens-trained U-Net, without external pretrained weights. Dallas–Fort Worth solar follows the Lab 7 transfer-learning route: a ResNet-18 encoder initialised from ImageNet with a U-Net decoder, trained on Queens and Philadelphia, then refined through shared multi-city training and Dallas–Fort Worth fine-tuning.</p>
  {prelim.length>0&&<div className="m-table-wrap"><table className="m-table">
   <thead><tr><th>Preliminary product</th><th>Scope</th><th>Model</th><th>Threshold</th><th>Imagery</th></tr></thead>
   <tbody>{prelim.map(c=>{const m=(c as any).model;return <tr key={c.id}><td><a href={`#/city/${c.city}/solar`}>{nameOf(c.city)}</a></td><td>{undot(c.city_scope_en)}</td><td>{undot(m?.name)}</td><td>{m?.threshold}</td><td>{ext(c.source.imagery_url??'#',c.source.imagery)}</td></tr>})}</tbody>
  </table><p className="m-note">Preliminary maps show model candidates and sample predictions; citywide coverage is published for the three accepted maps.</p></div>}
 </Section>;
}

const SOLAR_EXPORTS:[string,string][]=[['philadelphia','data/philadelphia/solar-reviewed-corrections-v3/summary.json'],['san-francisco','data/san-francisco/solar-reviewed-corrections-v1/summary.json'],['dallas-fort-worth','data/dallas-fort-worth/solar-citywide-2015-v2/summary.json']];
/** The three accepted solar models, side by side, from each export's own model and imagery blocks. */
function RouteTable(){
 const [m,setM]=useState<Record<string,any>>({});
 useEffect(()=>{let live=true;for(const [c,p] of SOLAR_EXPORTS)getJSON(p).then(x=>{if(live)setM(o=>({...o,[c]:x}))}).catch(()=>{});return()=>{live=false}},[]);
 return <div className="m-table-wrap"><table className="m-table"><caption>Accepted solar models</caption><thead><tr><th>City</th><th>Architecture</th><th>Initialisation</th><th>Trained on</th><th>Pixel</th><th>Threshold</th><th>Selected by</th></tr></thead>
  <tbody>{SOLAR_EXPORTS.map(([c])=>{const x=m[c],mo=x?.model;return <tr key={c}><td>{nameOf(c)}</td><td>{mo?.architecture??'…'}</td><td>{mo?(mo.initialization??(mo.pretrained?'Pretrained':'Own Queens/Philadelphia U-Net')):'…'}{mo?.external_pretrained&&<small className="m-edges">ImageNet encoder</small>}</td><td>{mo?.trained_on??'…'}</td><td>{x?.imagery?.resolution_m!=null?`${(x.imagery.resolution_m*100).toFixed(x.imagery.resolution_m<.1?0:1)} cm`:'…'}</td><td>{mo?.threshold??'…'}</td><td>{mo?.selected_by??'…'}</td></tr>})}</tbody></table></div>;
}

/* ---------- Case browser (errors and labels) ---------- */
/** Short role labels for the 14 registered solar cases, and the groups the gallery offers. */
const CASE_ROLE:Record<string,string>={'phl-measured-array':'Released map example','sf-measured-array':'Released map example','dfw-measured-array':'Released map example, part of one held-out site',
 'nyc-candidate':'Preliminary citywide candidate','la-control':'Preliminary control block','chi-test-site':'Preliminary held-out test site',
 'phl-blue-cover':'False positive, development test','phl-glass':'False positive, validation','sf-missed-array':'Missed extent, map edit with unchanged model weights',
 'phl-confirmed-404':'Training positive, user decision','phl-uncertain-337':'Uncertain, left unscored','phl-hard-negative':'Hard negative, training background',
 'phl-partial-array':'Before/after, development test','vlm-glass':'VLM review, mistaken material decision in a curated 32-case pilot'};
export const CASE_GROUPS:[string,string[]][]=[['Released results',['phl-measured-array','sf-measured-array','dfw-measured-array']],['Preliminary samples',['nyc-candidate','la-control','chi-test-site']],
 ['False positives and missed extent',['phl-blue-cover','phl-glass','sf-missed-array']],['Labelling',['phl-confirmed-404','phl-uncertain-337','phl-hard-negative']],['Before and after',['phl-partial-array']],['VLM review',['vlm-glass']]];
function CaseGallery({groups}:{groups:[string,string[]][]}){
 const [g,setG]=useState(0),ids=groups[g][1];
 return <div className="m-gallery-groups">{groups.length>1&&<Seg label="Case group" value={String(g)} onChange={v=>setG(Number(v))} options={groups.map(([l],k)=>[String(k),l] as const)}/>}<CaseBrowser key={g} ids={ids}/></div>;
}
const ASSET_ORDER=['rgb','overlay','v1_overlay','v2_overlay','label_overlay','before_review_overlay','after_review_overlay','detail'];
function CaseBrowser({ids,initial}:{ids:string[];initial?:string}){
 const s=useSolarStory(),[id,setId]=useState(initial??ids[0]);
 if(s.state!=='ready')return null;
 const c=s.story.cases.get(id)!,assets=ASSET_ORDER.filter(k=>c.assets[k]).map(k=>[k,c.assets[k]] as [string,Asset]);
 const uniq=assets.filter(([k,a],i)=>assets.findIndex(([,b])=>b.path===a.path)===i&&!(k==='overlay'&&assets.some(([k2,b])=>k2!=='overlay'&&b.sha256===a.sha256)));
 return <div className="m-cases">
  <div className="m-case-tabs" role="tablist">{ids.map(x=>{const cc=s.story.cases.get(x)!;return <button key={x} type="button" role="tab" aria-selected={x===id} className={x===id?'on':''} onClick={()=>setId(x)}>{undot(cc.title_en)||x}</button>})}</div>
  <div className="m-case">
   <div className="m-case-assets">{uniq.map(([k,a])=><figure key={k}><Still src={solarAsset(BASE,a)} alt={a.role??k} width={a.width} height={a.height} className={k==='detail'?'contain':''}/><figcaption>{a.role??k}</figcaption></figure>)}</div>
   <div className="m-case-text"><span className="m-role">{CASE_ROLE[c.id]??c.role.replace(/_/g,' ')}</span><p>{c.caption_en}</p>
    <Facts items={([['City',`${nameOf(c.city)}, ${c.year}`],['Role',c.split.replace(/_/g,' ')],c.review_rank!=null&&['Review rank',String(c.review_rank)],c.object_decision&&['Decision',c.object_decision.replace(/_/g,' ').replace('non pv','not PV').replace('pv visible','PV visible')],c.reviewer&&['Reviewer',c.reviewer],
     c.v1_positive_pixels!=null&&['V1 / V2 pixels',`${int(c.v1_positive_pixels)} / ${int(c.v2_positive_pixels??0)}`],c.supervision&&['Scored pixels',`${int(c.supervision.positive_px)} PV, ${int(c.supervision.background_px)} background, ${int(c.supervision.ignored_px)} ignored`],
     ['Imagery',ext(c.source.imagery_url??'#',c.source.imagery)],['Product',c.source.product]] as ([string,ReactNode]|false|undefined|'')[]).filter(Boolean) as [string,ReactNode][]}/></div>
  </div>
 </div>;
}
export function ErrorsSection(){
 return <Section id="errors" title="Solar cases" lead="All fourteen registered cases, each on its source-year image with the actual model or map output.">
  <Facts items={[['Material','Blue covers, dark membranes and glass read as panel surfaces'],['Geometry','Skylight grids, braces and trellises resemble module rows'],['Extent','Arrays missed entirely or marked only in part']]}/>
  <CaseGallery groups={CASE_GROUPS}/>
 </Section>;
}
export function LabelsSection(){
 const s=useSolarStory(),l=s.state==='ready'?s.story.labels:null,raw=useJSON<any>('data/home-story/solar/story.json');
 return <Section id="labels" title="Labels and review">
  {l&&<Facts items={[['Candidates reviewed',int(l.original_reviewed_candidates)],['Re-reviewed by the user',String(l.human_rereviewed_uncertain_objects)],['Object labels',`${l.object_label_counts.pv_visible} PV, ${l.object_label_counts.non_pv_visible} not PV, ${l.object_label_counts.uncertain} uncertain`],['Scored chips',`${l.scored_chips_by_split.train} train, ${l.scored_chips_by_split.valid} validation, ${l.scored_chips_by_split.test} test`]]}/>}
  {raw?.label_protocol&&<dl className="m-defs"><div><dt>Spatial split</dt><dd>{raw.label_protocol.spatial_split}</dd></div>{Object.entries(raw.label_protocol.split_uses as Record<string,string>).map(([k,x])=><div key={k}><dt>{k[0].toUpperCase()+k.slice(1)}</dt><dd>{x}</dd></div>)}<div><dt>Masks</dt><dd>{raw.label_protocol.mask_roles}</dd></div></dl>}
  <CaseGallery groups={CASE_GROUPS.filter(([l])=>l==='Labelling')}/>
 </Section>;
}
export function VlmSection(){
 const s=useSolarStory(),v=s.state==='ready'?s.story.vlm:null,raw=useJSON<any>('data/home-story/solar/story.json');
 return <Section id="vlm" title="Vision–language model pilot" lead={raw?.vlm_pilot?.scope}>
  {v&&<Facts items={[['Cases',`${v.cases} (${v.human_reference_cases} with a prior user decision, ${v.ai_interpreted_reference_cases} AI-interpreted)`],['Exact matches',String(v.exact_matches)],['Sent to review',String(v.escalated)],['Non-PV targets called PV',String(v.clear_non_pv_accepted_as_pv)],['Labels or maps changed',v.changed_labels||v.changed_city_results?'Yes':'No']]}/>}
  <CaseGallery groups={CASE_GROUPS.filter(([l])=>l==='VLM review')}/>
 </Section>;
}

/* ---------- Before and after ---------- */
export function BeforeAfterSection(){
 const s=useSolarStory();if(s.state!=='ready')return null;
 const b=s.story.beforeAfter,c=s.story.cases.get(b.image_case)!,d=s.story.dfw,raw=d as any;
 const im=(a:Asset,alt:string)=>({src:solarAsset(BASE,a),alt,width:a.width,height:a.height});
 return <Section id="before-after" title="Before and after">
  <div className="m-ba">
   <div><h3>Philadelphia development example</h3><Compare name="Philadelphia V1 and V2" labels={['V1','V2']} a={im(c.assets.v1_overlay,undot(b.v1.name))} b={im(c.assets.v2_overlay,undot(b.v2.name))}/>
    <Facts items={[[undot(b.v1.name),`threshold ${b.v1.threshold}, ${int(c.v1_positive_pixels??0)} px`],[undot(b.v2.name),`threshold ${b.v2.threshold}, ${int(c.v2_positive_pixels??0)} px`],['Reference',`${int(c.supervision?.positive_px??0)} AI-traced PV px`],['Chip role','Development test image, inspected during development']]}/>
    <p className="m-note">{b.scope}</p></div>
   <div><h3>Dallas–Fort Worth held-out benchmark</h3><div className="m-table-wrap"><table className="m-table">
    <thead><tr><th>{d.sites} held-out sites</th><th>Precision</th><th>Recall</th><th>IoU</th><th>TP</th><th>FP</th><th>FN</th></tr></thead>
    <tbody>{raw.series.map((x:any)=><tr key={x.label}><td>{x.label}, t {x.threshold}</td><td>{(x.precision*100).toFixed(2)}%</td><td>{(x.recall*100).toFixed(2)}%</td><td>{(x.iou*100).toFixed(2)}%</td><td>{int(x.confusion.tp)}</td><td>{int(x.confusion.fp)}</td><td>{int(x.confusion.fn)}</td></tr>)}</tbody>
   </table></div>
   <Facts items={[['Sites',`${d.train_sites} train, ${d.validation_sites} validation, ${d.sites} test (${d.reference_positive_sites} with PV)`],['Selection',d.selection],['Unit',raw.unit],['Attribution','The gain reflects the combined local workflow: local labels, local fine-tuning and a validation-chosen threshold. It is not an isolated effect of the vision–language model.']]}/></div>
  </div>
 </Section>;
}

/* ---------- Sources ---------- */
export function SourcesSection({kind}:{kind:'green'|'solar'}){
 const s=useSolarStory(),units=useJSON<any>('data/home-story/solar/story.json')?.units;
 const solar=s.state==='ready'?[...s.story.cases.values()].filter((c,i,a)=>a.findIndex(x=>(x.source.imagery_url??x.source.imagery)===(c.source.imagery_url??c.source.imagery))===i):[];
 if(kind==='solar')return <Section id="solar-sources" title="Solar sources and denominators">
  <dl className="m-defs">
   {units&&<><div><dt>Solar coverage</dt><dd>{units.coverage_percent}</dd></div><div><dt>Solar area</dt><dd>{units.area}</dd></div></>}
   {solar.map(c=><div key={c.source.imagery}><dt>{nameOf(c.city)} solar imagery</dt><dd>{ext(c.source.imagery_url??'#',c.source.imagery)}</dd></div>)}
  </dl>
 </Section>;
 return <Section id="sources" title="Sources and denominators">
  <dl className="m-defs">
   <div><dt>Population and rank</dt><dd>U.S. Census Bureau, Vintage 2025 MSA estimates; ACS 2014–2018 municipal residents for per-resident measures.</dd></div>
   <div><dt>Vegetation imagery</dt><dd>{ext('https://planetarycomputer.microsoft.com/dataset/naip','USDA NAIP via Microsoft Planetary Computer')}, each city's own year (2016–2018).</dd></div>
   <div><dt>Philadelphia reference</dt><dd>{ext('https://www.pasda.psu.edu/uci/DataSummary.aspx?dataset=1587','2018 land cover (PASDA)')}, derived from NAIP and LiDAR.</dd></div>
   <div><dt>Boundaries</dt><dd>{ext('https://www.census.gov/geographies/mapping-files/time-series/geo/tiger-line-file.2018.html','TIGER/Line 2018')} municipal limits and area water; official district layers per city (listed on the Data page).</dd></div>
   <div><dt>Urban footprint</dt><dd>2020 Census urban areas clipped to 2018 city limits.</dd></div>
   <div><dt>Vegetation denominator</dt><dd>Observed 1 m municipal land after 2018 TIGER area-water exclusion.</dd></div>
  </dl>
 </Section>;
}

/* ---------- Efficiency and workflow ---------- */
export function EfficiencySection(){
 const e=useEfficiency();if(e.state!=='ready')return null;const x=e.story,b=x.measured_batch;
 return <Section id="efficiency" title="Efficiency and future use">
  <ol className="m-steps">{x.current_practice.map(p=><li key={p.stage}><b>{p.stage}</b><span>{p.detail}</span></li>)}</ol>
  <Facts items={[['Measured batch',`${b.elapsed_label}, ${b.regions} regions, ${int(b.native_blocks)} native blocks, ${int(b.XYZ_tiles)} web-map tiles, ${b.device}`],['Batch scope',b.scope]]}/>
  <h3>{x.next_step.label}</h3>
  <ol className="m-steps">{x.next_step.stages.map(p=><li key={p.id}><b>{p.label}</b><span>{p.detail}</span></li>)}</ol>
  <Facts items={[['Would be judged by',x.next_step.evaluate.join(', ')]]}/>
 </Section>;
}
export function WorkflowSection(){
 const w=useWorkflow();if(w.state!=='ready')return null;const x=w.story,label=(id:string)=>undot(x.nodes.find(n=>n.id===id)?.label??id);
 return <Section id="workflow" title="Workflow" lead={`${x.subtitle}. ${x.scope_note}`}>
  <dl className="m-defs">{x.nodes.map(n=><div key={n.id}><dt>{undot(n.label)}</dt><dd>{n.detail}<small className="m-edges">{x.edges.filter(e=>e.from===n.id).map(e=>`→ ${label(e.to)}${e.label?` (${e.label})`:''}`).join(', ')}</small></dd></div>)}
   {x.devices.map(d=><div key={d.id}><dt>{undot(d.name)}</dt><dd>{d.role}</dd></div>)}</dl>
  <ul className="m-list">{x.working_rules.map(r=><li key={r}>{r}</li>)}</ul>
 </Section>;
}

import {useEffect,useState} from 'react';
import {vegetationBase} from './philadelphia/assets';
import {ArrowUpRight,Sun,Leaf} from 'lucide-react';
import {lenses,cities} from './data';
import {useScoreFeed} from './useScoreFeed';

const components:{icon:typeof Sun;lens:keyof typeof lenses;name:string;text:string;formula:string}[]=[
 {icon:Sun,lens:'solar',name:'Solar PV',text:'Detected photovoltaic area divided by visible, observed rooftop area.',formula:'S = PV area / observed roof area'},
 {icon:Leaf,lens:'vegetation',name:'Urban vegetation',text:'Tree, grass and shrub area divided by observed land area, excluding water.',formula:'V = vegetation / observed land'},
];
/** Philadelphia's tract-era district wording, replaced by the export's own description once its districts are no longer built from tracts. */
const TRACT_ERA='The atlas reports planning districts. Each 2018 census tract joins the district holding most of its area, and district values pool class area over observed land; they are not averages of tract percentages. No tree species, height or cooling effect is inferred.';
const pilot:{icon:typeof Sun;lens:keyof typeof lenses;name:string;formula:string;paragraphs:string[]}[]=[
 {icon:Leaf,lens:'vegetation',name:'Vegetation & tree canopy',formula:'V = (tree + grass/shrub) / observed non-water land',paragraphs:[
  'NDVI (Lab 3), Random Forest (Lab 6.2) and the Lab 8 U-Net use four-band 2017 NAIP. Official 2018 land cover supplies tree, grass/shrub, other-land and water labels; the U-Net extends the classroom architecture to four input bands and four classes.',
  'Training, validation and test patches are separated by spatial blocks at least 256 m apart. Validation chose the model before the test was opened. IoU measures agreement with the official reference, not field observation. The citywide map includes training areas and is not itself a test result.',
  TRACT_ERA,
 ]},
 {icon:Sun,lens:'solar',name:'Rooftop solar, citywide',formula:'S = predicted PV area / observed roof area',paragraphs:[
  'The map uses v2, a U-Net on the course encoder, decoder and skip connections with a 1×1 pixel classifier. Its starting point, v1, was trained from scratch on 40 hand-labelled 2018 Queens images (24 train, 8 validation, 8 test, at least 1,000 ft apart). v2 fine-tunes v1 on reviewed Philadelphia labels with Queens replay; validation chose the epoch and threshold.',
  'One frozen model and threshold cover all 18 planning districts: 1,105 blocks and 368.9 km² of 2018 imagery at about 0.15 m. Observed roof is the building footprint within the 2018 roof class where imagery is valid, and predictions count only there. The published map then removes predicted pixels on objects that image review confirmed are not PV, such as skylights and trellises, using the author’s verdicts and AI-assisted boundary reviews; these corrections have no separate accuracy test. A building with at least 1 m² of predicted PV is a detection and counts once, in the district holding most of its roof.',
  'The 408 v1 detections were reviewed, 82 by the author and 326 by AI, and outlined with AI assistance. 325 of them plus 8 earlier sites trained or selected v2; 59 plus 3 sites form a development test that earlier runs also scored, so it is not blind.',
  'Coverage is a model prediction, not measured adoption. v1 and the earlier trial-area results stay on the data page.',
 ]},
];

/** Philadelphia's district method as its vegetation export describes it: the tract-era wording stays only while the metadata still describes tract assignment. */
function useDistrictMethod(){
 const [text,setText]=useState(TRACT_ERA);
 useEffect(()=>{const abort=new AbortController();
  fetch(`${vegetationBase}/districts.geojson`,{signal:abort.signal}).then(r=>r.ok?r.json():null).then(d=>{const m=d?.metadata;if(!m)return;
   // Tract-era districts name tracts in their unit or aggregation, or carry a tract agreement; native-grid districts describe their counting in `assignment`.
   const tractEra=!!m.tract_agreement||[m.unit,m.aggregation].some((x:unknown)=>typeof x==='string'&&/tract/i.test(x));
   const sentence=typeof m.assignment==='string'&&m.assignment.trim()?m.assignment.trim():null;
   if(tractEra||!sentence)return;
   setText(`The atlas reports planning districts. ${sentence.replace(/\.?$/,'.')} No tree species, height or cooling effect is inferred.`)}).catch(()=>{});
  return()=>abort.abort()},[]);
 return text;
}
/** "2016 (A), 2017 (B, C) or 2018 (D)": cities in catalog order under each imagery year. */
function byYear(rows:{city:string;year:number}[]){
 const groups=new Map<number,string[]>();
 for(const c of cities){const r=rows.find(x=>x.city===c.id);if(r)groups.set(r.year,[...(groups.get(r.year)??[]),c.name])}
 const parts=[...groups.entries()].sort((a,b)=>a[0]-b[0]).map(([y,names])=>`${y} (${names.join(', ')})`);
 return parts.length>1?`${parts.slice(0,-1).join(', ')} or ${parts.at(-1)}`:parts[0]??'';
}
export default function MethodPage({focus}:{focus:string}){
 const districtMethod=useDistrictMethod();
 // Source years follow the published score feed, so each newly accepted city appears with its own imagery year.
 const feed=useScoreFeed();
 const sourceYears=feed.state==='ready'?`Vegetation uses NAIP from ${byYear(feed.scores.rows.filter(r=>r.accepted&&r.imageryYear!==null).map(r=>({city:r.city,year:r.imageryYear!})))}; rooftop solar uses ${byYear(feed.scores.solar.map(r=>({city:r.city,year:r.imageryYear})))} orthoimagery. `:'';
 useEffect(()=>{let live=true;const t=setTimeout(()=>{if(focus)document.fonts.ready.then(()=>{if(live)document.getElementById(`method-${focus}`)?.scrollIntoView({behavior:'instant'})})},0);return()=>{live=false;clearTimeout(t)}},[focus]);
 return <main className="page method-page">
  <header className="page-intro"><h1>One city.<br/>Two perspectives.</h1></header>
  <ol className="method-components">{components.map(({icon:Icon,lens,name,text,formula},i)=><li key={name} className="frost"><span className="method-step">{String(i+1).padStart(2,'0')}</span><Icon size={22} color={lenses[lens].color}/><h2>{name}</h2><p>{text}</p><code>{formula}</code></li>)}</ol>
  <section className="method-index" aria-labelledby="method-index-title">
   <h2 id="method-index-title">The greenery index</h2>
   <div className="method-formula green-surface">Index = ¼ [ P(green) + P(tree) + P(urban green) + P(green m² per resident) ]</div>
   <p>Four vegetation measures for each 2018 municipal study area, each weighted 25%: green cover and tree canopy as shares of observed land, green cover on observed land inside the 2020 Census urban footprint, and green area per resident (ACS 2014–2018 residents of the whole municipality). The urban footprint is the union of 2020 Census urban-area polygons within 2018 city limits: a statistical boundary that can include parks and yards. Vegetation values are U-Net estimates from each city's own NAIP year, shown beside each value. P is the midrank percentile from 0 to 100 within the fixed 16-area reference. Scores and ranks appear only once all 16 areas have all four accepted measures; nothing is imputed. Income is context only.</p>
   <p>Rooftop solar has its own three-region reference (Philadelphia 2018, San Francisco 2022 and Dallas–Fort Worth 2015 imagery): half roof-use percentile, half PV area per 2018 resident percentile, relative to those three only. It is never combined with the vegetation ranking.</p>
   <p>The atlas covers 16 selected study areas drawn from the 20 largest U.S. MSAs; each keeps its Census Vintage 2025 population and national rank. Population order does not indicate green performance, and map centers are navigation anchors, not MSA boundaries.</p>
  </section>
  <section className="method-pilot" id="method-philadelphia" aria-labelledby="method-pilot-title">
   <div className="method-pilot-head green-surface"><p className="page-kicker">Philadelphia pilot · 2017–2018</p><h2 id="method-pilot-title">Philadelphia, layer by layer.</h2><p>Separate indicators describe different observed populations. The study covers the City of Philadelphia, not its full MSA, and no composite score or ranking is calculated.</p><a href="#/city/philadelphia/vegetation">Open the Philadelphia map<ArrowUpRight size={15}/></a></div>
   <div className="method-pilot-layers">{pilot.map(({icon:Icon,lens,name,formula,paragraphs})=><article key={name}><h3><Icon size={20} color={lenses[lens].color}/>{name}</h3><code>{formula}</code>{paragraphs.map(p=><p key={p}>{p===TRACT_ERA?districtMethod:p}</p>)}</article>)}</div>
   <div className="method-footnote"><p>Source years differ by city and layer. {sourceYears}Basemap imagery is contextual and may differ in date. Downloads on the data page preserve the original research exports.</p>
   <p style={{marginTop:'.6em'}}>Two model routes. Vegetation and the Philadelphia and San Francisco solar maps use the Lab 8 course U-Net; both solar models start from our own Queens-trained U-Net, without external pretrained weights. Dallas–Fort Worth solar follows the Lab 7 transfer-learning route: a ResNet-18 encoder initialised from ImageNet with a U-Net decoder, trained on Queens and Philadelphia, then refined through shared multi-city training and Dallas–Fort Worth fine-tuning.</p></div>
  </section>
 </main>;
}

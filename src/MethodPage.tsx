import {useEffect} from 'react';
import {ArrowUpRight,Sun,Leaf} from 'lucide-react';
import {lenses} from './data';

const components:{icon:typeof Sun;lens:keyof typeof lenses;name:string;text:string;formula:string}[]=[
 {icon:Sun,lens:'solar',name:'Solar PV',text:'Detected photovoltaic area divided by visible, observed rooftop area.',formula:'S = PV area / observed roof area'},
 {icon:Leaf,lens:'vegetation',name:'Urban vegetation',text:'Tree, grass and shrub area divided by observed land area, excluding water.',formula:'V = vegetation / observed land'},
];
const pilot:{icon:typeof Sun;lens:keyof typeof lenses;name:string;formula:string;paragraphs:string[]}[]=[
 {icon:Leaf,lens:'vegetation',name:'Vegetation & tree canopy',formula:'V = (tree + grass/shrub) / observed non-water land',paragraphs:[
  'NDVI (Lab 3), Random Forest (Lab 6.2) and the Lab 8 U-Net use four-band 2017 NAIP. Official 2018 land cover supplies tree, grass/shrub, other-land and water labels; the U-Net extends the classroom architecture to four input bands and four classes.',
  'Training, validation and test patches are separated by spatial blocks at least 256 m apart. Validation chose the model before the test was opened. IoU measures agreement with the official reference, not field observation. The citywide map includes training areas and is not itself a test result.',
  'The atlas reports planning districts. Each 2018 census tract joins the district holding most of its area, and district values pool class area over observed land; they are not averages of tract percentages. No tree species, height or cooling effect is inferred.',
 ]},
 {icon:Sun,lens:'solar',name:'Rooftop solar, citywide',formula:'S = predicted PV area / observed roof area',paragraphs:[
  'The map uses v2, a U-Net on the course encoder, decoder and skip connections with a 1×1 pixel classifier. Its starting point, v1, was trained from scratch on 40 hand-labelled 2018 Queens images (24 train, 8 validation, 8 test, at least 1,000 ft apart). v2 fine-tunes v1 on reviewed Philadelphia labels with Queens replay; validation chose the epoch and threshold.',
  'One frozen model and threshold cover all 18 planning districts: 1,105 blocks and 368.9 km² of 2018 imagery at about 0.15 m. Observed roof is the building footprint within the 2018 roof class where imagery is valid, the only post-processing. A building with at least 1 m² of predicted PV is a detection and counts once, in the district holding most of its roof.',
  'The 408 v1 detections were reviewed, 82 by the author and 326 by AI, and outlined with AI assistance. 325 of them plus 8 earlier sites trained or selected v2; 59 plus 3 sites form a development test that earlier runs also scored, so it is not blind.',
  'Coverage is a model prediction, not measured adoption. v1 and the earlier trial-area results stay on the data page.',
 ]},
];

export default function MethodPage({focus}:{focus:string}){
 useEffect(()=>{let live=true;const t=setTimeout(()=>{if(focus)document.fonts.ready.then(()=>{if(live)document.getElementById(`method-${focus}`)?.scrollIntoView({behavior:'instant'})})},0);return()=>{live=false;clearTimeout(t)}},[focus]);
 return <main className="page method-page">
  <header className="page-intro"><h1>One city.<br/>Two perspectives.</h1></header>
  <ol className="method-components">{components.map(({icon:Icon,lens,name,text,formula},i)=><li key={name} className="frost"><span className="method-step">{String(i+1).padStart(2,'0')}</span><Icon size={22} color={lenses[lens].color}/><h2>{name}</h2><p>{text}</p><code>{formula}</code></li>)}</ol>
  <section className="method-index" aria-labelledby="method-index-title">
   <h2 id="method-index-title">Combining the two</h2>
   <div className="method-formula green-surface">Index = [ P(S) + P(V) ] / 2</div>
   <p>P is the percentile from 0 to 100 within a common, frozen reference. Solar PV and vegetation each receive half the weight. Year, footprint and observation coverage must align before results are combined; a city with a missing component has no index.</p>
   <p>The catalog holds the 20 largest U.S. MSAs by Census Vintage 2025 population. Population order does not indicate green performance, and map centers are navigation anchors, not MSA boundaries.</p>
  </section>
  <section className="method-pilot" id="method-philadelphia" aria-labelledby="method-pilot-title">
   <div className="method-pilot-head green-surface"><p className="page-kicker">Philadelphia pilot · 2017–2018</p><h2 id="method-pilot-title">Philadelphia, layer by layer.</h2><p>Separate indicators describe different observed populations. The study covers the City of Philadelphia, not its full MSA, and no composite score or ranking is calculated.</p><a href="#/city/philadelphia/vegetation">Open the Philadelphia map<ArrowUpRight size={15}/></a></div>
   <div className="method-pilot-layers">{pilot.map(({icon:Icon,lens,name,formula,paragraphs})=><article key={name}><h3><Icon size={20} color={lenses[lens].color}/>{name}</h3><code>{formula}</code>{paragraphs.map(p=><p key={p}>{p}</p>)}</article>)}</div>
   <p className="method-footnote">All research describes 2017–2018. Basemap imagery is contextual and may differ in date. Downloads on the data page preserve the original research exports.</p>
  </section>
 </main>;
}

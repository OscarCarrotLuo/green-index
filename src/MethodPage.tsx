import {useEffect} from 'react';
import {ArrowUpRight,Sun,Building2,Leaf} from 'lucide-react';
import {lenses} from './data';

const components:{icon:typeof Sun;lens:keyof typeof lenses;name:string;text:string;formula:string}[]=[
 {icon:Sun,lens:'solar',name:'Solar PV',text:'Detected photovoltaic area divided by visible, observed rooftop area.',formula:'S = PV area / observed roof area'},
 {icon:Building2,lens:'buildings',name:'Building energy',text:'Observed annual site energy relative to a fixed reference for the same eligible properties and uses. Lower ratios indicate lower relative consumption.',formula:'R = observed energy / reference energy'},
 {icon:Leaf,lens:'vegetation',name:'Urban vegetation',text:'Tree, grass and shrub area divided by observed land area, excluding water.',formula:'V = vegetation / observed land'},
];
const pilot:{icon:typeof Sun;lens:keyof typeof lenses;name:string;formula:string;paragraphs:string[]}[]=[
 {icon:Leaf,lens:'vegetation',name:'Vegetation & tree canopy',formula:'V = (tree + grass/shrub) / observed non-water land',paragraphs:[
  'NDVI (Lab 3), Random Forest (Lab 6.2) and the Lab 8 U-Net use four-band 2017 NAIP. Official 2018 land cover supplies tree, grass/shrub, other-land and water labels; the U-Net extends the classroom architecture to four input bands and four classes.',
  'Training, validation and test patches are separated by spatial blocks at least 256 m apart. Validation chose the model before the test was opened. IoU measures agreement with the official reference, not field observation. The citywide map includes training areas and is not itself a test result.',
  'The atlas reports planning districts. Each 2018 census tract joins the district holding most of its area, and district values pool class area over observed land; they are not averages of tract percentages. No tree species, height or cooling effect is inferred.',
 ]},
 {icon:Building2,lens:'buildings',name:'Modeled building energy',formula:'E (MWh/yr) = Σ (q × EUI × footprint × floors) / 1000',paragraphs:[
  'Building use follows the Lab 7 image classification approach. An ImageNet-pretrained ResNet-18 reads an RGB crop of each official footprint and its surroundings from 2017 NAIP, resized to 128 px, alongside 15 features of area, height, shape and neighbouring buildings. On Philadelphia buildings the classifier head is trained and the final ResNet block fine-tuned, giving probabilities for Multifamily, Office, Education and Other building; labels come from 2012–2018 land use.',
  'The checkpoint is validation-selected and evaluated on the shared spatial test benchmark. The earlier U-Net classifier, which averaged Lab 8 pixel probabilities over each footprint, is kept as the baseline on the same test buildings; the U-Net still maps vegetation.',
  'Floors are max(1, round(height ÷ storey height)) for each use, with height from the footprint (approx_hgt or max_hgt, feet converted to metres). Where a recorded floor area exists, E = floor area × Σ (q × EUI) / 1000; a height-only variant is kept for comparison.',
  'Each reference use carries a site EUI in kWh/m²/year; dividing by 1,000 gives annual energy in MWh/year. Annual energy weights the EUIs by q, the use probability renormalised over Multifamily, Office and Education. Other building has no reference EUI, and buildings without a height or enough 2018 roof pixels have no estimate. Results are compared with disclosed annual energy where a building matches, and with ORNL Model America where available. Field-level sources are listed in the building panel.',
 ]},
 {icon:Sun,lens:'solar',name:'Rooftop solar, citywide',formula:'S = predicted PV area / observed roof area',paragraphs:[
  'A U-Net on the course encoder, decoder and skip connections, ending in 32 feature channels and a linear 1×1 pixel classifier, is trained from scratch without pretrained weights to separate PV from background in 40 new manually labelled 2018 Queens images: 24 for training, 8 for validation and 8 for testing, with at least 1,000 ft between all tiles. Validation chose the epoch and the probability threshold; the eight test images score the frozen model.',
  'Each map version runs one frozen model and threshold over all 18 planning districts: 1,105 grid blocks, 368.9 km² of 2018 Philadelphia imagery on a 0.5 US ft (about 0.15 m) analysis grid. Every observed roof pixel is inferred; blocks without observed roof are skipped. An earlier run on six trial areas is kept with its downloads.',
  'Observed roof is the building footprint intersected with the 2018 reference roof class where the imagery is valid; this roof constraint is the only post-processing. Coverage is predicted PV area divided by observed roof area, and a building with at least 1 m² of predicted PV counts as a detection. A building is counted once, in the district holding most of its observed roof; PV and roof areas follow their pixels\' district.',
  'Citywide coverage is the model\'s prediction, not measured adoption. The eleven earlier Philadelphia sites with AI visual labels were a transfer check of v1 only, not used to train or select it; that result stays with the v1 evaluation download.',
  'A retrained v2 starts from this model and is fine-tuned on reviewed Philadelphia labels with Queens replay. The 408 v1 detections keep their review ranks: 82 object labels are the user\'s, 326 come from AI review, and pixel outlines are AI-assisted. 325 pixel-labelled cores and 8 earlier sites trained or selected v2; 59 cores and 3 sites form a development test that earlier runs had also scored, so it is not a blind test. Model check compares v1 and v2 and names the model behind the map; v2 replaces v1 on the map only once its complete citywide scan is published, and v1 downloads stay available.',
 ]},
];

export default function MethodPage({focus}:{focus:string}){
 useEffect(()=>{let live=true;const t=setTimeout(()=>{if(focus)document.fonts.ready.then(()=>{if(live)document.getElementById(`method-${focus}`)?.scrollIntoView({behavior:'instant'})})},0);return()=>{live=false;clearTimeout(t)}},[focus]);
 return <main className="page method-page">
  <header className="page-intro"><h1>One city.<br/>Three perspectives.</h1></header>
  <ol className="method-components">{components.map(({icon:Icon,lens,name,text,formula},i)=><li key={name} className="frost"><span className="method-step">{String(i+1).padStart(2,'0')}</span><Icon size={22} color={lenses[lens].color}/><h2>{name}</h2><p>{text}</p><code>{formula}</code></li>)}</ol>
  <section className="method-index" aria-labelledby="method-index-title">
   <h2 id="method-index-title">Combining the three</h2>
   <div className="method-formula green-surface">GTI = [ P(S) + 100 − P(R) + P(V) ] / 3</div>
   <p>P is the percentile within a common, frozen reference, so energy enters inverted: lower relative consumption scores higher. Year, footprint and observation coverage must align before results are combined; a city with a missing component has no index.</p>
   <p>The catalog holds the 20 largest U.S. MSAs by Census Vintage 2025 population. Population order does not indicate green performance, and map centers are navigation anchors, not MSA boundaries.</p>
  </section>
  <section className="method-pilot" id="method-philadelphia" aria-labelledby="method-pilot-title">
   <div className="method-pilot-head green-surface"><p className="page-kicker">Philadelphia pilot · 2017–2018</p><h2 id="method-pilot-title">Philadelphia, layer by layer.</h2><p>Separate indicators describe different observed populations. The study covers the City of Philadelphia, not its full MSA, and no composite score or ranking is calculated.</p><a href="#/city/philadelphia/vegetation">Open the Philadelphia map<ArrowUpRight size={15}/></a></div>
   <div className="method-pilot-layers">{pilot.map(({icon:Icon,lens,name,formula,paragraphs})=><article key={name}><h3><Icon size={20} color={lenses[lens].color}/>{name}</h3><code>{formula}</code>{paragraphs.map(p=><p key={p}>{p}</p>)}</article>)}</div>
   <p className="method-footnote">All research describes 2017–2018. Basemap imagery is contextual and may differ in date. Downloads on the data page preserve the original research exports.</p>
  </section>
 </main>;
}

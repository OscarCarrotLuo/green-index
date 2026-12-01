import {useEffect,useState} from 'react';
import {vegetationBase} from './philadelphia/assets';
import {IndexSection,VegetationSection,ValidationSection,CitiesSection,SolarSection,RoutesSection,ErrorsSection,LabelsSection,BeforeAfterSection,SourcesSection,EfficiencySection,WorkflowSection} from './method/MethodSections';

/** Philadelphia's tract-era district wording, replaced by the export's own description once its districts are no longer built from tracts. */
const TRACT_ERA='The atlas reports planning districts. Each 2018 census tract joins the district holding most of its area, and district values pool class area over observed land; they are not averages of tract percentages. No tree species, height or cooling effect is inferred.';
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
const TOC:[string,string][]=[['index','Index'],['vegetation','Vegetation pipeline'],['validation','Validation'],['cities','Sixteen cities'],['solar','Solar maps'],['solar-routes','Model routes'],['errors','Solar cases'],['labels','Labels and review'],['before-after','Before and after'],['sources','Sources'],['efficiency','Efficiency'],['workflow','Workflow']];
/** The detailed research layer: every homepage step links to its section here (#/method/<section>). */
export default function MethodPage({focus}:{focus:string}){
 const districtMethod=useDistrictMethod();
 const [active,setActive]=useState(focus||'index');
 useEffect(()=>{let live=true;const t=setTimeout(()=>{if(focus)document.fonts.ready.then(()=>{if(live)document.getElementById(`method-${focus==='philadelphia'?'vegetation':focus}`)?.scrollIntoView({behavior:'instant'})})},0);return()=>{live=false;clearTimeout(t)}},[focus]);
 // The contents list follows the section in view.
 useEffect(()=>{const io=new IntersectionObserver(es=>{for(const e of es)if(e.isIntersecting)setActive(e.target.id.replace('method-',''))},{rootMargin:'-30% 0px -60% 0px'});
  document.querySelectorAll('.m-section').forEach(el=>io.observe(el));return()=>io.disconnect()},[]);
 return <main className="page method-page">
  <header className="page-intro"><h1>How the atlas<br/>is measured.</h1></header>
  <div className="m-layout">
   <nav className="m-toc" aria-label="Methodology contents"><ol>{TOC.map(([id,l])=><li key={id}><a href={`#/method/${id}`} className={active===id?'on':''} aria-current={active===id?'true':undefined} onClick={e=>{e.preventDefault();history.replaceState(history.state,'',`#/method/${id}`);document.getElementById(`method-${id}`)?.scrollIntoView({behavior:'smooth'})}}>{l}</a></li>)}</ol></nav>
   <div className="m-body">
    <IndexSection/><VegetationSection districtMethod={districtMethod}/><ValidationSection/><CitiesSection/><SolarSection/><RoutesSection/><ErrorsSection/><LabelsSection/><BeforeAfterSection/><SourcesSection/><EfficiencySection/><WorkflowSection/>
   </div>
  </div>
 </main>;
}

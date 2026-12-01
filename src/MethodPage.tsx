import {useEffect,useState} from 'react';
import {vegetationBase} from './philadelphia/assets';
import {IndexSection,VegetationSection,ValidationSection,CitiesSection,SolarSection,RoutesSection,ErrorsSection,LabelsSection,VlmSection,BeforeAfterSection,SourcesSection,EfficiencySection,WorkflowSection} from './method/MethodSections';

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
/** Three first-level menus, each with its own sections. Only the open menu's sections are on the page; #/method/<section> opens its menu. */
export const METHOD_GROUPS:{id:string;label:string;items:[string,string][]}[]=[
 {id:'green',label:'Green Index',items:[['index','Index'],['vegetation','Vegetation pipeline'],['validation','Validation'],['cities','Sixteen cities'],['sources','Sources']]},
 {id:'solar',label:'Solar study',items:[['solar','Solar maps'],['solar-routes','Model routes'],['errors','Solar cases'],['labels','Labels and review'],['vlm','Vision–language pilot'],['before-after','Before and after'],['solar-sources','Sources']]},
 {id:'workflow',label:'Workflow',items:[['efficiency','Efficiency'],['workflow','Workflow']]},
];
const ALIAS:Record<string,string>={philadelphia:'vegetation'};
const groupOf=(id:string)=>METHOD_GROUPS.find(g=>g.items.some(([x])=>x===id))??METHOD_GROUPS[0];
/** The detailed research layer: every homepage step links to its section here (#/method/<section>). */
export default function MethodPage({focus}:{focus:string}){
 const districtMethod=useDistrictMethod();
 const section=ALIAS[focus]??focus,group=groupOf(section),first=group.items[0][0];
 const [active,setActive]=useState(section||first);
 useEffect(()=>{setActive(section||first)},[section,first]);
 // A section link scrolls to that section once fonts have settled; a menu's first section opens at the top of the page.
 useEffect(()=>{let live=true;const t=setTimeout(()=>{if(section&&section!==first)document.fonts.ready.then(()=>{if(live)document.getElementById(`method-${section}`)?.scrollIntoView({behavior:'instant'})})},0);return()=>{live=false;clearTimeout(t)}},[section,first]);
 // The contents list follows the section in view.
 useEffect(()=>{const io=new IntersectionObserver(es=>{for(const e of es)if(e.isIntersecting)setActive(e.target.id.replace('method-',''))},{rootMargin:'-30% 0px -60% 0px'});
  document.querySelectorAll('.m-section').forEach(el=>io.observe(el));return()=>io.disconnect()},[group.id]);
 const jump=(id:string)=>(e:React.MouseEvent)=>{e.preventDefault();history.replaceState(history.state,'',`#/method/${id}`);setActive(id);document.getElementById(`method-${id}`)?.scrollIntoView({behavior:'smooth'})};
 const open=(g:typeof group)=>(e:React.MouseEvent)=>{if(g!==group)return;e.preventDefault();history.replaceState(history.state,'',`#/method/${g.items[0][0]}`);window.scrollTo({top:0,behavior:'smooth'})};
 return <main className="page method-page">
  <header className="page-intro"><h1>How the atlas<br/>is measured.</h1></header>
  <div className="m-layout">
   <nav className="m-toc" aria-label="Methodology contents"><ol>{METHOD_GROUPS.map(g=><li key={g.id} className={g===group?'open':''}>
    <a href={`#/method/${g.items[0][0]}`} className="m-toc-top" aria-current={g===group?'page':undefined} onClick={open(g)}>{g.label}</a>
    {g===group&&<ol className="m-toc-sub">{g.items.map(([id,l])=><li key={id}><a href={`#/method/${id}`} className={active===id?'on':''} aria-current={active===id?'true':undefined} onClick={jump(id)}>{l}</a></li>)}</ol>}
   </li>)}</ol></nav>
   <div className="m-body" key={group.id}>
    {group.id==='green'&&<><IndexSection/><VegetationSection districtMethod={districtMethod}/><ValidationSection/><CitiesSection/><SourcesSection kind="green"/></>}
    {group.id==='solar'&&<><SolarSection/><RoutesSection/><ErrorsSection/><LabelsSection/><VlmSection/><BeforeAfterSection/><SourcesSection kind="solar"/></>}
    {group.id==='workflow'&&<><EfficiencySection/><WorkflowSection/></>}
   </div>
  </div>
 </main>;
}

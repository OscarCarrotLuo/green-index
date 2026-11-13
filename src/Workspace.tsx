import {lazy,Suspense,useState} from 'react';
import {ArrowLeft,X,Plus,Minus,Maximize2} from 'lucide-react';
import {lenses,type City,type Lens} from './data';
import {useResearch} from './research';
const PhiladelphiaWorkspace=lazy(()=>import('./philadelphia/Workspace'));
const CityMap=lazy(()=>import('./CityMap'));
import {CityLensNav} from './CityLensNav';

export type Back={href:string;label:string};
export default function Workspace(props:{city:City;lens:Lens;back:Back;onData:()=>void}){
 if(props.city.id==='philadelphia')return <Suspense fallback={<main className="workspace"><div className="map-loading">Opening Philadelphia research…</div></main>}><PhiladelphiaWorkspace lens={props.lens} back={props.back} onData={props.onData}/></Suspense>;
 return <ContextWorkspace {...props}/>;
}
function ContextWorkspace({city,lens,back}:{city:City;lens:Lens;back:Back;onData:()=>void}){
 const [threeD,setThreeD]=useState(false),[command,setCommand]=useState({id:0,action:'reset'}),[inspect,setInspect]=useState<{lens:Lens;name:string}|null>(null);
 const info=lenses[lens];
 const {row}=useResearch(city.msaCode);
 const raw=row?(lens==='solar'?row.solar_share:lens==='buildings'?row.energy_ratio:lens==='vegetation'?row.vegetation_share:row.score_status==='conditional_pilot'?row.index_equal:null):null;
 const metric=typeof raw==='number'&&Number.isFinite(raw)?(raw*(lens==='solar'||lens==='vegetation'?100:1)).toFixed(lens==='buildings'?2:1):'—';
 const caption={satellite:'',solar:'Illustrative rooftop samples',buildings:'Mapped building footprints',vegetation:'Mapped green cover & parks'}[lens];
 const control=(action:string)=>setCommand(c=>({id:c.id+1,action}));
 return <main className={`workspace context-workspace lens-${lens}`} style={{'--lens-color':info.color} as React.CSSProperties}>
  <Suspense fallback={<div className="map-loading">Opening {city.name}…</div>}><CityMap city={city} lens={lens} opacity={75} satellite threeD={threeD&&lens==='buildings'} command={command} onInspect={name=>setInspect({lens,name})}/></Suspense><div className="workspace-vignette"/>
  <div className="workspace-heading"><a href={back.href} className="back-link"><ArrowLeft size={16}/>{back.label}</a><h1>{city.name}</h1>{caption&&<p>{caption}</p>}
   {metric!=='—'&&row&&<p>{info.metric}: <strong>{metric} {info.unit}</strong> · {row.year} · {row.scope_type.replaceAll('_',' ')}</p>}
  </div>
  <CityLensNav city={city.id} lens={lens}/>
  <div className="map-control-stack"><button className="map-north" aria-label="Reset map to north" onClick={()=>control('north')}><span>N</span><svg viewBox="0 0 22 30" aria-hidden="true"><path d="m11 2 8 24-8-5-8 5Z" fill="none" stroke="currentColor"/><path d="m11 2 0 19-8 5Z" fill="currentColor"/></svg></button><div className="map-tools glass"><button aria-label="Zoom in" onClick={()=>control('in')}><Plus size={20}/></button><button aria-label="Zoom out" onClick={()=>control('out')}><Minus size={20}/></button><button aria-label="Reset map view" onClick={()=>control('reset')}><Maximize2 size={18}/></button>{lens==='buildings'&&<button aria-label="Toggle 3D view" aria-pressed={threeD} onClick={()=>setThreeD(!threeD)} className={threeD?'tool-active':''}>3D</button>}</div></div>
  {inspect?.lens===lens&&<div className="city-selection glass" role="status">{inspect.name}<button aria-label="Close feature detail" onClick={()=>setInspect(null)}><X size={16}/></button></div>}

 </main>;
}

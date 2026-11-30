import type {ReactNode} from 'react';
import type {City,Lens} from '../data';
import type {Back} from '../Workspace';
import {useCityResearch} from './data';
import CityResearchWorkspace from './Workspace';

/** Opens the research map once research.json is published; until then the city keeps its context map. */
export default function ResearchGate({fallback,...props}:{city:City;lens:Lens;back:Back;onData:()=>void;fallback:ReactNode}){
 const r=useCityResearch(props.city.id);
 if(r.state==='loading')return <main className="workspace"><div className="map-loading">Opening {props.city.name}…</div></main>;
 if(r.state==='missing')return fallback;
 if(r.state==='error')return <>{fallback}<div className="cr-export-error glass" role="alert">Research export could not be read · {r.message}</div></>;
 return <CityResearchWorkspace research={r.research} {...props}/>;
}

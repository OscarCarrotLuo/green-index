import {useCallback,useEffect,useState,lazy,Suspense} from 'react';
import {createRoot} from 'react-dom/client';
import {flushSync} from 'react-dom';
import Home from './Home';
import Workspace from './Workspace';
import {Globe2,Search} from 'lucide-react';
import {cities,lenses,type City,type Lens} from './data';
import {shownLens} from './solarAvailability';
import './styles.css';

/** The brand mark: one leaf whose lower half is a photovoltaic module (slate cells, silver frame lines), drawn as flat geometry. */
const DataPage=lazy(()=>import('./DataPage')),MethodPage=lazy(()=>import('./MethodPage'));
const LEAF='M5 27C5 12 12 5 27 5C27 20 20 27 5 27Z';
function Mark(){return <svg viewBox="0 0 32 32" aria-hidden="true" className="brand-mark"><defs><clipPath id="agi-leaf"><path d={LEAF}/></clipPath></defs>
 <path d={LEAF} fill="#8bebaa"/><g clipPath="url(#agi-leaf)"><path d="M0 32L32 0V32Z" fill="#203040"/><path d="M12 20l12 12M20 12l12 12M8 30L30 8" stroke="#b3bfdc" strokeWidth="1.1" fill="none"/></g>
 <path d={LEAF} fill="none" stroke="#8bebaa" strokeWidth="1.1"/><path d="M5.2 26.8L2.5 29.5" stroke="#8bebaa" strokeWidth="1.9" strokeLinecap="round"/></svg>}
type Section='atlas'|'data';
const pageOf=(hash:string)=>{const p=hash.split('/');return p[1]==='data'?'data':p[1]==='method'?'method':p[1]==='city'||cities.some(c=>c.id===p[1])?'city':'atlas'};
// A city map belongs to the section it was opened from (Atlas or Data). The
// section rides in history.state, so reload, back and forward keep it.
const sectionOf=(state:unknown):Section|undefined=>{const s=(state as {section?:unknown}|null)?.section;return s==='data'||s==='atlas'?s:undefined};
function App(){
 const [route,setRoute]=useState(location.hash),[selected,setSelected]=useState(0),[section,setSection]=useState<Section>(()=>sectionOf(history.state)??'atlas');
 useEffect(()=>{let previous=location.hash,last=sectionOf(history.state)??'atlas';const f=()=>{
  let next=sectionOf(history.state);
  if(!next){const from=pageOf(previous);next=from==='data'?'data':from==='city'?last:'atlas';history.replaceState({...history.state,section:next},'')}
  last=next;
  const changeCity=previous.split('/')[2]!==location.hash.split('/')[2];previous=location.hash;const update=()=>{flushSync(()=>{setRoute(location.hash);setSection(next)});window.scrollTo({top:0,left:0,behavior:'instant'})};if(changeCity&&pageOf(location.hash)!=='city'&&document.startViewTransition&&!matchMedia('(prefers-reduced-motion: reduce)').matches)document.startViewTransition(update);else update()};window.addEventListener('hashchange',f);return()=>window.removeEventListener('hashchange',f)},[]);
 const parts=route.split('/');
 const city=cities.find(c=>parts[1]===c.id);
 const lens=(parts[2] in lenses?parts[2]:'satellite') as Lens;
 // The route stores the city at segment 2; retain direct-link compatibility.
 const activeCity=parts[1]==='city'?cities.find(c=>parts[2]===c.id):city;
 const askedLens=(parts[3] in lenses?parts[3]:lens) as Lens;
 // A lens the area does not offer (Solar where no result is published) opens its vegetation map, and the address follows.
 const activeLens=activeCity?shownLens(activeCity.id,askedLens):askedLens;
 useEffect(()=>{if(activeCity&&activeLens!==askedLens)history.replaceState(history.state,'',`#/city/${activeCity.id}/${activeLens}`)},[activeCity,activeLens,askedLens]);
 // Data and methodology are pages of their own: #/data[/city|find] and #/method[/philadelphia].
 const page=parts[1]==='data'?'data':parts[1]==='method'?'method':activeCity?'city':'atlas';
 // Stable callbacks: flipping a homepage card changes `selected` only, so memoized sections (the ranking) do not re-render with it.
 const openCity=useCallback((c:City)=>{setSelected(cities.indexOf(c));location.hash=`/city/${c.id}`},[]);
 const openCatalog=useCallback(()=>{location.hash='/data'},[]);
 useEffect(()=>{document.title=activeCity?`${activeCity.name} – American Green Index`:page==='data'?'Data – American Green Index':page==='method'?'Methodology – American Green Index':'American Green Index'},[activeCity,page]);
 const current=(p:string)=>p===page||(page==='city'&&p===section)?{className:'current','aria-current':'page' as const}:{};
 return <><header className={`site-header ${page==='city'?'over-map':''}`}><a href="#/" className="brand" aria-label="American Green Index home"><span className="brand-symbol"><Mark/></span><span>American Green Index<span className="brand-atlas">Mapping Urban Vegetation and Rooftop Solar across U.S. Cities</span></span></a><nav aria-label="Main navigation"><a href="#/" {...current('atlas')}><Globe2 size={15}/>Atlas</a><a href="#/data" {...current('data')}>Data</a><a href="#/method" {...current('method')}>Methodology</a></nav><a href="#/data/find" className="catalog-action" aria-label="Find a city"><Search size={16}/><span>Find a city</span></a></header>
 {page==='data'?<Suspense fallback={<main className="page"/>}><DataPage focus={parts[2]??''}/></Suspense>:page==='method'?<Suspense fallback={<main className="page"/>}><MethodPage focus={parts[2]??''}/></Suspense>:activeCity?<Workspace key={activeCity.id} city={activeCity} lens={activeLens} view3d={activeLens==='vegetation'&&parts[4]==='3d'} back={section==='data'?{href:`#/data/${activeCity.id}`,label:'Back to data'}:{href:'#/',label:'Back to atlas'}} onData={()=>{location.hash=`/data/${activeCity.id}`}}/>:<Home selected={selected} setSelected={setSelected} onSelect={openCity} onCatalog={openCatalog}/>}
 </>;
}
// Routes manage their own scroll position (top, or a focused card or section).
history.scrollRestoration='manual';
createRoot(document.getElementById('root')!).render(<App/>);

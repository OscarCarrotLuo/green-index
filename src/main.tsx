import {useCallback,useEffect,useState,lazy,Suspense} from 'react';
import {createRoot} from 'react-dom/client';
import {flushSync} from 'react-dom';
import Home from './Home';
import Workspace from './Workspace';
import {cities,lenses,type City,type Lens} from './data';
import {shownLens} from './solarAvailability';
import {enterAsk,requestFromHash,setDraft,useDraft} from './ask/store';
import './styles.css';

const DataPage=lazy(()=>import('./DataPage')),MethodPage=lazy(()=>import('./MethodPage')),AskPage=lazy(()=>import('./ask/AskPage'));
/** The leaf mark: one leaf built from two mirrored curves, cut by a curved midrib. The upper side is lit (Harmony Green) and the lower side in
 *  shade (Leaf Shade), so the leaf reads as sunlit; the cut is real transparency, so the mark sits on any glass. */
const LEAF='M6 26C5.5 15.5 15.5 7.5 26 6C24.5 16.5 16.5 26.5 6 26Z',MIDRIB='M6 26C10.5 19.5 16.5 13.5 22.5 9.5';
function Mark(){return <svg viewBox="0 0 32 32" aria-hidden="true" className="brand-mark"><defs><clipPath id="agi-leaf"><path d={LEAF}/></clipPath>
 <mask id="agi-midrib" maskUnits="userSpaceOnUse" x="0" y="0" width="32" height="32"><rect width="32" height="32" fill="#fff"/><path d={MIDRIB} stroke="#000" strokeWidth="1.6" fill="none" strokeLinecap="round"/></mask></defs>
 <g clipPath="url(#agi-leaf)" mask="url(#agi-midrib)"><rect width="32" height="32" fill="#3e9e66"/><path d={`${MIDRIB}L26 6L32 0H0V26Z`} fill="#8bebaa"/></g></svg>}
/** The header's Ask Atlas field: focusing it opens #/ask with the page's question field focused and the typed text kept (on #/ask it only
 *  moves focus to that field). Below 760px it is a short text link to the page. */
function AskEntry({here}:{here:boolean}){
 const draft=useDraft();
 return <><label className={`ask-entry ${here?'current':''}`}><input value={draft} onChange={e=>setDraft(e.target.value)} onFocus={enterAsk} placeholder="Ask Atlas" aria-label="Ask Atlas: type a question"/></label>
  <a className="ask-entry-icon" href="#/ask" {...here?{'aria-current':'page' as const}:{}}>Ask Atlas</a></>;
}
type Section='atlas'|'data';
const pageOf=(hash:string)=>{const p=hash.split('?')[0].split('/');return p[1]==='data'?'data':p[1]==='method'?'method':p[1]==='ask'||p[1]==='agent'?'ask':p[1]==='city'||cities.some(c=>c.id===p[1])?'city':'atlas'};
// A city map belongs to the section it was opened from (Atlas or Data). The
// section rides in history.state, so reload, back and forward keep it.
const sectionOf=(state:unknown):Section|undefined=>{const s=(state as {section?:unknown}|null)?.section;return s==='data'||s==='atlas'?s:undefined};
function App(){
 const [route,setRoute]=useState(location.hash),[selected,setSelected]=useState(0),[section,setSection]=useState<Section>(()=>sectionOf(history.state)??'atlas');
 useEffect(()=>{let previous=location.hash,last=sectionOf(history.state)??'atlas';const f=()=>{
  let next=sectionOf(history.state);
  if(!next){const from=pageOf(previous);next=from==='data'?'data':from==='city'?last:'atlas';history.replaceState({...history.state,section:next},'')}
  last=next;
  // The atlas's last step scrolls on into Ask Atlas; that change crossfades too.
  const changeCity=previous.split('/')[2]!==location.hash.split('/')[2],toAsk=pageOf(previous)==='atlas'&&pageOf(location.hash)==='ask';previous=location.hash;const update=()=>{flushSync(()=>{setRoute(location.hash);setSection(next)});window.scrollTo({top:0,left:0,behavior:'instant'})};if((toAsk||changeCity&&pageOf(location.hash)!=='city')&&document.startViewTransition&&!matchMedia('(prefers-reduced-motion: reduce)').matches)document.startViewTransition(update);else update()};window.addEventListener('hashchange',f);return()=>window.removeEventListener('hashchange',f)},[]);
 // A map request rides after "?" (#/city/philadelphia/vegetation?metric=tree&districts=…); the route itself is the part before it.
 const parts=route.split('?')[0].split('/');
 useEffect(()=>{requestFromHash(route)},[route]);
 const city=cities.find(c=>parts[1]===c.id);
 const lens=(parts[2] in lenses?parts[2]:'satellite') as Lens;
 // The route stores the city at segment 2; retain direct-link compatibility.
 const activeCity=parts[1]==='city'?cities.find(c=>parts[2]===c.id):city;
 const askedLens=(parts[3] in lenses?parts[3]:lens) as Lens;
 // A lens the area does not offer (Solar where no result is published) opens its vegetation map, and the address follows.
 const activeLens=activeCity?shownLens(activeCity.id,askedLens):askedLens;
 useEffect(()=>{if(activeCity&&activeLens!==askedLens)history.replaceState(history.state,'',`#/city/${activeCity.id}/${activeLens}`)},[activeCity,activeLens,askedLens]);
 // Data, methodology and Ask Atlas are pages of their own: #/data[/city|find], #/method[/section] and #/ask (#/agent also opens it).
 const page=parts[1]==='data'?'data':parts[1]==='method'?'method':parts[1]==='ask'||parts[1]==='agent'?'ask':activeCity?'city':'atlas';
 // Stable callbacks: flipping a homepage card changes `selected` only, so memoized sections (the ranking) do not re-render with it.
 const openCity=useCallback((c:City)=>{setSelected(cities.indexOf(c));location.hash=`/city/${c.id}`},[]);
 const openCatalog=useCallback(()=>{location.hash='/data'},[]);
 useEffect(()=>{document.title=activeCity?`${activeCity.name} – American Green Index`:page==='data'?'Data – American Green Index':page==='method'?'Methodology – American Green Index':page==='ask'?'Ask Atlas – American Green Index':'American Green Index'},[activeCity,page]);
 const current=(p:string)=>p===page||(page==='city'&&p===section)?{className:'current','aria-current':'page' as const}:{};
 return <><header className={`site-header ${page==='city'?'over-map':''}`}><a href="#/" className="brand" aria-label="American Green Index home"><span className="brand-symbol"><Mark/></span><span>American Green Index<span className="brand-atlas">Mapping Urban Vegetation and Rooftop Solar across U.S. Cities</span></span></a><nav aria-label="Main navigation"><a href="#/" {...current('atlas')}>Atlas</a><a href="#/data" {...current('data')}>Data</a><a href="#/method" {...current('method')}>Methodology</a></nav><div className="catalog-action ask-slot"><AskEntry here={page==='ask'}/></div></header>
 {page==='data'?<Suspense fallback={<main className="page"/>}><DataPage focus={parts[2]??''}/></Suspense>:page==='method'?<Suspense fallback={<main className="page"/>}><MethodPage focus={parts[2]??''}/></Suspense>:page==='ask'?<Suspense fallback={<main className="page"/>}><AskPage/></Suspense>:activeCity?<Workspace key={activeCity.id} city={activeCity} lens={activeLens} view3d={activeLens==='vegetation'&&parts[4]==='3d'} back={section==='data'?{href:`#/data/${activeCity.id}`,label:'Back to data'}:{href:'#/',label:'Back to atlas'}} onData={()=>{location.hash=`/data/${activeCity.id}`}}/>:<Home selected={selected} setSelected={setSelected} onSelect={openCity} onCatalog={openCatalog}/>}
 {page!=='city'&&page!=='ask'&&<a className="ask-fab" href="#/ask">Ask Atlas</a>}
 </>;
}
// Routes manage their own scroll position (top, or a focused card or section).
history.scrollRestoration='manual';
createRoot(document.getElementById('root')!).render(<App/>);

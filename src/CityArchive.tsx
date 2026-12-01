import {Component,Suspense,lazy,memo,useCallback,useEffect,useMemo,useRef,useState,type ReactNode,type Dispatch,type SetStateAction,type CSSProperties} from 'react';
import {FolderOpen} from 'lucide-react';
import {cities,type City} from './data';
import {rack,rackSlot,cityAtSlot,censusRegion} from './regions';
import {ArchiveFallback} from './ArchiveFallback';
import {solarState} from './solarAvailability';
import {useAutoAdvance} from './useAutoAdvance';
import {useScoreFeed} from './useScoreFeed';
import type {CardFacts} from './archiveFace';
import {undot} from './text';
const count=cities.length;
const ArchiveScene=lazy(()=>import('./ArchiveScene'));
class SceneBoundary extends Component<{children:ReactNode;onFailure:()=>void},{failed:boolean}>{
  state={failed:false};
  static getDerivedStateFromError(){return {failed:true}}
  componentDidCatch(){this.props.onFailure()}
  render(){return this.state.failed?null:this.props.children}
}
export default memo(function CityArchive({selected,setSelected,onSelect,onCatalog}:{selected:number;setSelected:Dispatch<SetStateAction<number>>;onSelect:(city:City)=>void;onCatalog:()=>void}){
  const deck=useRef<HTMLDivElement>(null),section=useRef<HTMLElement>(null);
  const drag=useRef({x:0,until:0,pointer:-1,step:174,moved:false});
  const [dragPosition,setDragPosition]=useState(0),[dragging,setDragging]=useState(false);
  const [desktop,setDesktop]=useState(false),[sceneReady,setSceneReady]=useState(false);
  // The cards show the published score feed: vegetation index and rank (once released), green and tree cover, and the solar state.
  const feed=useScoreFeed(),scores=feed.state==='ready'?feed.scores:null;
  const factsOf=useMemo(()=>(c:City):CardFacts|null=>{if(!scores)return null;const r=scores.rows.find(x=>x.city===c.id),s=scores.solar.find(x=>x.city===c.id);if(!r)return null;
    return {score:scores.ready?r.score:null,rank:scores.ready?r.rank:null,of:count,green:r.measures.green_cover_pct,tree:r.measures.tree_cover_pct,solar:solarState(c.id),solarPct:s?s.roofUtilizationPct:null}},[scores]);
  // The rack's WebGL scene and artwork wait until the deck is actually in the viewport (no look-ahead margin), so a cold load at the hero creates no
  // archive canvas or textures; the matching DOM fallback rack shows meanwhile.
  const [near,setNear]=useState(false);
  useEffect(()=>{const el=deck.current;if(!el||near)return;if(typeof IntersectionObserver==='undefined'){setNear(true);return}
    // Started just after the homepage step transition (0.9 s), so the one-time scene setup never lands inside the animation; the DOM rack shows meanwhile.
    let timer:ReturnType<typeof setTimeout>|undefined;
    const io=new IntersectionObserver(e=>{if(e.some(x=>x.isIntersecting)){io.disconnect();timer=setTimeout(()=>setNear(true),950)}},{rootMargin:'0px',threshold:0.01});io.observe(el);return()=>{io.disconnect();clearTimeout(timer)}},[near]);
  const sceneDidLoad=useCallback(()=>setSceneReady(true),[]);
  const sceneFailed=useCallback(()=>setSceneReady(false),[]);
  useEffect(()=>{
    const query=matchMedia('(min-width:761px), (min-width:560px) and (hover:hover) and (pointer:fine)');
    const update=()=>{setDesktop(query.matches);if(!query.matches)setSceneReady(false)};
    update();query.addEventListener('change',update);return()=>query.removeEventListener('change',update);
  },[]);
  const stride=()=>174*(Number(getComputedStyle(deck.current!.querySelector('.archive-files')!).getPropertyValue('--archive-scale'))||1);
  // `selected` indexes `cities`; the rack and ruler are ordered by region.
  const city=cities[selected],slot=rackSlot(selected);
  const move=(step:number)=>setSelected(value=>cityAtSlot(rackSlot(value)+step));
  // Left alone, the rack turns to the next file every few seconds; any pointer, key or wheel use in the section pauses it.
  useAutoAdvance(section,()=>move(1),{ms:4500,idleMs:8000,enabled:!dragging});
  useEffect(()=>{
    const element=deck.current;
    if(!element)return;
    let distance=0,timer:ReturnType<typeof setTimeout>|undefined;
    const finish=()=>{
      const steps=Math.round(distance/stride());
      setSelected(value=>cityAtSlot(rackSlot(value)+steps));
      distance=0;setDragPosition(0);setDragging(false);
    };
    const wheel=(event:WheelEvent)=>{
      if(Math.abs(event.deltaX)<=Math.abs(event.deltaY)||!event.deltaX)return;
      event.preventDefault();
      if(element.contains(document.activeElement))element.focus({preventScroll:true});
      distance+=event.deltaX;
      setDragging(true);setDragPosition(-distance/stride());
      drag.current.until=Date.now()+400;
      clearTimeout(timer);timer=setTimeout(finish,140);
    };
    element.addEventListener('wheel',wheel,{passive:false});
    return()=>{element.removeEventListener('wheel',wheel);clearTimeout(timer)};
  },[setSelected]);
  const choose=(index:number)=>{
        if(Date.now()<drag.current.until||drag.current.moved)return;
        const offset=((index-slot+count*1.5)%count)-count/2;
        if(offset===0)onSelect(rack[index]);else move(offset);
      };
  const facts=factsOf(city),pct=(v:number|null|undefined)=>v==null?'—':`${v.toFixed(1)}%`;
  const solar=facts?.solar==='measured'?(facts.solarPct!=null?`${facts.solarPct.toFixed(facts.solarPct<1?2:1)}%`:'Measured'):facts?.solar==='preliminary'?'Preliminary':'—';
  return <section ref={section} className="archives" id="city-archives" aria-label="City archives">
    <div className="archive-heading"><div><h2>A city. A living system.</h2></div><button className="archive-catalog glass" onClick={onCatalog}><FolderOpen size={16}/>All cities<span>{count}</span></button></div>
    <div ref={deck} className={`archive-deck ${sceneReady?'scene-ready':''} ${dragging?'dragging':''}`} tabIndex={0} aria-label={`City carousel. ${city.name} selected. Use left and right arrow keys to switch cities, and Enter to open.`} onKeyDown={e=>{if(e.key==='ArrowRight'||e.key==='ArrowLeft'){e.preventDefault();e.currentTarget.focus();move(e.key==='ArrowRight'?1:-1)}else if(e.key==='Enter'&&e.target===e.currentTarget){e.preventDefault();onSelect(city)}}} onPointerDown={e=>{if(e.button!==0)return;drag.current={x:e.clientX,until:0,pointer:e.pointerId,step:stride(),moved:false}}} onPointerMove={e=>{
        if(drag.current.pointer!==e.pointerId)return;
        const delta=e.clientX-drag.current.x;
        if(!drag.current.moved&&Math.abs(delta)<6)return;
        drag.current.moved=true;
        e.currentTarget.setPointerCapture(e.pointerId);
        setDragging(true);setDragPosition(delta/drag.current.step);
      }} onPointerUp={e=>{
        if(drag.current.pointer!==e.pointerId)return;
        if(drag.current.moved){
          drag.current.until=Date.now()+400;
          e.currentTarget.focus({preventScroll:true});
          move(-Math.round((e.clientX-drag.current.x)/drag.current.step));
        }
        drag.current.pointer=-1;setDragPosition(0);setDragging(false);
        if(e.currentTarget.hasPointerCapture(e.pointerId))e.currentTarget.releasePointerCapture(e.pointerId);
      }} onPointerCancel={()=>{drag.current.pointer=-1;setDragPosition(0);setDragging(false)}} onLostPointerCapture={()=>{if(drag.current.pointer!==-1){drag.current.pointer=-1;setDragPosition(0);setDragging(false)}}} onClickCapture={e=>{if(Date.now()<drag.current.until){e.preventDefault();e.stopPropagation()}}}>
      <div className="archive-floor" aria-hidden="true"/>
      {desktop&&near&&<SceneBoundary onFailure={sceneFailed}><Suspense fallback={null}><div className="archive-scene" aria-hidden="true"><ArchiveScene selected={slot} dragPosition={dragPosition} dragging={dragging} factsOf={factsOf} onReady={sceneDidLoad} onChoose={choose}/></div></Suspense></SceneBoundary>}
      <span className="archive-announcement" role="status">{city.name}, {censusRegion(city)}, {slot+1} of {count}, selected</span>
      <div className="archive-files" aria-hidden={sceneReady||undefined}>
        {!sceneReady&&<ArchiveFallback selected={slot} dragPosition={dragPosition} dragging={dragging} factsOf={factsOf} art={near} onChoose={choose}/>}
      </div>
    </div>
    <div className="archive-footer"><ArchiveRuler selected={selected} onPick={setSelected}/></div>
    {/* The selected city's own numbers, from the published score feed; the whole bar opens its map. */}
    <button className="archive-dossier" onClick={()=>onSelect(city)} aria-label={`Explore ${city.name} map`}>
      <span className="dossier-city" key={city.id}><span className="dossier-code">{city.short}</span><span><b>{city.name}</b><small>{undot(city.region)}</small></span></span>
      <span className="dossier-stats" key={`${city.id}-stats`}>
        <span><small>Vegetation index</small><b>{facts?.score!=null?facts.score.toFixed(1):'—'}{facts?.rank!=null&&<em> rank {facts.rank} of {facts.of}</em>}</b></span>
        <span><small>Green cover</small><b>{pct(facts?.green)}</b></span>
        <span><small>Tree canopy</small><b>{pct(facts?.tree)}</b></span>
        <span><small>Rooftop solar</small><b>{solar}</b></span>
      </span>
    </button>
  </section>;
});
// One evenly spaced tick per city, in archive order. Drag along the ruler,
// click a tick or use the arrow keys; the selected city rides above in a pill.
function ArchiveRuler({selected,onPick}:{selected:number;onPick:(index:number)=>void}){
  const ruler=useRef<HTMLDivElement>(null),[scrubbing,setScrubbing]=useState(false);
  const city=cities[selected],slot=rackSlot(selected);
  const x=`calc(${slot} * var(--tick) + var(--tick) / 2)`;
  const pick=(clientX:number)=>{
    let nearest=selected,distance=Infinity;
    ruler.current!.querySelectorAll<HTMLElement>('[data-city]').forEach(tick=>{const r=tick.getBoundingClientRect(),d=Math.abs(r.left+r.width/2-clientX);if(d<distance){distance=d;nearest=Number(tick.dataset.city)}});
    onPick(nearest);
  };
  const release=(e:React.PointerEvent<HTMLDivElement>)=>{setScrubbing(false);if(e.currentTarget.hasPointerCapture(e.pointerId))e.currentTarget.releasePointerCapture(e.pointerId)};
  return <div ref={ruler} className={`archive-ruler ${scrubbing?'scrubbing':''}`} role="slider" tabIndex={0} aria-label="City archive" aria-valuemin={1} aria-valuemax={count} aria-valuenow={slot+1} aria-valuetext={city.name}
    onPointerDown={e=>{if(e.button!==0)return;e.currentTarget.setPointerCapture(e.pointerId);setScrubbing(true);pick(e.clientX)}}
    onPointerMove={e=>{if(scrubbing)pick(e.clientX)}} onPointerUp={release} onPointerCancel={release}
    onKeyDown={e=>{
      const target=e.key==='ArrowRight'||e.key==='ArrowUp'?slot+1:e.key==='ArrowLeft'||e.key==='ArrowDown'?slot-1:e.key==='Home'?0:e.key==='End'?count-1:null;
      if(target===null)return;e.preventDefault();onPick(cityAtSlot(Math.max(0,Math.min(count-1,target))));
    }}>
    <span className="ruler-pill" style={{'--x':x} as CSSProperties} aria-hidden="true">{city.name}</span>
    {rack.map(c=>{const i=cities.indexOf(c);return <span key={c.id} data-city={i} className={`ruler-tick ${i===selected?'active':''}`} aria-hidden="true"><span className="ruler-name">{c.name}</span></span>})}
  </div>;
}

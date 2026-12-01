import {lazy,memo,Suspense,useDeferredValue,useEffect,useRef,useState,type Dispatch,type SetStateAction} from 'react';
import {ArrowDown,ArrowUpRight,MapPin} from 'lucide-react';
import NationalMap from './NationalMap';
import CityArchive from './CityArchive';
import CityRanking,{VegetationTable} from './CityRanking';
import {cities,type City} from './data';
import {useScoreFeed,countWord} from './useScoreFeed';
import {SOLAR_STATES} from './solarAvailability';
import {Deck} from './Deck';
import {useAutoAdvance} from './useAutoAdvance';
import {STORY_STEPS} from './story/storyModel';
import {undot} from './text';
import type {StoryStepName} from './story';
const HeroMap=memo(NationalMap);
const TourDemo=lazy(()=>import('./TourDemo'));
const StoryStep=lazy(()=>import('./story'));
const LABELS=STORY_STEPS.map(s=>s.label),TEXT_KEYS=STORY_STEPS.map(s=>s.text);
/** A research-story step from the lazily loaded story chunk; until it arrives, an empty step holds its place. */
const Story=({name}:{name:StoryStepName})=><Suspense fallback={<section className="story" aria-busy="true"/>}><StoryStep name={name}/></Suspense>;
const PRELIM_SOLAR=Object.values(SOLAR_STATES).filter(s=>s==='preliminary').length;
/** Scrolling on from the closing step opens Ask Atlas. */
const toAsk=()=>{location.hash='/ask'};

export default function Home({selected,setSelected,onSelect,onCatalog}:{selected:number;setSelected:Dispatch<SetStateAction<number>>;onSelect:(city:City)=>void;onCatalog:()=>void}){
 const [hovered,setHovered]=useState<number|null>(null);
 // Left alone, the hero lights the study areas one after another and its city card follows. It cycles its own index, so the card rack below
 // never animates while the map is on screen; a choice in the rack still moves the hero to that city.
 const [heroIndex,setHeroIndex]=useState(selected);
 useEffect(()=>{setHeroIndex(selected)},[selected]);
 const hero=useRef<HTMLElement>(null);
 useAutoAdvance(hero,()=>setHeroIndex(i=>(i+1)%cities.length),{ms:2600,idleMs:6000,enabled:hovered===null});
 // The map follows at low priority, so the card change never waits for the map to re-render.
 const shown=useDeferredValue(hovered??heroIndex);
 const city=cities[shown];
 const feed=useScoreFeed(),counts=feed.state==='ready'?{veg:feed.scores.measured,solar:feed.scores.solar.length}:null;
 // The homepage is a step deck (see Deck): each section is one full-screen step.
 const goRef=useRef<(i:number)=>void>(()=>{});
 // Seventeen steps (STORY_STEPS): the atlas, the card rack and the ranking, then the research story. The ranking chart and the ranking table
 // share their text, so that text stays put while the chart turns into the table.
 return <Deck labels={LABELS} textKeys={TEXT_KEYS} api={g=>{goRef.current=g}} onEnd={toAsk}>
  <section ref={hero} className="hero" aria-label="United States metropolitan atlas">
   <div className="hero-copy"><h1>The green <br/>transition,<br/><em>mapped.</em></h1><p className="two-tone">Sixteen U.S. study areas <strong>on one map.</strong>{counts&&<> Vegetation in {countWord(counts.veg)}; <strong>rooftop solar in {countWord(counts.solar)}{PRELIM_SOLAR>0&&<>, preliminary in {countWord(PRELIM_SOLAR)} more</>}.</strong></>}</p>
    <a className="explore-action" href="#/1" onClick={e=>{e.preventDefault();goRef.current(1)}}>Explore the atlas <span><ArrowDown size={18}/></span></a></div>
   <div className="national-map"><HeroMap selected={shown} onSelect={onSelect} onPreview={setHovered}/></div>
   <div className="map-selection glass"><span className="locator-icon"><MapPin size={19}/></span><div key={city.id} className="locator-copy"><strong>{city.name}</strong><span>{undot(city.region)}</span></div><button onClick={()=>onSelect(city)} aria-label={`Open ${city.name} map`}><ArrowUpRight size={20}/></button></div>
  </section>
  <CityArchive selected={selected} setSelected={setSelected} onSelect={onSelect} onCatalog={onCatalog}/>
  <CityRanking onSelect={onSelect}/>
  <VegetationTable onSelect={onSelect}/>
  <Story name="image-to-district"/>
  <Story name="cities"/>
  <Story name="validation"/>
  <TourSection/>
  <Story name="solar"/>
  <Story name="places"/>
  <Story name="errors"/>
  <Story name="labels"/>
  <Story name="vlm"/>
  <Story name="before-after"/>
  <Story name="efficiency"/>
  <Story name="agents"/>
  <Story name="closing"/>
 </Deck>;
}

/** A looping 3D tour of Philadelphia's Center City and University City: the map loads only when this section is reached, and the camera moves
 *  only while it is on screen. The button opens Philadelphia's vegetation map straight in its 3D view. */
function TourSection(){
 const ref=useRef<HTMLElement>(null),[seen,setSeen]=useState(false),[visible,setVisible]=useState(false);
 useEffect(()=>{const el=ref.current;if(!el||typeof IntersectionObserver==='undefined'){setSeen(true);setVisible(true);return}
  const io=new IntersectionObserver(([e])=>{setVisible(e.isIntersecting);if(e.isIntersecting)setSeen(true)},{threshold:.15});io.observe(el);return()=>io.disconnect()},[]);
 return <section ref={ref} className="tour-3d" aria-label="Vegetation in 3D">
  <div className="tour-head"><h2>Vegetation in 3D</h2><a className="tour-open" href="#/city/philadelphia/vegetation/3d">Open Philadelphia</a></div>
  <div className="tour-stage glass">
   {seen?<Suspense fallback={<div className="map-loading">Loading 3D tour…</div>}><TourDemo active={visible}/></Suspense>:<div className="map-loading">3D tour</div>}
  </div>
 </section>;
}

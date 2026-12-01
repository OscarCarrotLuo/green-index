import {useLayoutEffect,useRef} from 'react';
import {rack} from './regions';
import {satelliteThumbnail} from './data';
import {drawFile,type CardFacts} from './archiveFace';
import type {City} from './data';
import {CARD_W,CARD_H,advanceRack,makeFaceProjector,makeRackSampler,rackZoom} from './archiveMotion';

type Props={selected:number;dragPosition:number;dragging:boolean;factsOf:(city:City)=>CardFacts|null;art:boolean;onChoose:(index:number)=>void};
/** The reference rack without a GPU canvas. Its projected faces remain real,
 * keyboard-accessible buttons; pointer and wheel gestures belong to the deck. */
export function ArchiveFallback({onChoose,factsOf,art,...props}:Props){
 const root=useRef<HTMLDivElement>(null),live=useRef(props),wake=useRef<()=>void>(()=>{}),facts=useRef(factsOf),repaint=useRef<()=>void>(()=>{}),loadArt=useRef<()=>void>(()=>{});
 useLayoutEffect(()=>{live.current=props;wake.current()},[props.selected,props.dragPosition,props.dragging]);
 // New score-feed values repaint every face once.
 useLayoutEffect(()=>{facts.current=factsOf;repaint.current()},[factsOf]);
 useLayoutEffect(()=>{
  const box=root.current!;
  const buttons=Array.from(box.querySelectorAll('button')), canvases=buttons.map(b=>b.querySelector('canvas')!);
  const sample=makeRackSampler(rack.length),project=makeFaceProjector(),motion=matchMedia('(prefers-reduced-motion: reduce)');
  const images:(HTMLImageElement|undefined)[]=[],painted:(boolean|undefined)[]=[];
  let progress=live.current.selected,frame=0,last=0,alive=true;
  function draw(time:number){
   frame=0;if(!alive)return;
   const {selected,dragPosition,dragging}=live.current,target=selected-dragPosition,w=box.clientWidth,h=box.clientHeight;
   if(!w||!h)return;
   progress=advanceRack(progress,target,rack.length,last?Math.max(0,(time-last)/1000):1/60,dragging||motion.matches);
   // Phones retain a legible centre face; only the distant wings get cropped.
   const zoom=rackZoom(w<560?Math.max(w,740):w,h);
   buttons.forEach((b,i)=>{
    const p=sample(i,progress,w);b.hidden=!p.visible;if(!p.visible)return;
    b.style.transform=project(p,w,h,zoom);b.style.zIndex=String(p.order);b.style.opacity=String(p.opacity);
    if(painted[i]!==p.active){
     const city=rack[i];
     drawFile(city,p.active,facts.current(city),images[i],canvases[i]);painted[i]=p.active;
    }
   });
   if(progress!==target){last=time;schedule()}else last=0;
  }
  function schedule(){if(alive&&!frame)frame=requestAnimationFrame(draw)}
  // Faces are painted in idle time even while the rack is hidden (an inactive homepage step), a few per idle slice, so showing the step only
  // moves them instead of painting sixteen canvases inside its transition.
  const ric=(fn:(d?:IdleDeadline)=>void)=>typeof requestIdleCallback==='function'?requestIdleCallback(fn,{timeout:2000}):window.setTimeout(()=>fn(),50);
  const cancelRic=(id:number)=>{if(typeof cancelIdleCallback==='function')cancelIdleCallback(id);else clearTimeout(id)};
  let idleId=0;
  const prepaint=(deadline?:IdleDeadline)=>{idleId=0;if(!alive)return;const sel=live.current.selected;
   for(let i=0;i<rack.length;i++){if(painted[i]!==undefined)continue;const active=i===sel;drawFile(rack[i],active,facts.current(rack[i]),images[i],canvases[i]);painted[i]=active;if(!deadline||deadline.timeRemaining()<4)break}
   if(painted.filter(x=>x!==undefined).length<rack.length)idleId=ric(prepaint)};
  wake.current=schedule;repaint.current=()=>{painted.length=0;schedule();if(!idleId)idleId=ric(prepaint)};
  idleId=ric(prepaint);
  const resize=new ResizeObserver(schedule);resize.observe(box);motion.addEventListener('change',schedule);
  draw(performance.now());
  // Satellite artwork downloads only once the rack nears the viewport (`art`); the WebGL scene reuses the same image URLs.
  let artFrame=0,artStarted=false;
  loadArt.current=()=>{if(artStarted)return;artStarted=true;artFrame=requestAnimationFrame(()=>{
   rack.forEach((city,i)=>{const image=new Image();image.crossOrigin='anonymous';
    image.onload=()=>{if(alive){images[i]=image;painted[i]=undefined;schedule()}};image.src=satelliteThumbnail(city)});
  })};
  document.fonts.ready.then(()=>{if(alive){painted.length=0;schedule()}});
  return()=>{alive=false;cancelRic(idleId);wake.current=()=>{};repaint.current=()=>{};loadArt.current=()=>{};cancelAnimationFrame(artFrame);cancelAnimationFrame(frame);resize.disconnect();motion.removeEventListener('change',schedule);
   canvases.forEach(c=>{c.width=c.height=0})};
 },[]);
 useLayoutEffect(()=>{if(art)loadArt.current()},[art]);
 return <div ref={root} className="projected-rack">{rack.map((c,i)=>
  <button key={c.id} className="projected-file" style={{width:CARD_W*100,height:CARD_H*100}}
   tabIndex={props.selected===i?0:-1} aria-hidden={props.selected!==i||undefined}
   aria-label={`Open ${c.name} city archive`} onClick={()=>onChoose(i)}><canvas aria-hidden="true"/></button>)}</div>;
}

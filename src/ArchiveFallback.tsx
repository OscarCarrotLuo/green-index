import {useLayoutEffect,useRef} from 'react';
import {rack} from './regions';
import {satelliteThumbnail} from './data';
import {drawFile} from './archiveFace';
import {CARD_W,CARD_H,advanceRack,makeFaceProjector,makeRackSampler,rackZoom} from './archiveMotion';

type Props={selected:number;dragPosition:number;dragging:boolean;onChoose:(index:number)=>void};
/** The reference rack without a GPU canvas. Its projected faces remain real,
 * keyboard-accessible buttons; pointer and wheel gestures belong to the deck. */
export function ArchiveFallback({onChoose,...props}:Props){
 const root=useRef<HTMLDivElement>(null),live=useRef(props),wake=useRef<()=>void>(()=>{});
 useLayoutEffect(()=>{live.current=props;wake.current()},[props.selected,props.dragPosition,props.dragging]);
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
     drawFile(city,p.active,(city.population/1e6).toFixed(2),images[i],'Metropolitan population','million residents',undefined,canvases[i]);painted[i]=p.active;
    }
   });
   if(progress!==target){last=time;schedule()}else last=0;
  }
  function schedule(){if(alive&&!frame)frame=requestAnimationFrame(draw)}
  wake.current=schedule;
  const resize=new ResizeObserver(schedule);resize.observe(box);motion.addEventListener('change',schedule);
  draw(performance.now());
  // A capable desktop hands off on the first WebGL mount; download fallback
  // artwork on the next frame and let the browser reuse the same image URLs.
  const artFrame=requestAnimationFrame(()=>{
   rack.forEach((city,i)=>{const image=new Image();image.crossOrigin='anonymous';
    image.onload=()=>{if(alive){images[i]=image;painted[i]=undefined;schedule()}};image.src=satelliteThumbnail(city)});
   document.fonts.ready.then(()=>{if(alive){painted.length=0;schedule()}});
  });
  return()=>{alive=false;wake.current=()=>{};cancelAnimationFrame(artFrame);cancelAnimationFrame(frame);resize.disconnect();motion.removeEventListener('change',schedule);
   canvases.forEach(c=>{c.width=c.height=0})};
 },[]);
 return <div ref={root} className="projected-rack">{rack.map((c,i)=>
  <button key={c.id} className="projected-file" style={{width:CARD_W*100,height:CARD_H*100}}
   tabIndex={props.selected===i?0:-1} aria-hidden={props.selected!==i||undefined}
   aria-label={`Open ${c.name} city archive`} onClick={()=>onChoose(i)}><canvas aria-hidden="true"/></button>)}</div>;
}

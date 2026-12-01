import {useEffect,useRef,useState,type RefObject} from 'react';

/** Calls `step` every `ms` while the element is at least half on screen, the page is visible, reduced motion is off and the user has left
 *  the element alone for `idleMs` (pointer movement, clicks, keys, wheel or focus inside it count as use). Returns whether it is showing. */
export function useAutoAdvance(ref:RefObject<Element|null>,step:()=>void,{ms=4000,idleMs=8000,enabled=true}:{ms?:number;idleMs?:number;enabled?:boolean}={}){
 const stepRef=useRef(step);stepRef.current=step;
 const last=useRef(0),[visible,setVisible]=useState(false);
 useEffect(()=>{const el=ref.current;if(!el)return;
  const poke=()=>{last.current=performance.now()};
  const events=['pointermove','pointerdown','keydown','wheel','focusin'] as const;
  events.forEach(e=>el.addEventListener(e,poke,{passive:true}));
  const io=typeof IntersectionObserver==='undefined'?null:new IntersectionObserver(([e])=>setVisible(e.intersectionRatio>=.5),{threshold:[0,.5,1]});io?.observe(el);
  return()=>{events.forEach(e=>el.removeEventListener(e,poke));io?.disconnect()}},[ref]);
 useEffect(()=>{if(!visible||!enabled)return;const motion=matchMedia('(prefers-reduced-motion: reduce)');if(motion.matches)return;
  const id=setInterval(()=>{if(document.hidden||performance.now()-last.current<idleMs)return;stepRef.current()},ms);
  return()=>clearInterval(id)},[visible,enabled,ms,idleMs]);
 return visible;
}

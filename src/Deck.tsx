import {Children,createContext,useCallback,useContext,useEffect,useMemo,useRef,useState,type ReactNode} from 'react';

// Full-screen step deck for the homepage (the switching used by the course's “How Philadelphia Grows” story): the page itself never scrolls;
// one wheel gesture, Page/Arrow Down, Space or a swipe moves exactly one step, with a 900 ms lock so a long trackpad fling is still one step.
// As on that page, figure and text switch separately: the figure (map, cards, chart, table, tour) crossfades in place, the text rises in only
// when it changes, and text that is the same in both steps (`textKeys`) does not move at all. The step rides in the address as #/N, and dots on the right
// jump to any step. A step taller than the screen (phones, short windows) scrolls inside itself first, and only moves on at its edge.
// Only the current step is displayed, so the steps' own visibility checks (lazy WebGL, auto-play) see exactly one step on screen.
// A step with several views (cities, windows, imagery and overlay) can register them with useDeckViews: the same gesture then walks its views
// first and leaves the step only after its last (or, going back, its first) view. A gesture past the last step calls onEnd (the homepage
// continues into Ask Atlas).
const LOCK_MS=900,LEAVE_MS=520,GESTURE_GAP_MS=200;
/** Events inside an overlay panel (Ask Atlas) belong to it, not to the deck. */
const inPanel=(e:Event)=>!!(e.target as Element|null)?.closest?.('[data-deck-ignore]');
const fromHash=(n:number)=>{const m=/^#\/(\d+)$/.exec(location.hash);return m?Math.min(n-1,Number(m[1])):0};

/** A step's own views: `step` moves one view in a direction and returns false at the end; `enter` sets the view a step opens on. */
type Views={step:(d:1|-1)=>boolean;enter:(d:1|-1)=>void};
const DeckViews=createContext<{set:(slide:number,v:Views|null)=>void}|null>(null);
const SlideIndex=createContext(-1);
/** Lets wheel, swipe and arrow keys walk a step's views (index 0 … count-1) before the deck moves on. Entering from below opens on the last view. */
export function useDeckViews(count:number,index:number,set:(i:number)=>void,next?:(i:number,d:1|-1)=>number){
 const deck=useContext(DeckViews),slide=useContext(SlideIndex),cur=useRef({count,index,set,next});cur.current={count,index,set,next};
 useEffect(()=>{if(!deck||slide<0)return;
  const v:Views={step:d=>{const {count,index,set,next}=cur.current,j=next?next(index,d):index+d;if(j<0||j>=count||j===index)return false;set(j);return true},
   enter:d=>{const {count,set}=cur.current;set(d>0?0:count-1)}};
  deck.set(slide,v);return()=>deck.set(slide,null)},[deck,slide]);
}

export function Deck({labels,textKeys,children,api,onEnd}:{labels:string[];textKeys?:string[];children:ReactNode;api?:(go:(i:number)=>void)=>void;onEnd?:()=>void}){
 const slides=Children.toArray(children),n=slides.length;
 const [step,setStep]=useState(()=>fromHash(n)),[leaving,setLeaving]=useState<number|null>(null),[dir,setDir]=useState(1);
 // The step whose text arrived unchanged keeps it still until the next switch (so it does not replay its entrance when the switch ends).
 const [still,setStill]=useState<number|null>(null),keys=useRef(textKeys);keys.current=textKeys;
 const end=useRef(onEnd);end.current=onEnd;
 const views=useRef(new Map<number,Views>()),viewCtx=useMemo(()=>({set:(i:number,v:Views|null)=>{if(v)views.current.set(i,v);else views.current.delete(i)}}),[]);
 const stepRef=useRef(step),lock=useRef(0),lastWheel=useRef(0),held=useRef(false),root=useRef<HTMLElement>(null),slideEls=useRef<(HTMLDivElement|null)[]>([]),leaveTimer=useRef<ReturnType<typeof setTimeout>>(undefined);
 const go=useCallback((to:number)=>{
  const next=Math.max(0,Math.min(n-1,to)),prev=stepRef.current;if(next===prev)return;
  stepRef.current=next;setDir(next>prev?1:-1);setLeaving(prev);setStep(next);setStill(keys.current&&keys.current[prev]===keys.current[next]?next:null);
  clearTimeout(leaveTimer.current);leaveTimer.current=setTimeout(()=>setLeaving(null),LEAVE_MS);
  const el=slideEls.current[next];if(el)el.scrollTop=next>prev?0:el.scrollHeight;
  views.current.get(next)?.enter(next>prev?1:-1);
  history.replaceState(history.state,'',next?`#/${next}`:'#/');
 },[n]);
 useEffect(()=>{api?.(go)},[api,go]);
 const move=useCallback((d:1|-1)=>{const now=performance.now();if(now<lock.current)return;lock.current=now+LOCK_MS;held.current=true;if(views.current.get(stepRef.current)?.step(d))return;if(d>0&&stepRef.current===n-1&&end.current){end.current();return}go(stepRef.current+d)},[go,n]);
 /** True when the current step can still scroll in this direction, so the gesture belongs to it. */
 const inner=(d:number)=>{const el=slideEls.current[stepRef.current];if(!el)return false;return d>0?el.scrollTop+el.clientHeight<el.scrollHeight-2:el.scrollTop>2};
 useEffect(()=>{
  document.documentElement.classList.add('deck-mode');
  // Gaps are measured on the events' own timestamps, so events queued behind a busy frame keep their real spacing.
  const wheel=(e:WheelEvent)=>{if(inPanel(e))return;const now=performance.now(),gap=e.timeStamp-lastWheel.current;lastWheel.current=e.timeStamp;
   // One gesture is one step: after a step, the wheel stays held until the lock has passed and the stream has paused (a trackpad fling keeps
   // sending inertia events for a second or more); those events are swallowed instead of scrolling the new step.
   if(held.current){if(now<lock.current||gap<GESTURE_GAP_MS){e.preventDefault();return}held.current=false}
   if(Math.abs(e.deltaY)<=8||Math.abs(e.deltaY)<Math.abs(e.deltaX))return;const d=e.deltaY>0?1:-1;
   if(inner(d))return;e.preventDefault();move(d)};
  const key=(e:KeyboardEvent)=>{if(e.defaultPrevented||e.altKey||e.ctrlKey||e.metaKey||inPanel(e))return;const t=e.target as HTMLElement|null;
   if(t&&(t.isContentEditable||/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)||(e.key===' '&&/^(BUTTON|A)$/.test(t.tagName))))return;
   const d=['ArrowDown','PageDown',' '].includes(e.key)?1:['ArrowUp','PageUp'].includes(e.key)?-1:0;
   if(d){if(inner(d)&&e.key!=='PageDown'&&e.key!=='PageUp')return;e.preventDefault();move(d as 1|-1)}
   else if(e.key==='Home'){e.preventDefault();go(0)}else if(e.key==='End'){e.preventDefault();go(n-1)}};
  // A swipe changes step only if the step was already at that edge when the finger went down (otherwise it was scrolling the step).
  let y0:number|null=null,atTop=true,atBottom=true;
  const touchStart=(e:TouchEvent)=>{if(inPanel(e)){y0=null;return}y0=e.touches[0].clientY;atBottom=!inner(1);atTop=!inner(-1)};
  const touchEnd=(e:TouchEvent)=>{if(y0===null)return;const dy=y0-e.changedTouches[0].clientY;y0=null;if(Math.abs(dy)<=40)return;const d=dy>0?1:-1;if(d>0?atBottom:atTop)move(d as 1|-1)};
  const hash=()=>{if(/^#\/(\d+)?$/.test(location.hash))go(fromHash(n))};
  addEventListener('wheel',wheel,{passive:false});addEventListener('keydown',key);addEventListener('touchstart',touchStart,{passive:true});addEventListener('touchend',touchEnd);addEventListener('hashchange',hash);
  return()=>{document.documentElement.classList.remove('deck-mode');removeEventListener('wheel',wheel);removeEventListener('keydown',key);removeEventListener('touchstart',touchStart);removeEventListener('touchend',touchEnd);removeEventListener('hashchange',hash);clearTimeout(leaveTimer.current)};
 },[go,move,n]);
 // The deck starts below the site header, whatever its height on this screen.
 useEffect(()=>{const el=root.current,header=document.querySelector('.site-header');if(!el||!header)return;
  const set=()=>el.style.setProperty('--deck-top',`${Math.round(header.getBoundingClientRect().bottom)}px`);set();
  const ro=new ResizeObserver(set);ro.observe(header);addEventListener('resize',set);return()=>{ro.disconnect();removeEventListener('resize',set)}},[]);
 const sameText=leaving!==null&&!!textKeys&&textKeys[leaving]===textKeys[step];
 return <DeckViews.Provider value={viewCtx}><main ref={root} className={`home deck ${sameText?'same-text':''}`} data-dir={dir>0?'down':'up'}>
  {slides.map((s,i)=><div key={i} ref={el=>{slideEls.current[i]=el}} className={`deck-slide ${i===step?'on':''} ${i===leaving?'off':''} ${i===still?'text-still':''}`} aria-hidden={i!==step||undefined} inert={i!==step||undefined}><SlideIndex.Provider value={i}>{s}</SlideIndex.Provider></div>)}
  <nav className="deck-dots" aria-label="Homepage sections">{labels.map((l,i)=><button key={l} className={i===step?'on':''} aria-label={l} aria-current={i===step?'step':undefined} title={l} onClick={()=>go(i)}/>)}</nav>
 </main></DeckViews.Provider>;
}

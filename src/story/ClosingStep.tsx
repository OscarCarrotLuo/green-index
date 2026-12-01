import {memo,useEffect} from 'react';
import {ArrowDown,ArrowRight} from 'lucide-react';
import {StoryText} from './parts';

// Step 17, the closing screen: the three ways on from the story, one row each (name, one line, one action), divided by hairlines. Scrolling
// on from here opens Ask Atlas; its page loads ahead so the change is one crossfade.
const DESTINATIONS=[
 {href:'#/data',name:'Data',line:'Every study area with its measures, sources and downloads.',action:'Open Data'},
 {href:'#/method',name:'Methodology',line:'How the index, the models and their checks work.',action:'Read Methodology'},
 {href:'#/ask',name:'Ask Atlas',line:'Questions about greenery and solar, answered with sources and map links.',action:'Ask a question',primary:true},
];
export const ClosingStep=memo(function ClosingStep(){
 useEffect(()=>{const t=setTimeout(()=>{import('../ask/AskPage').catch(()=>{})},1500);return()=>clearTimeout(t)},[]);
 return <section className="story story-closing" aria-label="Keep exploring">
  <StoryText title="Keep exploring"/>
  <div className="story-figure closing-figure">
   <ol className="closing-list">{DESTINATIONS.map(d=><li key={d.href}><a className={`closing-row ${d.primary?'primary':''}`} href={d.href}><b>{d.name}</b><span>{d.line}</span><em>{d.action}<ArrowRight size={15}/></em></a></li>)}</ol>
   <p className="closing-next" aria-hidden="true">Scroll on to Ask Atlas<ArrowDown size={14}/></p>
  </div>
 </section>;
});

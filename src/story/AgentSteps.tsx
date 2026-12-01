import {memo,useEffect,useRef,useState,type CSSProperties} from 'react';
import {useAutoAdvance} from '../useAutoAdvance';
import {useEfficiency,useWorkflow} from './useStory';
import {int,type Efficiency} from './storyModel';
import {mergedFlow,roles,generic,STAGES,STAGE_COLOR,type Role} from './agentModel';
import {StoryPending,StoryText} from './parts';

// Steps 15–16: how computation is used (one flow: the current pipeline wrapped around the review loop, with the measured batch window), and the
// research workflow as a generic five-stage flow. Both read root's records (efficiency.json, workflow.json). The homepage names roles, not
// particular AI models or machines; Methodology keeps the full record.

/** Step 15: the one measured batch window beside a single flow of the work. */
export const EfficiencyStep=memo(function EfficiencyStep(){
 const e=useEfficiency(),b=e.state==='ready'?e.story.measured_batch:null;
 return <section className="story story-efficiency" aria-label="Use the right computation">
  <StoryText title={e.state==='ready'?e.story.title:'Use the right computation'} more="efficiency">
   <p>One model pass over every block; vision models and people only where the map is unsure.</p>
   {b&&<div className="batch-metric"><b>{b.elapsed_label}</b><span>Batch window after preparation: {b.regions} regions, {int(b.native_blocks)} native blocks, {int(b.XYZ_tiles)} web-map tiles.</span></div>}
  </StoryText>
  <figure className="story-figure glass efficiency-figure">{e.state!=='ready'?<StoryPending state={e.state}/>:<EfficiencyFlow e={e.story}/>}</figure>
 </section>;
});
function EfficiencyFlow({e}:{e:Efficiency}){
 const flow=mergedFlow(e);
 return <>
  <ol className={`eff-flow ${flow.length===6?'snake':''}`} aria-label="Workflow, in order">{flow.map(x=><li key={x.n} className={`${x.next?'next':''} ${x.loop?'loop':''}`} style={{gridArea:flow.length===6?'abcdef'[x.n-1]:undefined}}>
   <span className="pipe-n">{x.n}</span><b>{x.label}</b><small>{x.detail}</small>{x.loop&&<i className="eff-back" aria-label={`then back to step ${x.loop}`}>↺ {x.loop}</i>}</li>)}</ol>
  <ul className="eff-key" aria-hidden="true"><li><i/>In use</li><li className="next"><i/>Next step</li></ul>
 </>;
}

/** Step 16: the workflow in five stages. Focus or hover a role to read it; left alone, the focus walks the roles. */
export const WorkflowStep=memo(function WorkflowStep(){
 const w=useWorkflow(),ref=useRef<HTMLElement>(null),[active,setActive]=useState(0),[hold,setHold]=useState(false);
 const count=w.state==='ready'?w.story.nodes.length:1;
 useAutoAdvance(ref,()=>setActive(i=>(i+1)%count),{ms:2800,idleMs:6000,enabled:w.state==='ready'&&!hold});
 return <section ref={ref} className="story story-workflow" aria-label="One more thing: research workflow">
  <StoryText title="One more thing" more="workflow">
   <p>A research workflow across people and agents. Work moves between steps only as versioned files.</p>
   {w.state==='ready'&&<ul className="rules">{w.story.working_rules.map(r=><li key={r}>{generic(r)}</li>)}</ul>}
  </StoryText>
  <figure className="story-figure glass workflow-figure" onMouseEnter={()=>setHold(true)} onMouseLeave={()=>setHold(false)}>
   {w.state!=='ready'?<StoryPending state={w.state}/>:<WorkflowFigure list={roles(w.story)} active={active} setActive={setActive}/>}</figure>
 </section>;
});

const COL=200,NW=168,NH=46,GAP=70;
function WorkflowFigure({list,active,setActive}:{list:Role[];active:number;setActive:(i:number)=>void}){
 const narrow=useNarrow(),node=list[active]??list[0];
 const detail=<div className="wf-detail" aria-live="polite"><b style={{color:STAGE_COLOR[node.stage]}}>{node.label}</b><p>{node.detail}</p></div>;
 if(narrow)return <>
  <ol className="wf-stages">{STAGES.map(([s,l])=><li key={s}><span>{l}</span><div className="wf-list">{list.map((r,i)=>r.stage===s&&<button key={r.id} type="button" aria-pressed={i===active} className={i===active?'on':''} onClick={()=>setActive(i)} style={{'--c':STAGE_COLOR[s]} as CSSProperties}>{r.label}</button>)}</div></li>)}</ol>
  {detail}
 </>;
 // Each stage is a column; roles stack in it around one centre line. Arrows run stage to stage; difficult cases return from Check to Direct.
 const most=Math.max(...STAGES.map(([s])=>list.filter(r=>r.stage===s).length)),MID=58+(most-1)/2*GAP+NH/2;
 const pos=new Map<string,[number,number]>();
 STAGES.forEach(([s],k)=>{const col=list.filter(r=>r.stage===s);col.forEach((r,j)=>pos.set(r.id,[COL*k+COL/2,MID+(j-(col.length-1)/2)*GAP]))});
 const used=STAGES.map(([s])=>list.some(r=>r.stage===s));
 const check=STAGES.findIndex(([s])=>s==='check'),loopX=[COL*check+COL/2,COL/2],low=Math.max(...[...pos.values()].map(p=>p[1]))+NH/2;
 return <>
  <svg className="wf-svg" viewBox={`0 0 1000 ${low+62}`} role="group" aria-label="Research workflow in five stages: direct, prepare, compute, check, publish">
   <defs><marker id="wf-arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L8 4L0 8z" fill="currentColor"/></marker></defs>
   {STAGES.map(([s,l],k)=><g key={s} className="wf-stage"><text x={COL*k+COL/2} y="30" textAnchor="middle">{l}</text>{k<STAGES.length-1&&used[k]&&used[k+1]&&<path className="wf-flow" d={`M${COL*k+COL/2+NW/2+4} ${MID}H${COL*(k+1)+COL/2-NW/2-6}`} markerEnd="url(#wf-arrow)"/>}</g>)}
   {check>0&&<g className="wf-loop"><path d={`M${loopX[0]} ${low+6}V${low+44}H${loopX[1]}V${low+8}`} markerEnd="url(#wf-arrow)"/><text x={(loopX[0]+loopX[1])/2} y={low+38} textAnchor="middle">difficult cases</text></g>}
   {list.map((r,i)=>{const [x,y]=pos.get(r.id)!;
    return <g key={r.id} className={`wf-node ${i===active?'on':''}`} transform={`translate(${x-NW/2} ${y-NH/2})`} tabIndex={0} role="button" aria-pressed={i===active} aria-label={`${r.label}: ${r.detail}`}
     onMouseEnter={()=>setActive(i)} onFocus={()=>setActive(i)} onClick={()=>setActive(i)} style={{'--c':STAGE_COLOR[r.stage]} as CSSProperties}>
     <rect width={NW} height={NH} rx="12"/><text x={NW/2} y={NH/2+5} textAnchor="middle">{r.label}</text></g>})}
  </svg>
  <div className="wf-foot">{detail}</div>
 </>;
}
function useNarrow(){
 const q='(max-width: 760px)',[n,setN]=useState(()=>typeof matchMedia!=='undefined'&&matchMedia(q).matches);
 useEffect(()=>{const m=matchMedia(q),f=()=>setN(m.matches);m.addEventListener('change',f);return()=>m.removeEventListener('change',f)},[]);
 return n;
}

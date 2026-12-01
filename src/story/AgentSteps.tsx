import {memo,useEffect,useRef,useState} from 'react';
import {Cpu,Laptop} from 'lucide-react';
import {useAutoAdvance} from '../useAutoAdvance';
import {useEfficiency,useWorkflow} from './useStory';
import {int,type Efficiency,type Workflow,type WorkflowNode} from './storyModel';
import {StoryPending,StoryText} from './parts';

// Steps 14–15: how computation was used (the measured batch window and the proposed review routing), and the actual human + agent
// workflow as a node-link diagram. Both read root's records (efficiency.json, workflow.json); nothing here is invented.

/** Step 14: current practice, the one measured batch window, and the next step (marked as proposed). */
export const EfficiencyStep=memo(function EfficiencyStep(){
 const e=useEfficiency(),w=useWorkflow(),b=e.state==='ready'?e.story.measured_batch:null;
 return <section className="story story-efficiency" aria-label="Efficiency and future use">
  <StoryText title={e.state==='ready'?e.story.title:'Use the right computation'} more="efficiency">
   <p>One model pass over every block; vision models and people only where the map is unsure.</p>
   {b&&<div className="batch-metric"><b>{b.elapsed_label}</b><span>to map {b.regions} regions: {int(b.native_blocks)} native blocks, {int(b.XYZ_tiles)} web-map tiles, one {b.device}.</span>
    <small>Batch window after preparation: first citywide launch to final export.</small></div>}
  </StoryText>
  <figure className="story-figure glass efficiency-figure">{e.state!=='ready'?<StoryPending state={e.state}/>:<EfficiencyFigure e={e.story} w={w.state==='ready'?w.story:null}/>}</figure>
 </section>;
});
function EfficiencyFigure({e,w}:{e:Efficiency;w:Workflow|null}){
 const n=e.next_step;
 return <>
  <div className="eff-row"><div className="eff-row-head"><b>Current practice</b></div>
   <ol className="eff-stages">{e.current_practice.map((s,i)=><li key={s.stage}><span className="pipe-n">{i+1}</span><b>{s.stage}</b><small>{s.detail}</small></li>)}</ol></div>
  <div className="eff-row next"><div className="eff-row-head"><b>{n.label}</b><span className="proposed-tag">Proposed</span></div>
   <ol className="eff-loop">{n.stages.map(s=><li key={s.id}><b>{s.label}</b><small>{s.detail}</small></li>)}</ol>
   <p className="eff-judge"><span>Would be judged by</span>{n.evaluate.map(x=><i key={x}>{x}</i>)}</p></div>
  {w&&<Devices w={w}/>}
 </>;
}
function Devices({w}:{w:Workflow}){
 return <ul className="device-strip">{w.devices.map(d=><li key={d.id}>{d.id==='gpu'?<Cpu size={18}/>:<Laptop size={18}/>}<span><b>{d.name}</b><small>{d.role}</small></span></li>)}</ul>;
}

/** Wide-screen node positions (centres in a 1000 × 540 box). Unknown nodes, if root adds any, fall into a spare row. */
const POS:Record<string,[number,number]>={claude_review:[160,40],human:[500,40],codex:[500,138],labels:[160,262],sources:[400,262],gpu_worker:[640,262],metrics:[870,262],
 subagents:[230,392],claude_ui:[870,386],release:[640,480]};
const NW=196,NH=50;
const GROUP_COLOR:Record<string,string>={judgment:'#f4cc75',coordination:'#8bebaa',parallel_windows:'#c9d2dc',subagents:'#9aa3ad',claude:'#b3bfdc',review:'#b3bfdc',output:'#8bebaa'};

/** Step 15: the actual workflow. Focus or hover a node to see its role and its handoffs; left alone, the focus walks the nodes. */
export const WorkflowStep=memo(function WorkflowStep(){
 const w=useWorkflow(),ref=useRef<HTMLElement>(null),[active,setActive]=useState(0),[hold,setHold]=useState(false);
 const count=w.state==='ready'?w.story.nodes.length:1;
 useAutoAdvance(ref,()=>setActive(i=>(i+1)%count),{ms:2800,idleMs:6000,enabled:w.state==='ready'&&!hold});
 return <section ref={ref} className="story story-workflow" aria-label="One more thing: agent workflow">
  <StoryText title="One more thing" more="workflow">
   <p>{w.state==='ready'?`${w.story.subtitle}.`:'People, agents and two machines.'} Work moves between windows only as versioned files.</p>
   {w.state==='ready'&&<ul className="rules">{w.story.working_rules.map(r=><li key={r}>{r}</li>)}</ul>}
  </StoryText>
  <figure className="story-figure glass workflow-figure" onMouseEnter={()=>setHold(true)} onMouseLeave={()=>setHold(false)}>
   {w.state!=='ready'?<StoryPending state={w.state}/>:<WorkflowFigure w={w.story} active={active} setActive={setActive}/>}</figure>
 </section>;
});
function WorkflowFigure({w,active,setActive}:{w:Workflow;active:number;setActive:(i:number)=>void}){
 const narrow=useNarrow();
 const node=w.nodes[active]??w.nodes[0],byId=new Map(w.nodes.map(n=>[n.id,n]));
 const linked=new Set<string>([node.id]);for(const e of w.edges){if(e.from===node.id)linked.add(e.to);if(e.to===node.id)linked.add(e.from)}
 const detail=<div className="wf-detail" aria-live="polite"><b style={{color:GROUP_COLOR[node.group]}}>{node.label}</b><p>{node.detail}</p>
  <ul>{w.edges.filter(e=>e.from===node.id||e.to===node.id).map((e,i)=><li key={i}>{e.from===node.id?<>→ {byId.get(e.to)!.label}</>:<>← {byId.get(e.from)!.label}</>}{e.label&&<small> · {e.label}</small>}</li>)}</ul></div>;
 if(narrow)return <>
  <ol className="wf-list">{w.nodes.map((n,i)=><li key={n.id}><button type="button" aria-pressed={i===active} className={i===active?'on':''} onClick={()=>setActive(i)} style={{'--c':GROUP_COLOR[n.group]} as React.CSSProperties}>{n.label}</button></li>)}</ol>
  {detail}<Devices w={w}/>
 </>;
 let spare=0;const at=(n:WorkflowNode):[number,number]=>POS[n.id]??[140+(spare++)*240,488];
 const pos=new Map(w.nodes.map(n=>[n.id,at(n)]));
 return <>
  <svg className="wf-svg" viewBox="0 0 1000 520" role="group" aria-label={w.subtitle}>
   <defs><marker id="wf-arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L8 4L0 8z" fill="currentColor"/></marker></defs>
   {w.edges.map((e,i)=>{const on=e.from===node.id||e.to===node.id,[d,mid]=edgePath(pos.get(e.from)!,pos.get(e.to)!);
    return <g key={i} className={`wf-edge ${on?'on':''}`}><path d={d} markerEnd="url(#wf-arrow)"/>{on&&e.label&&<g className="wf-elabel" transform={`translate(${mid[0]} ${mid[1]})`}><rect x={-e.label.length*3.4-8} y="-11" width={e.label.length*6.8+16} height="22" rx="11"/><text textAnchor="middle" dy="4">{e.label}</text></g>}</g>})}
   {w.nodes.map((n,i)=>{const [x,y]=pos.get(n.id)!,c=GROUP_COLOR[n.group]??'#c9d2dc';
    return <g key={n.id} className={`wf-node ${i===active?'on':''} ${linked.has(n.id)?'linked':''} g-${n.group}`} transform={`translate(${x-NW/2} ${y-NH/2})`} tabIndex={0} role="button" aria-pressed={i===active} aria-label={`${n.label}: ${n.detail}`}
     onMouseEnter={()=>setActive(i)} onFocus={()=>setActive(i)} onClick={()=>setActive(i)} style={{'--c':c} as React.CSSProperties}>
     <rect width={NW} height={NH} rx="13"/><text x={NW/2} y={NH/2+5} textAnchor="middle">{n.label}</text></g>})}
  </svg>
  <div className="wf-foot">{detail}<Devices w={w}/></div>
 </>;
}
/** A path between two node boxes (edge to edge), straight when close, gently curved otherwise; also returns a label point. */
function edgePath([x1,y1]:[number,number],[x2,y2]:[number,number]):[string,[number,number]]{
 const dx=x2-x1,dy=y2-y1;
 // Leave from the side of the box that faces the target.
 const out=(x:number,y:number,tx:number,ty:number):[number,number]=>Math.abs(ty-y)*NW>Math.abs(tx-x)*NH?[x,y+Math.sign(ty-y)*NH/2]:[x+Math.sign(tx-x)*NW/2,y];
 const [ax,ay]=out(x1,y1,x2,y2),[bx,by]=out(x2,y2,x1,y1);
 if(dy===0&&Math.abs(dx)>NW+80){const sag=56,cy=y1+NH/2+sag;return [`M${x1} ${y1+NH/2}C${x1} ${cy},${x2} ${cy},${x2} ${y2+NH/2}`,[(x1+x2)/2,cy-14]]}
 if(Math.abs(dx)>NW*1.2&&Math.abs(dy)>NH*3){const k=`M${ax} ${ay}C${ax} ${(ay+by)/2},${bx} ${(ay+by)/2},${bx} ${by}`;return [k,[(ax+bx)/2,(ay+by)/2]]}
 return [`M${ax} ${ay}L${bx} ${by}`,[(ax+bx)/2,(ay+by)/2]];
}
function useNarrow(){
 const q='(max-width: 760px)',[n,setN]=useState(()=>typeof matchMedia!=='undefined'&&matchMedia(q).matches);
 useEffect(()=>{const m=matchMedia(q),f=()=>setN(m.matches);m.addEventListener('change',f);return()=>m.removeEventListener('change',f)},[]);
 return n;
}

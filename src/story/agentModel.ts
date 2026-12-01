// Homepage wording for the agent records: one flow for the efficiency step and generic roles for the workflow step. Pure functions, so tests
// can check that no device, storage or AI-model name reaches the homepage; Methodology shows the full records.
import type {Efficiency,Workflow,WorkflowNode} from './storyModel';

const DEVICE=/\b(RTX|GPU|M1|laptop|Mac|Windows|OneDrive)\b/i;
/** A stage detail without its device clause: "Run segmentation in native-grid tiles; stream results and use the RTX 5070 …" → "Run segmentation in native-grid tiles." */
export const noDevice=(s:string)=>s.replace(/\.$/,'').split(';').map(p=>p.trim()).filter(p=>p&&!DEVICE.test(p)).join('; ')+'.';
/** Generic wording for workflow text: no machine or storage names. */
export const generic=(s:string)=>s.replace(/\s+on the RTX \d+\w*/g,'').replace(/\s+through OneDrive/g,'').replace(/\bGPU\b/g,'compute');

export type FlowNode={n:number;label:string;detail:string;next?:boolean;loop?:number};
/** One flow from both records: prepare, map at scale, prioritize review (next step), inspect difficult cases, targeted labels and update (next
 *  step, back to mapping), evaluate and release. Records of another shape are listed in their own order. */
export function mergedFlow(e:Efficiency):FlowNode[]{
 const cur=e.current_practice,nx=e.next_step.stages,route=nx.find(s=>s.id==='route'),update=nx.find(s=>s.id==='update');
 const now=(s:{stage:string;detail:string})=>({label:s.stage,detail:noDevice(s.detail)});
 const list=cur.length===4&&route&&update?[now(cur[0]),now(cur[1]),{label:route.label,detail:route.detail,next:true},now(cur[2]),{label:update.label,detail:update.detail,next:true,loop:2},now(cur[3])]
  :[...cur.map(now),...nx.map(s=>({label:s.label,detail:s.detail,next:true}))];
 return list.map((x,i)=>({...x,n:i+1}));
}


export type Stage='direct'|'prepare'|'compute'|'check'|'publish';
export const STAGES:[Stage,string][]=[['direct','Direct'],['prepare','Prepare'],['compute','Compute'],['check','Check'],['publish','Publish']];
/** Generic role names and stages for the recorded nodes; a node root adds later falls into a stage by its group. */
export const ROLE:Record<string,[string,Stage]>={human:['Researcher','direct'],codex:['Coordinator agent','direct'],sources:['Sources & boundaries','prepare'],labels:['Labels & local models','prepare'],
 subagents:['Focused sub-agents','prepare'],gpu_worker:['Compute worker','compute'],metrics:['Metrics & validation','check'],claude_review:['Independent reviewer','check'],claude_ui:['Interface agent','publish'],release:['Verified maps & website','publish']};
const GROUP_STAGE:Record<string,Stage>={judgment:'direct',coordination:'direct',parallel_windows:'prepare',subagents:'prepare',review:'check',claude:'publish',output:'publish'};
export const STAGE_COLOR:Record<Stage,string>={direct:'#f4cc75',prepare:'#c9d2dc',compute:'#b3bfdc',check:'#9cc6e8',publish:'#8bebaa'};
export type Role={id:string;label:string;detail:string;stage:Stage};
export function roles(w:Workflow):Role[]{
 const list=w.nodes.map((n:WorkflowNode)=>{const r=ROLE[n.id];return {id:n.id,label:r?.[0]??n.label.replace(/^[A-Z][\w.-]*\s*·\s*/,'').replace(/^./,x=>x.toUpperCase()),detail:generic(n.detail),stage:r?.[1]??GROUP_STAGE[n.group]??'prepare'}});
 return STAGES.flatMap(([s])=>list.filter(r=>r.stage===s));
}


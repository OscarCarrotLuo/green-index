// The retrained-model comparison: the v1 map's 408 detection cores, reviewed, and v1 vs v2 on the development benchmarks.
// Pure (no runtime imports) so Node tests can load it directly.

export type ReviewClass='pv_visible'|'non_pv_visible'|'uncertain';
export type ReviewSource='user'|'ai';
export type Split='train'|'valid'|'test';
export type ReviewChip={rank:number;id:string;split:Split;class_name:ReviewClass;reason:string;review_source:ReviewSource;pixel_annotated:boolean;excluded_from_training:boolean;
 original_pixels:number;new_pixels:number;old_m2:number;new_m2:number;center:[number,number];area_id?:string|null;building_ids:string[];note?:string;original_ai_note?:string;rgb:string;baseline:string;retrained:string};
export type RunMetrics={iou:number|null;precision:number|null;recall:number|null;pv_area_bias_fraction?:number|null;tp:number;fp:number;fn:number;tn?:number};
export type LocalSplit={chips:number;groups:number;metrics:RunMetrics};
export type Run={threshold:number;checkpoint_sha256:string;local:Record<Split,LocalSplit>;queens_fixed_benchmark:RunMetrics};
export type RetrainEvaluation={baseline:Run;retrained:Run;interpretation?:string};
export type Reduction={cores:number;original_false_positive_pixels:number;retained_original_false_positive_pixels:number;removed_fraction:number;whole_core_new_prediction_m2:number;cores_still_predicted_ge_1m2:number};
export type ErrorReduction={all_reviewed_non_pv?:Reduction;local_test_non_pv?:Reduction};
export type RetrainSummary={scope:'retraining_comparison';status:string;
 model:{checkpoint_sha256:string;threshold:number;selected_epoch?:number;full_city_inference_complete?:boolean};
 counts:Record<ReviewClass,number>;user_reviewed:number;selection?:string;review_scope?:string;evaluation_scope?:string;training?:string;
 excluded_uncertain_rank?:number;user_confirmed_positive_rank?:number};

const num=(v:unknown):v is number=>typeof v==='number'&&Number.isFinite(v);
const CLASSES:ReviewClass[]=['pv_visible','non_pv_visible','uncertain'];

export function parseRetrainSummary(raw:unknown):RetrainSummary{
 const s=raw as RetrainSummary;
 if(!s||s.scope!=='retraining_comparison')throw new Error('retraining summary: scope must be retraining_comparison');
 if(!s.model||typeof s.model.checkpoint_sha256!=='string'||!num(s.model.threshold))throw new Error('retraining summary: model checkpoint and threshold required');
 if(!s.counts||!CLASSES.every(c=>num(s.counts[c])))throw new Error('retraining summary: counts required');
 return s;
}
/** Chips in their original review order; a gap or reordering would break "#404" links, so it is refused. */
export function parseReview(raw:unknown):ReviewChip[]{
 const chips=(raw as {chips?:ReviewChip[]})?.chips;
 if(!Array.isArray(chips)||!chips.length)throw new Error('review: chips required');
 chips.forEach((x,i)=>{if(x.rank!==i+1||typeof x.id!=='string'||!CLASSES.includes(x.class_name))throw new Error(`review: rank ${i+1} is invalid`)});
 return chips;
}
export function parseRetrainEvaluation(raw:unknown):RetrainEvaluation{
 const e=raw as RetrainEvaluation,ok=(r:Run|undefined)=>!!r&&!!r.local?.test?.metrics&&!!r.queens_fixed_benchmark;
 if(!e||!ok(e.baseline)||!ok(e.retrained))throw new Error('retraining evaluation: baseline and retrained runs required');
 return e;
}

export const CLASS_LABEL:Record<ReviewClass,string>={pv_visible:'PV',non_pv_visible:'Not PV',uncertain:'Uncertain'};
// The 'user' source is the project author's own review; the site calls it that so visitors do not read it as themselves.
export const SOURCE_LABEL:Record<ReviewSource,string>={user:'Author review',ai:'AI review'};
const REASONS:Record<string,string>={blue_cover:'Blue cover',panel_array:'Panel array',roof_equipment:'Roof equipment',roof_surface:'Roof surface or trim',tiny_ambiguous:'Too small to tell',
 ambiguous_structure:'Unclear structure',lettering:'Roof lettering',skylight:'Skylight',painted_marking:'Painted marking',vehicle:'Vehicle'};
export const reasonLabel=(r:string)=>REASONS[r]??r.replace(/_/g,' ').replace(/^./,c=>c.toUpperCase());

/** How a core entered v2. Only pixel-labelled cores were trained on or used for selection; the split alone does not say so. */
export type Usage='fit'|'selection'|'test'|'object_only'|'excluded';
export function usage(x:ReviewChip):Usage{
 if(x.excluded_from_training)return 'excluded';
 if(!x.pixel_annotated)return 'object_only';
 return x.split==='train'?'fit':x.split==='valid'?'selection':'test';
}
export const USAGE_LABEL:Record<Usage,string>={fit:'Trained on',selection:'Used to select v2',test:'Development test',object_only:'Not trained on (no pixel labels)',excluded:'Excluded from training'};
export function usageCounts(chips:ReviewChip[]){
 const n=(u:Usage)=>chips.filter(x=>usage(x)===u).length;
 return {fit:n('fit'),selection:n('selection'),test:n('test'),object_only:n('object_only'),excluded:n('excluded')};
}

export type ReviewFilter={judgement:'all'|ReviewClass;source:'all'|ReviewSource};
export const ALL:ReviewFilter={judgement:'all',source:'all'};
export const filterReview=(chips:ReviewChip[],f:ReviewFilter)=>chips.filter(x=>(f.judgement==='all'||x.class_name===f.judgement)&&(f.source==='all'||x.review_source===f.source));
export const countBy=<K extends string>(chips:ReviewChip[],key:(x:ReviewChip)=>K)=>chips.reduce((m,x)=>{const k=key(x);m[k]=(m[k]??0)+1;return m},{} as Record<K,number>);

/** Where a rank sits: its index in the full list (rank order), or -1. */
export const indexOfRank=(chips:ReviewChip[],rank:number)=>chips.findIndex(x=>x.rank===rank);
export const pageOf=(index:number,size:number)=>index<0?0:Math.floor(index/size);
export const pageCount=(n:number,size:number)=>Math.max(1,Math.ceil(n/size));

/**
 * Chips used to fit or select each model beyond the reviewed cores (the earlier review sites), from the evaluation's chip counts.
 * Evaluated chips = pixel-labelled reviewed cores + earlier sites, per split.
 */
export function developmentChips(e:RetrainEvaluation,chips:ReviewChip[]){
 const local=e.retrained.local,c=usageCounts(chips);
 const fitChips=local.train.chips+local.valid.chips,reviewedFit=c.fit+c.selection;
 return {fitChips,reviewedFit,otherFit:Math.max(0,fitChips-reviewedFit),testChips:local.test.chips,testGroups:local.test.groups,reviewedTest:c.test,otherTest:Math.max(0,local.test.chips-c.test)};
}

/** Fractions as two decimals; bias as a signed percentage. */
export const metric=(v:number|null|undefined)=>num(v)?v.toFixed(2):'—';
export const signedPct=(v:number|null|undefined)=>num(v)?`${v>0?'+':v<0?'−':''}${Math.abs(v*100).toFixed(0)}%`:'—';

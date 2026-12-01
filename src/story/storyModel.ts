// Homepage research story: the step list and the two published evidence manifests (no React here, so tests can read the real files).
// Both manifests are prepared and checked by root; the site only reads them. Solar asset paths are relative to the solar story.json,
// vegetation asset paths are relative to the site base (they point at existing public exports).

/** The seventeen homepage steps, in order: short dot labels (also the accessible names) and the text key of each step. Steps that share a
 *  key keep their text still while the figure changes (the ranking chart and the ranking table). */
export const STORY_STEPS=[
 {label:'Atlas',text:'hero'},
 {label:'City archives',text:'archives'},
 {label:'Vegetation ranking',text:'ranking'},
 {label:'Ranking table',text:'ranking'},
 {label:'Image to district',text:'image-to-district'},
 {label:'Cities side by side',text:'cities'},
 {label:'Validation',text:'validation'},
 {label:'Vegetation in 3D',text:'tour'},
 {label:'Rooftop solar',text:'solar'},
 {label:'Solar places',text:'places'},
 {label:'Error cases',text:'errors'},
 {label:'Review and labels',text:'labels'},
 {label:'Vision model pilot',text:'vlm'},
 {label:'Before and after',text:'before-after'},
 {label:'Efficiency',text:'efficiency'},
 {label:'Agent workflow',text:'agents'},
 {label:'Keep exploring',text:'closing'},
] as const;

export const SOLAR_STORY_PATH='data/home-story/solar/story.json';
export const VEG_STORY_PATH='data/home-story/vegetation/story.json';

export type Asset={path:string;width:number;height:number;role?:string;sha256?:string};
type Source={imagery:string;product:string;imagery_url?:string};
export type SolarCase={id:string;city:string;year:number;split:string;role:string;title_en?:string;caption_en:string;source:Source;assets:Record<string,Asset>;
 review_rank?:number;reviewer?:string;object_decision?:'pv_visible'|'non_pv_visible'|'uncertain';split_assignment?:string;
 v1_positive_pixels?:number;v2_positive_pixels?:number;chip_mapped_m2?:number;city_scope_en?:string;
 supervision?:{positive_px:number;background_px:number;ignored_px:number};reviewed_window_pixels_in_tile?:{original:number;corrected:number};
 full_reviewed_site_mapped_pixels?:{original:number;corrected:number};model_decision?:string;reference?:string};
export type CityMeasurement={city:string;year:string;release:string;pv_m2:number;observed_roof_m2:number;coverage_percent:number;coverage_display:string;districts:number;measurement_role:string;denominator_en:string;source:Source};
export type DfwSeries={label:string;threshold:number;precision:number;recall:number;iou:number};
export type SolarStory={cases:Map<string,SolarCase>;chapters:Record<'solar_results'|'solar_places'|'solar_errors'|'solar_annotation'|'solar_before_after',string[]>;
 cities:CityMeasurement[];dfw:{sites:number;reference_positive_sites:number;reference_negative_sites:number;train_sites:number;validation_sites:number;series:DfwSeries[];selection:string;test_used_for_selection:boolean;caption_en:string};
 beforeAfter:{image_case:string;v1:{name:string;threshold:number};v2:{name:string;threshold:number};scope:string};
 labels:{original_reviewed_candidates:number;human_rereviewed_uncertain_objects:number;object_label_counts:Record<'non_pv_visible'|'pv_visible'|'uncertain',number>;scored_chips_by_split:Record<'train'|'valid'|'test',number>};
 vlm:{cases:number;human_reference_cases:number;ai_interpreted_reference_cases:number;exact_matches:number;escalated:number;clear_non_pv_accepted_as_pv:number;changed_labels:boolean;changed_city_results:boolean;case:string;caption_en:string}};

export type VegCase={id:string;city:string;year:number;reference_year:number;split:string;spatial_block:string;caption_en:string;alignment?:string;assets:Record<'rgb'|'reference'|'unet'|'random_forest',Asset>};
export type VegSample={id:string;city:string;name:string;year:number;split:string;caption_en:string;assets:Record<'rgb'|'prediction',Asset>;
 city_metrics:{green_cover_pct:number;tree_cover_pct:number;green_rank:number}};
export type Scored={name:string;value:number};
export type VegStory={cases:VegCase[];samples:VegSample[];pipeline:{input:string;model:string;classes:string[];analysis_resolution_m:number;district_count:number;districts:string};
 quality:{input_year:number;reference_product_year:number;reference_url:string;naip_url:string;reference_label:string;official:{vegetation_pct:number;tree_pct:number;low_vegetation_pct:number};
  unet:{vegetation_pct:number;tree_pct:number;low_vegetation_pct:number};test_spatial_blocks:number;test_patches:number;minimum_cross_split_gap_m:number;
  binary_vegetation_iou:Scored[];four_class_mean_iou:Scored[];class_iou:Record<string,number>;takeaway_en:string}};

const isObj=(v:unknown):v is Record<string,any>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const isAsset=(a:unknown):a is Asset=>isObj(a)&&typeof a.path==='string'&&!/^(\/|[a-z]+:)/i.test(a.path)&&!a.path.includes('..')&&a.width>0&&a.height>0;

/** The solar manifest, or null while it is not ready. Every case needs rgb and overlay assets; chapters may only name known cases. */
export function parseSolarStory(raw:unknown):SolarStory|null{
 if(!isObj(raw)||raw.ready!==true||!Array.isArray(raw.cases))return null;
 const cases=new Map<string,SolarCase>();
 for(const c of raw.cases){if(!isObj(c)||typeof c.id!=='string'||!isObj(c.assets)||!isAsset(c.assets.rgb)||!isAsset(c.assets.overlay)||!Object.values(c.assets).every(isAsset))throw Error(`solar story case ${c?.id}`);cases.set(c.id,c as SolarCase)}
 const ch=raw.chapters;if(!isObj(ch))throw Error('solar story chapters');
 for(const k of ['solar_results','solar_places','solar_errors','solar_annotation','solar_before_after'])if(!Array.isArray(ch[k])||!ch[k].every((id:unknown)=>typeof id==='string'&&cases.has(id)))throw Error(`solar story chapter ${k}`);
 if(!Array.isArray(raw.city_measurements)||!isObj(raw.dfw_test_comparison)||!Array.isArray(raw.dfw_test_comparison.series)||raw.dfw_test_comparison.series.length!==2)throw Error('solar story measurements');
 if(!isObj(raw.philadelphia_before_after)||!cases.has(raw.philadelphia_before_after.image_case)||!isObj(raw.label_protocol)||!isObj(raw.vlm_pilot)||!cases.has(raw.vlm_pilot.case))throw Error('solar story protocol');
 return {cases,chapters:ch as SolarStory['chapters'],cities:raw.city_measurements,dfw:raw.dfw_test_comparison as SolarStory['dfw'],beforeAfter:raw.philadelphia_before_after as SolarStory['beforeAfter'],labels:raw.label_protocol as SolarStory['labels'],vlm:raw.vlm_pilot as SolarStory['vlm']};
}

/** The vegetation manifest, or null while it is not ready. Paired images must share their size, so they stay registered when stacked. */
export function parseVegStory(raw:unknown):VegStory|null{
 if(!isObj(raw)||raw.status!=='ready'||!Array.isArray(raw.philadelphia_cases)||!Array.isArray(raw.multicity_samples)||!isObj(raw.quality)||!isObj(raw.pipeline))return null;
 const same=(a:Asset[])=>a.every(isAsset)&&a.every(x=>x.width===a[0].width&&x.height===a[0].height);
 for(const c of raw.philadelphia_cases)if(!isObj(c?.assets)||!same(['rgb','reference','unet','random_forest'].map(k=>c.assets[k])))throw Error(`vegetation story case ${c?.id}`);
 for(const s of raw.multicity_samples)if(!isObj(s?.assets)||!same([s.assets.rgb,s.assets.prediction])||!isObj(s.city_metrics))throw Error(`vegetation story sample ${s?.id}`);
 const q=raw.quality;if(!Array.isArray(q.binary_vegetation_iou)||!Array.isArray(q.four_class_mean_iou)||!isObj(q.official)||!isObj(q.unet))throw Error('vegetation story quality');
 return {cases:raw.philadelphia_cases,samples:raw.multicity_samples,pipeline:raw.pipeline as VegStory['pipeline'],quality:q as VegStory['quality']};
}

export const WORKFLOW_PATH='data/home-story/agents/workflow.json';
export const EFFICIENCY_PATH='data/home-story/agents/efficiency.json';
export type WorkflowNode={id:string;group:string;label:string;detail:string};
export type Workflow={title:string;subtitle:string;devices:{id:string;name:string;role:string}[];nodes:WorkflowNode[];edges:{from:string;to:string;label?:string}[];working_rules:string[];scope_note:string};
export type Efficiency={title:string;current_practice:{stage:string;detail:string}[];
 measured_batch:{regions:number;native_blocks:number;XYZ_tiles:number;elapsed_seconds:number;elapsed_label:string;scope:string;device:string};
 next_step:{label:string;stages:{id:string;label:string;detail:string}[];evaluate:string[]};claims_note:string};

/** The agent workflow record, or null while it is not ready. Every edge must join two known nodes. */
export function parseWorkflow(raw:unknown):Workflow|null{
 if(!isObj(raw)||raw.status!=='ready'||!Array.isArray(raw.nodes)||!Array.isArray(raw.edges)||!Array.isArray(raw.devices))return null;
 const ids=new Set(raw.nodes.map((n:any)=>n?.id));
 if(!raw.nodes.every((n:any)=>typeof n?.id==='string'&&typeof n.label==='string'&&typeof n.detail==='string')||!raw.edges.every((e:any)=>ids.has(e?.from)&&ids.has(e?.to)))throw Error('workflow');
 return raw as unknown as Workflow;
}
/** The efficiency record, or null while it is not ready. */
export function parseEfficiency(raw:unknown):Efficiency|null{
 if(!isObj(raw)||raw.status!=='ready')return null;
 if(!Array.isArray(raw.current_practice)||!isObj(raw.measured_batch)||!isObj(raw.next_step)||!Array.isArray(raw.next_step.stages))throw Error('efficiency');
 return raw as unknown as Efficiency;
}

/** Site URL of a solar story asset (paths are relative to the solar story.json). */
export const solarAsset=(base:string,a:Asset)=>`${base}${SOLAR_STORY_PATH.replace(/story\.json$/,'')}${a.path}`;
/** Site URL of a vegetation story asset (paths are relative to the site base). */
export const vegAsset=(base:string,a:Asset)=>`${base}${a.path}`;

/** One-line formatting used by the story steps. */
export const int=(n:number)=>Math.round(n).toLocaleString('en-US');
export const pct=(fraction:number,d=1)=>`${(fraction*100).toFixed(d)}%`;

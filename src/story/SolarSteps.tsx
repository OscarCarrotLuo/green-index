import {memo,useRef,useState,type ReactNode,type RefObject} from 'react';
import {ArrowUpRight} from 'lucide-react';
import {useAutoAdvance} from '../useAutoAdvance';
import {useDeckViews} from '../Deck';
import {undot} from '../text';
import {cities} from '../data';
import {solarState} from '../solarAvailability';
import {BASE,useSolarStory} from './useStory';
import {int,pct,solarAsset,type Asset,type SolarCase,type SolarStory} from './storyModel';
import {Compare,Pair,Seg,Still,StoryPending,StoryText} from './parts';

// Steps 9–14: accepted rooftop-solar maps, six places, error cases, review and labels, the vision–language model pilot, and model versions.
// All pictures come from the solar story manifest (registered crops of each city's source-year imagery and the actual model or map output);
// no picture is generated.

const img=(a:Asset,alt:string,pixel=false)=>({src:solarAsset(BASE,a),alt,width:a.width,height:a.height,pixel});
const cityName=(id:string)=>cities.find(c=>c.id===id)?.name??id;
const subject=(c:SolarCase)=>c.title_en?.split(' · ')[1]??c.title_en??'';
/** A place's scope line: "2018 · 12 held-out sites" reads "12 held-out sites, 2018". */
const scopeLine=(c:SolarCase)=>{const m=/^(\d{4})\s*·\s*(.+)$/.exec(c.city_scope_en??'');return m?`${m[2]}, ${m[1]}`:c.city_scope_en?undot(c.city_scope_en):`${subject(c).replace(/^./,x=>x.toUpperCase())}, ${c.year}`};

/** A solar step: text column and a figure that waits for the manifest. */
function SolarStep({id,label,text,children,sref}:{id:string;label:string;text:ReactNode;children:(s:SolarStory)=>ReactNode;sref?:RefObject<HTMLElement|null>}){
 const s=useSolarStory();
 return <section ref={sref} className={`story story-${id}`} aria-label={label}>{text}
  <figure className={`story-figure glass ${id}-figure`}>{s.state!=='ready'?<StoryPending state={s.state}/>:children(s.story)}</figure>
 </section>;
}
function Swatches({items}:{items:[string,string][]}){
 return <ul className="class-legend">{items.map(([c,l])=><li key={l}><i style={{background:c}}/>{l}</li>)}</ul>;
}
const TEAL='#3fb39c',GOLD='#d9a441',ORANGE='#e07b39';

/** Scrolling down shows the current city's map, then the next city's map; scrolling up retraces the same views. */
const nextMap=(t:number,d:1|-1)=>d>0?(t%2?t+2:t+1):(t===1?0:t%2?t-2:t-1);
/** Step 9: the three accepted city maps, with a large rooftop example per city. Left alone it walks image → map → next city. */
export const SolarResults=memo(function SolarResults(){
 // The three cities' pictures are stacked and crossfade, so a city change never swaps an image source (which cost a long frame).
 const ref=useRef<HTMLElement>(null),[t,setT]=useState(0);
 useAutoAdvance(ref,()=>setT(x=>(x+1)%6),{ms:3000,idleMs:6000});
 useDeckViews(6,t,setT,nextMap);
 return <SolarStep sref={ref} id="solar-results" label="Rooftop solar results" text={<StoryText title="Rooftop solar, mapped" more="solar"/>}>{s=>{
   const ids=s.chapters.solar_results,ci=Math.floor(t/2)%ids.length,c=s.cases.get(ids[ci])!,max=Math.max(...s.cities.map(m=>m.coverage_percent));
   return <>
    <div className="results-example">
     <div className="results-stack">{ids.map((id,k)=>{const x=s.cases.get(id)!;return <div key={id} className={`results-layer ${k===ci?'on':''}`} aria-hidden={k!==ci||undefined}>
      <Pair base={img(x.assets.rgb,`${cityName(x.city)}, ${x.year} aerial imagery: ${subject(x)}`)} over={img(x.assets.overlay,`Mapped rooftop PV on the same ${x.year} image`)} top={k===ci&&t%2===1}/></div>})}</div>
     <div className="figure-bar"><Seg label="Show" value={t%2?'map':'img'} onChange={v=>setT(ci*2+(v==='map'?1:0))} options={[['img','Imagery'],['map','Mapped PV']]}/><Swatches items={[[TEAL,'Mapped rooftop PV']]}/></div>
     <p className="example-cap"><b>{undot(c.title_en)}</b> {c.caption_en}</p>
    </div>
    <ol className="results-cities">{s.cities.map((m,k)=><li key={m.city} className={k===ci?'on':''}>
     <button type="button" aria-pressed={k===ci} onClick={()=>setT(k*2+1)}>
      <span className="rc-name"><b>{cityName(m.city)}</b><small>{m.year} imagery, {/review/i.test(m.measurement_role)?'reviewed map':'model map'}</small></span>
      <span className="rc-share"><b>{m.coverage_display}</b><small>of observed roof area</small></span>
      <span className="bar-track"><i style={{width:`${m.coverage_percent/max*100}%`}}/></span>
      <span className="rc-area">{int(m.pv_m2)} m² mapped in {m.districts} districts</span>
     </button>
     <a className="rc-open" href={`#/city/${m.city}/solar`}>Open map <ArrowUpRight size={15}/></a>
    </li>)}</ol>
   </>}}</SolarStep>;
});

const PLACE_MODES=['img','out'] as const;
/** Step 10: six places as stills (not live maps): three accepted maps beside three preliminary samples. */
export const SolarPlaces=memo(function SolarPlaces(){
 const ref=useRef<HTMLElement>(null),[mode,setMode]=useState<'img'|'out'>('img');
 useAutoAdvance(ref,()=>setMode(m=>m==='img'?'out':'img'),{ms:3400,idleMs:6000});
 useDeckViews(2,PLACE_MODES.indexOf(mode),i=>setMode(PLACE_MODES[i]));
 return <SolarStep sref={ref} id="solar-places" label="Solar in different places" text={<StoryText title="Solar in different places" more="solar-routes"/>}>{s=><>
   <div className="figure-bar"><Seg label="Show" value={mode} onChange={setMode} options={[['img','Imagery'],['out','PV overlay']]}/><Swatches items={[[TEAL,'Mapped or predicted PV']]}/></div>
   <ol className="places-grid">{s.chapters.solar_places.map(id=>{const c=s.cases.get(id)!,state=solarState(c.city),name=cityName(c.city);
    return <li key={id} title={c.caption_en}>
     <Pair base={img(c.assets.rgb,`${name}, ${c.year} aerial imagery`)} over={img(c.assets.overlay,`${name}: ${c.caption_en}`)} top={mode==='out'}>
      <span className={`place-tag ${state}`}>{state==='measured'?'Accepted map':'Preliminary'}</span></Pair>
     <div className="sample-head"><b>{name}</b><span>{scopeLine(c)}</span></div>
    </li>})}</ol>
  </>}</SolarStep>;
});

/** Step 11: real confusions: a blue covering, cross-braced glazing, and an array the original map missed. */
const ERRORS:Record<string,{tag:string;note:string;left:[string,string];right:[string,string];count:(c:SolarCase)=>string}>={
 'phl-blue-cover':{tag:'Material',note:'A blue roof covering reads as panel glass.',left:['rgb','Image'],right:['v1_overlay','V1 prediction'],count:c=>`${int(c.v1_positive_pixels??0)} px marked; reviewer: not PV`},
 'phl-glass':{tag:'Geometry',note:'A grid with diagonal braces resembles module rows.',left:['rgb','Image'],right:['v2_overlay','V2 prediction'],count:c=>`${int(c.v2_positive_pixels??0)} px marked by V2 (V1: ${int(c.v1_positive_pixels??0)}); reviewer: not PV`},
 'sf-missed-array':{tag:'Missed',note:'The original map marked nothing on this array.',left:['before_review_overlay','Original map'],right:['overlay','Added in review'],count:c=>`${int(c.full_reviewed_site_mapped_pixels?.original??0)} px before review, ${int(c.full_reviewed_site_mapped_pixels?.corrected??0)} px after, across the site`},
};
export const SolarErrors=memo(function SolarErrors(){
 return <SolarStep id="solar-errors" label="What confuses the model" text={<StoryText title="What confuses the model?" more="errors">
   <p>Look-alike materials and grids, and arrays the model missed.</p>
  </StoryText>}>{s=><>
   <ol className="error-cases">{s.chapters.solar_errors.map(id=>{const c=s.cases.get(id)!,e=ERRORS[id];if(!e)return null;const L=c.assets[e.left[0]],R=c.assets[e.right[0]];
    return <li key={id}>
     <div className="error-pair">{[[L,e.left[1]],[R,e.right[1]]].map(([a,l])=>a&&<div key={l as string} className="error-img"><Still {...img(a as Asset,`${l}, ${cityName(c.city)} ${c.year}`)}/><span>{l as string}</span></div>)}</div>
     <div className="error-text"><span className="error-tag">{e.tag}</span><b>{undot(c.title_en)}</b><p className="error-note">{e.note}</p><p className="error-count">{cityName(c.city)} {c.year}: {e.count(c)}</p></div></li>})}</ol>
   <Swatches items={[[TEAL,'Model prediction'],[GOLD,'Added in review']]}/>
  </>}</SolarStep>;
});

/** Step 12: object review and labels: #404 confirmed, #337 uncertain, and a hard negative, along the label chain. */
const DECISION={pv_visible:['PV','pv'],non_pv_visible:['Not PV','non'],uncertain:['Uncertain','unsure']} as const;
const SPLIT:Record<string,string>={train:'Training',valid:'Validation',test:'Test'};
export const SolarLabels=memo(function SolarLabels(){
 return <SolarStep id="solar-labels" label="Review, annotate, retrain" text={<SolarLabelsText/>}>{s=>{
  const v=s.vlm;
  return <>
    <div className="label-chain">
    <ol className="review-flow" aria-label="Label chain"><li>U-Net candidate</li><li>Object decision</li><li>Pixel label</li><li>Local training and evaluation</li></ol>
    <ol className="label-rows">{s.chapters.solar_annotation.filter(id=>id!==v.case).map(id=>{const c=s.cases.get(id)!,[word,cls]=DECISION[c.object_decision??'uncertain'],lab=c.assets.label_overlay??c.assets.overlay;
     return <li key={id}>
      <div className="error-img"><Still {...img(c.assets.rgb,`Candidate ${c.review_rank}, original image`)}/><span>Original</span></div>
      <span className="label-arrow" aria-hidden="true">→</span>
      <div className="error-img"><Still {...img(lab,lab.role??'Label')}/><span>{c.assets.label_overlay?'Label':'Located, unlabelled'}</span></div>
      <div className="label-decision"><span className={`decision ${cls}`}>{word}</span><small>Rank {c.review_rank}, {c.reviewer==='user'?'user decision':c.reviewer}, {c.object_decision==='uncertain'?'held out of scoring':(SPLIT[c.split_assignment??'']??c.split_assignment)?.toLowerCase()}</small><p>{labelNote(c)}</p></div>
     </li>})}</ol>
    </div>
   <Swatches items={[[GOLD,'Traced PV interior'],[ORANGE,'Reviewed background'],[TEAL,'Model prediction']]}/>
  </>}}</SolarStep>;
});
function SolarLabelsText(){
 const s=useSolarStory(),l=s.state==='ready'?s.story.labels:null;
 return <StoryText title="Review, annotate, retrain" more="labels">
  <p>A person settles each hard case. Panel interiors and background are traced separately; uncertain objects stay unscored.</p>
  {l&&<p className="story-stats"><b>{int(l.original_reviewed_candidates)}</b> candidates reviewed, <b>{l.human_rereviewed_uncertain_objects}</b> re-reviewed by the user: {l.object_label_counts.pv_visible} PV, {l.object_label_counts.non_pv_visible} not PV, {l.object_label_counts.uncertain} uncertain</p>}
 </StoryText>;
}

/** Step 13: the separate vision–language model pilot on previously reviewed development cases, with its real material mistake. It changed no
 *  labels and no map, which the figure states with its counts. */
export const SolarVlm=memo(function SolarVlm(){
 return <SolarStep id="solar-vlm" label="Vision–language model pilot" text={<SolarVlmText/>}>{s=>{
  const v=s.vlm,vc=s.cases.get(v.case)!;
  return <div className="vlm-layout">
   <div className="vlm-imgs"><div className="error-img"><Still {...img(vc.assets.overlay,'Boxed image shown to the vision–language model')}/><span>Prompt image</span></div>{vc.assets.detail&&<div className="error-img"><Still {...img(vc.assets.detail,'Enlarged detail shown to the model')} className="detail"/><span>Detail</span></div>}</div>
   <div className="vlm-side">
    <div className="vlm-verdict"><span><small>Model said</small><span className="decision pv">{vc.model_decision??'PV'}</span></span><span><small>Earlier human review</small><span className="decision non">Not PV</span></span></div>
    <dl className="vlm-numbers"><div><dt>Exact matches</dt><dd>{v.exact_matches}</dd></div><div><dt>Sent to review</dt><dd>{v.escalated}</dd></div><div><dt>Non-PV called PV</dt><dd>{v.clear_non_pv_accepted_as_pv}</dd></div></dl>
    <p className="vlm-foot">{v.cases} previously reviewed development cases. {v.changed_labels||v.changed_city_results?'Labels changed.':'Labels and maps unchanged.'}</p>
   </div>
  </div>}}</SolarStep>;
});
function SolarVlmText(){
 const s=useSolarStory(),v=s.state==='ready'?s.story.vlm:null;
 return <StoryText title="Can a vision model review?" more="vlm">
  <p>A separate pilot on {v?.cases??32} development cases a person had already reviewed.</p>
 </StoryText>;
}
function labelNote(c:SolarCase){
 if(c.object_decision==='uncertain')return 'No training or test target was created.';
 if(c.object_decision==='pv_visible')return `An AI-assisted trace supplied ${int(c.supervision?.positive_px??0)} training pixels.`;
 return `${int(c.supervision?.background_px??0)} flagged pixels became scored background.`;
}

/** Step 14: two Philadelphia model versions on one development test image, and the separate held-out DFW evaluation. */
export const BeforeAfter=memo(function BeforeAfter(){
 return <SolarStep id="before-after" label="Before and after" text={<StoryText title="Before and after" more="before-after">
   <p>Two Philadelphia models on one development test image, and a held-out test in Dallas–Fort Worth.</p>
   <p className="story-fine">The gain comes from the combined local workflow: local labels, fine-tuning and a threshold chosen on validation.</p>
  </StoryText>}>{s=><BeforeAfterFigure s={s}/>}</SolarStep>;
});
function BeforeAfterFigure({s}:{s:SolarStory}){
 const b=s.beforeAfter,c=s.cases.get(b.image_case)!,d=s.dfw,[base,local]=d.series;
 return <>
  <div className="ba-compare">
   <Compare name="Philadelphia development test image" labels={['V1','V2']} a={img(c.assets.v1_overlay,`${undot(b.v1.name)} prediction`)} b={img(c.assets.v2_overlay,`${undot(b.v2.name)} prediction`)}/>
   <div className="ba-meta">
    <div className="error-img"><Still {...img(c.assets.label_overlay,'Reference: traced PV interiors')}/><span>Reference</span></div>
    <dl><div><dt>{undot(b.v1.name)}</dt><dd>{int(c.v1_positive_pixels??0)} px</dd></div><div><dt>{undot(b.v2.name)}</dt><dd>{int(c.v2_positive_pixels??0)} px</dd></div><div><dt>Reference (AI-traced)</dt><dd>{int(c.supervision?.positive_px??0)} px</dd></div></dl>
    <span className="split-tag">Development test image, {cityName(c.city)} {c.year}</span>
   </div>
  </div>
  <div className="dfw-chart">
   <div className="bars-head"><b>Dallas–Fort Worth, {d.sites} held-out sites</b><span>{d.reference_positive_sites} with PV, {d.reference_negative_sites} without</span></div>
   <div className="dfw-groups">{(['precision','recall','iou'] as const).map(k=><div key={k} className="dfw-group"><span className="dfw-label">{k==='iou'?'IoU':k[0].toUpperCase()+k.slice(1)}</span>
    {[base,local].map((x,i)=><div key={x.label} className={`dfw-bar ${i?'local':'base'}`}><span className="bar-track"><i style={{width:`${x[k]*100}%`}}/></span><b>{pct(x[k],2)}</b></div>)}</div>)}</div>
   <Swatches items={[['#8d949c',`Shared baseline (threshold ${base.threshold})`],['#8bebaa',`Local DFW model (threshold ${local.threshold})`]]}/>
   <p className="story-fine">{d.train_sites} training and {d.validation_sites} validation sites. {d.selection}</p>
  </div>
 </>;
}

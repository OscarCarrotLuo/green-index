import {memo,useRef,useState} from 'react';
import {useAutoAdvance} from '../useAutoAdvance';
import {useDeckViews} from '../Deck';
import {useScoreFeed} from '../useScoreFeed';
import {cities} from '../data';
import {BASE,useVegStory} from './useStory';
import {vegAsset,type Asset,type VegStory} from './storyModel';
import {Compare,DistrictMap,Pair,Seg,Still,StoryPending,StoryText,VegetationOnly} from './parts';

// Steps 5–7: Philadelphia from imagery to districts, four cities side by side, and the check against the official reference.
// Every picture is an existing export, shown at its own registration; numbers come from the vegetation story manifest or the score feed.
// Each step's views (imagery and classes, or the three held-out windows) change on their own, with the buttons, and with the scroll gesture.

const CLASS_COLOR:Record<string,string>={'Other land':'#747a76','Tree canopy':'#28734c','Grass / shrub':'#afc76b','Water':'#6f9eb8'};
const img=(a:Asset,alt:string,pixel=false)=>({src:vegAsset(BASE,a),alt,width:a.width,height:a.height,pixel});
const pc=(v:number,d=1)=>`${v.toFixed(d)}%`;
/** The model's display name without its course-lab reference. */
const modelName=(m:string)=>m.replace(/\s*\(Lab \d+\)/i,'');

function ClassLegend({classes}:{classes:string[]}){
 return <ul className="class-legend">{classes.map(c=><li key={c}><i style={{background:CLASS_COLOR[c]??'#888'}}/>{c}</li>)}</ul>;
}

const I2D=['rgb','unet'] as const,CITY_MODES=['rgb','veg'] as const;
/** Step 5: one held-out Philadelphia window as imagery and as the U-Net's classes, beside the four-stage process. */
export const ImageToDistrict=memo(function ImageToDistrict(){
 const s=useVegStory(),ref=useRef<HTMLElement>(null);
 const [mode,setMode]=useState<'rgb'|'unet'>('rgb');
 useAutoAdvance(ref,()=>setMode(m=>m==='rgb'?'unet':'rgb'),{ms:3400,idleMs:6000,enabled:s.state==='ready'});
 useDeckViews(2,I2D.indexOf(mode),i=>setMode(I2D[i]));
 return <section ref={ref} className="story story-i2d" aria-label="From image to district">
  <StoryText title="From image to district" more="vegetation"/>
  <figure className="story-figure glass i2d-figure">{s.state!=='ready'?<StoryPending state={s.state}/>:<ImageToDistrictFigure story={s.story} mode={mode} setMode={setMode}/>}</figure>
 </section>;
});
function ImageToDistrictFigure({story,mode,setMode}:{story:VegStory;mode:'rgb'|'unet';setMode:(m:'rgb'|'unet')=>void}){
 const c=story.cases[0],p=story.pipeline,[hover,setHover]=useState<{name:string;value:number}|null>(null);
 return <>
  <div className="i2d-main">
   <Pair base={img(c.assets.rgb,'NAIP 2017 aerial image of a held-out Philadelphia test window')} over={img(c.assets.unet,'U-Net classes for the same window',true)} top={mode==='unet'}/>
   <div className="figure-bar"><Seg label="Show" value={mode} onChange={setMode} options={[['rgb','Imagery'],['unet','U-Net classes']]}/><span>Held-out test window, {c.assets.rgb.width} × {c.assets.rgb.height} m</span></div>
  </div>
  <ol className="pipeline">
   <li><span className="pipe-n">1</span><div><b>Imagery</b><small>NAIP {c.year}, RGB + near-infrared, {p.analysis_resolution_m} m</small></div><Still {...img(c.assets.rgb,'')} className="pipe-thumb"/></li>
   <li><span className="pipe-n">2</span><div><b>Model</b><small>{modelName(p.model)}</small></div><UNetGlyph/></li>
   <li><span className="pipe-n">3</span><div><b>Classes</b><ClassLegend classes={p.classes}/></div></li>
   <li className="pipe-districts"><span className="pipe-n">4</span><div><b>Districts</b><small aria-live="polite">{hover?<>{hover.name}: {pc(hover.value)} vegetation</>:<>{p.district_count} planning districts, {pc(story.quality.unet.vegetation_pct)} citywide</>}</small></div>
    <DistrictMap path={p.districts} hover={hover} onHover={setHover}/></li>
  </ol>
 </>;
}
/** A schematic U-Net: encoder down, decoder up, skip links across (not the trained network's exact layer sizes). */
function UNetGlyph(){
 const down=[[4,6,30],[16,14,22],[28,20,14]],up=[[52,20,14],[64,14,22],[76,6,30]];
 return <svg className="unet-glyph" viewBox="0 0 92 44" role="img" aria-label="Schematic U-Net"><title>Schematic U-Net (illustrative, not to scale)</title>
  {[...down,...up].map(([x,y,h],i)=><rect key={i} x={x} y={y} width="8" height={h} rx="1.5"/>)}<rect x="40" y="26" width="8" height="10" rx="1.5" className="core"/>
  {down.map(([x,y,h],i)=><line key={i} x1={x+8} y1={y+h/2} x2={up[2-i][0]} y2={y+h/2} className="skip"/>)}
 </svg>;
}

/** Step 6: one local sample per city, imagery and vegetation switched together; the numbers describe all observed city land. */
export const CitiesSideBySide=memo(function CitiesSideBySide(){
 const s=useVegStory(),feed=useScoreFeed(),ref=useRef<HTMLElement>(null);
 const [mode,setMode]=useState<'rgb'|'veg'>('rgb');
 useAutoAdvance(ref,()=>setMode(m=>m==='rgb'?'veg':'rgb'),{ms:3400,idleMs:6000,enabled:s.state==='ready'});
 useDeckViews(2,CITY_MODES.indexOf(mode),i=>setMode(CITY_MODES[i]));
 const rows=feed.state==='ready'?feed.scores.rows:[];
 return <section ref={ref} className="story story-cities" aria-label="Vegetation in four cities">
  <StoryText title="Cities side by side" more="cities"/>
  <figure className="story-figure glass cities-figure">{s.state!=='ready'?<StoryPending state={s.state}/>:<>
   <div className="figure-bar"><Seg label="Show" value={mode} onChange={setMode} options={[['rgb','Imagery'],['veg','Vegetation']]}/><ul className="class-legend"><li><i style={{background:CLASS_COLOR['Tree canopy']}}/>Tree canopy</li><li><i style={{background:CLASS_COLOR['Grass / shrub']}}/>Grass / shrub</li></ul></div>
   <ol className="city-samples">{s.story.samples.map(x=>{
    const row=rows.find(r=>r.city===x.city),m=x.city_metrics;
    const green=row?.measures.green_cover_pct??m.green_cover_pct,tree=row?.measures.tree_cover_pct??m.tree_cover_pct,rank=row?.rank??m.green_rank;
    const name=cities.find(c=>c.id===x.city)?.name??x.name,rgb=img(x.assets.rgb,`${name}, ${x.year} aerial imagery: ${x.caption_en}`);
    return <li key={x.id}>
     <div className="pair" style={{aspectRatio:`${rgb.width}/${rgb.height}`}}><Still {...rgb}/>
      {x.city==='philadelphia'?<VegetationOnly src={vegAsset(BASE,x.assets.prediction)} width={x.assets.prediction.width} height={x.assets.prediction.height} alt={`${name} vegetation classes`} on={mode==='veg'}/>
       :<Still {...img(x.assets.prediction,`${name} vegetation classes`,true)} className={`pair-top ${mode==='veg'?'on':''}`}/>}</div>
     <div className="sample-head"><b>{name}</b><span>{x.year} imagery</span></div>
     <p className="sample-cap">{x.caption_en}</p>
     <dl className="sample-metrics"><div><dt>Green cover</dt><dd>{green!=null?pc(green):'—'}</dd></div><div><dt>Tree canopy</dt><dd>{tree!=null?pc(tree):'—'}</dd></div><div><dt>Rank</dt><dd>{rank??'—'}<small> / 16</small></dd></div></dl>
    </li>})}</ol></>}
  </figure>
 </section>;
});

/** Step 7: the official reference and the U-Net on the same held-out window, and the agreement scores on all 24 held-out blocks. Left alone,
 *  the three held-out windows take turns; their thumbnails sit at the foot of the scores column. */
export const Validation=memo(function Validation(){
 const s=useVegStory(),q=s.state==='ready'?s.story.quality:null,ref=useRef<HTMLElement>(null),[i,setI]=useState(0),n=s.state==='ready'?s.story.cases.length:1;
 useAutoAdvance(ref,()=>setI(k=>(k+1)%n),{ms:4200,idleMs:6000,enabled:s.state==='ready'});
 useDeckViews(n,i,setI);
 return <section ref={ref} className="story story-validation" aria-label="Vegetation validation">
  <StoryText title="How well does it match?" more="validation">
   <p>Philadelphia's {q?.reference_product_year??2018} official land cover against the U-Net, on {q?.test_spatial_blocks??24} held-out spatial blocks.</p>
  </StoryText>
  <figure className="story-figure glass validation-figure">{s.state!=='ready'?<StoryPending state={s.state}/>:<ValidationFigure story={s.story} i={Math.min(i,n-1)} setI={setI}/>}</figure>
 </section>;
});
function ValidationFigure({story,i,setI}:{story:VegStory;i:number;setI:(i:number)=>void}){
 const c=story.cases[i],q=story.quality;
 const binary=order(q.binary_vegetation_iou),four=order(q.four_class_mean_iou);
 return <>
  <div className="val-compare">
   <Compare key={c.id} name={`Held-out window ${i+1}`} labels={[`Reference ${c.reference_year}`,'U-Net']} a={img(c.assets.reference,`Official ${c.reference_year} land-cover reference`,true)} b={img(c.assets.unet,'U-Net classes for the same window',true)}/>
   <div className="figure-bar"><ClassLegend classes={story.pipeline.classes}/></div>
  </div>
  <div className="val-metrics">
   <Bars title="Vegetation vs. everything else" unit="IoU" rows={binary}/>
   <Bars title="Four classes" unit="mean IoU" rows={[...four,{name:'NDVI',value:null}]}/>
   <p className="takeaway">{q.takeaway_en}</p>
   <div className="scene-picker" role="group" aria-label="Held-out window">{story.cases.map((x,k)=><button key={x.id} type="button" aria-pressed={k===i} className={k===i?'on':''} onClick={()=>setI(k)} aria-label={`Held-out window ${k+1}`}><Still {...img(x.assets.rgb,'')}/></button>)}</div>
  </div>
 </>;
}
const ORDER=['U-Net','NDVI','Random Forest'];
const order=(rows:{name:string;value:number}[])=>[...rows].sort((a,b)=>ORDER.indexOf(a.name)-ORDER.indexOf(b.name));
/** Horizontal bars on a full 0–1 axis (so small differences stay small); the highest value in the group is emphasised. */
function Bars({title,unit,rows}:{title:string;unit:string;rows:{name:string;value:number|null}[]}){
 const best=Math.max(...rows.map(r=>r.value??-1));
 return <div className="bars"><div className="bars-head"><b>{title}</b><span>{unit} (0–1)</span></div>
  <ol>{rows.map(r=><li key={r.name} className={r.value===best?'best':''}><span>{r.name}</span><span className="bar-track">{r.value!=null&&<i style={{width:`${r.value*100}%`}}/>}</span><b>{r.value!=null?r.value.toFixed(4).replace(/^0/,''):<small>vegetation only</small>}</b></li>)}</ol>
 </div>;
}

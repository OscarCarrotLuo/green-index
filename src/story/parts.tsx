import {useEffect,useRef,useState,type CSSProperties,type ReactNode} from 'react';
import {ArrowUpRight} from 'lucide-react';
import {cachedJSON,mapDistricts} from '../displayGeometry';
import {BASE} from './useStory';

/** A story step's text column: one headline, a line or two, and a link to the step's section in Methodology (where the detailed
 *  method, definitions and further cases live). The deck animates it separately from the figure. */
export function StoryText({title,more,children}:{title:ReactNode;more?:string;children?:ReactNode}){
 return <div className="story-text"><h2>{title}</h2>{children}{more&&<a className="story-more" href={`#/method/${more}`}>Methodology<ArrowUpRight size={14}/></a>}</div>;
}
/** Shown in place of a figure while its evidence manifest is loading or not yet released (nothing is estimated in the meantime). */
export function StoryPending({state}:{state:'pending'|'error'}){
 return <div className="story-pending">{state==='error'?'These materials could not be loaded.':'Materials are being prepared.'}</div>;
}
/** A small segmented switch (pressed buttons). */
export function Seg<T extends string>({value,options,onChange,label}:{value:T;options:readonly (readonly [T,string])[];onChange:(v:T)=>void;label:string}){
 return <div className="seg" role="group" aria-label={label}>{options.map(([v,l])=><button key={v} type="button" aria-pressed={value===v} className={value===v?'on':''} onClick={()=>onChange(v)}>{l}</button>)}</div>;
}
type Img={src:string;alt:string;width:number;height:number;pixel?:boolean};
/** An exported image at its own aspect ratio, decoded off the main thread; masks and class maps keep hard pixel edges. */
export function Still({src,alt,width,height,pixel,className}:Img&{className?:string}){
 return <img className={`${className??''} ${pixel?'pixel':''}`} src={src} alt={alt} width={width} height={height} loading="lazy" decoding="async" draggable={false}/>;
}
/** Two registered images of the same window, stacked; the top one fades in when `top` is true. */
export function Pair({base,over,top,children}:{base:Img;over:Img;top:boolean;children?:ReactNode}){
 return <div className="pair" style={{aspectRatio:`${base.width}/${base.height}`}}>
  <Still {...base}/><Still {...over} className={`pair-top ${top?'on':''}`}/>{children}
 </div>;
}
/** A draggable divider between two registered images of the same window: `a` shows left of the divider, `b` right of it. The control is a
 *  native range input, so it works with a pointer, touch and the arrow keys. */
export function Compare({a,b,labels,name}:{a:Img;b:Img;labels:[string,string];name:string}){
 const [x,setX]=useState(50);
 return <div className="compare" style={{aspectRatio:`${a.width}/${a.height}`,'--x':`${x}%`} as CSSProperties}>
  <Still {...a}/><Still {...b} className="compare-top"/>
  <span className="compare-line" aria-hidden="true"><i/></span>
  <span className="compare-label left" aria-hidden="true">{labels[0]}</span><span className="compare-label right" aria-hidden="true">{labels[1]}</span>
  <input type="range" min={0} max={100} step={1} value={x} onChange={e=>setX(Number(e.target.value))} aria-label={`${name}: drag to compare ${labels[0]} (left) with ${labels[1]} (right)`}/>
 </div>;
}

/** Philadelphia's class export paints every class, the other cities' exports only vegetation. For side-by-side reading, this draws the
 *  Philadelphia export the same way at display time (tree and grass/shrub over the photo, other land and water left clear). The exported
 *  file itself is unchanged. */
const TREE=[40,115,76],GRASS=[175,199,107];
export function VegetationOnly({src,width,height,alt,on}:{src:string;width:number;height:number;alt:string;on:boolean}){
 const ref=useRef<HTMLCanvasElement>(null);
 useEffect(()=>{const img=new Image();img.decoding='async';img.src=src;let live=true;
  img.onload=()=>{const c=ref.current;if(!live||!c)return;const g=c.getContext('2d',{willReadFrequently:true});if(!g)return;g.drawImage(img,0,0);
   const d=g.getImageData(0,0,width,height),p=d.data;
   for(let i=0;i<p.length;i+=4){const veg=(p[i]===TREE[0]&&p[i+1]===TREE[1]&&p[i+2]===TREE[2])||(p[i]===GRASS[0]&&p[i+1]===GRASS[1]&&p[i+2]===GRASS[2]);p[i+3]=veg?235:0}
   g.putImageData(d,0,0)};
  return()=>{live=false}},[src,width,height]);
 return <canvas ref={ref} className={`pair-top pixel ${on?'on':''}`} width={width} height={height} role="img" aria-label={alt}/>;
}

type Ring=number[][];type Geom={type:'Polygon';coordinates:Ring[]}|{type:'MultiPolygon';coordinates:Ring[][]};
type District={id:string;name:string;value:number;d:string};
/** Philadelphia's 18 planning districts shaded by the model's vegetation share (the display geometry file; values are its properties). */
export function DistrictMap({path,onHover,hover}:{path:string;onHover:(d:{name:string;value:number}|null)=>void;hover:{name:string}|null}){
 const [districts,setDistricts]=useState<{list:District[];min:number;max:number}|null>(null);
 useEffect(()=>{const ctrl=new AbortController(),url=`${BASE}${path}`.replace(/districts-display\.geojson\.gz$/,'districts.geojson');
  mapDistricts(url,ctrl.signal,u=>cachedJSON(u,()=>fetch(u,{signal:ctrl.signal}).then(r=>r.json()))).then(raw=>{
   const fc=raw as {features:{properties:{id:string;name:string;model_vegetation_pct:number};geometry:Geom}[]};
   const polys=(g:Geom)=>g.type==='Polygon'?[g.coordinates]:g.coordinates;
   let x0=Infinity,x1=-Infinity,y0=Infinity,y1=-Infinity;const k=Math.cos(40*Math.PI/180);
   for(const f of fc.features)for(const p of polys(f.geometry))for(const [x,y] of p[0]){x0=Math.min(x0,x*k);x1=Math.max(x1,x*k);y0=Math.min(y0,y);y1=Math.max(y1,y)}
   const s=200/Math.max(x1-x0,y1-y0),ox=(200-(x1-x0)*s)/2,oy=(200-(y1-y0)*s)/2;
   const ring=(r:Ring)=>'M'+r.map(([x,y])=>`${(ox+(x*k-x0)*s).toFixed(1)} ${(oy+(y1-y)*s).toFixed(1)}`).join('L')+'Z';
   const list=fc.features.map(f=>({id:f.properties.id,name:f.properties.name,value:f.properties.model_vegetation_pct,d:polys(f.geometry).map(p=>p.map(ring).join('')).join('')}));
   const vals=list.map(d=>d.value);setDistricts({list,min:Math.min(...vals),max:Math.max(...vals)});
  }).catch(()=>{});
  return()=>ctrl.abort()},[path]);
 if(!districts)return <div className="district-map" aria-hidden="true"/>;
 const shade=(v:number)=>{const t=(v-districts.min)/(districts.max-districts.min||1);return `color-mix(in oklab, #8bebaa ${Math.round(18+t*82)}%, #17221d)`};
 return <svg className="district-map" viewBox="0 0 200 200" role="img" aria-label="Philadelphia's 18 planning districts shaded by model vegetation share" onMouseLeave={()=>onHover(null)}>
  {districts.list.map(d=><path key={d.id} d={d.d} fill={shade(d.value)} className={hover?.name===d.name?'on':''} onMouseEnter={()=>onHover({name:d.name,value:d.value})}><title>{`${d.name}: ${d.value.toFixed(1)}% vegetation`}</title></path>)}
 </svg>;
}

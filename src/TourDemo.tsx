import {useEffect,useRef,useState} from 'react';
import maplibregl,{type Map} from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import {vegetationBase} from './philadelphia/assets';
import {useVegetation3d,addVeg3d,showVeg3d,tileTemplate} from './philadelphia/vegetation3d';

// A looping camera tour over Philadelphia's schematic 3D vegetation: Center City (City Hall, Rittenhouse, Logan Square) and University City
// (Penn, Drexel, 30th Street). Same layers as the city page's 3D view: official building heights, trees placed from the U-Net canopy tiles near
// the view, and the class raster on the ground. The map is not interactive; the camera moves only while `active` (the section is on screen).
const LOOP:[number,number][]=[
 [-75.1636,39.9526],[-75.1668,39.9506],[-75.1720,39.9496],[-75.1790,39.9508],[-75.1858,39.9517],[-75.1937,39.9522],
 [-75.1990,39.9536],[-75.1945,39.9566],[-75.1880,39.9562],[-75.1820,39.9557],[-75.1745,39.9575],[-75.1700,39.9579],[-75.1665,39.9557],
];
const LOOP_SECONDS=96,ZOOM=15.7,PITCH=62;
/** The tour redraws every frame, so it draws fewer trees than the city page (25k against 60k), at most 1.5× pixel density and about 30 frames a second. */
const TOUR_TREES=25000,FRAME_MS=1000/30;
const TILE_BOUNDS:[number,number,number,number]=[-75.28285869699164,39.866047965712305,-74.95529830814952,40.138558127925286];

/** Closed Catmull–Rom curve through the loop: position at phase u ∈ [0, 1). */
function along(u:number):[number,number]{
 const n=LOOP.length,f=((u%1)+1)%1*n,i=Math.floor(f),t=f-i,p=(k:number)=>LOOP[(i+k+n)%n];
 const [p0,p1,p2,p3]=[p(-1),p(0),p(1),p(2)],c=(a:number,b:number,c2:number,d:number)=>.5*(2*b+(-a+c2)*t+(2*a-5*b+4*c2-d)*t*t+(-a+3*b-3*c2+d)*t*t*t);
 return [c(p0[0],p1[0],p2[0],p3[0]),c(p0[1],p1[1],p2[1],p3[1])];
}
/** Heading (degrees, clockwise from north) of travel at phase u, from a point a little ahead. */
function heading(u:number){
 const [x0,y0]=along(u),[x1,y1]=along(u+.012),k=Math.cos(y0*Math.PI/180);
 return Math.atan2((x1-x0)*k,y1-y0)*180/Math.PI;
}

export default function TourDemo({active}:{active:boolean}){
 const container=useRef<HTMLDivElement>(null),map=useRef<Map|null>(null),[ready,setReady]=useState(false),[error,setError]=useState('');
 const {summary,error:summaryError}=useVegetation3d(true,'philadelphia');
 useEffect(()=>{
  if(!container.current)return;
  let m:Map;
  try{m=new maplibregl.Map({container:container.current,interactive:false,attributionControl:{compact:true},pixelRatio:Math.min(devicePixelRatio||1,1.5),center:LOOP[0],zoom:ZOOM,pitch:PITCH,bearing:heading(0),maxPitch:70,
   style:{version:8,sources:{
    imagery:{type:'raster',tiles:['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'],tileSize:256,maxzoom:19,attribution:'Context imagery © Esri, Maxar, Earthstar Geographics'},
    classes:{type:'raster',tiles:[tileTemplate(`${vegetationBase}/tiles/{z}/{x}/{y}.png`)],tileSize:256,minzoom:10,maxzoom:15,bounds:TILE_BOUNDS,attribution:'U-Net classes from 2017 NAIP'}},
    layers:[{id:'background',type:'background',paint:{'background-color':'#1b222b'}},
     {id:'imagery',type:'raster',source:'imagery',paint:{'raster-opacity':.6,'raster-saturation':-.3}},
     {id:'classes',type:'raster',source:'classes',paint:{'raster-opacity':.62,'raster-resampling':'nearest'}}]}})}
  catch{setError('The 3D tour needs WebGL.');return}
  // The credit stays a compact info button over the tour (it opens on click), so it never covers the caption.
  map.current=m;m.once('style.load',()=>setReady(true));m.once('load',()=>container.current?.querySelector('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show'));
  return()=>{m.remove();map.current=null;setReady(false)};
 },[]);
 // Buildings and trees join once the 3D summary is loaded.
 useEffect(()=>{const m=map.current;if(!m||!ready||!summary)return;try{addVeg3d(m,summary,TOUR_TREES);showVeg3d(m,true)}catch{setError('The 3D layers could not load.')}},[ready,summary]);
 // The camera moves along the loop at constant speed while the section is on screen and the page is visible; reduced motion keeps it still.
 const phase=useRef(0);
 useEffect(()=>{const m=map.current;if(!m||!ready||!active||matchMedia('(prefers-reduced-motion: reduce)').matches)return;
  let frame=0,last=0,bearing=m.getBearing();
  const step=(time:number)=>{frame=requestAnimationFrame(step);if(document.hidden){last=0;return}
   if(last&&time-last<FRAME_MS-1)return;
   const dt=last?Math.min(.1,(time-last)/1000):0;last=time;phase.current=(phase.current+dt/LOOP_SECONDS)%1;
   // Ease the heading so turns read smoothly rather than snapping at each waypoint.
   const target=heading(phase.current);let d=((target-bearing+540)%360)-180;bearing+=d*Math.min(1,dt*1.6);
   m.jumpTo({center:along(phase.current),bearing,zoom:ZOOM,pitch:PITCH})};
  frame=requestAnimationFrame(step);return()=>cancelAnimationFrame(frame)},[ready,active]);
 return <><div ref={container} className="tour-map" aria-label="3D tour of Center City and University City, Philadelphia"/>
  {(error||summaryError)&&<div className="map-loading">{error||summaryError}</div>}</>;
}

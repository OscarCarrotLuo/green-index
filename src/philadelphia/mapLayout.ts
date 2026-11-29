import type {Map} from 'maplibre-gl';
export type Bounds=[[number,number],[number,number]];
type Padding={top:number;bottom:number;left:number;right:number};
const CITY:Bounds=[[-75.283,39.866],[-74.954,40.139]];
/** Space the docked results panel, heading and lens rail leave for the city. */
export function mapPadding(map:Map):Padding{
 const container=map.getContainer(),width=container.clientWidth;
 if(container.closest('.lens-satellite'))return {top:120,bottom:100,left:24,right:24};
 // The city's north edge clears the bottom of the page title.
 if(width<1000)return {top:150,bottom:168,left:24,right:24};
 const page=Math.min(80,Math.max(28,width*.045)),panel=width<1100?360:400;
 return {top:154,bottom:128,left:page+60,right:panel+page+48};
}
/** The legend card's top and right edges within the map: measured once drawn, otherwise estimated from its place above the lens rail. */
function legendEdges(map:Map){
 const container=map.getContainer(),stage=container.closest('.phl-workspace');
 if(!stage||container.closest('.lens-satellite'))return null;
 const box=container.getBoundingClientRect(),legend=stage.querySelector('.phl-legend')?.getBoundingClientRect();
 if(legend&&legend.height>0)return {top:legend.top-box.top,right:legend.right-box.left};
 const rail=stage.querySelector('.layer-rail')?.getBoundingClientRect();
 if(!rail)return null;
 const phone=box.width<1000;
 return {top:rail.top-box.top-(phone?130:126),right:rail.left-box.left+(phone?Math.min(240,box.width-44):box.width<1100?260:300)};
}
/** Keep the area above the lens rail, whose height varies with the screen. */
function clearOfRail(map:Map,base:Padding):Padding{
 const container=map.getContainer(),rail=container.closest('.phl-workspace')?.querySelector('.layer-dock')?.getBoundingClientRect();
 if(!rail||!rail.height)return base;
 const box=container.getBoundingClientRect();
 return {...base,bottom:Math.max(base.bottom,box.bottom-rail.top+12)};
}
/** Keep the area clear of the legend card: lift it above the card or move it right of it, whichever leaves the area larger. */
function clearOfLegend(map:Map,bounds:Bounds,base:Padding,maxZoom:number):Padding{
 const legend=legendEdges(map);
 if(!legend)return base;
 const gap=12,height=map.getContainer().clientHeight;
 const above={...base,bottom:Math.max(base.bottom,height-legend.top+gap)},beside={...base,left:Math.max(base.left,legend.right+gap)};
 const zoom=(padding:Padding)=>map.cameraForBounds(bounds,{padding,maxZoom})?.zoom??-Infinity;
 const a=zoom(above),b=zoom(beside);
 if(a===-Infinity&&b===-Infinity)return base;
 return b>a?beside:above;
}
type FitState={again:(()=>void)|null;own:boolean};
const fits=new WeakMap<Map,FitState>();
function fitState(map:Map):FitState{
 const known=fits.get(map);
 if(known)return known;
 const s:FitState={again:null,own:false};fits.set(map,s);
 // A camera move that is neither one of these fits nor MapLibre reacting to a resize (whose event carries the observer entries) means someone took over the view.
 map.on('movestart',e=>{if(!s.own&&!((e as unknown as Record<number,unknown>)[0] instanceof ResizeObserverEntry))s.again=null});
 // Until then the area stays framed when the map changes size: a rotated phone, a resized window.
 map.on('resize',()=>{if(s.again&&!s.own)requestAnimationFrame(()=>s.again?.())});
 return s;
}
export function fitArea(map:Map,bounds:Bounds,duration=0,maxZoom=15.5,minZoom?:number){
 const s=fitState(map);
 s.again=()=>fitArea(map,bounds,0,maxZoom,minZoom);
 s.own=true;
 try{
  // A lens change can resize the map (the phone satellite view is taller) before MapLibre notices; fit to the size on screen.
  const container=map.getContainer(),canvas=map.getCanvas();
  if(container.clientWidth!==canvas.clientWidth||container.clientHeight!==canvas.clientHeight)map.resize();
  // fitBounds already incorporates its padding; clear persistent camera padding first.
  map.setPadding({top:0,bottom:0,left:0,right:0});
  const padding=clearOfLegend(map,bounds,clearOfRail(map,mapPadding(map)),maxZoom);
  // On a narrow screen the whole area may only fit below the zoom its detail needs; centre it at that zoom instead.
  if(minZoom!=null){const cam=map.cameraForBounds(bounds,{padding,maxZoom});if(cam?.center&&cam.zoom!=null&&cam.zoom<minZoom){map.flyTo({center:cam.center,zoom:minZoom,bearing:0,pitch:0,duration});return}}
  map.fitBounds(bounds,{padding,duration,bearing:0,pitch:0,maxZoom});
 }finally{s.own=false}
}
export function fitCity(map:Map,duration=0){fitArea(map,CITY,duration)}

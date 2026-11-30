import type {Map} from 'maplibre-gl';
export type Bounds=[[number,number],[number,number]];
type Padding={top:number;bottom:number;left:number;right:number};
const CITY:Bounds=[[-75.283,39.866],[-74.954,40.139]];
/** Space the page title, side column and map tools leave for the city. */
export function mapPadding(map:Map):Padding{
 const container=map.getContainer(),width=container.clientWidth;
 // Phones: the city's north edge clears the bottom of the page title; legend and rail are cleared below.
 if(width<1000)return container.closest('.lens-satellite')?{top:120,bottom:100,left:24,right:24}:{top:150,bottom:168,left:24,right:24};
 // Desktop: every lens frames the city in the same place, left of the results panel and above the lens rail, so a lens change never moves it.
 // The city runs south-west to north-east, so the title (top left) and map tools (bottom right) sit in its empty corners.
 const page=Math.min(80,Math.max(28,width*.045)),side=width<1100?360:400;
 return {top:124,bottom:60,left:page,right:side+page+32};
}
/** Desktop: keep the city's north-west edge clear of the page heading (title and any scope line), either by moving the city right or by lowering it below the heading, whichever leaves it larger.
 *  `inset` is how far, as a share of the city's width, its outline starts in from the bounding box level with the heading's foot:
 *  about 6% for Philadelphia; 0 treats the whole box as the city. */
function clearOfTitle(map:Map,bounds:Bounds,base:Padding,maxZoom:number,inset:number):Padding{
 const container=map.getContainer(),title=container.closest('.phl-workspace')?.querySelector('.workspace-heading')?.getBoundingClientRect();
 if(!title||!title.width||container.clientWidth<1000)return base;
 const box=container.getBoundingClientRect(),gap=16,right=title.right-box.left+gap;
 const zoom=(padding:Padding)=>map.cameraForBounds(bounds,{padding,maxZoom})?.zoom;
 const z=zoom(base);
 if(z==null)return base;
 const span=(bounds[1][0]-bounds[0][0])/360*512*2**z,left=base.left+(container.clientWidth-base.left-base.right-span)/2,need=right-(left+span*inset);
 if(need<=0)return base;
 const beside={...base,left:base.left+need*2},below={...base,top:Math.max(base.top,title.bottom-box.top+gap)};
 return (zoom(beside)??-Infinity)>=(zoom(below)??-Infinity)?beside:below;
}
/** The legend card's top and right edges within the map: measured once drawn, otherwise estimated from its place above the lens rail.
 *  Only phones draw the legend on the map; on desktop it sits in the results panel. */
function legendEdges(map:Map){
 const container=map.getContainer(),stage=container.closest('.phl-stage');
 if(!stage||container.closest('.lens-satellite')||container.clientWidth>=1000)return null;
 const box=container.getBoundingClientRect(),legend=stage.querySelector('.phl-legend')?.getBoundingClientRect();
 if(legend&&legend.height>0)return {top:legend.top-box.top,right:legend.right-box.left};
 const rail=stage.querySelector('.layer-rail')?.getBoundingClientRect();
 if(!rail)return null;
 const phone=box.width<1000;
 return {top:rail.top-box.top-(phone?130:126),right:rail.left-box.left+(phone?Math.min(240,box.width-44):box.width<1100?260:300)};
}
/** Keep the area above the lens rail, whose height varies with the screen. */
function clearOfRail(map:Map,base:Padding):Padding{
 const container=map.getContainer(),rail=container.closest('.phl-stage')?.querySelector('.layer-dock')?.getBoundingClientRect();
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
/** Frame an area; `titleInset` (see clearOfTitle) marks a whole-city view that must also clear the page heading. */
export function fitArea(map:Map,bounds:Bounds,duration=0,maxZoom=15.5,minZoom?:number,titleInset?:number){
 const s=fitState(map);
 s.again=()=>fitArea(map,bounds,0,maxZoom,minZoom,titleInset);
 s.own=true;
 try{
  // A lens change can resize the map (the phone satellite view is taller) before MapLibre notices; fit to the size on screen.
  const container=map.getContainer(),canvas=map.getCanvas();
  if(container.clientWidth!==canvas.clientWidth||container.clientHeight!==canvas.clientHeight)map.resize();
  // fitBounds already incorporates its padding; clear persistent camera padding first.
  map.setPadding({top:0,bottom:0,left:0,right:0});
  const base=clearOfLegend(map,bounds,clearOfRail(map,mapPadding(map)),maxZoom),padding=titleInset!=null?clearOfTitle(map,bounds,base,maxZoom,titleInset):base;
  // On a narrow screen the whole area may only fit below the zoom its detail needs; centre it at that zoom instead.
  if(minZoom!=null){const cam=map.cameraForBounds(bounds,{padding,maxZoom});if(cam?.center&&cam.zoom!=null&&cam.zoom<minZoom){map.flyTo({center:cam.center,zoom:minZoom,bearing:0,pitch:0,duration});return}}
  map.fitBounds(bounds,{padding,duration,bearing:0,pitch:0,maxZoom});
 }finally{s.own=false}
}
export function fitCity(map:Map,duration=0){fitArea(map,CITY,duration,15.5,undefined,PHILADELPHIA_INSET)}
const PHILADELPHIA_INSET=.06;

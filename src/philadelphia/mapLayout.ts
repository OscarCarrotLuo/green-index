import type {Map} from 'maplibre-gl';
export type Bounds=[[number,number],[number,number]];
const CITY:Bounds=[[-75.283,39.866],[-74.954,40.139]];
/** Space the docked results panel, heading, legend and lens rail leave for the city. */
export function mapPadding(map:Map){
 const container=map.getContainer(),width=container.clientWidth;
 if(container.closest('.lens-satellite'))return {top:120,bottom:100,left:24,right:24};
 if(width<1000)return {top:132,bottom:168,left:24,right:24};
 const page=Math.min(80,Math.max(28,width*.045)),panel=width<1100?360:400;
 return {top:154,bottom:128,left:page+60,right:panel+page+48};
}
export function fitArea(map:Map,bounds:Bounds,duration=0,maxZoom=15.5,minZoom?:number){
 // fitBounds already incorporates its padding; clear persistent camera padding first.
 map.setPadding({top:0,bottom:0,left:0,right:0});
 const padding=mapPadding(map);
 // On a narrow screen the whole area may only fit below the zoom its detail needs; centre it at that zoom instead.
 if(minZoom!=null){const cam=map.cameraForBounds(bounds,{padding,maxZoom});if(cam?.center&&cam.zoom!=null&&cam.zoom<minZoom){map.flyTo({center:cam.center,zoom:minZoom,bearing:0,pitch:0,duration});return}}
 map.fitBounds(bounds,{padding,duration,bearing:0,pitch:0,maxZoom});
}
export function fitCity(map:Map,duration=0){fitArea(map,CITY,duration)}

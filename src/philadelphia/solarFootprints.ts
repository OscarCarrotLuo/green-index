import {useEffect,useState} from 'react';
import {researchAsset} from './assets';

export const solarFootprintBase=researchAsset('data/philadelphia/solar-footprints');
export type FootprintTiles={minzoom:number;maxzoom:number;bounds:[number,number,number,number];source_layer:string};
export function useSolarFootprints(active:boolean){
 const [tiles,setTiles]=useState<FootprintTiles|null>(null);
 useEffect(()=>{
  if(!active||tiles)return;
  const abort=new AbortController();
  fetch(`${solarFootprintBase}/summary.json`,{signal:abort.signal})
   .then(r=>{if(!r.ok)throw Error('Footprint tiles unavailable');return r.json()})
   .then(t=>{if(!abort.signal.aborted)setTiles(t)}).catch(()=>{});
  return()=>abort.abort();
 },[active,tiles]);
 return tiles;
}

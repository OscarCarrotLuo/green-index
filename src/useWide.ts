import {useEffect,useState} from 'react';
/** Desktop layout (the results panel docks beside the map and holds the legend); below it the results follow the map. */
const WIDE='(min-width:1000px)';
export function useWide(){
 const [wide,setWide]=useState(()=>window.matchMedia(WIDE).matches);
 useEffect(()=>{const q=window.matchMedia(WIDE),on=()=>setWide(q.matches);q.addEventListener('change',on);return()=>q.removeEventListener('change',on)},[]);
 return wide;
}

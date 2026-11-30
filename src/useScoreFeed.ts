import {useEffect,useState} from 'react';
import {cities} from './data';
import {SCORES_FILE,parseScores,type Scores} from './municipalScores';

export type ScoreFeed={state:'loading'}|{state:'error';message:string}|{state:'ready';scores:Scores};
// One request per page load, shared by the ranking, the homepage counts and the methodology years; a failure is retried on next use.
let pending:Promise<Scores>|null=null;
function load(){
 if(!pending){
  const p=fetch(`${import.meta.env.BASE_URL}${SCORES_FILE}`,{cache:'no-cache'})
   .then(r=>{if(!r.ok||!r.headers.get('content-type')?.includes('json'))throw Error('score feed not published');return r.json()})
   .then(raw=>parseScores(raw,cities));
  pending=p;p.catch(()=>{if(pending===p)pending=null});
 }
 return pending;
}
/** The published 16-region score feed (public/data/municipal_scores.json, synced unchanged from the accepted producer feed). */
export function useScoreFeed():ScoreFeed{
 const [s,setS]=useState<ScoreFeed>({state:'loading'});
 useEffect(()=>{let live=true;load().then(scores=>{if(live)setS({state:'ready',scores})},e=>{if(live)setS({state:'error',message:(e as Error).message})});return()=>{live=false}},[]);
 return s;
}
const WORDS=['none','one','two','three','four','five','six','seven','eight','nine','ten','eleven','twelve','thirteen','fourteen','fifteen','sixteen'];
export const countWord=(n:number)=>WORDS[n]??String(n);

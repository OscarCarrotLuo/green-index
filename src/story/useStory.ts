import {useEffect,useState} from 'react';
import {cachedJSON} from '../displayGeometry';
import {parseSolarStory,parseVegStory,parseWorkflow,parseEfficiency,SOLAR_STORY_PATH,VEG_STORY_PATH,WORKFLOW_PATH,EFFICIENCY_PATH,type SolarStory,type VegStory,type Workflow,type Efficiency} from './storyModel';

export const BASE=import.meta.env.BASE_URL;
/** 'pending' while the manifest is loading or not yet released; 'error' if it cannot be read. Each manifest is fetched once per page. */
export type StoryState<T>={state:'pending'}|{state:'error'}|{state:'ready';story:T};

function useManifest<T>(path:string,parse:(raw:unknown)=>T|null):StoryState<T>{
 const [s,setS]=useState<StoryState<T>>({state:'pending'});
 useEffect(()=>{let live=true;
  cachedJSON(`${BASE}${path}`,()=>fetch(`${BASE}${path}`).then(r=>{if(!r.ok)throw Error(String(r.status));return r.json()}))
   .then(raw=>{const story=parse(raw);if(live)setS(story?{state:'ready',story}:{state:'pending'})})
   .catch(()=>{if(live)setS({state:'error'})});
  return()=>{live=false}},[path,parse]);
 return s;
}
export const useSolarStory=()=>useManifest<SolarStory>(SOLAR_STORY_PATH,parseSolarStory);
export const useVegStory=()=>useManifest<VegStory>(VEG_STORY_PATH,parseVegStory);
export const useWorkflow=()=>useManifest<Workflow>(WORKFLOW_PATH,parseWorkflow);
export const useEfficiency=()=>useManifest<Efficiency>(EFFICIENCY_PATH,parseEfficiency);

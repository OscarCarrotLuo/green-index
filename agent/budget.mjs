import {existsSync,readFileSync,mkdirSync,writeFileSync,renameSync} from 'node:fs';
import {dirname} from 'node:path';

/** A persisted UTC-day limit on model attempts. Local data answers do not consume it. */
export function createModelBudget({file,clock=()=>new Date()}={}){
 let state={day:clock().toISOString().slice(0,10),calls:0};
 if(file&&existsSync(file)){
  const saved=JSON.parse(readFileSync(file,'utf8'));
  if(typeof saved.day!=='string'||!Number.isInteger(saved.calls)||saved.calls<0)throw Error('invalid_usage_state');
  if(saved.day===state.day)state=saved;
 }
 return {
  reserve(limit=1000){
   const day=clock().toISOString().slice(0,10);
   if(day!==state.day)state={day,calls:0};
   if(state.calls>=limit)return false;
   const next={day,calls:state.calls+1};
   if(file){mkdirSync(dirname(file),{recursive:true});const tmp=file+'.tmp';writeFileSync(tmp,JSON.stringify(next)+'\n',{mode:0o600});renameSync(tmp,file);}
   state=next;return true;
  }
 };
}


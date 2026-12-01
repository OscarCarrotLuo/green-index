import {readFile,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {PRESET_DEFINITIONS,answerQuestion} from './query.mjs';
const base=new URL('../public/data/agent/',import.meta.url);
const k=JSON.parse(await readFile(new URL('knowledge.json',base),'utf8'));
const items=PRESET_DEFINITIONS.map(({query,...p})=>({...p,answers:{en:answerQuestion(k,{presetId:p.id,language:'en'}),zh:answerQuestion(k,{presetId:p.id,language:'zh'})}}));
await writeFile(new URL('presets.json',base),JSON.stringify({version:1,updatedAt:k.updatedAt,items})+'\n');
console.log(JSON.stringify({presets:items.length,file:fileURLToPath(new URL('presets.json',base))}));


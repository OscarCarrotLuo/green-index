import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {answerQuestion} from '../query.mjs';
const root=new URL('../../',import.meta.url);
const k=JSON.parse(await readFile(new URL('public/data/agent/knowledge.json',root),'utf8'));
assert.equal(k.cities.length,16);
const a=answerQuestion(k,{presetId:'greenest-cities',language:'en'});
assert.equal(a.rows[0].label,'Atlanta');assert.equal(a.rows[1].label,'Orlando');
const b=answerQuestion(k,{presetId:'philly-north-south',language:'en'});
assert.ok(Math.abs(b.rows[0].metrics[0].value-21.205753716253042)<1e-8);
assert.ok(Math.abs(b.rows[1].metrics[0].value-33.72253503131315)<1e-8);
console.log(JSON.stringify({status:'passed',cities:16,districts:k.cities.reduce((n,c)=>n+c.districts.length,0),node:process.version}));


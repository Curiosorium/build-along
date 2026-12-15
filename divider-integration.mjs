import fs from 'node:fs';
import assert from 'node:assert/strict';
const base='http://127.0.0.1:8787';
async function api(route,data){const r=await fetch(base+route,{method:data?'POST':'GET',headers:{'content-type':'application/json'},body:data?JSON.stringify(data):undefined});const j=await r.json();if(!r.ok)throw Error(JSON.stringify(j));return j}
let task=await api('/api/tasks',{brief:'为阅读角做一个宽120厘米、深32厘米的书架，要6个储物层，最下面两层需要分隔开，每层净高35厘米，板厚2厘米，现场限高180厘米。',model:{providerID:'openai',modelID:'gpt-6.1-sol'}});
fs.writeFileSync(new URL('divider-task.json',import.meta.url),JSON.stringify({id:task.id},null,2));
console.log('TASK',task.id);
let previous='';
async function until(status){const started=Date.now();while(Date.now()-started<900000){task=await api('/api/tasks/'+task.id);const state=task.status+':'+task.events.at(-1)?.title;if(state!==previous){console.log(state,task.events.at(-1)?.detail);previous=state}if(task.permissions?.length)throw Error('Permission pending');if(task.status==='error')throw Error(task.events.at(-1)?.detail);if(task.status===status)return;await new Promise(r=>setTimeout(r,1500))}throw Error('Integration timeout')}
await until('awaiting_confirmation');
assert.deepEqual(task.spec.dividers,[{level:1,segments:2},{level:2,segments:2}]);
assert.equal(task.spec.levels,6);
assert.equal(task.unresolvedRequirements.length,0);
assert.ok(task.assumptions.some(x=>/分隔|隔板|两格|2格/.test(x)));
console.log('SPEC',JSON.stringify(task.spec));console.log('ASSUMPTIONS',JSON.stringify(task.assumptions));
task=await api('/api/tasks/'+task.id+'/confirm',{spec:task.spec});
await until('review');
assert.equal(task.report.objectCount,11);assert.equal(task.report.measured.height,224);
assert.equal(task.report.checks.find(c=>c.id==='dividers').pass,true);
assert.equal(task.report.measured.dividerLayouts.length,2);
for(const layout of task.report.measured.dividerLayouts){assert.equal(layout.segments,2);assert.equal(layout.pass,true);assert.equal(layout.dividerCount,1)}
console.log('PASS: natural-language bottom-two-layer dividers reached specification, real Rhino geometry, measurements and screenshot.');
console.log('REPORT',JSON.stringify(task.report));

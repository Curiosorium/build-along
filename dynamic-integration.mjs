import fs from 'node:fs';
import assert from 'node:assert/strict';
const base='http://127.0.0.1:8787';
async function api(route,data){const r=await fetch(base+route,{method:data?'POST':'GET',headers:{'content-type':'application/json'},body:data?JSON.stringify(data):undefined});const j=await r.json();if(!r.ok)throw Error(JSON.stringify(j));return j}
async function wait(task,status){let previous='';for(let i=0;i<450;i++){task=await api('/api/tasks/'+task.id);const state=task.status+':'+task.events.at(-1)?.title;if(state!==previous){console.log(task.id,state);previous=state}if(task.status==='error')throw Error(task.events.at(-1)?.detail);if(task.status===status)return task;await new Promise(r=>setTimeout(r,1500))}throw Error('Timeout')}
const model={providerID:'openai',modelID:'gpt-6.1-sol'};
let a=await api('/api/tasks',{model,brief:'为阅读角做一个宽120厘米、深32厘米的书架，要6个储物层，最下面两层需要分隔开，每层净高35厘米，板厚2厘米，现场限高180厘米。'});
a=await wait(a,'awaiting_confirmation');
assert.deepEqual(a.spec.dividers,[{level:1,segments:2},{level:2,segments:2}]);assert.ok(a.parameterSchema.properties.dividers.items.properties.level);assert.equal(a.specVersion,3);
fs.writeFileSync(new URL('dynamic-task.json',import.meta.url),JSON.stringify({id:a.id},null,2));
if(process.argv.includes('--parse-only')){
  console.log('PASS dynamic request parsed:',JSON.stringify({id:a.id,keys:Object.keys(a.spec),definitions:Object.keys(a.parameterSchema.properties)}));
  process.exit(0);
}
a=await api('/api/tasks/'+a.id+'/confirm',{spec:a.spec});a=await wait(a,'review');assert.equal(a.report.objectCount,11);
let b=await api('/api/tasks',{model,brief:'做一个宽120厘米、深32厘米、4层、每层净高35厘米、板厚2厘米、限高180厘米的书架，材质是橡木，颜色是白色，需要背板。请把材质、颜色、是否有背板也作为可编辑参数列出。'});
b=await wait(b,'awaiting_confirmation');
assert.ok(Object.keys(b.spec).length>7,'New request must produce new editable fields');
const definitions=Object.values(b.parameterSchema.properties);
assert.ok(definitions.some(p=>p.type==='boolean'),'Back panel should be a generated boolean control');
assert.ok(definitions.some(p=>p.type==='string'),'Material and color should be generated text/select controls');
for(const key of Object.keys(b.spec))assert.ok(b.parameterSchema.properties[key]);
fs.writeFileSync(new URL('dynamic-extra-task.json',import.meta.url),JSON.stringify({id:b.id},null,2));
console.log('PASS dynamic schemas:',JSON.stringify({a:a.id,aKeys:Object.keys(a.spec),b:b.id,bKeys:Object.keys(b.spec),types:definitions.map(p=>p.type)}));

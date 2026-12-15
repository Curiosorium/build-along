import fs from 'node:fs';
import assert from 'node:assert/strict';
const base='http://127.0.0.1:8787';
async function api(route,data){const r=await fetch(base+route,{method:data?'POST':'GET',headers:{'content-type':'application/json'},body:data?JSON.stringify(data):undefined});const result=await r.json();if(!r.ok)throw Error(JSON.stringify(result));return result;}
const brief='我希望你做一个 6 层的书架，最上面不要封顶，两侧加装稳定结构';
let task=await api('/api/tasks',{brief,model:{providerID:'openai',modelID:'gpt-6.1-sol'}});
fs.writeFileSync(new URL('codegen-task.json',import.meta.url),JSON.stringify({id:task.id},null,2));
console.log('TASK',task.id);
async function wait(status){let previous='';for(let i=0;i<600;i++){task=await api('/api/tasks/'+task.id);const state=task.status+':'+task.events.at(-1)?.title;if(state!==previous){console.log(state,task.events.at(-1)?.detail);previous=state}if(task.permissions?.length)throw Error('Awaiting permission: '+task.permissions.map(p=>p.id).join(','));if(task.status==='error')throw Error(task.events.at(-1)?.detail);if(task.status===status)return;await new Promise(r=>setTimeout(r,1500))}throw Error('Timeout')}
await wait('awaiting_confirmation');
assert.equal(task.specVersion,5);assert.equal(task.parameters.levels,6);assert.equal(task.unresolvedRequirements.length,0);
assert.equal(Object.keys(task.parameters).length,3,'Only the three original requirements should be shown');
console.log('PARAMETERS',JSON.stringify(task.parameters),'ASSUMPTIONS',JSON.stringify(task.assumptions));
task=await api('/api/tasks/'+task.id+'/confirm',{spec:task.parameters});
await wait('review');
assert.equal(task.report.codegen,true);
const plan=await api('/api/tasks/'+task.id+'/inspection-plan.json');
for(const kind of ['region_empty','opposite_sides']){
  const index=plan.checks.findIndex(rule=>rule.kind===kind);assert.ok(index>=0,'Missing geometric check: '+kind);
  assert.equal(task.report.checks.find(c=>c.id==='project_'+index)?.pass,true,kind+' must pass on actual Rhino geometry');
}
assert.ok(task.report.checks.some(c=>c.pass===null),'Structural safety requires explicit manual review');
const image=await fetch(base+task.image);const bytes=new Uint8Array(await image.arrayBuffer());assert.equal(bytes[0],137);assert.equal(bytes[1],80);
const code=await(await fetch(base+'/api/tasks/'+task.id+'/construction.py')).text();assert.match(code,/def build\(/);
console.log('PASS: OpenCode authored a new Rhino program for open top and bilateral bracing; independent geometry checks and manual safety review returned.');
console.log('REPORT',JSON.stringify(task.report));

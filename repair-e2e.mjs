import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
const base='http://127.0.0.1:8787';
async function api(route,data){const r=await fetch(base+route,{method:data===undefined?'GET':'POST',headers:{'content-type':'application/json'},body:data===undefined?undefined:JSON.stringify(data)});const value=await r.json();if(!r.ok)throw Error(JSON.stringify(value));return value}
const model={providerID:'openai',modelID:'gpt-6.1-sol'};
async function wait(task,status){let last='';for(let i=0;i<650;i++){
  task=await api('/api/repair/tasks/'+task.id);const label=task.status+' / '+(task.events.at(-1)?.title||'');if(label!==last){console.log(task.id,label,task.events.at(-1)?.detail||'');last=label}
  if(task.permissions?.length)throw Error('Awaiting explicit execution permission: '+task.permissions.map(p=>p.id).join(','));
  if(['error','stopped','interrupted'].includes(task.status))throw Error(task.events.at(-1)?.detail||task.status);
  if(task.status===status)return task;await new Promise(r=>setTimeout(r,1600));
}throw Error('Repair integration timeout')}
let state=await api('/api/repair/state'),setup=null;
if(state.samples.length!==2){setup=await wait(await api('/api/repair/setup',{model}),'complete');state=await api('/api/repair/state')}
assert.equal(state.samples.length,2);
for(const s of state.samples){assert.equal(s.diagnosis.closed,false);assert.equal(s.diagnosis.allBoundariesPlanar,true)}
const sourceHashes={};for(const sample of ['mouse','device'])sourceHashes[sample]=crypto.createHash('sha256').update(new Uint8Array(await(await fetch(base+`/api/repair/samples/${sample}/input.3dm`)).arrayBuffer())).digest('hex');
let first=await wait(await api('/api/repair/tasks',{sample:'mouse',mode:'learn',model}),'review');
assert.equal(first.report.accepted,true);assert.equal(first.report.before.closed,false);assert.equal(first.report.after.closed,true);assert.equal(first.report.after.nakedEdges,0);assert.equal(first.report.after.originalPreserved,true);
assert.ok(first.report.trace.length>=1);assert.ok(first.report.trace.every(t=>t.action==='accept'||t.action==='rollback_stop'));
first=await api('/api/repair/tasks/'+first.id+'/publish',{});
assert.equal(first.status,'published');
const published=first.published;console.log('PUBLISHED',JSON.stringify(published));
let second=await wait(await api('/api/repair/tasks',{sample:'device',mode:'reuse',model}),'review');
assert.equal(second.report.accepted,true);assert.equal(second.report.after.nakedEdges,0);assert.equal(second.report.after.closed,true);
assert.equal(second.reuseEvidence.verified,true);assert.equal(second.reuseEvidence.libraryUnchanged,true);
assert.equal(second.reuseEvidence.sourceTaskId,first.id);assert.notEqual(second.sessionID,first.sessionID);
assert.equal(second.reuseEvidence.packageHash,published.packageHash);assert.equal(second.report.capability.repairHash,published.repairHash);
assert.ok(second.report.trace.every(t=>t.entrypoint.includes('library')));
for(const sample of ['mouse','device']){const after=crypto.createHash('sha256').update(new Uint8Array(await(await fetch(base+`/api/repair/samples/${sample}/input.3dm`)).arrayBuffer())).digest('hex');assert.equal(after,sourceHashes[sample])}
for(const t of [first,second])for(const image of ['before.png','after.png']){const bytes=new Uint8Array(await(await fetch(base+`/api/repair/tasks/${t.id}/${image}`)).arrayBuffer());assert.equal(bytes[0],137);assert.equal(bytes[1],80);assert.ok(bytes.length>1000)}
fs.writeFileSync(new URL('repair-demo/demo-run.json',import.meta.url),JSON.stringify({setupId:setup?.id,learnId:first.id,reuseId:second.id,packageHash:published.packageHash,repairHash:published.repairHash},null,2));
console.log('PASS: two real Rhino repairs, first capability published after acceptance, second new AI session selected and executed the unchanged package.');
console.log('FIRST',JSON.stringify(first.report));console.log('REUSE',JSON.stringify(second.reuseEvidence));

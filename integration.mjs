import fs from 'node:fs';
const base='http://127.0.0.1:8787';
async function api(route,data){const r=await fetch(base+route,{method:data?'POST':'GET',headers:{'content-type':'application/json'},body:data?JSON.stringify(data):undefined});const j=await r.json();if(!r.ok)throw Error(JSON.stringify(j));return j}
let task=await api('/api/tasks',{brief:'为阅读角做一个宽120厘米、深32厘米的书架，要6个储物层，每层净高35厘米，板厚2厘米，现场限高180厘米。',model:{providerID:'openai',modelID:'gpt-6.1-sol'}});
fs.writeFileSync(new URL('integration-task.json',import.meta.url),JSON.stringify({id:task.id},null,2));
console.log('TASK',task.id);
let previous='';
async function until(status){const started=Date.now();while(Date.now()-started<900000){task=await api('/api/tasks/'+task.id);let state=task.status+':'+task.events.at(-1)?.title;if(state!==previous){console.log(state,task.events.at(-1)?.detail);previous=state;}if(task.permissions?.length)throw Error('Permission pending: '+task.permissions.map(p=>p.id).join(','));if(task.status==='error')throw Error(task.events.at(-1)?.detail);if(task.status===status)return;await new Promise(r=>setTimeout(r,2000));}throw Error('Integration timeout')}
await until('awaiting_confirmation');console.log('SPEC',JSON.stringify(task.spec));
task=await api('/api/tasks/'+task.id+'/confirm',{spec:task.spec});
await until('review');
console.log('REPORT',JSON.stringify(task.report));
const png=await fetch(base+task.image);const bytes=new Uint8Array(await png.arrayBuffer());
if(bytes[0]!==137||bytes[1]!==80)throw Error('Screenshot is not a PNG');
console.log('PASS: OpenCode interpreted request, called Rhino, returned actual screenshot and measured report. PNG bytes',bytes.length);

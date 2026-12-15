import assert from 'node:assert/strict';
const base='http://127.0.0.1:8787';
let response=await fetch(base+'/api/tasks',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({
  brief:'A bookshelf 120cm wide, 32cm deep, four levels, 35cm clearance each, 2cm board thickness, 180cm height limit. Add two drawers in the bottom level.',
  model:{providerID:'openai',modelID:'gpt-6.1-sol'}
})});
let task=await response.json();assert.equal(response.ok,true,JSON.stringify(task));
for(let i=0;i<80;i++){
  await new Promise(r=>setTimeout(r,400));
  task=await(await fetch(base+'/api/tasks/'+task.id)).json();
  assert.notEqual(task.status,'error',task.events.at(-1)?.detail);
  if(task.status==='awaiting_confirmation')break;
}
assert.ok(task.unresolvedRequirements?.length,'Unsupported drawer requirement must not be silently dropped');
response=await fetch(base+'/api/tasks/'+task.id+'/confirm',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({spec:task.spec})});
assert.equal(response.status,409,'Unsupported feature must block incomplete generation');
console.log('PASS: unsupported drawer requirement stays visible and blocks generation:',JSON.stringify(task.unresolvedRequirements));

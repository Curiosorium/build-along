import fs from 'node:fs';
import assert from 'node:assert/strict';
const base='http://127.0.0.1:8787';
const brief='为阅读角做一个宽120厘米的书架，最下面两层需要分隔开。';
let response=await fetch(base+'/api/tasks',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({brief,model:{providerID:'openai',modelID:'gpt-6.1-sol'}})});
let task=await response.json();assert.equal(response.ok,true,JSON.stringify(task));
for(let i=0;i<120;i++){
  await new Promise(r=>setTimeout(r,500));task=await(await fetch(base+'/api/tasks/'+task.id)).json();
  if(task.status==='error')throw Error(task.events.at(-1)?.detail);
  if(task.status==='awaiting_confirmation')break;
}
assert.equal(task.status,'awaiting_confirmation');
assert.deepEqual(Object.keys(task.parameters).sort(),['dividers','width']);
assert.deepEqual(Object.keys(task.parameterSchema.properties).sort(),['dividers','width']);
assert.ok(!Object.hasOwn(task.parameters,'depth'));assert.equal(task.executionDefaults.depth,32);
assert.ok(!Object.hasOwn(task.parameters,'usageContext'));
assert.deepEqual(task.parameters.dividers,[{level:1,segments:2},{level:2,segments:2}]);
fs.writeFileSync(new URL('concise-task.json',import.meta.url),JSON.stringify({id:task.id},null,2));
console.log('PASS: main form contains only width and bottom-layer partitions; unspecified dimensions stay in collapsed execution defaults.',JSON.stringify({id:task.id,parameters:task.parameters,defaults:task.executionDefaults}));

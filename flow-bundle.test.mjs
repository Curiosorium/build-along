import {test} from 'node:test';
import assert from 'node:assert/strict';
import {FLOW_FILES,makeBundle,parseBundle,updateBundle} from './flow-bundle.mjs';
function fixture(){return Object.fromEntries(FLOW_FILES.map(name=>[name,name==='manifest.json'?JSON.stringify({id:'shell-repair',version:'1.0.0',name:'封口修复'}):'# '+name+'\n']))}
test('portable file round-trip carries all modification, acceptance and loop files',()=>{
  const bundle=makeBundle(fixture(),[{inputFile:'A.3dm'}]);
  const restored=parseBundle(Buffer.from(JSON.stringify(bundle)));
  assert.deepEqual(restored.files,bundle.files);assert.equal(restored.history.length,1);
});
test('rejects tampered program text and unexpected archive paths',()=>{
  const bundle=makeBundle(fixture());bundle.files['repair.py']+='tamper';assert.throws(()=>parseBundle(Buffer.from(JSON.stringify(bundle))));
  const bad=makeBundle(fixture());bad.files['../outside.py']='x';assert.throws(()=>parseBundle(Buffer.from(JSON.stringify(bad))));
});
test('second exported file changes version/history without fabricating edits to applicable code',()=>{
  const input=makeBundle(fixture(),[{inputFile:'A.3dm'}]);
  const report={at:'2026-11-03T00:00:00',accepted:true,before:{closed:false,nakedEdges:1,faces:2},after:{closed:true,nakedEdges:0,faces:3,maxSampledDeviation:0}};
  const output=updateBundle(input,report,'new-task','B.3dm','修复并更新',{summary:'已验证长方盒也符合平面开口条件'});
  assert.equal(output.manifest.version,'1.0.1');assert.equal(input.manifest.version,'1.0.0');assert.equal(output.history.length,2);
  assert.equal(output.files['repair.py'],input.files['repair.py']);assert.equal(output.files['acceptance.py'],input.files['acceptance.py']);
  assert.notEqual(output.integrity.packageHash,input.integrity.packageHash);parseBundle(Buffer.from(JSON.stringify(output)));
});

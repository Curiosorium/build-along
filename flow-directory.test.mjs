import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {FLOW_FILES,makeBundle} from './flow-bundle.mjs';
import {commitFlow,readDirectoryFlow,scanDirectory} from './flow-directory.mjs';
function bundle(version){const files=Object.fromEntries(FLOW_FILES.map(name=>[name,name==='manifest.json'?JSON.stringify({id:'test-flow',name:'测试流程',version}):'# '+name+'\n']));return makeBundle(files,[])}
test('no approval or mismatching proposal hash never writes to the workflow directory',()=>{
  const folder=fs.mkdtempSync(path.join(os.tmpdir(),'opencode','flow-approval-'));const b=bundle('1.0.0');
  assert.throws(()=>commitFlow(folder,b,{approved:false,expectedHash:b.integrity.packageHash}));assert.deepEqual(fs.readdirSync(folder),[]);
  assert.throws(()=>commitFlow(folder,b,{approved:true,expectedHash:'wrong'}));assert.deepEqual(fs.readdirSync(folder),[]);
});
test('approved versions are immutable and scanning selects the latest version',()=>{
  const folder=fs.mkdtempSync(path.join(os.tmpdir(),'opencode','flow-version-'));const a=bundle('1.0.0'),b=bundle('1.0.1');
  const first=commitFlow(folder,a,{approved:true,expectedHash:a.integrity.packageHash});commitFlow(folder,b,{approved:true,expectedHash:b.integrity.packageHash});
  assert.equal(readDirectoryFlow(first.path).integrity.packageHash,a.integrity.packageHash);
  assert.equal(scanDirectory(folder)[0].bundle.manifest.version,'1.0.1');
  const conflicting=makeBundle({...a.files,'repair.py':'changed'},[]);assert.throws(()=>commitFlow(folder,conflicting,{approved:true,expectedHash:conflicting.integrity.packageHash}));
});

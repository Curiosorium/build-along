import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
import {parseBundle} from './flow-bundle.mjs';
const root=path.dirname(fileURLToPath(import.meta.url)),base='http://127.0.0.1:8787';
const evidence=path.join(root,'repair-demo','live-tests','evidence');fs.mkdirSync(path.join(evidence,'downloads'),{recursive:true});
const primary=path.join(root,'repair-demo','live-runs'),primaryCount=fs.readdirSync(primary).length;
const profile=fs.mkdtempSync(path.join(os.tmpdir(),'opencode','portable-repair-browser-'));
const child=spawn('C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',['--headless=new','--disable-gpu','--no-first-run','--no-default-browser-check','--hide-scrollbars','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{stdio:'ignore',windowsHide:true});
console.log('Browser PID',child.pid);let ws;
try{
  const portFile=path.join(profile,'DevToolsActivePort');for(let i=0;i<60&&!fs.existsSync(portFile);i++)await new Promise(r=>setTimeout(r,250));
  const port=fs.readFileSync(portFile,'utf8').split('\n')[0],targets=await(await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  ws=new WebSocket(targets.find(t=>t.type==='page').webSocketDebuggerUrl);await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j});
  let sequence=0;const pending=new Map(),errors=[];
  ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.id){const entry=pending.get(m.id);if(entry){pending.delete(m.id);m.error?entry.reject(Error(JSON.stringify(m.error))):entry.resolve(m.result)}}else if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails.text)};
  const cmd=(method,params={})=>new Promise((resolve,reject)=>{const id=++sequence;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}));setTimeout(()=>{if(pending.has(id)){pending.delete(id);reject(Error('CDP timeout '+method))}},20000).unref()});
  const evaluate=async expression=>(await cmd('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true})).result.value;
  async function setFile(selector,filename){const tree=await cmd('DOM.getDocument');const found=await cmd('DOM.querySelector',{nodeId:tree.root.nodeId,selector});await cmd('DOM.setFileInputFiles',{nodeId:found.nodeId,files:[filename]})}
  async function screenshot(name){const out=await cmd('Page.captureScreenshot',{format:'png',captureBeyondViewport:true});fs.writeFileSync(path.join(evidence,name),Buffer.from(out.data,'base64'))}
  async function waitReady(){for(let i=0;i<80;i++){if(await evaluate("document.getElementById('connection')?.textContent.includes('已连接')"))return;await new Promise(r=>setTimeout(r,300))}throw Error('UI connection timeout')}
  async function waitTask(oldId){let task,last='',readShot=false;for(let i=0;i<700;i++){
    const id=await evaluate("new URLSearchParams(location.search).get('job')");
    if(id&&id!==oldId){task=await(await fetch(base+'/api/live-repair/tasks/'+id)).json();const label=task.status+' / '+task.events.at(-1)?.title;if(label!==last){console.log(id,label,task.events.at(-1)?.detail);last=label}
      if(task.permissions?.length)throw Error('Execution authorization pending');
      if(['error','stopped','interrupted'].includes(task.status))throw Error(task.events.at(-1)?.detail||task.status);
      if(task.importInfo&&!readShot){await screenshot('reading-uploaded-flow.png');readShot=true;}
      if(task.status==='review'){await new Promise(r=>setTimeout(r,1800));return task}
    }
    await new Promise(r=>setTimeout(r,1500));
  }throw Error('Task timeout')}
  async function download(task){const filename=task.flowOutput.id+'-v'+task.flowOutput.version+'.repairflow.json',destination=path.join(evidence,'downloads',filename);if(fs.existsSync(destination))fs.unlinkSync(destination);await evaluate("document.getElementById('downloadFlow').click()");for(let i=0;i<100&&!fs.existsSync(destination);i++)await new Promise(r=>setTimeout(r,200));assert.ok(fs.existsSync(destination),'Browser actually downloaded flow file');return destination}
  await cmd('Runtime.enable');await cmd('Page.enable');await cmd('Emulation.setDeviceMetricsOverride',{width:1600,height:1100,deviceScaleFactor:1,mobile:false});
  await cmd('Browser.setDownloadBehavior',{behavior:'allow',downloadPath:path.join(evidence,'downloads'),eventsEnabled:true});
  await cmd('Page.navigate',{url:base+'/repair?test=1'});await waitReady();
  assert.equal(await evaluate("document.getElementById('goal').value"),'');assert.equal(await evaluate("document.getElementById('modelFile').value"),'');assert.equal(await evaluate("document.getElementById('downloadFlow').hidden"),true);assert.equal(await evaluate("document.getElementById('after').hidden"),true);
  await screenshot('blank.png');
  if(process.argv.includes('--review-only')){
    const visibleText=await evaluate('document.body.innerText');
    for(const removed of ['构序','修复前','修复后','提交后读取你的模型','流程文件的读取与更新','没有自动载入历史结果'])assert.ok(!visibleText.includes(removed),'Removed interface text: '+removed);
    await cmd('Emulation.setDeviceMetricsOverride',{width:1366,height:900,deviceScaleFactor:1,mobile:false});
    assert.equal(await evaluate('document.documentElement.scrollWidth>innerWidth'),false);
    assert.ok(await evaluate('document.documentElement.scrollHeight<=innerHeight+1'),'Workspace fits presentation height');
    await cmd('Emulation.setDeviceMetricsOverride',{width:1600,height:1100,deviceScaleFactor:1,mobile:false});
    const previous=JSON.parse(fs.readFileSync(path.join(evidence,'test-run.json'),'utf8'));
    assert.equal(await evaluate("document.getElementById('flowGraph').hidden"),true);
    await setFile('#flowFile',previous.firstFile);
    for(let i=0;i<30;i++){if(await evaluate("!document.getElementById('flowGraph').hidden"))break;await new Promise(r=>setTimeout(r,100))}
    assert.equal(await evaluate("document.getElementById('flowGraph').hidden"),false);
    assert.match(await evaluate("document.querySelector('[data-node=repair]').getAttribute('class')"),/idle/);
    assert.match(await evaluate("document.querySelector('[data-node=test]').textContent"),/acceptance.py/);
    const diagramText=await evaluate("document.getElementById('flowGraph').textContent");
    for(const step of ['接合可连接曲面','添加平面封口面','几何有效','形成封闭实体','裸边数 = 0','原有曲面保持'])assert.ok(diagramText.includes(step),'Detailed flow step: '+step);
    assert.ok(!diagramText.includes('合并共面分面'),'JoinBreps must not be presented as merging fragmented faces');
    assert.match(await evaluate("document.querySelector('[data-operation=cap] title').textContent"),/repair.py:/);
    await screenshot('flow-import-preview.png');
    await evaluate("document.getElementById('flowFile').value='';document.getElementById('flowFile').dispatchEvent(new Event('change'))");
    assert.equal(await evaluate("document.getElementById('flowGraph').hidden"),true);
    await cmd('Page.navigate',{url:base+'/repair?job='+previous.secondId+'&test=1'});await waitReady();
    for(let i=0;i<50;i++){if(await evaluate("!!document.getElementById('after')&&!document.getElementById('after').hidden&&document.getElementById('after').naturalWidth>0"))break;await new Promise(r=>setTimeout(r,200))}
    assert.match(await evaluate("document.getElementById('fileEvidence').textContent"),/1\.0\.0 → v1\.0\.1/);
    assert.equal(await evaluate("document.getElementById('logDetails').open"),false);
    assert.equal(await evaluate("document.getElementById('flowGraph').hidden"),false);
    assert.match(await evaluate("document.querySelector('[data-node=finish]').getAttribute('class')"),/done/);
    assert.match(await evaluate("document.querySelector('[data-operation=cap]').textContent"),/2 → 3 个面/);
    assert.match(await evaluate("document.querySelector('[data-check=naked]').getAttribute('class')"),/checked/);
    assert.ok(!await evaluate("document.querySelector('[data-edge=loop]').getAttribute('class').includes('done')"));
    await cmd('Emulation.setDeviceMetricsOverride',{width:1366,height:900,deviceScaleFactor:1,mobile:false});
    assert.equal(await evaluate('document.documentElement.scrollWidth>innerWidth'),false);
    assert.ok(await evaluate('document.documentElement.scrollHeight<=innerHeight+1'));
    assert.ok(await evaluate("document.getElementById('flowGraph').scrollHeight<=document.getElementById('flowGraph').clientHeight+1"),'Detailed diagram stays visible at presentation size');
    await cmd('Emulation.setDeviceMetricsOverride',{width:1600,height:1100,deviceScaleFactor:1,mobile:false});
    await screenshot('second-live-result.png');
    assert.ok(!await evaluate("document.body.innerText.includes('修复前')||document.body.innerText.includes('修复后')"));
    await evaluate("document.getElementById('next').click()");assert.equal(await evaluate("document.getElementById('goal').value"),'');assert.equal(await evaluate("document.getElementById('after').hidden"),true);
    assert.equal(await evaluate("document.getElementById('flowGraph').hidden"),true);
    await cmd('Page.navigate',{url:base+'/repair'});await waitReady();
    assert.equal(await evaluate("document.getElementById('goal').value"),'');assert.equal(await evaluate("document.getElementById('downloadFlow').hidden"),true);
    await screenshot('delivered-blank.png');assert.equal(fs.readdirSync(primary).length,primaryCount);
    console.log('PASS: import-driven graph, completed actual trace without invented retry, reset, and empty primary entry; no AI task executed.');
  }else{
  await setFile('#modelFile',path.join(root,'现场演示素材','01_半圆外壳_未封底.3dm'));
  await evaluate("document.getElementById('goal').value='请补齐这个半圆外壳的平面缺口，形成有效封闭实体，保留原有曲面。';document.getElementById('goal').dispatchEvent(new Event('input'));document.getElementById('start').click()");
  const first=await waitTask(null);assert.equal(first.mode,'create');assert.equal(first.report.accepted,true);assert.equal(first.flowOutput.historyCount,1);
  const firstFile=await download(first),firstBundle=parseBundle(fs.readFileSync(firstFile));
  assert.match(firstBundle.files['repair.py'],/def repair_step/);assert.match(firstBundle.files['acceptance.py'],/def validate/);assert.equal(firstBundle.manifest.version,'1.0.0');
  await screenshot('first-live-result.png');
  await evaluate("document.getElementById('next').click()");assert.equal(await evaluate("document.getElementById('goal').value"),'');assert.equal(await evaluate("document.getElementById('after').hidden"),true);
  await setFile('#modelFile',path.join(root,'现场演示素材','02_长方盒_未封底.3dm'));await setFile('#flowFile',firstFile);
  for(let i=0;i<40;i++){if(await evaluate("!document.getElementById('flowGraph').hidden"))break;await new Promise(r=>setTimeout(r,100))}
  await evaluate("document.getElementById('goal').value='读取我上传的修复与验收流程，封闭这个长方盒的开口，并把本次适配和验收更新进流程文件。';document.getElementById('goal').dispatchEvent(new Event('input'));document.getElementById('start').click()");
  const second=await waitTask(first.id);assert.equal(second.mode,'reuse');assert.equal(second.report.accepted,true);assert.equal(second.reuseEvidence.source,'uploaded_file');
  assert.equal(second.reuseEvidence.inputPackageHash,firstBundle.integrity.packageHash);assert.ok(second.reuseEvidence.actualEntrypoint.includes('imported'));assert.ok(!second.reuseEvidence.actualEntrypoint.includes('library'));
  const secondFile=await download(second),secondBundle=parseBundle(fs.readFileSync(secondFile));
  assert.equal(secondBundle.manifest.version,'1.0.1');assert.equal(secondBundle.history.length,2);assert.equal(secondBundle.files['repair.py'],firstBundle.files['repair.py']);assert.equal(secondBundle.files['acceptance.py'],firstBundle.files['acceptance.py']);assert.notEqual(secondBundle.integrity.packageHash,firstBundle.integrity.packageHash);
  assert.ok(second.events.some(e=>e.title.includes('acceptance.py')));assert.match(await evaluate("document.getElementById('fileEvidence').textContent"),/1\.0\.0 → v1\.0\.1/);
  await screenshot('second-live-result.png');assert.deepEqual(errors,[]);assert.equal(fs.readdirSync(primary).length,primaryCount,'Tests do not create user demo results');
  fs.writeFileSync(path.join(evidence,'test-run.json'),JSON.stringify({firstId:first.id,secondId:second.id,firstFile,secondFile},null,2));
  await cmd('Page.navigate',{url:base+'/repair'});await waitReady();assert.equal(await evaluate("document.getElementById('goal').value"),'');assert.equal(await evaluate("document.getElementById('after').hidden"),true);
  await screenshot('delivered-blank.png');
  console.log('PASS: blank UI → upload A + user goal → AI creates repair AND acceptance → browser downloads package → upload B AND that downloaded file → AI reads/reuses → browser downloads updated v1.0.1; primary demo remains blank.');
  }
  await cmd('Browser.close');
}finally{if(ws)ws.close();child.kill()}

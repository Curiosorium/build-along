import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
const root=path.dirname(fileURLToPath(import.meta.url)),base='http://127.0.0.1:8787',apiRoot='/api/folder-repair';
function inputModel(prefix){const folder=path.join(root,'现场演示素材');const candidates=fs.readdirSync(folder).filter(name=>name.startsWith(prefix)&&name.endsWith('.3dm'));assert.equal(candidates.length,1,'Expected one input model starting with '+prefix);return path.join(folder,candidates[0])}
const evidence=path.join(root,'repair-demo','directory-tests','evidence');fs.mkdirSync(evidence,{recursive:true});
async function api(route){const r=await fetch(base+route);const value=await r.json();if(!r.ok)throw Error(JSON.stringify(value));return value}
const primary=await api(apiRoot+'/directory'),primarySnapshot=JSON.stringify(primary.flows);
const isolated=await api(apiRoot+'/directory?test=1');
if(!process.argv.includes('--review-only'))assert.equal(isolated.flows.length,0,'Run full integration in a fresh isolated workflow directory');
const profile=fs.mkdtempSync(path.join(os.tmpdir(),'opencode','directory-flow-browser-'));
const child=spawn('C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',['--headless=new','--disable-gpu','--no-first-run','--no-default-browser-check','--hide-scrollbars','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{stdio:'ignore',windowsHide:true});
console.log('Browser PID',child.pid);let ws;
try{
  const portFile=path.join(profile,'DevToolsActivePort');for(let i=0;i<60&&!fs.existsSync(portFile);i++)await new Promise(r=>setTimeout(r,250));
  const port=fs.readFileSync(portFile,'utf8').split('\n')[0],targets=await(await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  ws=new WebSocket(targets.find(t=>t.type==='page').webSocketDebuggerUrl);await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j});
  let seq=0;const pending=new Map(),errors=[];
  ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.id){const p=pending.get(m.id);if(p){pending.delete(m.id);m.error?p.reject(Error(JSON.stringify(m.error))):p.resolve(m.result)}}else if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails.text)};
  const cmd=(method,params={})=>new Promise((resolve,reject)=>{const id=++seq;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}));setTimeout(()=>{if(pending.has(id)){pending.delete(id);reject(Error('CDP timeout '+method))}},20000).unref()});
  const evaluate=async expression=>(await cmd('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true})).result.value;
  async function shot(name){const image=await cmd('Page.captureScreenshot',{format:'png',captureBeyondViewport:true});fs.writeFileSync(path.join(evidence,name),Buffer.from(image.data,'base64'))}
  async function ready(){for(let i=0;i<80;i++){if(await evaluate("document.getElementById('connection')?.textContent.includes('已连接')"))return;await new Promise(r=>setTimeout(r,250))}throw Error('UI not connected')}
  async function file(filename){assert.ok(fs.existsSync(filename),'Input file must exist: '+filename);const dom=await cmd('DOM.getDocument'),found=await cmd('DOM.querySelector',{nodeId:dom.root.nodeId,selector:'#modelFile'});await cmd('DOM.setFileInputFiles',{nodeId:found.nodeId,files:[filename]})}
  async function wait(previous){let last='';const seenPermissions=new Set();for(let i=0;i<800;i++){
    const id=await evaluate("new URLSearchParams(location.search).get('folderJob')");
    if(id&&id!==previous){const task=await api(apiRoot+'/tasks/'+id),stage=task.status+' / '+task.events.at(-1)?.title;if(stage!==last){console.log(id,stage,task.events.at(-1)?.detail);last=stage}
      for(const p of task.permissions||[])if(!seenPermissions.has(p.id)){
        seenPermissions.add(p.id);console.log('WAITING_PERMISSION',JSON.stringify(p));
        if(process.argv.includes('--approve-test-rhino')&&task.test&&p.type==='mcpForm'&&Object.keys(p.schema?.properties||{}).length===0&&/^Allow the rhino MCP server to run tool "(?:spawn_slot|run_python|list_slots|get_context)"\?$/.test(p.message||'')){
          const r=await fetch(base+apiRoot+'/tasks/'+task.id+'/permission',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({id:p.id,reply:'once',content:{}})});assert.equal(r.ok,true);console.log('TEST_GRANTED_ONCE',p.message);
        }
      }
      if(['error','stopped','interrupted'].includes(task.status))throw Error(task.events.at(-1)?.detail);
      if(task.status==='review'){await new Promise(r=>setTimeout(r,1800));return task}}
    await new Promise(r=>setTimeout(r,1600));
  }throw Error('Task timeout')}
  async function approve(task){await evaluate("document.getElementById('saveFlow').click()");assert.equal(await evaluate("document.getElementById('saveDialog').open"),true);await evaluate("document.getElementById('cancelSave').click()");assert.equal(await evaluate("document.getElementById('saveDialog').open"),false);await evaluate("document.getElementById('saveFlow').click();document.getElementById('approveSave').click()");for(let i=0;i<60;i++){task=await api(apiRoot+'/tasks/'+task.id);if(task.status==='stored')return task;await new Promise(r=>setTimeout(r,250))}throw Error('Approval did not complete')}
  await cmd('Runtime.enable');await cmd('Page.enable');await cmd('Emulation.setDeviceMetricsOverride',{width:1600,height:1100,deviceScaleFactor:1,mobile:false});
  await cmd('Page.navigate',{url:base+'/repair?test=1'});await ready();assert.equal(await evaluate("document.getElementById('goal').value"),'');assert.equal(await evaluate("!!document.getElementById('flowFile')"),false);assert.equal(await evaluate("document.getElementById('after').hidden"),true);
  if(process.argv.includes('--review-only')){
    const saved=JSON.parse(fs.readFileSync(path.join(evidence,'test-run.json'),'utf8'));
    await cmd('Page.navigate',{url:base+'/repair?folderJob='+saved.secondId+'&test=1'});await ready();await new Promise(r=>setTimeout(r,1000));
    assert.match(await evaluate("document.getElementById('fileEvidence').textContent"),/调整已有流程/);await shot('folded-result.png');
  }else{
    await file(inputModel('01'));
    await evaluate("document.getElementById('goal').value='修复这个半圆外壳的平面缺口，形成有效封闭实体并保留原有曲面。';document.getElementById('goal').dispatchEvent(new Event('input'));document.getElementById('start').click()");
    let first=await wait(null);assert.equal(first.report.accepted,true);assert.equal(first.strategy,'create');assert.equal((await api(apiRoot+'/directory?test=1')).flows.length,0,'Execution alone must not store a flow');
    await evaluate("document.getElementById('saveFlow').click();document.getElementById('cancelSave').click()");assert.equal((await api(apiRoot+'/directory?test=1')).flows.length,0,'Cancel must not store a flow');
    first=await approve(first);assert.equal((await api(apiRoot+'/directory?test=1')).flows.length,1);
    const oldRepair=fs.readFileSync(path.join(first.stored.path,'repair.py'),'utf8');await shot('first-approved.png');
    await evaluate("document.getElementById('next').click()");
    await file(inputModel('02'));
    await evaluate("document.getElementById('goal').value='修复这个底部有转折的盒子开口，保持底部边界的转折形状，形成有效封闭实体。按需求读取已有流程，适用时复用，必要时调整。';document.getElementById('goal').dispatchEvent(new Event('input'));document.getElementById('start').click()");
    let second=await wait(first.id);assert.equal(second.report.accepted,true);assert.equal(second.diagnosis.allBoundariesPlanar,false);assert.equal(second.strategy,'adapt');assert.equal(second.sourceFlow.id,first.proposal.id);assert.equal(second.reuseEvidence.repairCodeChanged,true);
    assert.ok(second.report.patches.length>=2,'Folded closure needs multiple actual patch faces');
    const normals=second.report.patches.filter(p=>p.planar).map(p=>p.normal);assert.ok(normals.length>=2);
    let angle=0;for(const a of normals)for(const b of normals){const dot=Math.abs(a.reduce((s,x,i)=>s+x*b[i],0));angle=Math.max(angle,Math.acos(Math.min(1,dot)))}assert.ok(angle>.05,'New bottom patches retain an actual bend');
    assert.equal((await api(apiRoot+'/directory?test=1')).flows[0].version,'1.0.0','Adapted draft must not overwrite stored version');
    await evaluate("document.getElementById('saveFlow').click();document.getElementById('cancelSave').click()");assert.equal((await api(apiRoot+'/directory?test=1')).flows[0].version,'1.0.0');
    second=await approve(second);assert.equal((await api(apiRoot+'/directory?test=1')).flows[0].version,'1.0.1');assert.equal(fs.readFileSync(path.join(first.stored.path,'repair.py'),'utf8'),oldRepair,'Original approved version remains unchanged');
    fs.writeFileSync(path.join(evidence,'test-run.json'),JSON.stringify({firstId:first.id,secondId:second.id,patchCount:second.report.patches.length,angle},null,2));
    await shot('folded-result.png');console.log('PASS: folder retrieval, explicit/cancellable human approval, nonplanar folded opening adapted to real multi-plane closure, immutable previous version.');
  }
  assert.deepEqual(errors,[]);assert.equal(JSON.stringify((await api(apiRoot+'/directory')).flows),primarySnapshot,'Isolated tests must not populate the user directory');
  await cmd('Page.navigate',{url:base+'/repair'});await ready();assert.equal(await evaluate("document.getElementById('goal').value"),'');assert.equal(await evaluate("document.getElementById('after').hidden"),true);await shot('blank.png');
  await cmd('Browser.close');
}finally{if(ws)ws.close();child.kill()}

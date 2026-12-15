import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const root=path.dirname(fileURLToPath(import.meta.url)),id='ed000001-0000-4000-8000-000000000001',dir=path.join(root,'repair-demo/directory-tests',id);
const task=JSON.parse(fs.readFileSync(path.join(dir,'task.json'),'utf8'));task.status='review';task.report=JSON.parse(fs.readFileSync(path.join(dir,'report.json'),'utf8'));task.diagnosis=JSON.parse(fs.readFileSync(path.join(dir,'diagnosis.json'),'utf8'));fs.writeFileSync(path.join(dir,'task.json'),JSON.stringify(task));
const manifest=JSON.parse(fs.readFileSync(path.join(dir,'learning-steps.json'),'utf8'));
assert.deepEqual(manifest.steps.map(step=>step.metrics.faces),[5,5,6,7,7,7,7]);assert.equal(task.report.accepted,true);
for(const step of manifest.steps){const bytes=fs.readFileSync(path.join(dir,step.image));assert.equal(bytes.subarray(1,4).toString(),'PNG')}
const profile=fs.mkdtempSync(path.join(os.tmpdir(),'opencode','education-browser-'));
const port=18789,base='http://127.0.0.1:'+port;
const server=spawn(process.execPath,['server.mjs'],{cwd:root,env:{...process.env,STUDIO_PORT:String(port),STUDIO_TEST_NAMESPACE:'education_smoke',STUDIO_CODEX_API_KEY:'connection-probe-no-credential'},windowsHide:true,stdio:['ignore',fs.openSync(path.join(dir,'ui-server.log'),'w'),fs.openSync(path.join(dir,'ui-server-error.log'),'w')]});
let browser,ws;
console.log('Education smoke UI PID',server.pid);
try{
 for(let i=0;i<100;i++){try{if((await fetch(base+'/api/app-info')).ok)break}catch{}await new Promise(r=>setTimeout(r,200))}
 browser=spawn('C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',['--headless=new','--disable-gpu','--no-first-run','--no-default-browser-check','--hide-scrollbars','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{stdio:'ignore',windowsHide:true});
 for(let i=0;i<100&&!fs.existsSync(path.join(profile,'DevToolsActivePort'));i++)await new Promise(r=>setTimeout(r,150));
 const debugPort=fs.readFileSync(path.join(profile,'DevToolsActivePort'),'utf8').split('\n')[0];const targets=await(await fetch('http://127.0.0.1:'+debugPort+'/json/list')).json();
 ws=new WebSocket(targets.find(t=>t.type==='page').webSocketDebuggerUrl);await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j});
 let seq=0;const pending=new Map(),errors=[];
 ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.id){const p=pending.get(m.id);if(p){pending.delete(m.id);m.error?p.reject(Error(JSON.stringify(m.error))):p.resolve(m.result)}}else if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails.text)};
 const cmd=(method,params={})=>new Promise((resolve,reject)=>{const number=++seq;pending.set(number,{resolve,reject});ws.send(JSON.stringify({id:number,method,params}));setTimeout(()=>{if(pending.has(number)){pending.delete(number);reject(Error('CDP timeout '+method))}},15000).unref()});
 const evaluate=async expression=>{const response=await cmd('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(response.exceptionDetails)throw Error(JSON.stringify(response.exceptionDetails));return response.result.value};
 const shot=async name=>{const result=await cmd('Page.captureScreenshot',{format:'png',captureBeyondViewport:true});fs.writeFileSync(path.join(dir,name),Buffer.from(result.data,'base64'))};
 await cmd('Runtime.enable');await cmd('Page.enable');await cmd('Emulation.setDeviceMetricsOverride',{width:1500,height:1100,deviceScaleFactor:1,mobile:false});
 await cmd('Page.navigate',{url:base+'/repair?test=1&folderJob='+id});
 for(let i=0;i<100;i++){if(await evaluate("document.querySelectorAll('#learningSteps button').length===7"))break;await new Promise(r=>setTimeout(r,200))}
 assert.equal(await evaluate("document.querySelectorAll('#learningSteps button').length"),7);
 await evaluate("document.querySelectorAll('#learningSteps button')[2].click()");
 for(let i=0;i<40;i++){if(await evaluate("document.getElementById('learningImage').complete && document.getElementById('learningImage').naturalWidth>0"))break;await new Promise(r=>setTimeout(r,100))}
 assert.equal(await evaluate("document.getElementById('learningImage').naturalWidth"),1100);
 assert.match(await evaluate("document.getElementById('learningMetrics').textContent"),/面数 6/);
 assert.match(await evaluate("document.getElementById('learningCommands').textContent"),/CreatePlanarBreps/);
 assert.equal(await evaluate("document.querySelectorAll('#learningCommands [data-command=planar-brep]').length>0"),true);
 await evaluate("document.querySelector('#learningCommands [data-command=planar-brep]').click()");assert.equal(await evaluate("document.getElementById('commandDictionaryDialog').open"),true);assert.match(await evaluate("document.getElementById('commandDefinition').textContent"),/平面轮廓建面/);
 await evaluate("document.getElementById('closeCommands').click();document.querySelector('#learningCommands details').open=true");
 assert.match(await evaluate("document.querySelector('#learningCommands details').textContent"),/repair.py:/);
 await evaluate("document.getElementById('learningPanel').scrollIntoView({block:'start'})");await shot('learning-step-one-patch.png');
 await evaluate("document.getElementById('learningNext').click()");assert.match(await evaluate("document.getElementById('learningTitle').textContent"),/第2块面/);
 assert.equal(await evaluate("document.querySelectorAll('#learningCaption a[data-term=normal]').length"),1);
 await evaluate("document.querySelector('#learningCaption a[data-term=normal]').click()");assert.equal(await evaluate("document.getElementById('glossaryDialog').open"),true);
 assert.match(await evaluate("document.getElementById('termDefinition').textContent"),/垂直/);await shot('learning-normal-definition.png');
 await evaluate("document.getElementById('closeGlossary').click();document.getElementById('openGlossary').click();document.getElementById('glossarySearch').value='裸边';document.getElementById('glossarySearch').dispatchEvent(new Event('input'))");
 assert.equal(await evaluate("document.querySelectorAll('#glossaryList a').length"),1);
 await evaluate("document.getElementById('closeGlossary').click();document.getElementById('openCommands').click();document.getElementById('commandSearch').value='JoinBreps';document.getElementById('commandSearch').dispatchEvent(new Event('input'))");
 assert.equal(await evaluate("document.querySelectorAll('#commandList a').length"),1);
 await evaluate("document.querySelector('#commandList a').click()");assert.match(await evaluate("document.getElementById('commandDefinition').textContent"),/输入|公差/);await shot('learning-command-dictionary.png');
 assert.deepEqual(errors,[]);
 console.log('PASS 7 real Rhino snapshots, executed planar-face instructions, source code, separate command/term dictionaries and search; no browser exceptions.');
 await cmd('Browser.close');
}finally{
 ws?.close();browser?.kill();
 await fetch(base+'/api/shutdown',{method:'POST'}).catch(()=>{});
 await new Promise(resolve=>{if(server.exitCode!==null)return resolve();const timer=setTimeout(()=>{server.kill();resolve()},8000);server.once('exit',()=>{clearTimeout(timer);resolve()})});
}

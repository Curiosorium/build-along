import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {fileURLToPath,pathToFileURL} from 'node:url';
const root=path.dirname(fileURLToPath(import.meta.url)),profile=fs.mkdtempSync(path.join(os.tmpdir(),'opencode','command-offline-'));
const evidence=path.join(root,'repair-demo/instruction-tests');fs.mkdirSync(evidence,{recursive:true});
const pathsMode=process.argv.includes('--paths');
const cleanMode=process.argv.includes('--clean-ui');
const page=path.join(root,cleanMode?(pathsMode?'交付包/Rhino简洁教学版_Windows/离线建模路径比较.html':'交付包/Rhino简洁教学版_Windows/离线指令学习.html'):(pathsMode?'交付包/Rhino多路径教学版_Windows/离线建模路径比较.html':'交付包/Rhino指令教学版_Windows/离线指令学习.html'));
const child=spawn('C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',['--headless=new','--disable-gpu','--no-first-run','--no-default-browser-check','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{stdio:'ignore',windowsHide:true});let ws;
try{
 for(let i=0;i<100&&!fs.existsSync(path.join(profile,'DevToolsActivePort'));i++)await new Promise(resolve=>setTimeout(resolve,100));
 const port=fs.readFileSync(path.join(profile,'DevToolsActivePort'),'utf8').split('\n')[0],targets=await(await fetch('http://127.0.0.1:'+port+'/json/list')).json();
 ws=new WebSocket(targets.find(target=>target.type==='page').webSocketDebuggerUrl);await new Promise((resolve,reject)=>{ws.onopen=resolve;ws.onerror=reject});let sequence=0;const pending=new Map(),errors=[];
 ws.onmessage=event=>{const message=JSON.parse(event.data);if(message.id){const entry=pending.get(message.id);if(entry){pending.delete(message.id);message.error?entry.reject(Error(JSON.stringify(message.error))):entry.resolve(message.result)}}else if(message.method==='Runtime.exceptionThrown')errors.push(message.params.exceptionDetails.text)};
 const cmd=(method,params={})=>new Promise((resolve,reject)=>{const id=++sequence;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}));setTimeout(()=>{if(pending.has(id)){pending.delete(id);reject(Error('Browser timeout'))}},15000).unref()});
 const evaluate=async expression=>{const result=await cmd('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(result.exceptionDetails)throw Error(JSON.stringify(result.exceptionDetails));return result.result.value};
 const wait=async expression=>{for(let i=0;i<80;i++){if(await evaluate(expression))return;await new Promise(resolve=>setTimeout(resolve,100))}throw Error('UI wait failed')};
 await cmd('Runtime.enable');await cmd('Page.enable');await cmd('Emulation.setDeviceMetricsOverride',{width:1500,height:1100,deviceScaleFactor:1,mobile:false});await cmd('Page.navigate',{url:pathToFileURL(page).href});
 if(pathsMode){
  await wait("document.querySelectorAll('#paths>article').length===2 && [...document.querySelectorAll('#paths img')].every(image=>image.complete && image.naturalWidth>0)");
  assert.equal(await evaluate("document.querySelectorAll('#paths>article')[0].querySelectorAll('nav button').length"),9);assert.equal(await evaluate("document.querySelectorAll('#paths>article')[1].querySelectorAll('nav button').length"),6);
  await evaluate("document.querySelectorAll('#paths>article')[0].querySelector('nav button').click();document.querySelectorAll('#paths>article')[1].querySelectorAll('nav button')[1].click();document.querySelectorAll('#paths details').forEach(details=>details.open=true)");
  assert.match(await evaluate("document.querySelectorAll('#paths>article')[0].querySelector('pre').textContent"),/CreateFromBox/);
  assert.match(await evaluate("document.querySelectorAll('#paths>article')[1].querySelector('pre').textContent"),/CreateBooleanDifference/);
  await wait("[...document.querySelectorAll('#paths img')].every(image=>image.complete && image.naturalWidth>0)");
 }else{
 await wait("document.querySelectorAll('#calls article').length>0 && document.getElementById('image').complete && document.getElementById('image').naturalWidth>0");
 assert.equal(await evaluate("document.querySelectorAll('#steps button').length"),7);
 await evaluate("document.querySelector('#calls a[href=\"#command=planar-brep\"]').click()");assert.match(await evaluate("document.getElementById('definition').textContent"),/共面/);
 await evaluate("document.getElementById('search').value='JoinBreps';document.getElementById('search').dispatchEvent(new Event('input'));document.querySelector('#entries a').click()");assert.equal(await evaluate("document.querySelectorAll('#entries a').length"),1);assert.match(await evaluate("document.getElementById('definition').textContent"),/公差/);
 await evaluate("document.querySelectorAll('#steps button')[1].click();document.querySelector('#calls details').open=true;window.scrollTo(0,0)");assert.match(await evaluate("document.getElementById('calls').textContent"),/repair.py:/);
 }
 const picture=await cmd('Page.captureScreenshot',{format:'png',captureBeyondViewport:true});fs.writeFileSync(path.join(evidence,pathsMode?'offline-path-preview.png':'offline-command-preview.png'),Buffer.from(picture.data,'base64'));
 assert.deepEqual(errors,[]);fs.writeFileSync(path.join(evidence,pathsMode?'offline-path-check.json':'offline-check.json'),JSON.stringify({passed:true,source:page,checks:pathsMode?['two actual paths','9 and 6 stages','local images','distinct executed instructions','no JS exceptions']:['local images','actual code','dictionary links','search','no JS exceptions']},null,2));
 console.log(pathsMode?'PASS offline teaching-path comparison: two actual model sequences and distinct instructions.':'PASS offline instruction page: local images, actual source, dictionary link and search.');await cmd('Browser.close');
}finally{ws?.close();child.kill()}

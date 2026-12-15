import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
const base='http://127.0.0.1:8787';
const profile=fs.mkdtempSync(path.join(os.tmpdir(),'opencode','studio-dynamic-'));
const child=spawn('C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',['--headless=new','--disable-gpu','--no-first-run','--no-default-browser-check','--hide-scrollbars','--remote-debugging-port=9228','--user-data-dir='+profile,'about:blank'],{stdio:'ignore',windowsHide:true});
let ws;
try{
  let targets;for(let i=0;i<40;i++){try{targets=await(await fetch('http://127.0.0.1:9228/json/list')).json();break}catch{await new Promise(r=>setTimeout(r,250))}}
  ws=new WebSocket(targets.find(x=>x.type==='page').webSocketDebuggerUrl);await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j});
  let seq=0;const pending=new Map(),errors=[];
  ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.id){const p=pending.get(m.id);if(p){pending.delete(m.id);m.error?p.reject(Error(JSON.stringify(m.error))):p.resolve(m.result)}}else if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails.text)};
  const cmd=(method,params={})=>new Promise((resolve,reject)=>{const id=++seq;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}));setTimeout(()=>{if(pending.has(id)){pending.delete(id);reject(Error('CDP timeout'))}},15000).unref()});
  const evaluate=async expression=>(await cmd('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true})).result.value;
  await cmd('Runtime.enable');await cmd('Page.enable');await cmd('Emulation.setDeviceMetricsOverride',{width:1600,height:1100,deviceScaleFactor:1,mobile:false});
  const concise=process.argv.includes('--concise');
  const {id}=JSON.parse(fs.readFileSync(new URL(concise?'concise-task.json':'dynamic-task.json',import.meta.url),'utf8'));
  await cmd('Page.navigate',{url:base+'/?task='+id});
  for(let i=0;i<80;i++){if(await evaluate("!!document.getElementById('width') && document.getElementById('connection').textContent.includes('Rhino 工具已连接')"))break;await new Promise(r=>setTimeout(r,300))}
  const a=await(await fetch(base+'/api/tasks/'+id)).json();
  async function controls(){return evaluate("Array.from(document.querySelectorAll('#fields input,#fields select')).map(el=>({path:JSON.parse(el.dataset.parameterPath),value:el.type==='checkbox'?el.checked:el.tagName==='SELECT'?JSON.parse(el.value):el.type==='number'?Number(el.value):el.value}))")}
  const first=await controls();assert.ok(first.length>=1);
  for(const entry of first){let value=a.spec;for(const key of entry.path)value=value[key];assert.deepEqual(entry.value,value)}
  assert.equal(await evaluate("document.getElementById('generate').disabled"),false);
  if(concise){assert.equal(await evaluate("document.getElementById('depth')===null"),true);assert.equal(await evaluate("document.getElementById('thickness')===null"),true);assert.equal(await evaluate("document.getElementById('defaultValues').parentElement.open"),false);}
  let shot=await cmd('Page.captureScreenshot',{format:'png',captureBeyondViewport:true});fs.writeFileSync(new URL(concise?'ui-concise.png':'ui-dynamic-parameters.png',import.meta.url),Buffer.from(shot.data,'base64'));
  console.log('PASS A: every control value matches the live OpenCode parameter object.');
  if(!concise){
  const brief='做一个宽120厘米、深32厘米、4层、每层净高35厘米、板厚2厘米、限高180厘米的书架，材质是橡木，颜色是白色，需要背板。请把材质、颜色、是否有背板也作为可编辑参数列出。';
  await evaluate(`document.getElementById('brief').value=${JSON.stringify(brief)};document.getElementById('brief').dispatchEvent(new Event('input'));document.getElementById('interpret').click()`);
  let b;
  for(let i=0;i<180;i++){
    const newID=await evaluate("new URLSearchParams(location.search).get('task')");
    if(newID&&newID!==id){b=await(await fetch(base+'/api/tasks/'+newID)).json();if(b.status==='error')throw Error(b.events.at(-1)?.detail);if(b.status==='awaiting_confirmation'&&await evaluate("document.getElementById('specOrigin').textContent.includes('自动生成')"))break;}
    await new Promise(r=>setTimeout(r,500));
  }
  assert.equal(b.status,'awaiting_confirmation');assert.ok(Object.keys(b.spec).length>7);
  const second=await controls();assert.ok(second.some(x=>typeof x.value==='boolean'));
  assert.ok(second.some(x=>typeof x.value==='string'));
  for(const entry of second){let value=b.spec;for(const key of entry.path)value=value[key];assert.deepEqual(entry.value,value)}
  assert.ok(Object.values(b.parameterSchema.properties).some(x=>/材质/.test(x.title)));
  assert.ok(Object.values(b.parameterSchema.properties).some(x=>/背板/.test(x.title)));
  assert.equal(await evaluate("document.getElementById('generate').disabled"),true,'Unimplemented construction must stay visible without pretending it is supported');
  assert.match(await evaluate("document.getElementById('rawParameters').textContent"),/parameterSchema/);
  assert.deepEqual(errors,[]);
  shot=await cmd('Page.captureScreenshot',{format:'png',captureBeyondViewport:true});fs.writeFileSync(new URL('ui-dynamic-extra.png',import.meta.url),Buffer.from(shot.data,'base64'));
  fs.writeFileSync(new URL('dynamic-extra-task.json',import.meta.url),JSON.stringify({id:b.id},null,2));
  console.log('PASS B: clicking Parse changed the URL, live-polled a new OpenCode response, and generated new string/boolean controls.',JSON.stringify(Object.keys(b.spec)));
  }
  await cmd('Browser.close');
}finally{if(ws)ws.close();child.kill()}

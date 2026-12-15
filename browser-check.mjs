import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
const root=path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Z]:)/i,'$1'));
const profile=fs.mkdtempSync(path.join(os.tmpdir(),'opencode','studio-browser-'));
const edge='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const child=spawn(edge,['--headless=new','--disable-gpu','--no-first-run','--no-default-browser-check','--hide-scrollbars','--remote-debugging-port=9228','--user-data-dir='+profile,'about:blank'],{stdio:'ignore',windowsHide:true});
let ws;
try{
  let targets;
  for(let i=0;i<40;i++){try{targets=await(await fetch('http://127.0.0.1:9228/json/list')).json();break}catch{await new Promise(r=>setTimeout(r,250))}}
  const target=targets.find(x=>x.type==='page');assert.ok(target);
  ws=new WebSocket(target.webSocketDebuggerUrl);await new Promise((resolve,reject)=>{ws.onopen=resolve;ws.onerror=reject});
  let seq=0;const pending=new Map(),errors=[];
  ws.onmessage=e=>{const message=JSON.parse(e.data);if(message.id){const item=pending.get(message.id);if(item){pending.delete(message.id);message.error?item.reject(Error(JSON.stringify(message.error))):item.resolve(message.result)}}else if(message.method==='Runtime.exceptionThrown')errors.push(message.params.exceptionDetails.text)};
  const cmd=(method,params={})=>new Promise((resolve,reject)=>{const id=++seq;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}));setTimeout(()=>{if(pending.has(id)){pending.delete(id);reject(Error('CDP timeout '+method))}},15000).unref()});
  const evaluate=async expression=>(await cmd('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true})).result.value;
  await cmd('Runtime.enable');await cmd('Page.enable');await cmd('Emulation.setDeviceMetricsOverride',{width:1600,height:1100,deviceScaleFactor:1,mobile:false});
  const divided=process.argv.includes('--dividers');
  const codegen=process.argv.includes('--codegen');
  const {id}=JSON.parse(fs.readFileSync(new URL(codegen?'codegen-task.json':divided?'divider-task.json':'integration-task.json',import.meta.url),'utf8'));
  const expected=await(await fetch('http://127.0.0.1:8787/api/tasks/'+id)).json();
  await cmd('Page.navigate',{url:'http://127.0.0.1:8787/?task='+id});
  let loaded=false;
  for(let i=0;i<50;i++){loaded=await evaluate("!!document.getElementById('preview') && !document.getElementById('preview').hidden && document.getElementById('preview').complete && document.getElementById('preview').naturalWidth>0");if(loaded)break;await new Promise(r=>setTimeout(r,300))}
  assert.equal(loaded,true,'Rhino screenshot loads in browser');
  for(let i=0;i<60;i++){
    if(await evaluate("document.getElementById('connection').textContent.includes('OpenCode 已连接 · Rhino 工具已连接')"))break;
    await new Promise(r=>setTimeout(r,300));
  }
  const result=await evaluate("({connection:document.getElementById('connection').textContent,checks:document.getElementById('checks').textContent,levels:document.getElementById('levels').value,events:document.getElementById('events').children.length,overflow:document.documentElement.scrollWidth>innerWidth})");
  assert.equal(result.levels,String(expected.spec.levels));
  if(codegen){
    assert.equal(expected.report.codegen,true);
    assert.match(result.checks,/顶部/);assert.match(result.checks,/两侧/);assert.match(result.checks,/待复核|待人工确认/);
    assert.equal(await evaluate("document.getElementById('codeLink').hidden"),false);
    assert.equal(await evaluate("document.querySelectorAll('#fields input[type=checkbox]:checked').length"),2);
    assert.equal(await evaluate("document.querySelectorAll('#checks > .check').length"),4);
  }else assert.ok(result.checks.includes(expected.report.measured.height.toFixed(1)));
  assert.ok(result.events>3);assert.equal(result.overflow,false);assert.deepEqual(errors,[]);assert.match(result.connection,/Rhino 工具已连接/);
  if(divided){
    assert.equal(await evaluate("document.querySelector('#dividerFields input[data-level=\"1\"]').value"),'2');
    assert.equal(await evaluate("document.querySelector('#dividerFields input[data-level=\"2\"]').value"),'2');
    assert.match(result.checks,/指定层分隔布局/);
    await evaluate("document.getElementById('brief').value+='再修改一下';document.getElementById('brief').dispatchEvent(new Event('input'))");
    assert.equal(await evaluate("document.getElementById('generate').disabled"),true);
    assert.match(await evaluate("document.getElementById('specOrigin').textContent"),/需求已修改/);
    await evaluate(`document.getElementById('brief').value=${JSON.stringify(expected.brief)};document.getElementById('brief').dispatchEvent(new Event('input'))`);
    assert.equal(await evaluate("document.getElementById('generate').disabled"),false);
  }
  const screenshot=await cmd('Page.captureScreenshot',{format:'png',captureBeyondViewport:true});
  fs.writeFileSync(new URL(codegen?'ui-codegen.png':divided?'ui-dividers.png':process.argv.includes('--repair')?'ui-preview.png':'ui-current.png',import.meta.url),Buffer.from(screenshot.data,'base64'));
  console.log('PASS browser:',JSON.stringify(result));
  const [editableKey,originalValue]=Object.entries(expected.parameters||expected.spec).find(([key,value])=>typeof value==='number');
  await evaluate(`document.getElementById(${JSON.stringify(editableKey)}).value=${originalValue+1};document.getElementById(${JSON.stringify(editableKey)}).dispatchEvent(new Event('input'))`);
  assert.match(await evaluate("document.getElementById('resultbadge').textContent"),/新参数待提交/);
  await evaluate(`document.getElementById(${JSON.stringify(editableKey)}).value=${originalValue};document.getElementById(${JSON.stringify(editableKey)}).dispatchEvent(new Event('input'))`);
  await cmd('Emulation.setDeviceMetricsOverride',{width:1366,height:900,deviceScaleFactor:1,mobile:false});
  assert.equal(await evaluate('document.documentElement.scrollWidth>innerWidth'),false,'No horizontal overflow at presentation size');
  await cmd('Emulation.setDeviceMetricsOverride',{width:1600,height:1100,deviceScaleFactor:1,mobile:false});
  if(process.argv.includes('--repair')){
    await evaluate("document.getElementById('repair').click()");
    let repaired=false;
    for(let i=0;i<240;i++){
      const state=await evaluate("({badge:document.getElementById('resultbadge').textContent,height:document.getElementById('checks').textContent,levels:document.getElementById('levels').value})");
      if(state.levels==='4'&&state.badge==='结果待审阅'&&state.height.includes('150.0')){repaired=true;break}
      if(state.badge==='执行未完成')throw Error('Repair task failed');
      await new Promise(r=>setTimeout(r,1500));
    }
    assert.equal(repaired,true,'Repair performs another actual Rhino build');
    await evaluate("document.getElementById('accept').click()");
    await new Promise(r=>setTimeout(r,1000));
    assert.equal(await evaluate("document.getElementById('resultbadge').textContent"),'设计师已确认');
    const final=await cmd('Page.captureScreenshot',{format:'png',captureBeyondViewport:true});fs.writeFileSync(new URL('ui-confirmed.png',import.meta.url),Buffer.from(final.data,'base64'));
    console.log('PASS repair and designer confirmation through browser.');
  }
  await cmd('Browser.close');
}finally{if(ws)ws.close();child.kill()}

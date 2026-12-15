import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import http from 'node:http';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {createImageBriefController} from './image-brief-controller.mjs';
import {createDirectoryController} from './directory-controller.mjs';
import {createImageModelController} from './image-model-controller.mjs';
import {bookcasePlan} from './teaching-path-fixtures.mjs';
const root=path.dirname(fileURLToPath(import.meta.url)),temp=fs.mkdtempSync(path.join(os.tmpdir(),'opencode','image-brief-browser-'));
fs.cpSync(path.join(root,'repair-demo/runtime'),path.join(temp,'repair-demo/runtime'),{recursive:true});
const evidence=path.join(root,'repair-demo/image-brief-tests');fs.mkdirSync(evidence,{recursive:true});
const fixture={title:'界面测试夹具：折角壳体范式',summary:'此结果仅用于浏览器交互验证，不是模型实际识别结果。',features:[{description:'参考底部的转折关系',imageNumbers:[1,2],confidence:'medium'}],variations:['截图中的缺口状态不同'],uncertainties:['不能仅凭图片确定精确尺寸'],suggestedGoal:'修复开口、保留底部转折，形成封闭实体。',verification:[{criterion:'裸边归零',method:'geometry'},{criterion:'折角外观与参考相符',method:'visual'}]};
const generation=process.argv.includes('--generate');
const pathsMode=process.argv.includes('--paths');
const generatedFixture=path.join(root,'repair-demo/image-model-runs/ed000002-0000-4000-8000-000000000002');
let executionPrompt='';const oc=async()=>({id:'browser-fixture-thread'});
const record=(task,kind,title,detail)=>{task.events.push({kind,title,detail});fs.writeFileSync(path.join(task.dir,'task.json'),JSON.stringify(task))};
const callAgent=async(task,prompt,phase,parts)=>{
 if(phase==='image-brief'){assert.equal(parts.length,2);return JSON.stringify(fixture)}
 if(phase==='model-plan'){assert.equal(parts.length,pathsMode?0:2);return pathsMode?JSON.stringify(bookcasePlan):fs.readFileSync(path.join(generatedFixture,'plan.json'),'utf8')}
 if(phase==='image-model'){executionPrompt=prompt;assert.equal(parts.length,pathsMode?0:2);const source=pathsMode?path.join(root,'repair-demo/image-model-runs',task.plan.selectedPathId==='panels'?'ed000003-0000-4000-8000-000000000003':'ed000004-0000-4000-8000-000000000004'):generatedFixture;for(const file of ['construction.py','report.json','after.png','result.3dm','learning-steps.json'])fs.copyFileSync(path.join(source,file),path.join(task.dir,file));fs.cpSync(path.join(source,'steps'),path.join(task.dir,'steps'),{recursive:true});const report=JSON.parse(fs.readFileSync(path.join(task.dir,'report.json'),'utf8'));report.planFileHash=crypto.createHash('sha256').update(fs.readFileSync(path.join(task.dir,'plan.json'))).digest('hex');fs.writeFileSync(path.join(task.dir,'report.json'),JSON.stringify(report));return '测试使用先前真实Rhino运行结果作为接口夹具；模型调用为模拟。'}
 executionPrompt=prompt;throw Error('测试止于执行入口，未调用Rhino');
};
const images=createImageBriefController({root:temp,oc,callAgent,record,isReady:()=>true});
const directory=createDirectoryController({root:temp,oc,callAgent,record,isReady:()=>true,resolveImageBrief:images.confirmed});
const modeling=createImageModelController({root:temp,oc,callAgent,record,isReady:()=>true,imageBriefs:images,directory:directory.directory,isOtherBusy:directory.busy});
const server=http.createServer(async(req,res)=>{
 const url=new URL(req.url,'http://localhost');
 if(await modeling.handle(req,res,url))return;if(await images.handle(req,res,url))return;if(await directory.handle(req,res,url))return;
 if(url.pathname==='/api/health'){res.setHeader('content-type','application/json');res.end(JSON.stringify({ready:true,engineMode:'codex',mcp:{rhino:{status:'connected'}},models:[]}));return}
 const file=url.pathname==='/repair'?'repair-live.html':url.pathname.slice(1);
 if(!/^[a-z-]+\.(html|js|css)$/.test(file)||!fs.existsSync(path.join(root,'public',file))){res.writeHead(404);res.end();return}
 res.setHeader('content-type',file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html');fs.createReadStream(path.join(root,'public',file)).pipe(res);
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const base='http://127.0.0.1:'+server.address().port;
const profile=path.join(temp,'browser');fs.mkdirSync(profile);
const child=spawn('C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',['--headless=new','--disable-gpu','--no-first-run','--no-default-browser-check','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{stdio:'ignore',windowsHide:true});let ws;
try{
 for(let i=0;i<100&&!fs.existsSync(path.join(profile,'DevToolsActivePort'));i++)await new Promise(resolve=>setTimeout(resolve,100));
 const port=fs.readFileSync(path.join(profile,'DevToolsActivePort'),'utf8').split('\n')[0],targets=await(await fetch('http://127.0.0.1:'+port+'/json/list')).json();
 ws=new WebSocket(targets.find(target=>target.type==='page').webSocketDebuggerUrl);await new Promise((resolve,reject)=>{ws.onopen=resolve;ws.onerror=reject});
 let sequence=0;const pending=new Map(),errors=[];
 ws.onmessage=event=>{const message=JSON.parse(event.data);if(message.id){const p=pending.get(message.id);if(p){pending.delete(message.id);message.error?p.reject(Error(JSON.stringify(message.error))):p.resolve(message.result)}}else if(message.method==='Runtime.exceptionThrown')errors.push(message.params.exceptionDetails.text)};
 const cmd=(method,params={})=>new Promise((resolve,reject)=>{const id=++sequence;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}));setTimeout(()=>{if(pending.has(id)){pending.delete(id);reject(Error('CDP timeout'))}},15000).unref()});
 const evaluate=async expression=>{const result=await cmd('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(result.exceptionDetails)throw Error(JSON.stringify(result.exceptionDetails));return result.result.value};
 const until=async expression=>{for(let i=0;i<150;i++){if(await evaluate(expression))return;await new Promise(resolve=>setTimeout(resolve,100))}throw Error('UI wait: '+expression)};
 const file=async(selector,files)=>{const dom=await cmd('DOM.getDocument'),found=await cmd('DOM.querySelector',{nodeId:dom.root.nodeId,selector});await cmd('DOM.setFileInputFiles',{nodeId:found.nodeId,files})};
 await cmd('Runtime.enable');await cmd('Page.enable');await cmd('Emulation.setDeviceMetricsOverride',{width:1550,height:1150,deviceScaleFactor:1,mobile:false});await cmd('Page.navigate',{url:base+'/repair?test=1'});
  await until("document.getElementById('connection')?.textContent==='已连接'");
 assert.equal(await evaluate("document.getElementById('referenceHelp')===null && document.getElementById('referenceOptional')===null"),true);
 if(pathsMode){
  await evaluate("document.getElementById('goal').value='建立一个四层书架，比较逐块板件和整体布尔减法的建模思路。';document.getElementById('goal').dispatchEvent(new Event('input'))");
  await until("!document.getElementById('start').disabled");assert.equal(await evaluate("document.getElementById('referenceImages').files.length"),0);
  await evaluate("document.getElementById('start').click()");await until("document.getElementById('modelPlanDialog').open");
  assert.equal(await evaluate("document.querySelectorAll('#modelLearningPaths input[type=radio]').length"),2);assert.equal(await evaluate("document.querySelectorAll('#modelLearningPaths input:checked').length"),0);assert.equal(await evaluate("document.getElementById('confirmModelPlan').disabled"),true);
  await evaluate("document.querySelector('#modelLearningPaths input[value=panels]').click()");assert.match(await evaluate("document.getElementById('modelPlanSteps').textContent"),/左右侧板/);assert.equal(await evaluate("document.getElementById('modelWidth').value"),'900');
  const selectionShot=await cmd('Page.captureScreenshot',{format:'png',captureBeyondViewport:true});fs.writeFileSync(path.join(evidence,'teaching-path-selection-ui.png'),Buffer.from(selectionShot.data,'base64'));
  await evaluate("document.getElementById('confirmModelPlan').click()");await until("document.getElementById('status').textContent==='已生成'");assert.match(await evaluate("document.getElementById('metrics').textContent"),/部件8/);assert.match(executionPrompt,/逐块板件构造/);
  const firstId=await evaluate("new URLSearchParams(location.search).get('modelJob')"),firstBytes=Buffer.from(await(await fetch(base+'/api/image-model/tasks/'+firstId+'/result.3dm')).arrayBuffer()),firstHash=crypto.createHash('sha256').update(firstBytes).digest('hex');
  await evaluate("document.getElementById('tryAnotherPath').click()");await until("document.getElementById('modelPlanDialog').open");assert.equal(await evaluate("document.querySelectorAll('#modelLearningPaths input:checked').length"),0);assert.equal(await evaluate("document.getElementById('modelWidth').value"),'900');
  await evaluate("document.querySelector('#modelLearningPaths input[value=subtract]').click()");assert.match(await evaluate("document.getElementById('modelPlanSteps').textContent"),/布尔差集/);
  await evaluate("document.getElementById('confirmModelPlan').click()");await until("document.getElementById('status').textContent==='已生成'");assert.match(await evaluate("document.getElementById('metrics').textContent"),/部件1/);assert.match(executionPrompt,/整体体块布尔减法/);
  await until("document.querySelectorAll('#pathResults article').length===2");assert.match(await evaluate("document.getElementById('learningPathLabel').textContent"),/布尔减法/);
  assert.equal(await evaluate("document.body.innerText.includes('不一定是最终成品') || document.body.innerText.includes('几何检查与目标核对是两件事')"),false);
  assert.equal(crypto.createHash('sha256').update(Buffer.from(await(await fetch(base+'/api/image-model/tasks/'+firstId+'/result.3dm')).arrayBuffer())).digest('hex'),firstHash);
  await until("[...document.querySelectorAll('#pathResults img')].every(image=>image.complete && image.naturalWidth>0)");
  await evaluate("document.getElementById('pathResults').scrollIntoView({block:'start'});document.querySelector('.main-area').scrollTop=document.querySelector('.main-area').scrollHeight;new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))");
  console.log('Path comparison scroll',await evaluate("JSON.stringify({height:document.querySelector('.main-area').clientHeight,scroll:document.querySelector('.main-area').scrollTop,content:document.querySelector('.main-area').scrollHeight,comparisonTop:document.getElementById('pathResults').getBoundingClientRect().top})"));
  const comparisonShot=await cmd('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});fs.writeFileSync(path.join(evidence,'teaching-path-comparison-ui.png'),Buffer.from(comparisonShot.data,'base64'));
  await evaluate("document.getElementById('saveFlow').click();document.getElementById('approveSave').click()");await until("document.getElementById('status').textContent==='已存储'");
  const directoryInfo=await(await fetch(base+'/api/image-model/directory?test=1')).json();assert.equal(directoryInfo.flows[0].learningPath.id,'subtract');
  await cmd('Page.reload');await until("document.getElementById('status').textContent==='已存储'");assert.equal(await evaluate("document.querySelectorAll('#pathResults article').length"),2);assert.deepEqual(errors,[]);
  console.log('PASS teaching paths UI: text-only goal, explicit choice, shared dimensions, different executed paths, retained first model, comparison, approved storage and reload. AI calls are mocked; geometry from two real Rhino executions.');await cmd('Browser.close');
 }else{
 const source=path.join(root,'repair-demo/directory-tests/ed000001-0000-4000-8000-000000000001');
 await file('#referenceImages',[path.join(source,'before.png'),path.join(source,'after.png')]);
 await until("document.querySelectorAll('#referencePreview img').length===2 && !document.getElementById('analyzeImages').disabled");
 if(generation){
  assert.equal(await evaluate("document.getElementById('taskMode').value"),'generate');assert.equal(await evaluate("document.getElementById('modelFile').files.length"),0);assert.equal(await evaluate("document.getElementById('goal').value"),'');
  await until("!document.getElementById('start').disabled");await evaluate("document.getElementById('start').click()");
   await until("document.getElementById('modelPlanDialog').open");assert.equal(await evaluate("document.getElementById('modelLength').value"),'120');
   assert.equal(await evaluate("document.getElementById('modelPlanDialog').textContent.includes('不一定是最终成品')"),false);
  const planShot=await cmd('Page.captureScreenshot',{format:'png',captureBeyondViewport:true});fs.writeFileSync(path.join(evidence,'image-to-model-plan-ui.png'),Buffer.from(planShot.data,'base64'));
   assert.equal(await evaluate("document.getElementById('confirmModelPlan').disabled"),true);await evaluate("document.querySelector('#modelLearningPaths input[value=solid-cuts]').click()");
   await evaluate("document.getElementById('confirmModelPlan').click()");await until("document.getElementById('status').textContent==='已生成'");
  await until("document.getElementById('before').complete && document.getElementById('before').naturalWidth>0");
  assert.match(executionPrompt,/无需已有3dm/);assert.equal(await evaluate("document.querySelectorAll('#learningSteps button').length"),5);assert.match(await evaluate("document.getElementById('metrics').textContent"),/部件4/);
   await evaluate("document.querySelectorAll('#learningSteps button')[1].click()");assert.match(await evaluate("document.getElementById('learningCommands').textContent"),/CreateBooleanDifference/);
   assert.equal(await evaluate("document.getElementById('learningMetrics').textContent.includes('当前包含')"),false);
  await evaluate("document.querySelector('#learningCommands [data-command=boolean-difference]').click()");assert.equal(await evaluate("document.getElementById('commandDictionaryDialog').open"),true);assert.match(await evaluate("document.getElementById('commandDefinition').textContent"),/顺序/);await evaluate("document.getElementById('closeCommands').click()");
  const resultShot=await cmd('Page.captureScreenshot',{format:'png',captureBeyondViewport:true});fs.writeFileSync(path.join(evidence,'image-to-model-result-ui.png'),Buffer.from(resultShot.data,'base64'));
  const folderBefore=await(await fetch(base+'/api/image-model/directory?test=1')).json();assert.equal(folderBefore.flows.length,0);
  await evaluate("document.getElementById('saveFlow').click();document.getElementById('cancelSave').click()");assert.equal((await(await fetch(base+'/api/image-model/directory?test=1')).json()).flows.length,0);
  await evaluate("document.getElementById('saveFlow').click();document.getElementById('approveSave').click()");await until("document.getElementById('status').textContent==='已存储'");
  assert.equal((await(await fetch(base+'/api/image-model/directory?test=1')).json()).flows.length,1);
  assert.equal((await(await fetch(base+'/api/folder-repair/directory?test=1')).json()).flows.length,0);
  await cmd('Page.reload');await until("document.getElementById('status').textContent==='已存储'");assert.equal(await evaluate("document.getElementById('taskMode').value"),'generate');assert.deepEqual(errors,[]);
  console.log('PASS image generation UI: no3dm, no written hint, automatic analysis, editable plan, generated geometry view,5 real recorded steps, cancellable approval, storage and reload. AI calls are mocked; geometry assets originate from actual Rhino smoke test.');
  await cmd('Browser.close');
 }else{
 await evaluate("document.getElementById('taskMode').value='repair';document.getElementById('taskMode').dispatchEvent(new Event('change'))");
 await until("document.getElementById('start').disabled");
 assert.equal(await evaluate("document.getElementById('start').disabled"),true);
 await evaluate("document.getElementById('analyzeImages').click()");await until("document.getElementById('imageBriefDialog').open");
 assert.equal(await evaluate("document.querySelectorAll('#imageBriefFeatures a').length"),2);
  assert.match(await evaluate("document.getElementById('imageBriefVerification').textContent"),/几何/);
 const shot=await cmd('Page.captureScreenshot',{format:'png',captureBeyondViewport:true});fs.writeFileSync(path.join(evidence,'image-brief-confirmation-ui.png'),Buffer.from(shot.data,'base64'));
 await evaluate("document.getElementById('imageBriefGoal').value+=' 不改变外壳已有曲面。';document.getElementById('confirmImageBrief').click()");
 await until("!document.getElementById('imageBriefDialog').open && document.getElementById('referenceState').textContent.includes('已确认')");
 assert.match(await evaluate("document.getElementById('goal').value"),/不改变/);
 await cmd('Page.reload');await until("document.getElementById('referenceState').textContent.includes('已确认')");
 assert.equal(await evaluate("document.querySelectorAll('#referencePreview img').length"),2);
 const model=path.join(root,'现场演示素材',fs.readdirSync(path.join(root,'现场演示素材')).find(name=>name.startsWith('02')&&name.endsWith('.3dm')));
 await file('#modelFile',[model]);await until("!document.getElementById('start').disabled");
 await evaluate("document.getElementById('start').click()");for(let i=0;i<100&&!executionPrompt;i++)await new Promise(resolve=>setTimeout(resolve,100));
    assert.match(executionPrompt,/图片集需求/);assert.match(executionPrompt,/不改变外壳已有曲面/);assert.match(executionPrompt,/视觉条件/);
    await until("new URLSearchParams(location.search).has('folderJob')");await cmd('Page.reload');await until("document.getElementById('referenceState').textContent.includes('已确认')");
    await evaluate("document.getElementById('reviewImages').click()");assert.equal(await evaluate("document.getElementById('confirmImageBrief').disabled"),true);
     assert.equal(await evaluate("document.getElementById('imageBriefError').textContent"),'');
 assert.deepEqual(errors,[]);assert.deepEqual(fs.readdirSync(path.join(temp,'本地流程')),[]);
 console.log('PASS browser: real image upload, two ordered attachments (model response mocked), evidence, editable confirmation, reload, repair handoff, no browser exceptions.');
 await cmd('Browser.close');
  }
 }
}finally{ws?.close();child.kill();server.closeAllConnections();await new Promise(resolve=>server.close(resolve))}

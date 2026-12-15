import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import {validateModelPlan,modelHash} from './image-model.mjs';
import {MODEL_FILES,modelFlowHash,commitModelFlow,scanModelFlows} from './model-flow.mjs';
import {createImageModelController} from './image-model-controller.mjs';
import {mousePaths} from './teaching-path-fixtures.mjs';
const raw={title:'概念外壳',objectType:'mouse',summary:'合理简化的参考外壳',dimensionsMm:{length:120,width:65,height:40},assumptions:[],parts:[{name:'主体',role:'body',purpose:'描述轮廓'}],steps:[{title:'建面',explanation:'从空白文档开始'}],manualChecks:['对照图片检查轮廓'],learningPaths:mousePaths};
test('image modeling plan uses explicit concept dimensions rather than inferring measured sizes',()=>{
 const plan=validateModelPlan(raw);assert.equal(plan.dimensionBasis,'concept_assumption');assert.match(plan.assumptions[0],/不是|没有|建议/);
 assert.throws(()=>validateModelPlan({...raw,dimensionsMm:{...raw.dimensionsMm,length:NaN}}),/尺寸/);
 assert.throws(()=>validateModelPlan({...raw,parts:[]}),/部件/);
});
test('generation workflows require approval and remain separate from repair versions',()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'opencode','model-flow-'));
 try{const files=Object.fromEntries(MODEL_FILES.map(name=>[name,'content '+name]));const bundle={id:'mouse-concept',name:'鼠标概念',version:'1.0.0',objectType:'mouse',files,hash:modelFlowHash(files)};
 assert.throws(()=>commitModelFlow(root,bundle,{approved:false,expectedHash:bundle.hash}),/同意/);assert.equal(scanModelFlows(root).length,0);
 const stored=commitModelFlow(root,bundle,{approved:true,expectedHash:bundle.hash});assert.equal(scanModelFlows(root)[0].id,'mouse-concept');
 assert.throws(()=>commitModelFlow(root,{...bundle,files:{...files,'construction.py':'different'}},{approved:true,expectedHash:bundle.hash}),/同意/);
 assert.equal(fs.readFileSync(path.join(stored.path,'construction.py'),'utf8'),'content construction.py');
 fs.writeFileSync(path.join(stored.path,'construction.py'),'tampered');assert.equal(scanModelFlows(root).length,0);assert.throws(()=>commitModelFlow(root,bundle,{approved:true,expectedHash:bundle.hash}),/内容变化/);
 }finally{fs.rmSync(root,{recursive:true,force:true})}
});
test('images start a plan without any3dm; only explicit matching confirmation starts Rhino execution',async()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'opencode','image-model-api-'));fs.mkdirSync(path.join(root,'repair-demo/runtime'),{recursive:true});fs.writeFileSync(path.join(root,'repair-demo/runtime/image_model_job.py'),'# host runner');
 let starts=0,referenceInput;
 const reference={id:'ref',hash:'hash',result:{title:'鼠标外形'},images:[]};
 const imageBriefs={forGeneration:async input=>{referenceInput=input;return reference},attachments:()=>[]};
 const record=(t,kind,title,detail)=>{t.events.push({kind,title,detail});fs.writeFileSync(path.join(t.dir,'task.json'),JSON.stringify(t))};
 const controller=createImageModelController({root,oc:async()=>({id:'test-thread'}),callAgent:async(t,prompt,phase)=>{if(phase==='model-plan')return JSON.stringify(raw);starts++;throw Error('intentional stop before Rhino')},record,isReady:()=>true,imageBriefs,directory:()=>path.join(root,'flows')});
 const server=http.createServer(async(req,res)=>{await controller.handle(req,res,new URL(req.url,'http://localhost'))});await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const base='http://127.0.0.1:'+server.address().port;
 const post=async(route,data)=>{const r=await fetch(base+route,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(data)});return {status:r.status,value:await r.json()}};
 try{
 const created=await post('/api/image-model/tasks?test=1',{imageIds:['image-one'],hint:''});assert.equal(created.status,202);const id=created.value.id;
 let current;for(let i=0;i<30;i++){current=await(await fetch(base+'/api/image-model/tasks/'+id)).json();if(current.status==='awaiting_plan')break;await new Promise(resolve=>setTimeout(resolve,10))}
 assert.equal(current.status,'awaiting_plan');assert.equal(referenceInput.test,true);assert.equal(starts,0);assert.equal(current.kind,'image-model');
 assert.equal((await post('/api/image-model/tasks/'+id+'/confirm-plan',{confirmed:true,expectedHash:'wrong'})).status,400);assert.equal(starts,0);
 assert.equal((await post('/api/image-model/tasks/'+id+'/confirm-plan',{confirmed:true,expectedHash:current.planHash})).status,400);assert.equal(starts,0);
 assert.equal((await post('/api/image-model/tasks/'+id+'/confirm-plan',{confirmed:true,expectedHash:current.planHash,pathId:'not-a-path'})).status,400);assert.equal(starts,0);
 const plan=await post('/api/image-model/tasks/'+id+'/confirm-plan',{confirmed:true,expectedHash:current.planHash,pathId:'solid-cuts',dimensionsMm:{length:130,width:70,height:45}});assert.equal(plan.status,202);
 assert.equal(plan.value.plan.dimensionBasis,'user_edited');assert.equal(plan.value.planHash,modelHash(plan.value.plan));
 assert.equal(plan.value.plan.selectedPathId,'solid-cuts');
  for(let i=0;i<30&&starts===0;i++)await new Promise(resolve=>setTimeout(resolve,10));assert.equal(starts,1);
  assert.equal((await post('/api/image-model/tasks/'+id+'/approve',{approved:true})).status,400);assert.equal(fs.existsSync(path.join(root,'flows')),false);
  const alternative=await post('/api/image-model/tasks/'+id+'/try-path',{expectedHash:plan.value.planHash});assert.equal(alternative.status,202);assert.notEqual(alternative.value.id,id);assert.equal(alternative.value.status,'awaiting_plan');assert.equal(alternative.value.plan.selectedPathId,undefined);assert.deepEqual(alternative.value.plan.dimensionsMm,plan.value.plan.dimensionsMm);assert.equal(starts,1);
  const textOnly=await post('/api/image-model/tasks?test=1',{hint:'建一个书架'});assert.equal(textOnly.status,202);let textTask;
  for(let i=0;i<30;i++){textTask=await(await fetch(base+'/api/image-model/tasks/'+textOnly.value.id)).json();if(textTask.status==='awaiting_plan')break;await new Promise(resolve=>setTimeout(resolve,10))}
  assert.equal(textTask.imageBrief,null);assert.match(textTask.inputName,/文字/);assert.equal(textTask.status,'awaiting_plan');
  const retry=await post('/api/image-model/tasks/'+id+'/retry-build',{confirmed:true,expectedHash:plan.value.planHash});assert.equal(retry.status,202);assert.equal(retry.value.plan.selectedPathId,'solid-cuts');assert.equal(retry.value.retryOf,id);assert.notEqual(retry.value.id,id);
  assert.equal(fs.existsSync(path.join(root,'repair-demo/image-model-runs',retry.value.id,'report.json')),false);
  assert.equal(fs.existsSync(path.join(root,'repair-demo/image-model-runs',retry.value.id,'prior-failure.json')),true);
 }finally{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));fs.rmSync(root,{recursive:true,force:true})}
});
test('recover an already returned multi-path plan without repeating inference or starting construction',async()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'opencode','plan-recovery-'));let calls=0;
 const record=(task,kind,title,detail)=>{task.events.push({kind,title,detail});fs.writeFileSync(path.join(task.dir,'task.json'),JSON.stringify(task))};
 const noRootSteps={...raw};delete noRootSteps.steps;
 const controller=createImageModelController({root,oc:async()=>({id:'recovery-thread'}),callAgent:async(task)=>{calls++;fs.writeFileSync(path.join(task.dir,'model-plan-response.json'),JSON.stringify({parts:[{type:'text',text:JSON.stringify(noRootSteps)}]}));throw Error('simulated legacy top-level-step validation error')},record,isReady:()=>true,imageBriefs:{},directory:()=>path.join(root,'flows')});
 const server=http.createServer(async(req,res)=>{await controller.handle(req,res,new URL(req.url,'http://localhost'))});await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const base='http://127.0.0.1:'+server.address().port;
 const post=async(route,data)=>{const r=await fetch(base+route,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(data)});return {status:r.status,value:await r.json()}};
 try{
  const created=await post('/api/image-model/tasks?test=1',{hint:'我想学习建立一种衣柜的方法'});let failed;
  for(let i=0;i<30;i++){failed=await(await fetch(base+'/api/image-model/tasks/'+created.value.id)).json();if(failed.status==='error')break;await new Promise(resolve=>setTimeout(resolve,10))}
  assert.equal(failed.canRecoverPlan,true);assert.equal(calls,1);
  const restored=await post('/api/image-model/tasks/'+created.value.id+'/recover-plan',{});assert.equal(restored.status,200);assert.equal(restored.value.status,'awaiting_plan');assert.equal(restored.value.plan.learningPaths.length,2);assert.equal(restored.value.plan.selectedPathId,undefined);assert.equal(calls,1);
  assert.equal((await post('/api/image-model/tasks/'+created.value.id+'/recover-plan',{})).status,400);assert.equal(fs.existsSync(path.join(root,'flows')),false);
 }finally{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));fs.rmSync(root,{recursive:true,force:true})}
});

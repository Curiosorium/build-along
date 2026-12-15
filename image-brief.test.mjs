import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import {crc32,deflateSync} from 'node:zlib';
import {inspectImage,validateImageBrief,imageBriefPrompt} from './image-brief.mjs';
import {codexInput} from './codex-input.mjs';
import {createImageBriefController} from './image-brief-controller.mjs';
import {createDirectoryController} from './directory-controller.mjs';

export function testPng(color=50){
  const chunk=(type,data)=>{const header=Buffer.alloc(8);header.writeUInt32BE(data.length);header.write(type,4);const crc=Buffer.alloc(4);crc.writeUInt32BE(crc32(Buffer.concat([Buffer.from(type),data])));return Buffer.concat([header,data,crc])};
  const ihdr=Buffer.alloc(13);ihdr.writeUInt32BE(1);ihdr.writeUInt32BE(1,4);ihdr[8]=8;ihdr[9]=2;
  return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',ihdr),chunk('IDAT',deflateSync(Buffer.from([0,color,100,150]))),chunk('IEND',Buffer.alloc(0))]);
}
export const testBrief={title:'测试夹具：折角补面参考',summary:'两张图呈现不同的补面状态；以下数据用于接口测试。',features:[{description:'底部保留折角',imageNumbers:[1,2],confidence:'medium'}],variations:['补面的数量不同'],uncertainties:['图片不能确定精确尺寸'],suggestedGoal:'修复底部开口并保留折角，形成有效封闭实体。',verification:[{criterion:'裸边为0',method:'geometry'},{criterion:'保持参考中的折角形态',method:'visual'}]};

test('image validation checks actual content and dimensions, not file extension',()=>{
  assert.equal(inspectImage(testPng()).mime,'image/png');assert.equal(inspectImage(testPng()).width,1);
  assert.throws(()=>inspectImage(Buffer.from('<svg onload=bad()>')),/PNG或JPEG/);
  const huge=testPng();huge.writeUInt32BE(20000,16);assert.throws(()=>inspectImage(huge),/尺寸过大/);
  assert.throws(()=>inspectImage(Buffer.from([255,216,255,224])),/有效/);
});
test('paradigm evidence is bounded by uploaded image numbers and separates visual review',()=>{
  const parsed=validateImageBrief(testBrief,2);assert.equal(parsed.verification[1].method,'visual');
  assert.throws(()=>validateImageBrief({...testBrief,features:[{...testBrief.features[0],imageNumbers:[3]}]},2),/不存在/);
  assert.match(imageBriefPrompt([{name:'a.png'}]),/编号不是时间顺序/);
  assert.match(imageBriefPrompt([{name:'a.png'}]),/单例/);
});
test('Codex transports all local images in order and rejects unknown or external paths',()=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'opencode','multimodal-input-'));
  try{const first=path.join(root,'one.png'),second=path.join(root,'two.png');fs.writeFileSync(first,testPng());fs.writeFileSync(second,testPng(80));
    const parts=[{type:'text',text:'Compare'},{type:'localImage',path:first},{type:'localImage',path:second}];assert.deepEqual(codexInput(parts,root),parts);
    assert.throws(()=>codexInput([{type:'image',url:'https://example.com'}],root),/不支持/);
    assert.throws(()=>codexInput([{type:'localImage',path:process.execPath}],root),/不在/);
  }finally{fs.rmSync(root,{recursive:true,force:true})}
});
test('multi-image analysis requires confirmation, isolates tests and connects provenance to the repair task',async()=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'opencode','image-brief-api-'));let attachments,executionPrompt;
  fs.cpSync('repair-demo/runtime',path.join(root,'repair-demo/runtime'),{recursive:true});fs.copyFileSync('repair-demo/DIRECTORY-CONTRACT.md',path.join(root,'repair-demo/DIRECTORY-CONTRACT.md'));
  const oc=async(route,body)=>{assert.equal(route,'/session');if(body.title==='图片集需求归纳')assert.equal(body.analysisOnly,true);return {id:'test-session'}};
  const record=(task,kind,title,detail)=>{task.events.push({kind,title,detail});fs.writeFileSync(path.join(task.dir,'task.json'),JSON.stringify(task))};
  const callAgent=async(task,prompt,phase,parts)=>{if(phase==='image-brief'){attachments=parts;return JSON.stringify(testBrief)}executionPrompt=prompt;throw Error('intentional test stop before Rhino')};
  const images=createImageBriefController({root,oc,callAgent,record,isReady:()=>true});
  const directory=createDirectoryController({root,oc,callAgent,record,isReady:()=>true,resolveImageBrief:images.confirmed});
  const server=http.createServer(async(req,res)=>{const url=new URL(req.url,'http://localhost');if(await images.handle(req,res,url))return;if(await directory.handle(req,res,url))return;res.writeHead(404);res.end()});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const base='http://127.0.0.1:'+server.address().port;
  const api=async(route,data)=>{const response=await fetch(base+route,{method:data===undefined?'GET':'POST',headers:{'content-type':'application/json'},body:data===undefined?undefined:JSON.stringify(data)});return {status:response.status,value:await response.json()}};
  const upload=async(color,test=true)=>{const r=await fetch(base+'/api/image-briefs/upload'+(test?'?test=1':''),{method:'POST',headers:{'x-file-name':'sample.png'},body:testPng(color)});assert.equal(r.status,200);return r.json()};
  try{
    const one=await upload(50),two=await upload(90),duplicate=await upload(50),live=await upload(120,false);
    assert.equal((await api('/api/image-briefs?test=1',{imageIds:[one.id,duplicate.id]})).status,400);
    assert.equal((await api('/api/image-briefs?test=1',{imageIds:[one.id,live.id]})).status,400);
    let result=await api('/api/image-briefs?test=1',{imageIds:[one.id,two.id],hint:'保留折角'});assert.equal(result.status,202);const id=result.value.id;
    for(let i=0;i<30;i++){result=await api('/api/image-briefs/'+id);if(result.value.status==='review')break;await new Promise(resolve=>setTimeout(resolve,10))}
    assert.equal(result.value.status,'review');assert.equal(attachments.length,2);assert.equal(attachments[0].type,'localImage');assert.equal(fs.existsSync(attachments[0].path),true);
    assert.throws(()=>images.confirmed({id,hash:'wrong'},true),/确认/);
    assert.equal((await api('/api/image-briefs/'+id+'/confirm',{confirmed:true,expectedHash:'wrong',goal:'test'})).status,400);
    result=await api('/api/image-briefs/'+id+'/confirm',{confirmed:true,expectedHash:result.value.resultHash,goal:testBrief.suggestedGoal});assert.equal(result.value.status,'confirmed');
    const reference={id,hash:result.value.confirmationHash};assert.throws(()=>images.confirmed(reference,false),/确认/);
    const r=await fetch(base+'/api/folder-repair/upload-model?test=1',{method:'POST',body:Buffer.from('3D Geometry File Format test fixture')});const model=await r.json();
    const task=await api('/api/folder-repair/tasks',{modelUploadId:model.id,goal:testBrief.suggestedGoal,test:true,imageBrief:reference});assert.equal(task.status,202);
    for(let i=0;i<30&&!executionPrompt;i++)await new Promise(resolve=>setTimeout(resolve,10));
    assert.match(executionPrompt,/用户已确认的图片集/);assert.match(executionPrompt,/不能将几何验收通过说成图片相似性已通过/);
    assert.equal(task.value.imageBrief.images.length,2);assert.equal(task.value.referenceReview.status,'needs_human_review');
    assert.equal(fs.existsSync(path.join(root,'repair-demo/directory-tests',task.value.id,'image-brief.json')),true);
    assert.deepEqual(fs.readdirSync(path.join(root,'本地流程')),[]);
  }finally{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));fs.rmSync(root,{recursive:true,force:true})}
});

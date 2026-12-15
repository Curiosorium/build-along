import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {extractJSON} from './domain.mjs';
import {IMAGE_LIMITS,inspectImage,validateImageBrief,imageBriefHash,imageBriefPrompt} from './image-brief.mjs';
import {replyTaskPermission} from './task-permission.mjs';

export function createImageBriefController({root,oc,callAgent,record,isReady,supportsImages=()=>true}){
  const home=path.join(root,'repair-demo/image-briefs'),uploads=path.join(home,'uploads');fs.mkdirSync(uploads,{recursive:true});
  const briefs=new Map();
  for(const name of fs.readdirSync(home))try{const value=JSON.parse(fs.readFileSync(path.join(home,name,'brief.json'),'utf8'));if(value.status==='analyzing')value.status='interrupted';briefs.set(value.id,value)}catch{}
  const json=(res,value,status=200)=>{res.writeHead(status,{'content-type':'application/json; charset=utf-8','cache-control':'no-store'});res.end(JSON.stringify(value))};
  const validId=id=>typeof id==='string'&&/^[a-f0-9-]{36}$/.test(id);
  const save=brief=>fs.writeFileSync(path.join(brief.dir,'brief.json'),JSON.stringify(brief,null,2));
  const view=({dir,seen,sessionID,lastAnswer,...value})=>value;
  async function body(req){let bytes=0;const chunks=[];for await(const chunk of req){bytes+=chunk.length;if(bytes>40000)throw Error('请求过大');chunks.push(chunk)}return JSON.parse(Buffer.concat(chunks).toString('utf8')||'{}')}
  function readUpload(id){if(!validId(id))throw Error('图片编号无效');return JSON.parse(fs.readFileSync(path.join(uploads,id+'.json'),'utf8'))}
  const imagePath=image=>path.join(uploads,image.id+(image.mime==='image/png'?'.png':'.jpg'));
  async function analyze(brief){
    try{
      brief.sessionID=(await oc('/session',{title:'图片集需求归纳',analysisOnly:true})).id;save(brief);
      record(brief,'stage','正在逐张分析图片','图片仅用于需求归纳，尚未执行Rhino');
      const parts=brief.images.map(image=>({type:'localImage',path:imagePath(image)}));
      const answer=await callAgent(brief,imageBriefPrompt(brief.images,brief.hint),'image-brief',parts);
      brief.result=validateImageBrief(extractJSON(answer),brief.images.length);brief.resultHash=imageBriefHash(brief.result);brief.status='review';
      record(brief,'stage','图片范式已归纳','请检查特征依据和不确定项，再确认需求');
    }catch(error){brief.status='error';brief.error=error.message;record(brief,'error','图片归纳未完成',error.message)}finally{save(brief)}
  }
  function confirmed(reference,test){
    if(!reference||!validId(reference.id))throw Error('图片需求引用无效');
    const brief=briefs.get(reference.id);if(!brief||brief.test!==test||brief.status!=='confirmed'||reference.hash!==brief.confirmationHash)throw Error('请先确认当前图片集的归纳需求');
    return {id:brief.id,hash:brief.confirmationHash,confirmedAt:brief.confirmedAt,goal:brief.confirmedGoal,result:brief.result,images:brief.images.map(({id,name,sha256})=>({id,name,sha256}))};
  }
  async function forGeneration({imageIds,reference,hint='',test=false,model=null}){
    if(reference)return confirmed(reference,test);
    if(!isReady()||!supportsImages())throw Error('图片生成需要已就绪的Codex多模态后台');
    if(!Array.isArray(imageIds)||!imageIds.length||imageIds.length>IMAGE_LIMITS.count||new Set(imageIds).size!==imageIds.length)throw Error('请选择1至12张参考图片');
    const images=imageIds.map(readUpload);if(images.some(image=>image.test!==test))throw Error('测试图片与现场图片不能混用');
    if(new Set(images.map(image=>image.sha256)).size!==images.length)throw Error('请移除重复图片');
    const id=crypto.randomUUID(),dir=path.join(home,id);fs.mkdirSync(dir);
    const brief={id,dir,status:'analyzing',test,images,hint,model,events:[],seen:[],permissions:[],createdAt:new Date().toISOString()};briefs.set(id,brief);save(brief);await analyze(brief);
    if(brief.status!=='review')throw Error(brief.error||'图片分析未完成');
    return {id:brief.id,hash:brief.resultHash,goal:brief.result.suggestedGoal,result:brief.result,source:'automatic_image_analysis',images:brief.images.map(({id,name,sha256})=>({id,name,sha256}))};
  }
  function attachments(reference,test){return reference.images.map(item=>{const image=readUpload(item.id);if(image.test!==test||image.sha256!==item.sha256)throw Error('参考图片内容不匹配');return {type:'localImage',path:imagePath(image)}})}
  async function handle(req,res,url){
    if(!url.pathname.startsWith('/api/image-briefs'))return false;
    try{
      const test=url.searchParams.get('test')==='1';
      if(req.method==='POST'&&url.pathname==='/api/image-briefs/upload'){
        let size=0;const chunks=[];for await(const chunk of req){size+=chunk.length;if(size>IMAGE_LIMITS.bytes)throw Error('每张图片不能超过8MB');chunks.push(chunk)}
        const bytes=Buffer.concat(chunks),metadata=inspectImage(bytes),id=crypto.randomUUID();
        const name=path.basename(decodeURIComponent(req.headers['x-file-name']||'reference.png')).slice(0,160);
        const image={id,name,...metadata,test};fs.writeFileSync(imagePath(image),bytes);fs.writeFileSync(path.join(uploads,id+'.json'),JSON.stringify(image));json(res,image);return true;
      }
      const image=url.pathname.match(/^\/api\/image-briefs\/images\/([a-f0-9-]{36})$/);
      if(req.method==='GET'&&image){const metadata=readUpload(image[1]);res.writeHead(200,{'content-type':metadata.mime,'x-content-type-options':'nosniff','cache-control':'private, max-age=3600'});fs.createReadStream(imagePath(metadata)).pipe(res);return true}
      if(req.method==='POST'&&url.pathname==='/api/image-briefs'){
        if(!isReady())throw Error('执行引擎尚未就绪');if(!supportsImages())throw Error('图片集归纳需要使用Codex多模态后台');
        if([...briefs.values()].some(brief=>brief.status==='analyzing'))throw Error('已有图片集正在归纳');
        const data=await body(req);if(!Array.isArray(data.imageIds)||!data.imageIds.length||data.imageIds.length>IMAGE_LIMITS.count||new Set(data.imageIds).size!==data.imageIds.length)throw Error('请选择1至12张不同图片');
        if(data.hint!==undefined&&(typeof data.hint!=='string'||data.hint.length>4000))throw Error('补充说明过长');
        const images=data.imageIds.map(readUpload);if(images.some(image=>image.test!==test))throw Error('测试图片与现场图片不能混用');
        if(new Set(images.map(image=>image.sha256)).size!==images.length)throw Error('图片集中有重复图片，请移除重复项后归纳');
        const id=crypto.randomUUID(),dir=path.join(home,id);fs.mkdirSync(dir);const brief={id,dir,status:'analyzing',test,images,hint:data.hint?.trim()||'',model:data.model||null,events:[],seen:[],permissions:[],createdAt:new Date().toISOString()};briefs.set(id,brief);save(brief);void analyze(brief);json(res,view(brief),202);return true;
      }
      const match=url.pathname.match(/^\/api\/image-briefs\/([a-f0-9-]{36})(?:\/(confirm|permission))?$/);
      if(match){
        const brief=briefs.get(match[1]);if(!brief)throw Error('图片归纳任务不存在');
        if(req.method==='GET'&&!match[2]){json(res,view(brief));return true}
        if(req.method==='POST'&&match[2]==='permission'){const data=await body(req);json(res,await replyTaskPermission(brief,data,oc));return true}
        if(req.method==='POST'&&match[2]==='confirm'){
          const data=await body(req);if(!['review','confirmed'].includes(brief.status)||data.expectedHash!==brief.resultHash||data.confirmed!==true)throw Error('请确认最新的图片归纳结果');
          if(typeof data.goal!=='string'||!data.goal.trim()||data.goal.length>6000)throw Error('请填写确认后的需求');
          brief.confirmedGoal=data.goal.trim();brief.confirmedAt=new Date().toISOString();brief.confirmationHash=imageBriefHash({result:brief.result,images:brief.images.map(({id,sha256})=>({id,sha256})),goal:brief.confirmedGoal});brief.status='confirmed';save(brief);json(res,view(brief));return true;
        }
      }
      json(res,{error:'接口不存在'},404);return true;
    }catch(error){json(res,{error:error.message},400);return true}
  }
  return {handle,confirmed,forGeneration,attachments};
}

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {FLOW_FILES,sha256,packageHash,makeBundle,parseBundle,updateBundle} from './flow-bundle.mjs';
import {analyzeFlowFiles} from './public/flow-details.js';

export function createPortableController({root,oc,callAgent,record,isReady}){
  const home=path.join(root,'repair-demo'),runtime=path.join(home,'runtime');
  const uploads=path.join(home,'live-uploads'),runs=path.join(home,'live-runs'),testRuns=path.join(home,'live-tests');
  for(const p of [uploads,runs,testRuns])fs.mkdirSync(p,{recursive:true});
  const tasks=new Map();
  for(const parent of [runs,testRuns])for(const name of fs.readdirSync(parent))try{
    const t=JSON.parse(fs.readFileSync(path.join(parent,name,'task.json'),'utf8'));
    if(t.status==='running')t.status='interrupted';tasks.set(t.id,t);
  }catch{}
  const json=(res,value,status=200)=>{res.writeHead(status,{'content-type':'application/json; charset=utf-8','cache-control':'no-store'});res.end(JSON.stringify(value))};
  const busy=()=>[...tasks.values()].some(t=>t.status==='running');
  async function body(req){let s='';for await(const chunk of req){s+=chunk;if(s.length>30000)throw Error('请求过大')}return s?JSON.parse(s):{}}
  function uploadInfo(id){if(!/^[a-f0-9-]+$/.test(id||''))throw Error('上传文件编号无效');return JSON.parse(fs.readFileSync(path.join(uploads,id+'.meta.json'),'utf8'))}
  function readFiles(folder){return Object.fromEntries(FLOW_FILES.map(name=>[name,fs.readFileSync(path.join(folder,name),'utf8')]))}
  function view(t){const {dir,seen,inputBundle,outputPath,...data}=t;
    if(data.importInfo)try{
      if(!t.importInfo.details)t.importInfo.details=analyzeFlowFiles(readFiles(path.join(dir,'imported')));
      data.importInfo={...t.importInfo,workflow:JSON.parse(fs.readFileSync(path.join(dir,'imported','workflow.json'),'utf8'))};
    }catch{}
    return {...data,assets:{before:t.diagnosis?`/api/live-repair/tasks/${t.id}/before.png`:null,after:t.report?`/api/live-repair/tasks/${t.id}/after.png`:null}}}
  async function execute(t,input,flow){
    try{
      const candidate=path.join(t.dir,t.mode==='create'?'candidate':'imported');fs.mkdirSync(candidate);
      if(t.mode==='create'){
        fs.copyFileSync(path.join(runtime,'portable_workflow.py'),path.join(candidate,'workflow.py'));
        fs.copyFileSync(path.join(runtime,'validation.py'),path.join(candidate,'validation.py'));
      }else{
        const bundle=parseBundle(fs.readFileSync(flow.path));t.inputBundle=bundle;
        // The host validator remains independent from uploaded/AI-authored acceptance code.
        if(bundle.files['workflow.py']!==fs.readFileSync(path.join(runtime,'portable_workflow.py'),'utf8')||bundle.files['validation.py']!==fs.readFileSync(path.join(runtime,'validation.py'),'utf8'))throw Error('此流程包的执行器版本与当前程序不兼容');
        record(t,'file','读取你上传的流程文件',flow.name);
        for(const name of FLOW_FILES){fs.writeFileSync(path.join(candidate,name),bundle.files[name]);record(t,'file','展开流程文件：'+name,'已校验上传文件中的内容指纹')}
        t.importInfo={filename:flow.name,id:bundle.manifest.id,name:bundle.manifest.name,version:bundle.manifest.version,packageHash:bundle.integrity.packageHash,files:FLOW_FILES,historyCount:bundle.history.length};
        record(t,'stage','上传流程已读取','接下来由 AI 基于新模型的实际诊断判断适用性；不查询本地能力库');
      }
      fs.writeFileSync(path.join(t.dir,'job.json'),JSON.stringify({input:input.path,mode:t.mode},null,2));
      const runner=path.join(t.dir,'runner.py');fs.writeFileSync(runner,'ROOT_DIR='+JSON.stringify(home.replaceAll('\\','/'))+'\nJOB_DIR='+JSON.stringify(t.dir.replaceAll('\\','/'))+'\n'+fs.readFileSync(path.join(runtime,'portable_job.py'),'utf8'));
      t.sessionID=(await oc('/session',{title:'构序现场 / '+(t.mode==='create'?'上传模型生成流程':'上传模型与流程文件复用')})).id;
      const run=action=>`ACTION=${JSON.stringify(action)}\nexec(compile(open(${JSON.stringify(runner.replaceAll('\\','/'))},encoding='utf-8').read(), 'runner.py','exec'))`;
      const shared=`用户现场上传了模型 ${input.name}，需求原文：${t.goal}\n本次是用户从零触发的现场任务。不要读取或使用repair-demo/library或历史runs中的任何已完成流程。不要启动子代理。只把输入文件作为待修复几何，不要重新生成替代模型。\n先阅读 ${JSON.stringify(path.join(home,'PORTABLE-CONTRACT.md'))}，创建独立Rhino实例，在该slot运行Python：\n${run('inspect')}\n读取本任务的diagnosis.json，依据实际边界判定。`;
      const specific=t.mode==='create'?`\n首次任务没有上传流程文件。请在 ${candidate} 现场编写repair.py、acceptance.py、workflow.json、manifest.json、CAPABILITY.md。repair.py执行修改，acceptance.py根据用户目标计算验收结果。已提供的workflow.py/validation.py是只读限次执行与独立验收底座，不要改。不要按模型名称或尺寸写死分支。写selection.json后执行：\n${run('repair')}\n若失败可修正你写的修复或验收程序后重试（最多两次）。成功后读取实际report.json，只简要报告。此时UI将把你生成的修改、验收及循环程序打包成可下载文件，不注册本地能力库。`:
      `\n第二次必须只读取用户上传并展开到 ${candidate} 的流程包。按顺序阅读manifest.json、workflow.json、repair.py、acceptance.py、CAPABILITY.md。上传版本是${t.importInfo.version}，ID是${t.importInfo.id}。明确说明与新模型的匹配理由，写selection.json包含applicable、capabilityId、version、reason。适用才用相同slot执行：\n${run('repair')}\n不得修改imported目录的任何内容，也不得另写修复替代逻辑。如果不适用说明原因并停止。读取实际report.json；成功后在本任务目录写update.json，包含summary（中文简要说明这次新模型适配与验收得到的经验）、fitAnalysis、changes字符串数组。不要为体现更新而随意改正确代码：UI会保留适用的修改和验收代码，升级版本并把本次真实验证记录写入新的流程文件供用户下载。`;
      record(t,'stage',t.mode==='create'?'AI 开始生成修复与验收流程':'AI 开始读取上传流程并匹配','先诊断上传的真实模型');
      await callAgent(t,shared+specific+`\n所有新增文件仅写入本任务目录 ${t.dir}。`,'live-'+t.mode);
      const reportPath=path.join(t.dir,'report.json');if(!fs.existsSync(reportPath)){
        const selectionPath=path.join(t.dir,'selection.json');
        const selection=fs.existsSync(selectionPath)?JSON.parse(fs.readFileSync(selectionPath,'utf8')):null;
        throw Error(selection?.reason||'未返回实际修复报告，请查看执行记录');
      }
      t.report=JSON.parse(fs.readFileSync(reportPath,'utf8'));t.diagnosis=JSON.parse(fs.readFileSync(path.join(t.dir,'diagnosis.json'),'utf8'));
      if(!t.report.accepted){t.status='stopped';record(t,'stage','未通过全部验收','已停止，不导出成功流程包');return}
      const files=readFiles(candidate),hash=packageHash(files);
      if(hash!==t.report.packageHash)throw Error('流程代码在执行后发生变化，需要重新验收');
      const validationCase={taskId:t.id,inputFile:input.name,goal:t.goal,at:t.report.at,accepted:true,
        before:{closed:t.report.before.closed,nakedEdges:t.report.before.nakedEdges,faces:t.report.before.faces},
        after:{closed:t.report.after.closed,nakedEdges:t.report.after.nakedEdges,faces:t.report.after.faces,maxSampledDeviation:t.report.after.maxSampledDeviation}};
      let bundle;
      if(t.mode==='create')bundle=makeBundle(files,[validationCase]);
      else{
        if(hash!==t.inputBundle.integrity.packageHash)throw Error('实际调用的代码与上传流程不一致');
        const updatePath=path.join(t.dir,'update.json');if(!fs.existsSync(updatePath))throw Error('修复成功，但 AI 尚未返回流程更新说明');
        const update=JSON.parse(fs.readFileSync(updatePath,'utf8'));
        bundle=updateBundle(t.inputBundle,t.report,t.id,input.name,t.goal,update);
        t.reuseEvidence={source:'uploaded_file',verified:true,filename:flow.name,inputVersion:t.inputBundle.manifest.version,outputVersion:bundle.manifest.version,
          inputPackageHash:hash,outputPackageHash:bundle.integrity.packageHash,repairHash:t.report.capability.repairHash,acceptanceHash:t.report.capability.acceptanceHash,
          repairCodeUnchanged:files['repair.py']===t.inputBundle.files['repair.py'],acceptanceCodeUnchanged:files['acceptance.py']===t.inputBundle.files['acceptance.py'],
          actualEntrypoint:t.report.capability.workflowEntrypoint,selection:t.report.selection,update,historyCount:bundle.history.length};
        record(t,'reuse','已执行你上传的流程文件','修复和验收代码均来自上传包；没有读取本地能力库');
      }
      t.outputPath=path.join(t.dir,'output.repairflow.json');fs.writeFileSync(t.outputPath,JSON.stringify(bundle,null,2));
      t.flowOutput={id:bundle.manifest.id,name:bundle.manifest.name,version:bundle.manifest.version,historyCount:bundle.history.length,packageHash:bundle.integrity.packageHash,files:FLOW_FILES};
      t.status='review';record(t,'stage',t.mode==='create'?'修复完成，可下载生成的流程':'修复完成，可下载更新后的流程','流程文件版本 '+bundle.manifest.version+'；新增补面和验收记录均已保存');
    }catch(e){t.status='error';record(t,'error','任务未完成',e.message)}
  }
  async function handle(req,res,url){
    if(!url.pathname.startsWith('/api/live-repair'))return false;
    try{
      if(req.method==='GET'&&url.pathname==='/api/live-repair/state'){json(res,{busy:busy(),format:'gouxu.repair-flow',initialState:'empty'});return true}
      if(req.method==='POST'&&['/api/live-repair/upload-model','/api/live-repair/upload-flow'].includes(url.pathname)){
        const kind=url.pathname.endsWith('upload-flow')?'flow':'model';const max=kind==='model'?50*1024*1024:5*1024*1024;
        const chunks=[];let size=0;for await(const chunk of req){size+=chunk.length;if(size>max)throw Error('文件过大');chunks.push(chunk)}
        const bytes=Buffer.concat(chunks);let summary=null;
        if(kind==='model'&&!bytes.subarray(0,32).toString().includes('3D Geometry File Format'))throw Error('请上传Rhino .3dm文件');
        if(kind==='flow'){const bundle=parseBundle(bytes);summary={name:bundle.manifest.name,version:bundle.manifest.version,historyCount:bundle.history.length,files:FLOW_FILES,packageHash:bundle.integrity.packageHash,workflow:JSON.parse(bundle.files['workflow.json'])}}
        const id=crypto.randomUUID(),name=path.basename(decodeURIComponent(req.headers['x-file-name']|| (kind==='model'?'model.3dm':'workflow.repairflow.json')));
        const filename=path.join(uploads,id+(kind==='model'?'.3dm':'.repairflow.json'));fs.writeFileSync(filename,bytes);
        const meta={id,kind,name,path:filename,size,test:url.searchParams.get('test')==='1',summary};fs.writeFileSync(path.join(uploads,id+'.meta.json'),JSON.stringify(meta,null,2));
        json(res,{id,name,size,summary});return true;
      }
      if(req.method==='POST'&&url.pathname==='/api/live-repair/tasks'){
        if(!isReady())throw Error('OpenCode尚未就绪');if(busy())throw Error('已有现场任务正在执行');const data=await body(req);
        if(typeof data.goal!=='string'||!data.goal.trim())throw Error('请填写本次需求');
        const input=uploadInfo(data.modelUploadId),flow=data.flowUploadId?uploadInfo(data.flowUploadId):null;
        if(input.kind!=='model'||flow&&flow.kind!=='flow')throw Error('上传文件类型不匹配');
        const testing=data.test===true;if(input.test!==testing||flow&&flow.test!==testing)throw Error('测试与现场文件不能混用');
        const id=crypto.randomUUID(),dir=path.join(testing?testRuns:runs,id);fs.mkdirSync(dir);
        const task={id,dir,kind:'live-repair',mode:flow?'reuse':'create',status:'running',goal:data.goal.trim(),inputName:input.name,
          events:[],seen:[],permissions:[],test:testing,createdAt:new Date().toISOString(),model:data.model||null};
        tasks.set(id,task);record(task,'file','收到你上传的模型',input.name+' / '+input.size+' bytes');void execute(task,input,flow);json(res,view(task),202);return true;
      }
      const match=url.pathname.match(/^\/api\/live-repair\/tasks\/([a-f0-9-]+)(?:\/(.*))?$/);
      if(match){const t=tasks.get(match[1]);if(!t)throw Error('任务不存在');const action=match[2];
        if(req.method==='GET'&&!action){
          try{t.progress=JSON.parse(fs.readFileSync(path.join(t.dir,'progress.json'),'utf8'));if(fs.existsSync(path.join(t.dir,'diagnosis.json')))t.diagnosis=JSON.parse(fs.readFileSync(path.join(t.dir,'diagnosis.json'),'utf8'))}catch{}
          if(t.status==='running'&&t.mode==='create')for(const name of ['repair.py','acceptance.py','workflow.json']){const marker='generated_'+name;if(!t[marker]&&fs.existsSync(path.join(t.dir,'candidate',name))){t[marker]=true;record(t,'generated','AI 已生成 '+name,'文件已实际写入本任务目录')}}
          json(res,view(t));return true;
        }
        if(req.method==='POST'&&action==='permission'){const data=await body(req);if(!(t.permissions||[]).some(p=>p.id===data.id)||!['once','reject'].includes(data.reply))throw Error('授权请求无效');await oc('/permission/'+encodeURIComponent(data.id)+'/reply',{reply:data.reply});json(res,{ok:true});return true}
        const files={'before.png':'image/png','after.png':'image/png','result.3dm':'application/octet-stream','report.json':'application/json','workflow-trace.json':'application/json','output.repairflow.json':'application/json'};
        if(req.method==='GET'&&files[action]){const filename=path.join(t.dir,action);if(!fs.existsSync(filename))throw Error('文件尚未生成');
          const headers={'content-type':files[action],'cache-control':'no-store'};if(action==='output.repairflow.json')headers['content-disposition']=`attachment; filename="${t.flowOutput?.id||'repair-flow'}-v${t.flowOutput?.version||'1.0.0'}.repairflow.json"`;
          res.writeHead(200,headers);fs.createReadStream(filename).pipe(res);return true}
      }
      json(res,{error:'接口不存在'},404);return true;
    }catch(e){json(res,{error:e.message},400);return true}
  }
  return {handle,busy};
}

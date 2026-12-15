import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export function createRepairController({root,oc,callAgent,record,isReady}){
  const home=path.join(root,'repair-demo'),runs=path.join(home,'runs'),libraryRoot=path.join(home,'library'),uploads=path.join(home,'uploads');
  for(const directory of [runs,libraryRoot,uploads])fs.mkdirSync(directory,{recursive:true});
  const tasks=new Map();
  for(const name of fs.readdirSync(runs))try{const t=JSON.parse(fs.readFileSync(path.join(runs,name,'task.json'),'utf8'));if(['running','diagnosing','repairing'].includes(t.status))t.status='interrupted';tasks.set(t.id,t)}catch{}
  const packageFiles=['repair.py','workflow.py','validation.py','workflow.json','manifest.json','CAPABILITY.md'];
  function hashPackage(directory){const hash=crypto.createHash('sha256');for(const name of packageFiles){hash.update(name);hash.update(fs.readFileSync(path.join(directory,name)))}return hash.digest('hex')}
  function library(){const entries=[];for(const name of fs.readdirSync(libraryRoot))try{const directory=path.join(libraryRoot,name),meta=JSON.parse(fs.readFileSync(path.join(directory,'registration.json'),'utf8'));entries.push({...meta,path:directory})}catch{}return entries.sort((a,b)=>b.createdAt.localeCompare(a.createdAt))}
  function catalog(){const map=new Map();for(const entry of library())if(!map.has(entry.id+'@'+entry.version))map.set(entry.id+'@'+entry.version,entry);return [...map.values()]}
  const busy=()=>[...tasks.values()].some(t=>['running','diagnosing','repairing'].includes(t.status));
  const json=(res,value,status=200)=>{res.writeHead(status,{'content-type':'application/json; charset=utf-8','cache-control':'no-store'});res.end(JSON.stringify(value))};
  async function body(req){let text='';for await(const chunk of req){text+=chunk;if(text.length>30000)throw Error('请求过大')}return text?JSON.parse(text):{}}
  function samples(){try{return JSON.parse(fs.readFileSync(path.join(home,'samples','catalog.json'),'utf8'))}catch{return []}}
  function view(task){const {dir,seen,...data}=task;return {...data,assets:task.kind==='repair'?{before:`/api/repair/tasks/${task.id}/before.png`,after:task.report?`/api/repair/tasks/${task.id}/after.png`:null}:null}}
  function create(kind,options={}){const id=crypto.randomUUID(),dir=path.join(runs,id);fs.mkdirSync(dir);const task={id,dir,kind,status:'running',events:[],seen:[],permissions:[],createdAt:new Date().toISOString(),...options,model:options.model||null};tasks.set(id,task);return task}
  async function setup(task){
    try{
      record(task,'stage','准备两个测试外壳','生成可见平面缺口，并保存实际3dm与Rhino截图');
      task.sessionID=(await oc('/session',{title:'构序 / 修复样例准备'})).id;
      const filename=path.join(task.dir,'prepare.py');fs.writeFileSync(filename,'ROOT_DIR='+JSON.stringify(home.replaceAll('\\','/'))+'\n'+fs.readFileSync(path.join(home,'runtime','samples.py'),'utf8'));
      await callAgent(task,`只使用Rhino工具。创建新的独立Rhino实例，在该slot运行Python：exec(compile(open(${JSON.stringify(filename.replaceAll('\\','/'))},encoding='utf-8').read(), 'prepare.py','exec'))。这是演示前准备公开标注的测试壳文件。不要改用户文档，不要启动子代理。若执行失败请报告具体错误，不要伪造样例或截图。成功后简短报告。`,'repair-setup');
      if(samples().length!==2)throw Error('样例准备未完成，请查看执行记录');
      task.status='complete';record(task,'stage','演示样例已就绪','两份输入文件都存在可检测的平面开口');
    }catch(e){task.status='error';record(task,'error','样例准备失败',e.message)}
  }
  async function execute(task,input){
    try{
      const candidates=task.mode==='reuse'?catalog():[];
      if(task.mode==='reuse'&&!candidates.length)throw Error('先完成第一次修复并验收保存能力，再开始第二次');
      const job={input,mode:task.mode,tolerance:.01,candidates};
      fs.writeFileSync(path.join(task.dir,'job.json'),JSON.stringify(job,null,2));
      const runner=path.join(task.dir,'runner.py');
      fs.writeFileSync(runner,'ROOT_DIR='+JSON.stringify(home.replaceAll('\\','/'))+'\nJOB_DIR='+JSON.stringify(task.dir.replaceAll('\\','/'))+'\n'+fs.readFileSync(path.join(home,'runtime','job.py'),'utf8'));
      const candidate=path.join(task.dir,'candidate');
      if(task.mode==='learn'){fs.mkdirSync(candidate);for(const file of ['validation.py','workflow.py'])fs.copyFileSync(path.join(home,'runtime',file),path.join(candidate,file))}
      task.catalogSnapshot=candidates.map(c=>({id:c.id,version:c.version,name:c.name,packageHash:c.packageHash,path:c.path}));
      const beforeHashes=Object.fromEntries(candidates.map(c=>[c.packageHash,hashPackage(c.path)]));
      task.sessionID=(await oc('/session',{title:'构序 / '+(task.mode==='learn'?'首次修复与能力形成':'新模型匹配并复用能力')})).id;
      record(task,'stage','分析输入模型',task.mode==='learn'?'从实际裸边诊断开始，形成修改与验收能力':'在新会话中诊断新模型，并匹配能力库');
      const run=(action)=>`ACTION=${JSON.stringify(action)}\nexec(compile(open(${JSON.stringify(runner.replaceAll('\\','/'))},encoding='utf-8').read(), 'runner.py','exec'))`;
      const shared=`用户目标：${task.goal}。输入是${task.inputTitle}，模型路径已在job.json中，不要替换、重新生成或手工预修复输入。不要启动子代理。\n先读取 ${JSON.stringify(path.join(home,'CAPABILITY-CONTRACT.md'))}。创建独立Rhino实例，使用run_python在该slot执行：\n${run('inspect')}\n然后读取本任务目录diagnosis.json，基于实际裸边、开口闭合与共面性判断。`;
      const specific=task.mode==='learn'?`\n本次没有已注册能力。根据诊断，在 ${candidate} 按约定编写repair.py、workflow.json、manifest.json、CAPABILITY.md，形成通用的平面开口修复能力。已提供的validation.py、workflow.py是独立验收及限次循环，不要修改。不要编写与模型名称或尺寸绑定的分支。先写selection.json，再用相同slot的run_python执行：\n${run('repair')}\n读取report.json。若脚本失败或未通过验收，允许修正你编写的repair.py再执行repair（最多两次调试），但不得改验收器、报告或输入。完成后简短报告，能力需用户验收后才注册。`:
        `\n现有可用能力库：${JSON.stringify(task.catalogSnapshot)}。逐项阅读适用候选的manifest.json、CAPABILITY.md和workflow.json。根据这次实际diagnosis判断适用性并写本任务selection.json，说明匹配条件和选择理由。不要因为这是第二次就强行选择；不适用时写applicable=false并停止。适用时直接使用该库中能力，用run_python执行：\n${run('repair')}\n禁止复制、重新编写或修改能力包的任何代码，不得另写修复替代逻辑，也不得修改输入或检查结果。读取实际report.json，简短报告所调用能力的ID、版本及原因。`;
      await callAgent(task,shared+specific+`\n所有新增文件只写入本任务目录 ${task.dir}。`,'repair-'+task.mode);
      const reportFile=path.join(task.dir,'report.json');
      if(!fs.existsSync(reportFile)){
        const choice=JSON.parse(fs.readFileSync(path.join(task.dir,'selection.json'),'utf8'));
        throw Error(choice.reason||'没有生成修复报告');
      }
      task.report=JSON.parse(fs.readFileSync(reportFile,'utf8'));
      task.diagnosis=JSON.parse(fs.readFileSync(path.join(task.dir,'diagnosis.json'),'utf8'));
      if(task.mode==='reuse'){
        const selected=candidates.find(c=>c.id===task.report.capability.id&&c.version===task.report.capability.version);
        if(!selected)throw Error('实际执行的能力不在候选库中');
        if(task.sessionID===selected.sourceSessionId)throw Error('第二次任务必须使用独立会话');
        const after=hashPackage(selected.path);
        if(beforeHashes[selected.packageHash]!==selected.packageHash||after!==selected.packageHash)throw Error('能力包发生变化，不能声称原样复用');
        if(task.report.capability.repairHash!==selected.repairHash)throw Error('实际执行的修复代码哈希不匹配');
        task.reuseEvidence={verified:true,id:selected.id,version:selected.version,packageHash:selected.packageHash,repairHash:selected.repairHash,sourceTaskId:selected.sourceTaskId,sourceSessionId:selected.sourceSessionId,newSessionId:task.sessionID,libraryUnchanged:true,actualEntrypoint:task.report.capability.workflowEntrypoint,selection:task.report.selection};
        record(task,'reuse','已核实真实复用','实际调用库中入口；修改脚本和能力包哈希均未变化');
      }
      task.status=task.report.accepted?'review':'stopped';
      record(task,'stage',task.report.accepted?'修复通过独立验收':'修复停止，未达到全部条件',`裸边 ${task.report.before.nakedEdges} → ${task.report.after.nakedEdges}，封闭：${task.report.after.closed}`);
    }catch(e){task.status='error';record(task,'error','任务未完成',e.message)}
  }
  async function handle(req,res,url){
    if(!url.pathname.startsWith('/api/repair'))return false;
    try{
      if(req.method==='GET'&&url.pathname==='/api/repair/state'){json(res,{samples:samples(),capabilities:catalog().map(({path,...data})=>data),tasks:[...tasks.values()].map(view).sort((a,b)=>b.createdAt.localeCompare(a.createdAt)),busy:busy()});return true}
      if(req.method==='POST'&&url.pathname==='/api/repair/setup'){
        if(!isReady())throw Error('OpenCode尚未就绪');if(busy())throw Error('已有修复演示任务正在执行');
        const task=create('setup',await body(req));void setup(task);json(res,view(task),202);return true;
      }
      if(req.method==='POST'&&url.pathname==='/api/repair/upload'){
        const chunks=[];let length=0;for await(const chunk of req){length+=chunk.length;if(length>50*1024*1024)throw Error('文件超过50MB');chunks.push(chunk)}
        const bytes=Buffer.concat(chunks);if(!bytes.subarray(0,32).toString().includes('3D Geometry File Format'))throw Error('请上传Rhino .3dm文件');
        const id=crypto.randomUUID();fs.writeFileSync(path.join(uploads,id+'.3dm'),bytes);json(res,{id});return true;
      }
      if(req.method==='POST'&&url.pathname==='/api/repair/tasks'){
        if(!isReady())throw Error('OpenCode尚未就绪');if(busy())throw Error('已有任务正在执行');const data=await body(req);
        if(!['learn','reuse'].includes(data.mode))throw Error('任务模式错误');
        let input,title;
        if(data.uploadId&&/^[a-f0-9-]+$/.test(data.uploadId)){input=path.join(uploads,data.uploadId+'.3dm');title='上传的外壳模型'}
        else{const sample=samples().find(s=>s.id===data.sample);if(!sample)throw Error('请先准备演示文件');input=path.join(home,'samples',sample.id,'input.3dm');title=sample.title}
        if(!fs.existsSync(input))throw Error('输入文件不存在');
        const task=create('repair',{mode:data.mode,inputTitle:title,goal:data.goal||'连接可接合曲面，修复简单平面缺口，形成有效封闭实体，保持原有曲面。',model:data.model});
        void execute(task,input);json(res,view(task),202);return true;
      }
      const match=url.pathname.match(/^\/api\/repair\/tasks\/([a-f0-9-]+)(?:\/(.*))?$/);
      if(match){const task=tasks.get(match[1]);if(!task)throw Error('任务不存在');const action=match[2];
        if(req.method==='GET'&&!action){
          try{task.progress=JSON.parse(fs.readFileSync(path.join(task.dir,'progress.json'),'utf8'));if(fs.existsSync(path.join(task.dir,'diagnosis.json')))task.diagnosis=JSON.parse(fs.readFileSync(path.join(task.dir,'diagnosis.json'),'utf8'))}catch{}
          json(res,view(task));return true;
        }
        if(req.method==='POST'&&action==='publish'){
          if(task.mode!=='learn'||task.status!=='review'||!task.report?.accepted)throw Error('先完成并通过第一次修复验收');
          const candidate=path.join(task.dir,'candidate');const hash=hashPackage(candidate);
          if(hash!==task.report.packageHash)throw Error('能力包在验收后变化，需要重新验证');
          const manifest=JSON.parse(fs.readFileSync(path.join(candidate,'manifest.json'),'utf8'));
          const repairHash=crypto.createHash('sha256').update(fs.readFileSync(path.join(candidate,'repair.py'))).digest('hex');
          if(repairHash!==task.report.capability.repairHash)throw Error('候选修复程序在验收后变化，需要重新验证');
          const destination=path.join(libraryRoot,hash);fs.mkdirSync(destination,{recursive:true});for(const file of packageFiles)fs.copyFileSync(path.join(candidate,file),path.join(destination,file));
          const registration={...manifest,packageHash:hash,repairHash,sourceTaskId:task.id,sourceSessionId:task.sessionID,createdAt:new Date().toISOString()};
          fs.writeFileSync(path.join(destination,'registration.json'),JSON.stringify(registration,null,2));
          task.published=registration;task.status='published';record(task,'human','验收并保存自定义能力',manifest.name+' / '+manifest.version);json(res,view(task));return true;
        }
        if(req.method==='POST'&&action==='permission'){const data=await body(req);if(!(task.permissions||[]).some(p=>p.id===data.id)||!['once','reject'].includes(data.reply))throw Error('授权请求无效');await oc('/permission/'+encodeURIComponent(data.id)+'/reply',{reply:data.reply});json(res,{ok:true});return true}
        const files={'before.png':'image/png','after.png':'image/png','result.3dm':'application/octet-stream','report.json':'application/json','workflow-trace.json':'application/json','selection.json':'application/json'};
        if(req.method==='GET'&&files[action]){const filename=path.join(task.dir,action);if(!fs.existsSync(filename)){json(res,{error:'产物尚未生成'},404);return true}res.writeHead(200,{'content-type':files[action],'cache-control':'no-store'});fs.createReadStream(filename).pipe(res);return true}
      }
      const sample=url.pathname.match(/^\/api\/repair\/samples\/(mouse|device)\/(input\.3dm|before\.png)$/);
      if(req.method==='GET'&&sample){const filename=path.join(home,'samples',sample[1],sample[2]);if(!fs.existsSync(filename))throw Error('样例尚未就绪');res.writeHead(200,{'content-type':sample[2].endsWith('png')?'image/png':'application/octet-stream'});fs.createReadStream(filename).pipe(res);return true}
      const capability=url.pathname.match(/^\/api\/repair\/capabilities\/([a-f0-9]{64})\/(repair\.py|workflow\.py|validation\.py|workflow\.json|manifest\.json|CAPABILITY\.md)$/);
      if(req.method==='GET'&&capability){const filename=path.join(libraryRoot,capability[1],capability[2]);if(!fs.existsSync(filename))throw Error('能力文件不存在');res.writeHead(200,{'content-type':'text/plain; charset=utf-8'});fs.createReadStream(filename).pipe(res);return true}
      json(res,{error:'接口不存在'},404);return true;
    }catch(e){json(res,{error:e.message},400);return true}
  }
  return {handle,busy};
}

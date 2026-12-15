import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {extractJSON} from './domain.mjs';
import {validateModelPlan,modelPlanPrompt,modelHash} from './image-model.mjs';
import {scanModelFlows,MODEL_FILES,modelFlowHash,commitModelFlow} from './model-flow.mjs';
import {replyTaskPermission} from './task-permission.mjs';
import {learningPathsPrompt,chooseLearningPath,verifyPathEvidence} from './learning-paths.mjs';

export function createImageModelController({root,oc,callAgent,record,isReady,imageBriefs,directory,isOtherBusy=()=>false}){
  const home=path.join(root,'repair-demo'),runs=path.join(home,'image-model-runs');fs.mkdirSync(runs,{recursive:true});
  const tasks=new Map();for(const name of fs.readdirSync(runs))try{const t=JSON.parse(fs.readFileSync(path.join(runs,name,'task.json'),'utf8'));if(['planning','running'].includes(t.status))t.status='interrupted';tasks.set(t.id,t)}catch{}
  const busy=()=>[...tasks.values()].some(t=>['planning','running'].includes(t.status));
  const json=(res,value,status=200)=>{res.writeHead(status,{'content-type':'application/json; charset=utf-8','cache-control':'no-store'});res.end(JSON.stringify(value))};
  async function body(req){let size=0;const chunks=[];for await(const chunk of req){size+=chunk.length;if(size>40000)throw Error('请求过大');chunks.push(chunk)}return JSON.parse(Buffer.concat(chunks).toString('utf8')||'{}')}
  const view=t=>{const {dir,seen,sessionID,...value}=t;try{value.learning=JSON.parse(fs.readFileSync(path.join(t.dir,'learning-steps.json'),'utf8'))}catch{}try{value.progress=JSON.parse(fs.readFileSync(path.join(t.dir,'progress.json'),'utf8'))}catch{}
    value.relatedPaths=[...tasks.values()].filter(other=>(other.lessonGroupId||other.id)===(t.lessonGroupId||t.id)&&['review','stored'].includes(other.status)&&other.report?.accepted).map(other=>({id:other.id,path:other.plan?.selectedPath?.title||'旧建模方案',dimensionsMm:other.plan.dimensionsMm,status:other.status,image:'/api/image-model/tasks/'+other.id+'/after.png',model:'/api/image-model/tasks/'+other.id+'/result.3dm'}));
    return {...value,canRecoverPlan:['error','interrupted'].includes(t.status)&&!t.plan?.selectedPath&&fs.existsSync(path.join(t.dir,'model-plan-response.json')),assets:{before:null,after:t.report?'/api/image-model/tasks/'+t.id+'/after.png':null}}};
  async function plan(t,data){try{
    record(t,'stage','正在理解目标并提出教学路径','无需已有3dm，也无需先总结建模术语');
    t.imageBrief=data.imageBrief||data.imageIds?.length?await imageBriefs.forGeneration({imageIds:data.imageIds,reference:data.imageBrief,hint:t.goal,test:t.test,model:t.model}):null;
    t.sessionID=(await oc('/session',{analysisOnly:true,title:'教学建模路径方案'})).id;
    const reference=t.imageBrief||{source:'text_requirement',result:{summary:t.goal}};
    const raw=await callAgent(t,modelPlanPrompt(reference,t.goal)+learningPathsPrompt()+(t.imageBrief?'':'\n本次只有文字需求，没有参考图。不要编造观察过的图片；按文字目标提出路径，明确缺省尺寸和构造假设。'),'model-plan',t.imageBrief?imageBriefs.attachments(t.imageBrief,t.test):[]);
    t.plan=validateModelPlan(extractJSON(raw),{requireLearningPaths:true});t.planHash=modelHash(t.plan);t.status='awaiting_plan';
    fs.writeFileSync(path.join(t.dir,'image-brief.json'),JSON.stringify(t.imageBrief||{source:'text_requirement',goal:t.goal},null,2));record(t,'stage','请选择想学习的建模路径','目标和尺寸相同，比较操作思路与学习点，再决定采用哪条路径');
  }catch(error){t.status='error';record(t,'error','图片建模方案未完成',error.message)}}
  async function execute(t){try{
    const catalog=scanModelFlows(t.directory),available=path.join(t.dir,'available');fs.mkdirSync(available,{recursive:true});
    const entries=[];for(const item of catalog){const target=path.join(available,item.id);fs.mkdirSync(target,{recursive:true});for(const file of MODEL_FILES)fs.copyFileSync(path.join(item.path,file),path.join(target,file));entries.push({...item,path:target})}
    fs.writeFileSync(path.join(t.dir,'catalog.json'),JSON.stringify(entries,null,2));
    const runner=path.join(t.dir,'runner.py'),runnerCode='ROOT_DIR='+JSON.stringify(home.replaceAll('\\','/'))+'\nJOB_DIR='+JSON.stringify(t.dir.replaceAll('\\','/'))+'\n'+fs.readFileSync(path.join(home,'runtime/image_model_job.py'),'utf8');fs.writeFileSync(runner,runnerCode);
    const planText=fs.readFileSync(path.join(t.dir,'plan.json'),'utf8');
    t.sessionID=(await oc('/session',{title:'按所选路径建模 '+t.plan.objectType})).id;
    const prompt=[
      `用户已确认在全新空白Rhino文档中，依据${t.imageBrief?'参考图片与用户目标':'文字目标'}创建概念模型。无需已有3dm。只写任务目录${t.dir}，不要启动子代理，不写正式流程目录。`,
      `先读取 ${path.join(home,'IMAGE-MODEL-CONTRACT.md')}、任务plan.json与image-brief.json。`,
      `根据已确认方案生成construction.py，实现build(plan,record_step)。每一次实际形态改变后记录教学截图，完整表现当前方案承诺的主要部件与构造。用户补充：${t.goal||'按参考目标给出合理的概念结果'}。`,
      '目录候选见catalog.json，可从本任务available快照借鉴相近的方法，不要修改来源。若采用已有来源，在selection.json写{sourceId:候选id,reason:原因}；否则写{sourceId:null,reason:原因}。',
      `调用Rhino spawn_slot创建全新文档，用run_python执行：exec(compile(open(${JSON.stringify(runner.replaceAll('\\','/'))},encoding='utf-8').read(),'runner.py','exec'))。`,
      '源码出错可以修正construction.py并用新空白文档重试最多两次。不要改plan.json、runner.py或内置检查，不要伪造报告。检查真实report.json与after.png，解释哪些目标仍需人工核对。'
    ].join('\n');
    const retryInstruction=t.retryOf?'\n这是同一路径的重试，已有construction.py和prior-failure.json。先读取上次异常并修正，不重复生成学习方案。每步构造备份由宿主保存，不要自行使用File3dm、图层表或额外文件写入做备份。':'';
    const pathInstruction=t.plan.selectedPath?'\n学生已明确选择教学建模路径：'+JSON.stringify(t.plan.selectedPath)+'。必须按这条路径组织主要构造，不能暗中切换其他路径。各核心操作需要在construction.py中实际执行并返回可用结果。阶段性截图和解释应说明这条方法如何形成模型。目录里的其他方法只能借鉴，不能覆盖学生的选择。若所选方法无法实现请停止说明原因，不自动换路。':'';
    record(t,'stage','正在从零构造模型',t.plan.selectedPath?'所选路径：'+t.plan.selectedPath.title:'在空白Rhino中生成可编辑部件并记录每步截图');
    await callAgent(t,prompt+pathInstruction+retryInstruction+'\n本任务以已确认方案为准，部件不局限于某类物体。不是鼠标时不要添加按键或滚轮。'+(t.imageBrief?'':'本次只有文字目标，没有图片，不要声称已与图片核对。'),'image-model',t.imageBrief?imageBriefs.attachments(t.imageBrief,t.test):[]);
    finalizeResult(t,catalog,{runnerCode,planText});
  }catch(error){t.status='error';record(t,'error','建模未完成',error.message)}}
  function finalizeResult(t,catalog,{runnerCode,planText=fs.readFileSync(path.join(t.dir,'plan.json'),'utf8')}={}){
    if((runnerCode&&fs.readFileSync(path.join(t.dir,'runner.py'),'utf8')!==runnerCode)||fs.readFileSync(path.join(t.dir,'plan.json'),'utf8')!==planText||modelHash(JSON.parse(planText))!==t.planHash)throw Error('确认方案或独立执行器被修改，需要重新验证');
    const reportFile=path.join(t.dir,'report.json');
    if(!fs.existsSync(reportFile)){
      const startupFailed=/spawn_failed|Process was not started|实例创建|创建实例.*失败/i.test(t.lastAnswer||'');
      throw Error(startupFailed?'Rhino 新实例启动失败，建模程序尚未执行。请重连 Rhino 工具后重试当前方案。':('建模程序未产出验收报告。'+(t.lastAnswer?String(t.lastAnswer).slice(-1200):'请查看执行记录。')));
    }
    const report=JSON.parse(fs.readFileSync(reportFile,'utf8'));
    if((t.plan.selectedPath||report.planFileHash)&&report.planFileHash!==crypto.createHash('sha256').update(planText).digest('hex'))throw Error('报告不属于当前确认方案');
    const construction=fs.readFileSync(path.join(t.dir,'construction.py'),'utf8');if(crypto.createHash('sha256').update(construction).digest('hex')!==report.sourceHash)throw Error('建模源码与验收结果不一致');
    if(!Array.isArray(report.checks)||!report.checks.length||!Array.isArray(report.components)||!report.components.length)throw Error('生成报告不完整');
    for(const file of ['after.png','result.3dm'])if(!fs.existsSync(path.join(t.dir,file))||fs.statSync(path.join(t.dir,file)).size<1000)throw Error('缺少真实模型或截图');
    t.report=report;if(!report.accepted||report.checks.some(check=>check.pass!==true)){t.status='stopped';record(t,'stage','模型或教学路径检查未通过','需要修正，不能存为成功流程');return}
    if(t.plan.selectedPath){const learning=JSON.parse(fs.readFileSync(path.join(t.dir,'learning-steps.json'),'utf8'));verifyPathEvidence(t.plan,report,learning)}
    let source=null;try{const choice=JSON.parse(fs.readFileSync(path.join(t.dir,'selection.json'),'utf8'));source=catalog.find(item=>item.id===choice.sourceId)||null;if(choice.sourceId&&!source)throw Error('无效的来源流程')}catch(error){if(error.message==='无效的来源流程')throw error}
    const id=source?.id||'image-model-'+t.id,version=source?source.version.replace(/(\d+)$/,number=>String(Number(number)+1)):'1.0.0';
    const manifest={id,version,name:t.plan.title+(t.plan.selectedPath?' · '+t.plan.selectedPath.title:''),kind:'image_model',objectType:t.plan.objectType,description:t.plan.summary,...(t.plan.selectedPath?{learningPath:{id:t.plan.selectedPath.id,title:t.plan.selectedPath.title,method:t.plan.selectedPath.method}}:{})};
    const files={'construction.py':construction,'plan.json':planText,'manifest.json':JSON.stringify(manifest,null,2),'CAPABILITY.md':'# '+manifest.name+'\n\n'+t.plan.summary+'\n\n'+(t.imageBrief?'从参考图片归纳':'从文字目标规划')+'并在空白文档中构造概念模型。缺省尺寸与未明确的构造含合理假设，目标符合性需人工检查。\n\n'+(t.plan.selectedPath?'学生所选教学路径：'+t.plan.selectedPath.title+'\n'+t.plan.selectedPath.principle+'\n\n':'')+'建模步骤：\n'+t.plan.steps.map(step=>'- '+step.title+'：'+step.explanation).join('\n')};
    const bundle={...manifest,files,hash:modelFlowHash(files),reference:t.imageBrief?{id:t.imageBrief.id,hash:t.imageBrief.hash,images:t.imageBrief.images}:{source:'text_requirement',goal:t.goal},validatedAt:new Date().toISOString(),report};
    fs.writeFileSync(path.join(t.dir,'proposal.json'),JSON.stringify(bundle,null,2));t.proposal={id,name:manifest.name,version,packageHash:bundle.hash,summary:t.plan.summary,changes:t.plan.steps.map(step=>step.title),directory:path.join(t.directory,'图片建模流程')};
    if(source)t.sourceFlow=source;t.status='review';record(t,'stage','概念模型已生成','几何和所选路径检查已通过，请核对目标，满意后再存储建模流程');
  }
  function recoverResult(id){
    const t=tasks.get(id);if(!t||!['error','interrupted','stopped'].includes(t.status)||busy()||isOtherBusy())throw Error('当前任务不可恢复结果，或已有任务执行中');
    finalizeResult(t,scanModelFlows(t.directory));
    if(t.status==='review'){t.recoveredAt=new Date().toISOString();record(t,'recovery','已恢复真实Rhino执行结果','源码、确认方案、几何报告和路径指令记录已重新核对；未自动存储流程')}
    return view(t);
  }
  async function handle(req,res,url){if(!url.pathname.startsWith('/api/image-model'))return false;try{
    const test=url.searchParams.get('test')==='1';
    if(req.method==='GET'&&url.pathname==='/api/image-model/state'){json(res,{busy:busy()});return true}
    if(req.method==='GET'&&url.pathname==='/api/image-model/directory'){json(res,{path:directory(test),flows:scanModelFlows(directory(test))});return true}
    if(req.method==='POST'&&url.pathname==='/api/image-model/tasks'){
      if(!isReady())throw Error('执行引擎尚未就绪');if(busy()||isOtherBusy())throw Error('已有任务执行中');const data=await body(req);if(data.hint!==undefined&&(typeof data.hint!=='string'||data.hint.length>6000))throw Error('补充说明过长');
      if(data.imageIds!==undefined&&(!Array.isArray(data.imageIds)||data.imageIds.length>12))throw Error('参考图片最多12张');
      if(!data.imageBrief&&!data.imageIds?.length&&!data.hint?.trim())throw Error('请输入建模目标，或选择参考图片；无需3dm');
      const id=crypto.randomUUID(),dir=path.join(runs,id);fs.mkdirSync(dir);const task={id,dir,kind:'image-model',status:'planning',goal:data.hint?.trim()||'',test,model:data.model||null,inputName:data.imageBrief||data.imageIds?.length?'图片参考 · 从零建模':'文字目标 · 从零建模',directory:directory(test),events:[],seen:[],permissions:[],createdAt:new Date().toISOString()};tasks.set(id,task);record(task,'file','收到建模目标','不需要上传Rhino模型');void plan(task,data);json(res,view(task),202);return true;
    }
    const match=url.pathname.match(/^\/api\/image-model\/tasks\/([a-f0-9-]{36})(?:\/(.*))?$/);if(match){const t=tasks.get(match[1]),action=match[2];if(!t)throw Error('任务不存在');
      if(req.method==='GET'&&!action){json(res,view(t));return true}
      if(req.method==='POST'&&action==='recover-plan'){
        await body(req);
        if(!['error','interrupted'].includes(t.status)||t.plan?.selectedPath||busy()||isOtherBusy())throw Error('当前任务不需要恢复方案；已选路径的执行错误请使用重试当前路径');
        const answer=JSON.parse(fs.readFileSync(path.join(t.dir,'model-plan-response.json'),'utf8'));
        const raw=(answer.parts||[]).filter(part=>part.type==='text').map(part=>part.text).join('\n');
        const recovered=validateModelPlan(extractJSON(raw),{requireLearningPaths:true});
        t.plan=recovered;t.planHash=modelHash(recovered);t.status='awaiting_plan';
        record(t,'stage','已恢复返回的建模方案','两条路径的步骤保留，请选择希望学习的方法；尚未执行Rhino');json(res,view(t));return true;
      }
      if(req.method==='POST'&&action==='retry-build'){
        const data=await body(req);if(!isReady())throw Error('执行引擎尚未就绪');if(!['error','interrupted','stopped'].includes(t.status)||!t.plan?.selectedPath||data.confirmed!==true||data.expectedHash!==t.planHash)throw Error('请确认重试原先选择的建模路径');if(busy()||isOtherBusy())throw Error('已有任务执行中');
        const id=crypto.randomUUID(),dir=path.join(runs,id);fs.mkdirSync(dir);
        const plan=JSON.parse(JSON.stringify(t.plan)),next={id,dir,kind:'image-model',status:'running',goal:t.goal,test:t.test,model:t.model,inputName:t.inputName,directory:t.directory,imageBrief:t.imageBrief,plan,planHash:modelHash(plan),lessonGroupId:t.lessonGroupId||t.id,retryOf:t.id,events:[],seen:[],permissions:[],createdAt:new Date().toISOString()};
        fs.writeFileSync(path.join(dir,'plan.json'),JSON.stringify(plan,null,2));fs.writeFileSync(path.join(dir,'image-brief.json'),JSON.stringify(t.imageBrief||{source:'text_requirement',goal:t.goal},null,2));
        if(fs.existsSync(path.join(t.dir,'construction.py')))fs.copyFileSync(path.join(t.dir,'construction.py'),path.join(dir,'construction.py'));
        let failure=t.events?.at(-1)?.detail||'';try{failure=JSON.parse(fs.readFileSync(path.join(t.dir,'learning-steps.json'),'utf8')).steps.filter(step=>step.kind==='failure').at(-1)?.explanation||failure}catch{}
        fs.writeFileSync(path.join(dir,'prior-failure.json'),JSON.stringify({taskId:t.id,error:failure}));tasks.set(id,next);record(next,'stage','重试原建模路径',plan.selectedPath.title+'；保留先前失败记录，在新任务目录中修正程序');void execute(next);json(res,view(next),202);return true;
      }
      if(req.method==='POST'&&action==='try-path'){
        const data=await body(req);if(!['review','stored','stopped','error'].includes(t.status)||!t.plan?.learningPaths?.length||data.expectedHash!==t.planHash)throw Error('请先完成当前路径，再尝试另一种方法');if(busy()||isOtherBusy())throw Error('已有任务执行中');
        const id=crypto.randomUUID(),dir=path.join(runs,id);fs.mkdirSync(dir);const plan=validateModelPlan(t.plan,{requireLearningPaths:true});plan.dimensionBasis=t.plan.dimensionBasis;
        const next={id,dir,kind:'image-model',status:'awaiting_plan',goal:t.goal,test:t.test,model:t.model,inputName:t.inputName,directory:t.directory,imageBrief:JSON.parse(JSON.stringify(t.imageBrief)),plan,planHash:modelHash(plan),lessonGroupId:t.lessonGroupId||t.id,comparisonOf:{id:t.id,path:t.plan.selectedPath?.title||''},events:[],seen:[],permissions:[],createdAt:new Date().toISOString()};
        tasks.set(id,next);fs.writeFileSync(path.join(dir,'image-brief.json'),JSON.stringify(next.imageBrief,null,2));record(next,'stage','尝试另一条建模路径','沿用同一参考目标和尺寸，先前模型与记录会保留');json(res,view(next),202);return true;
      }
      if(req.method==='POST'&&action==='confirm-plan'){
        const data=await body(req);if(t.status!=='awaiting_plan'||data.confirmed!==true||data.expectedHash!==t.planHash)throw Error('请确认当前建模方案');if(busy()||isOtherBusy())throw Error('已有任务执行中');
        const previous=t.plan.dimensionsMm,changed=data.dimensionsMm||previous;
        const selected=chooseLearningPath(t.plan,data.pathId);
        t.plan=chooseLearningPath(validateModelPlan({...t.plan,dimensionsMm:changed}),selected.selectedPathId);t.plan.dimensionBasis=modelHash(changed)===modelHash(previous)?'confirmed_concept_dimensions':'user_edited';
        t.planHash=modelHash(t.plan);
        t.confirmedPlanAt=new Date().toISOString();fs.writeFileSync(path.join(t.dir,'plan.json'),JSON.stringify(t.plan,null,2));t.status='running';record(t,'user','已确认建模方案',t.plan.selectedPath?'学生选择：'+t.plan.selectedPath.title:'开始从零建模');void execute(t);json(res,view(t),202);return true;
      }
      if(req.method==='POST'&&action==='permission'){json(res,await replyTaskPermission(t,await body(req),oc));return true}
      if(req.method==='POST'&&action==='approve'){const data=await body(req);if(t.status==='stored'){json(res,view(t));return true}if(t.status!=='review'||!t.report?.accepted)throw Error('请先完成真实建模和几何检查');const bundle=JSON.parse(fs.readFileSync(path.join(t.dir,'proposal.json'),'utf8'));t.stored=commitModelFlow(t.directory,bundle,data);t.status='stored';record(t,'user','已批准存储建模流程',t.stored.path);json(res,view(t));return true}
      const types={'after.png':'image/png','result.3dm':'application/octet-stream','report.json':'application/json','plan.json':'application/json'};
      if(req.method==='GET'&&(types[action]||/^steps\/[0-9]+-[0-9]{3}\.(png|3dm)$/.test(action||''))){const file=path.join(t.dir,action);if(!fs.existsSync(file))throw Error('结果尚未生成');res.writeHead(200,{'content-type':types[action]||(action.endsWith('.3dm')?'application/octet-stream':'image/png'),'cache-control':'no-store'});fs.createReadStream(file).pipe(res);return true}
    }json(res,{error:'接口不存在'},404);return true;
  }catch(error){json(res,{error:error.message},400);return true}}
  return {handle,busy,recoverResult};
}

import {drawFlow} from './flow-graph.js';
import {initGlossary,linkTerms,conciseTeachingText} from './glossary.js';
import {renderStepDetail} from './learning-view.js';
import {initImageBrief} from './image-brief-view.js';
import {initCommandDictionary,linkCommands} from './command-dictionary.js';
import {drawLearningPaths,drawPathSteps,drawPathResults} from './learning-paths-view.js';
initGlossary();
initCommandDictionary();
const $=id=>document.getElementById(id),testing=new URLSearchParams(location.search).get('test')==='1';
let active=null,working=false,online=false,serverBusy=false,shownError=null,folder={path:'',flows:[]},saveIntent=null;
let aiOnline=false;
const submittingPermissions=new Set();
const text=(tag,value,cls)=>{const el=document.createElement(tag);if(value!==undefined)el.textContent=value;if(cls)el.className=cls;return el};
function icon(name){const el=document.createElementNS('http://www.w3.org/2000/svg','svg'),use=document.createElementNS('http://www.w3.org/2000/svg','use');use.setAttribute('href','#i-'+name);el.append(use);return el}
async function api(route,data){const r=await fetch(route,{method:data===undefined?'GET':'POST',headers:{'content-type':'application/json'},body:data===undefined?undefined:JSON.stringify(data)});const value=await r.json();if(!r.ok)throw Error(value.error||'请求失败');return value}
const endpoint='/api/folder-repair',suffix=testing?'?test=1':'';
const imageBrief=initImageBrief({api,testing,onChange:()=>render(),onGoal:goal=>{$('goal').value=goal},getModel:()=>$('model').value?JSON.parse($('model').value):null,onImagesSelected:()=>{if(!$('modelFile').files.length&&!active){$('taskMode').value='generate';void refreshDirectory().then(render)}}});
const taskEndpoint=()=>active?.kind==='image-model'?'/api/image-model':endpoint;
const modeEndpoint=()=>$('taskMode').value==='generate'?'/api/image-model':endpoint;
const taskBusy=()=>['running','planning'].includes(active?.status);
let shownPlan=null;
let selectedPlanPath=null;
function toast(message){$('toast').textContent=message;$('toast').style.display='block';setTimeout(()=>$('toast').style.display='none',6000)}
function image(id,url){const el=$(id);if(!url){el.hidden=true;el.dataset.url='';el.onload=null;el.onerror=null;el.removeAttribute('src');return}if(el.dataset.url!==url||el.dataset.failed==='true'){const retry=el.dataset.failed==='true';el.hidden=true;el.dataset.url=url;el.dataset.failed='false';el.onload=()=>{if(el.dataset.url===url)el.hidden=false};el.onerror=()=>{if(el.dataset.url===url){el.hidden=true;el.dataset.failed='true'}};el.src=url+'?state='+(active?.progress?.stage||active?.status||'')+(retry?'&retry='+Date.now():'')}}
function fileRow(title,detail){const row=text('div',undefined,'file-step');row.append(text('b',title),text('span',detail));return row}
const shortFile=value=>(value||'').split(/[\\/]/).at(-1)||'';
function briefEvent(e){if(e.kind==='tool'){if(e.title.startsWith('read'))return '读取 '+shortFile(e.detail);if(e.title.startsWith('apply_patch'))return '调整程序';if(e.title.startsWith('rhino_run_python'))return 'Rhino';if(e.title.startsWith('rhino_spawn_slot'))return '打开文档'}return e.title}
function resultLink(label,file){const a=document.createElement('a');a.href=`${taskEndpoint()}/tasks/${active.id}/${file}`;a.target='_blank';a.append(icon('download'),text('span',label));return a}
async function replyPermission(taskId,permissionId,payload){
  const key=taskId+':'+permissionId;if(submittingPermissions.has(key))return;
  submittingPermissions.add(key);render();
  const base=taskEndpoint();
  try{await api(`${base}/tasks/${taskId}/permission`,{id:permissionId,...payload})}
  catch(error){
    try{const latest=await api(`${base}/tasks/${taskId}`);if(active?.id===taskId)active=latest;
      const pending=(latest.permissions||[]).some(p=>p.id===permissionId);if(pending)submittingPermissions.delete(key);
      toast(pending?error.message:'这条授权已处理或失效，请查看最新授权。');
    }catch{submittingPermissions.delete(key);toast(error.message)}
  }finally{
    if(active?.id===taskId)try{active=await api(`${base}/tasks/${taskId}`)}catch{}
    // Keep the answered row disabled until polling removes the cached request.
    render();
  }
}
async function refreshDirectory(){folder=await api(modeEndpoint()+'/directory'+suffix);if(document.activeElement!==$('directoryPath'))$('directoryPath').value=folder.path}
function showModelPlan(){
  if(!active?.plan)return;const key=active.id+':'+active.planHash;
  if($('modelPlanDialog').dataset.key!==key){const plan=active.plan;$('modelPlanDialog').dataset.key=key;$('modelPlanTitle').textContent=plan.title;const summary=conciseTeachingText(plan.summary);$('modelPlanSummary').textContent=summary;$('modelPlanSummary').hidden=!summary;for(const [id,axis]of [['modelLength','length'],['modelWidth','width'],['modelHeight','height']])$(id).value=plan.dimensionsMm[axis];$('modelPlanParts').replaceChildren(...plan.parts.map(part=>text('li',part.name+'：'+conciseTeachingText(part.purpose))));$('modelPlanAssumptions').replaceChildren(...[...plan.assumptions,...plan.manualChecks].map(conciseTeachingText).filter(Boolean).map(item=>text('li',item)));$('modelPlanError').textContent='';selectedPlanPath=plan.selectedPathId||null;
    drawLearningPaths($('modelLearningPaths'),plan,selectedPlanPath,{disabled:active.status!=='awaiting_plan',onChange:id=>{selectedPlanPath=id;drawPathSteps($('modelPlanSteps'),plan,id);$('confirmModelPlan').disabled=false;linkTerms($('modelPlanSteps'))}});
    drawPathSteps($('modelPlanSteps'),plan,selectedPlanPath);
  }
  $('confirmModelPlan').disabled=!!active.plan.learningPaths?.length&&!selectedPlanPath;
  for(const id of ['modelLength','modelWidth','modelHeight'])$(id).disabled=active.status!=='awaiting_plan';
  $('confirmModelPlan').hidden=active.status!=='awaiting_plan';if(!$('modelPlanDialog').open)$('modelPlanDialog').showModal();shownPlan=key;
}
const expandedSteps=new Set();let expandedTask=null,selectedStep=null;
function renderCurrentModel(){
  const steps=active?.learning?.steps||[],step=steps[selectedStep];
  for(const [index,item]of [...$('generationChain').children].entries()){
    const selected=!!step&&index===selectedStep;item.classList.toggle('selected',selected);
    const button=item.querySelector('.chain-node');if(selected)button?.setAttribute('aria-current','step');else button?.removeAttribute('aria-current');
  }
  if(step){
    const url=step.image?taskEndpoint()+'/tasks/'+encodeURIComponent(active.id)+'/'+step.image:null;
    $('images').classList.remove('compare');$('images').classList.toggle('has-images',!!url);document.querySelector('.viewport').classList.toggle('has-result',!!url);
    image('before',url);image('after',null);$('before').alt=step.title;$('viewportEmpty').hidden=!!url;
    const metrics=step.metrics;
    $('metrics').replaceChildren(...(metrics?[['面数',metrics.faces],['裸边',metrics.nakedEdges],['封闭',metrics.closed?'✓':'—']]:[]).map(([label,value])=>{const div=text('div',undefined,'metric');div.append(text('span',label),text('b',value));return div}));
    linkTerms($('metrics'));
  }else{
    const generated=active?.kind==='image-model';
    image('before',generated?active?.assets?.after:active?.assets?.before);image('after',generated?null:active?.assets?.after);
    $('before').alt=generated?'生成的概念模型':'输入模型';
  }
}
function renderWorkspace(){
  if(expandedTask!==active?.id){expandedSteps.clear();expandedTask=active?.id;selectedStep=null}
  const steps=active?.learning?.steps||[],path=active?.plan?.selectedPath;
  if(steps.length&&(selectedStep===null||selectedStep>=steps.length))selectedStep=steps.length-1;
  const planned=path?.steps||(!active?.plan?.learningPaths?.length?active?.plan?.steps:[])||[];
  const items=steps.length?steps:planned;
  $('viewportEmpty').hidden=!!(active?.diagnosis||active?.report||active?.assets?.before||active?.assets?.after);
  $('chatWelcome').hidden=!!active;
  $('conversationGoal').hidden=!active?.goal;
  if($('conversationGoal').textContent!==(active?.goal||''))$('conversationGoal').textContent=active?.goal||'';
  $('chainCount').textContent=items.length?items.length+' 个步骤':active?'任务进行中':'等待任务';
  $('generationChain').hidden=!active;
  const key=JSON.stringify([active?.id,active?.status,items,active?.planHash]);
  if($('generationChain').dataset.key===key)return;
  $('generationChain').dataset.key=key;
  const fallback=active?[{title:active.status==='planning'?'分析需求':active.status==='awaiting_plan'?'选择建模路径':active.kind==='image-model'?'准备生成模型':'分析输入模型',explanation:active.plan?.summary||active.goal||'',status:active.status==='error'?'rejected':'pending'}]:[];
  $('generationChain').replaceChildren(...(items.length?items:fallback).map((step,index)=>{
    const state=step.status||'pending',failed=['rolled_back','rejected','stopped'].includes(state);
    const complete=['kept','accepted','observed'].includes(state);
    const executing=['running','active','executing'].includes(state)||(!items.length&&taskBusy());
    const card=text('button',undefined,'chain-node'+(failed?' failed':complete?' done':executing?' active':''));card.type='button';
    card.append(text('span',String(index+1).padStart(2,'0')));
    const body=text('div');body.append(text('strong',step.kind==='result'?'结果验收':step.title));
    const explanation=conciseTeachingText(step.explanation||'');if(explanation)body.append(text('p',explanation));
    const labels={observed:'输入观察',pending:steps.length?'待检查':'待执行',kept:'已保留',rolled_back:'已回退',rejected:'验收未通过',accepted:'验收通过',stopped:'已停止'};
    card.setAttribute('aria-label',(index+1)+' · '+step.title+' · '+(labels[state]||state));card.append(body);
    const item=text('article',undefined,'chain-step'+(failed?' failed':complete?' done':executing?' active':''));
    item.append(card);card.disabled=!steps.length;
    if(steps.length){
      const detail=text('div',undefined,'step-detail');detail.id='step-detail-'+index;detail.hidden=!expandedSteps.has(index);
      card.setAttribute('aria-controls',detail.id);card.setAttribute('aria-expanded',String(!detail.hidden));
      const task=active;let loaded=false;
      const fill=()=>{if(!loaded){renderStepDetail(detail,task,step);loaded=true}};
      if(!detail.hidden){fill();item.classList.add('expanded')}
      card.title='查看这一步的模型，展开或收起操作';
      card.onclick=()=>{selectedStep=index;const open=detail.hidden;detail.hidden=!open;card.setAttribute('aria-expanded',String(open));item.classList.toggle('expanded',open);if(open){expandedSteps.add(index);fill()}else expandedSteps.delete(index);renderCurrentModel()};
      item.append(detail);
    }
    return item;
  }));
}
function render(){
  const generation=$('taskMode').value==='generate',generated=active?.kind==='image-model';
  const running=working||taskBusy();$('modelFile').disabled=running;$('goal').disabled=running;$('taskMode').disabled=running;$('existingModelInput').hidden=generation;
  $('goalLabel').textContent=generation?'学习目标':'修复目标';$('goal').placeholder='';$('startLabel').textContent=generation?'开始学习':'开始修复';
  imageBrief.setAvailability(aiOnline,running);
  $('referenceSummary').textContent='参考图';$('referenceHintLabel').textContent='偏好';$('referenceHint').placeholder='';$('analyzeImages').textContent='归纳';$('start').title='';
  $('modelName').textContent=$('modelFile').files[0]?.name||active?.inputName||'';$('flowCount').textContent=folder.flows.length;
  $('flowDirectory').title=folder.path||'选择流程目录';
   const startReason=running?'任务执行中':active?.status==='awaiting_plan'?'请先确认方案':imageBrief.busy()?'图片处理中':!aiOnline?'后台未连接':!online?'Rhino 工具未连接':serverBusy?'其他任务执行中':generation?(!imageBrief.hasImages()&&!$('goal').value.trim()&&!$('referenceHint').value.trim()?'请填写学习目标':''):!imageBrief.canExecute()?'请先确认图片需求':!$('modelFile').files.length?'请载入模型':!$('goal').value.trim()?'请填写修复目标':'';
   $('start').disabled=!!startReason;$('start').title=startReason;$('start').parentElement.title=startReason;
   if(startReason&&(!aiOnline||!online||serverBusy))$('startLabel').textContent=startReason;
   $('next').hidden=!active||taskBusy();
  $('images').classList.toggle('compare',!!active?.report&&!generated);$('images').classList.toggle('has-images',!!active?.diagnosis||generated&&!!active?.report);document.querySelector('.viewport').classList.toggle('has-result',!!active?.report);
  $('recoverModelPlan').hidden=!generated||!active?.canRecoverPlan;$('recoverModelPlan').disabled=working||serverBusy;
  $('retryModelBuild').hidden=!generated||!active?.plan?.selectedPath||!['error','interrupted','stopped'].includes(active.status);$('retryModelBuild').disabled=working||serverBusy||!online;
  $('tryAnotherPath').hidden=!generated||!active.plan?.learningPaths?.length||!['review','stored','stopped','error'].includes(active.status);$('tryAnotherPath').disabled=working||serverBusy;
  drawPathResults($('pathResults'),active,testing);
  if(active?.status==='awaiting_plan'&&shownPlan!==active.id+':'+active.planHash)showModelPlan();
  drawFlow($('flowGraph'),active,active?.diagram||null);
  renderWorkspace();
  linkTerms($('flowGraph'));
  linkCommands($('flowGraph'));
  if(!active){$('status').textContent=working?'上传中':'就绪';$('status').className='status';$('current').textContent='';$('events').replaceChildren();$('permissions').replaceChildren();image('before',null);image('after',null);$('metrics').replaceChildren();$('checks').replaceChildren();$('modelDownloads').replaceChildren();$('fileEvidence').replaceChildren();$('saveFlow').hidden=true;$('infoDetails').hidden=true;return}
  const labels={planning:'分析中',awaiting_plan:'选择路径',running:'执行中',review:generated?'已生成':'待存储',stored:'已存储',stopped:'已停止',error:'未完成',interrupted:'已中断'};
  $('status').textContent=labels[active.status]||active.status;$('status').className='status'+(active.status==='running'?' busy':'');
  $('current').textContent=taskBusy()?briefEvent(active.events.at(-1)||{title:''}):generated&&active.plan?.selectedPath?'学习路径：'+active.plan.selectedPath.title:active.sourceFlow?(active.strategy==='adapt'?'调整自 v':'参考 v')+active.sourceFlow.version:'';
  $('events').replaceChildren(...active.events.map(e=>{const row=text('div',briefEvent(e),'event');if(e.kind==='tool'){row.title=e.detail;row.append(text('small',shortFile(e.detail)))}else if(e.kind==='error'){row.append(text('small',e.detail))}return row}));
  $('permissions').replaceChildren(...(active.permissions||[]).map(p=>{
    const row=text('div',p.type==='input'?'需要输入':p.type==='mcpForm'?'工具请求':p.permission,'permission'),inputs=[],formInputs=[];
    const description=p.message||(p.patterns||[]).join('\n');if(description)row.append(text('span',description));
    if(p.type==='input')for(const q of p.questions||[]){const label=text('label',q.question||q.header||q.id);let input;if(q.options?.length){input=document.createElement('select');for(const o of q.options){const option=text('option',typeof o==='string'?o:o.label);option.value=typeof o==='string'?o:o.label;input.append(option)}}else{input=document.createElement('input');input.type=q.isSecret?'password':'text'}label.append(input);row.append(label);inputs.push([q.id,input])}
    if(p.type==='mcpForm')for(const [key,rule]of Object.entries(p.schema?.properties||{})){const label=text('label',rule.title||key);let input;
      if(rule.enum||rule.oneOf){input=document.createElement('select');for(const [index,item]of (rule.enum||rule.oneOf).entries()){const value=typeof item==='object'?item.const:item;const option=text('option',typeof item==='object'?item.title:(rule.enumNames?.[index]||String(value)));option.value=JSON.stringify(value);input.append(option)}if(rule.default!==undefined&&rule.default!==null)input.value=JSON.stringify(rule.default)}
      else{input=document.createElement('input');input.type=rule.type==='boolean'?'checkbox':['number','integer'].includes(rule.type)?'number':'text';if(input.type==='checkbox')input.checked=rule.default===true;else if(rule.default!==undefined&&rule.default!==null)input.value=rule.default}
      label.append(input);row.append(label);formInputs.push([key,rule,input]);
    }
    const taskId=active.id,key=taskId+':'+p.id;
    for(const [label,reply]of [[p.type==='input'?'提交':'允许','once'],['拒绝','reject']]){const b=text('button',submittingPermissions.has(key)?'已提交':label);b.disabled=submittingPermissions.has(key);b.onclick=()=>replyPermission(taskId,p.id,{reply,...(p.type==='input'?{answers:Object.fromEntries(inputs.map(([id,input])=>[id,{answers:[input.value]}]))}:{}),...(p.type==='mcpForm'?{content:Object.fromEntries(formInputs.map(([key,rule,input])=>[key,input.type==='checkbox'?input.checked:input.tagName==='SELECT'?JSON.parse(input.value):['number','integer'].includes(rule.type)?Number(input.value):input.value]))}:{})});row.append(b)}return row;
  }));
  $('modelDownloads').replaceChildren();$('infoDetails').hidden=!(active.report||active.sourceFlow);
  if(active.report){const r=active.report;
    const metrics=generated?[['部件',r.components.length],['面数',r.after.faces],['几何',r.accepted?'通过':'未通过']]:[['裸边',r.before.nakedEdges+' → '+r.after.nakedEdges],['封闭',r.after.closed?'✓':'—'],['补面',r.patches?.length??'—'],['偏差',r.after.maxSampledDeviation.toFixed(4)+' mm']];
    $('metrics').replaceChildren(...metrics.map(([label,value])=>{const div=text('div',undefined,'metric');div.append(text('span',label),text('b',value));return div}));
    $('checks').replaceChildren(text('div',r.accepted?'检查通过':'检查未通过',r.accepted?'badge-ok':'fail'),...r.checks.map(c=>{const row=text('div',undefined,'check'),title=text('b',c.title);title.append(text('span',c.pass?'✓':'—',c.pass?'pass':'fail'));row.append(title);return row}));
    const extra=text('div',undefined,'downloads');extra.append(resultLink('报告','report.json'),resultLink(generated?'确认方案':'循环记录',generated?'plan.json':'workflow-trace.json'));$('checks').append(extra);$('modelDownloads').append(resultLink('模型','result.3dm'));
  }else{$('metrics').replaceChildren();$('checks').replaceChildren()}
  $('saveFlow').hidden=!active.proposal;$('saveFlow').disabled=active.status==='stored'||working;
  $('saveFlow').replaceChildren(icon(active.status==='stored'?'check':'file'),text('span',active.status==='stored'?'已存储':'存储'));
  $('fileEvidence').replaceChildren();
  if(active.sourceFlow)$('fileEvidence').append(fileRow('来源',active.sourceFlow.name+' / v'+active.sourceFlow.version),fileRow('策略',active.strategy==='adapt'?'调整已有流程':'复用已有流程'));
  if(active.proposal){const p=active.proposal;$('fileEvidence').append(text('div',(p.sourceVersion?'v'+p.sourceVersion+' → ':'')+'v'+p.version,'update-version'),fileRow('状态',active.status==='stored'?'已存储':'待存储'));
    const details=document.createElement('details');details.append(text('summary','改动'),text('p',conciseTeachingText(p.summary)),...p.changes.map(change=>text('p',conciseTeachingText(change))));$('fileEvidence').append(details)}
  if(active.reuseEvidence){const e=active.reuseEvidence;$('fileEvidence').append(fileRow('修复代码',e.repairCodeChanged?'已调整':'保留'),fileRow('验收代码',e.acceptanceCodeChanged?'已调整':'保留'))}
  if(active.imageBrief){$('fileEvidence').append(fileRow('参考图',active.imageBrief.result.title))}
  if(active.plan?.selectedPath){$('fileEvidence').append(fileRow('路径',active.plan.selectedPath.title),fileRow('学习目标',active.plan.selectedPath.learningGoals.join('；')),fileRow('核心操作',active.report?(active.report.teachingPath?.coreOperationsObserved?'通过':'未通过'):'待执行'))}
  if(active.status==='error'&&shownError!==active.id){shownError=active.id;toast(active.events.at(-1)?.detail||'执行未完成')}
  for(const id of ['metrics','checks','fileEvidence'])linkTerms($(id));
  renderCurrentModel();
}
$('start').onclick=async()=>{working=true;render();try{
  const model=$('model').value?JSON.parse($('model').value):null;
  if($('taskMode').value==='generate'){const source=imageBrief.generationInput();active=await api('/api/image-model/tasks'+suffix,{...source,hint:[$('goal').value,source.hint].filter(value=>value?.trim()).join('\n'),model});history.replaceState(null,'','/repair?modelJob='+active.id+(testing?'&test=1':''))}
  else{const f=$('modelFile').files[0],r=await fetch(endpoint+'/upload-model'+suffix,{method:'POST',headers:{'content-type':'application/octet-stream','x-file-name':encodeURIComponent(f.name)},body:f});const upload=await r.json();if(!r.ok)throw Error(upload.error);active=await api(endpoint+'/tasks',{modelUploadId:upload.id,goal:$('goal').value,test:testing,model,...(imageBrief.reference()?{imageBrief:imageBrief.reference()}:{})});history.replaceState(null,'','/repair?folderJob='+active.id+(testing?'&test=1':''))}
}catch(e){toast(e.message)}finally{working=false;render()}};
$('next').onclick=()=>{active=null;imageBrief.reset();$('modelFile').value='';$('goal').value='';$('logDetails').open=true;$('infoDetails').open=false;history.replaceState(null,'','/repair'+suffix);render()};
$('modelFile').onchange=()=>{if($('modelFile').files.length)$('taskMode').value='repair';if(active&&!taskBusy()){active=null;history.replaceState(null,'','/repair'+suffix)}render();void refreshDirectory().then(render).catch(error=>toast(error.message))};$('goal').oninput=render;
$('taskMode').onchange=()=>{if(active&&!taskBusy()){active=null;history.replaceState(null,'','/repair'+suffix)}render();void refreshDirectory().then(render).catch(error=>toast(error.message))};
$('closeModelPlan').onclick=()=>$('modelPlanDialog').close();
$('recoverModelPlan').onclick=async()=>{if(!active)return;working=true;render();try{active=await api('/api/image-model/tasks/'+active.id+'/recover-plan',{});shownPlan=null}catch(error){toast(error.message)}finally{working=false;render()}};
$('retryModelBuild').onclick=async()=>{if(!active)return;working=true;render();try{active=await api('/api/image-model/tasks/'+active.id+'/retry-build',{confirmed:true,expectedHash:active.planHash});history.replaceState(null,'','/repair?modelJob='+active.id+(testing?'&test=1':''))}catch(error){toast(error.message)}finally{working=false;render()}};
$('tryAnotherPath').onclick=async()=>{if(!active)return;working=true;render();try{active=await api('/api/image-model/tasks/'+active.id+'/try-path',{expectedHash:active.planHash});history.replaceState(null,'','/repair?modelJob='+active.id+(testing?'&test=1':''));shownPlan=null;render()}catch(error){toast(error.message)}finally{working=false;render()}};
$('confirmModelPlan').onclick=async()=>{if(active?.status!=='awaiting_plan')return;$('confirmModelPlan').disabled=true;try{active=await api('/api/image-model/tasks/'+active.id+'/confirm-plan',{confirmed:true,expectedHash:active.planHash,...(selectedPlanPath?{pathId:selectedPlanPath}:{}),dimensionsMm:{length:Number($('modelLength').value),width:Number($('modelWidth').value),height:Number($('modelHeight').value)}});$('modelPlanDialog').close();render()}catch(error){$('modelPlanError').textContent=error.message}finally{$('confirmModelPlan').disabled=!!active?.plan?.learningPaths?.length&&!selectedPlanPath}};
$('flowDirectory').onclick=()=>{$('settings').open=true;$('directoryPath').focus()};
$('applyDirectory').onclick=async()=>{try{folder=await api(endpoint+'/directory'+suffix,{path:$('directoryPath').value});$('settings').open=false;render()}catch(e){toast(e.message)}};
$('saveFlow').onclick=()=>{if(!active?.proposal)return;saveIntent={taskId:active.id,hash:active.proposal.packageHash};const p=active.proposal;$('saveVersion').textContent=(p.sourceVersion?'v'+p.sourceVersion+' → ':'')+'v'+p.version;$('saveDestination').textContent=p.directory;$('saveSummary').textContent=conciseTeachingText(p.summary);$('saveChanges').replaceChildren(...p.changes.map(s=>text('p',s)));$('saveDialog').showModal()};
$('cancelSave').onclick=()=>{$('saveDialog').close();saveIntent=null};
$('approveSave').onclick=async()=>{if(!saveIntent)return;const intent=saveIntent;$('approveSave').disabled=true;try{active=await api(`${taskEndpoint()}/tasks/${intent.taskId}/approve`,{approved:true,expectedHash:intent.hash});saveIntent=null;$('saveDialog').close();await refreshDirectory();render()}catch(e){toast(e.message)}finally{$('approveSave').disabled=false}};
async function health(){try{const h=await api('/api/health');aiOnline=h.ready;online=h.ready&&Object.entries(h.mcp||{}).some(([name,m])=>/rhino/i.test(name)&&m.status==='connected');$('connection').textContent=online?'已连接':h.ready?'Rhino 未连接':'后台未就绪';$('connection').title=h.engineError||((h.engineMode==='codex'?'Codex':'执行器')+' / Rhino');$('connection').classList.toggle('connected',online);if($('model').options.length===1){for(const m of h.models||[]){const o=text('option',m.name);o.value=JSON.stringify({providerID:m.providerID,modelID:m.modelID});$('model').append(o)}}}catch{online=false;aiOnline=false;$('connection').textContent='未连接'}render()}
const modelResume=new URLSearchParams(location.search).get('modelJob'),resume=modelResume||new URLSearchParams(location.search).get('folderJob');if(resume)try{active=await api((modelResume?'/api/image-model':endpoint)+'/tasks/'+resume);$('taskMode').value=modelResume?'generate':'repair';$('goal').value=active.goal;imageBrief.restore(active.imageBrief)}catch(e){toast(e.message)}
if(!resume)await imageBrief.resume();
try{await refreshDirectory()}catch(e){$('current').textContent=e.message}render();await health();let polling=false;
setInterval(async()=>{if(polling||working)return;polling=true;try{const states=await Promise.all([api(endpoint+'/state'),api('/api/image-model/state')]);serverBusy=states.some(state=>state.busy);if(active)active=await api(taskEndpoint()+'/tasks/'+active.id);await refreshDirectory();render()}catch(e){$('current').textContent=e.message}finally{polling=false}},1500);setInterval(health,15000);

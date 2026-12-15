import {ParameterForm} from './parameter-form.js';
const $ = id => document.getElementById(id);
let task=null, busy=false, online=false, latestStatus='', updatedSpec=false, actionVersion=0;
const parameterForm=new ParameterForm($('fields'),()=>{if(task)render()});
async function api(route,data){const res=await fetch(route,{method:data===undefined?'GET':'POST',headers:{'content-type':'application/json'},body:data===undefined?undefined:JSON.stringify(data)});const result=await res.json();if(!res.ok)throw Error(result.error||'请求失败');return result}
function toast(message){$('toast').textContent=message;$('toast').style.display='block';setTimeout(()=>$('toast').style.display='none',6000)}
function briefDirty(){return task&&$('brief').value.trim()!==task.brief.trim()}
function dirty(){return task?.parameters&&JSON.stringify(spec())!==JSON.stringify(task.parameters)}
function lock(){const running=task&&['queued','interpreting','building'].includes(task.status);$('interpret').disabled=busy||running||!online;$('generate').disabled=busy||!task||!['awaiting_confirmation','review','accepted','error'].includes(task.status)||!task.spec||!task.parameterSchema||briefDirty()||task.specOutdated||!!task.unresolvedRequirements?.length;$('abort').disabled=!running;$('accept').disabled=!task||task.status!=='review'||dirty()||briefDirty()||task.specOutdated;parameterForm.disabled(!!running||!task?.spec)}
function spec(){return parameterForm.value()}
function fill(value){if(task.parameterSchema)parameterForm.load(task.parameterSchema,value);else parameterForm.clear()}
function text(tag,content,className){let el=document.createElement(tag);if(content!==undefined)el.textContent=content;if(className)el.className=className;return el}
function render(){if(!task)return;lock();const status=task.status;
if(task.spec&&!updatedSpec&&status==='awaiting_confirmation'){fill(task.spec);updatedSpec=true;}
$('assumptions').textContent=(task.assumptions||[]).join('；')||'请查看并确认规格。参数修改后，点击提交，重新执行 Rhino。';
$('specOrigin').textContent=briefDirty()?'需求已修改，请重新解析。':task.specOutdated?'旧版记录包含扩展参数，请重新解析精简要求。':status==='interpreting'?`正在摘录你的要求${task.parsingOutput?'，已收到 '+task.parsingOutput.length+' 字符':''}…`:task.spec?'只列出你明确提到的要求。':'尚未得到可用规格。';
$('specOrigin').className='small '+(briefDirty()||task.specOutdated?'fail':'');
$('unresolved').hidden=!task.unresolvedRequirements?.length;$('unresolved').textContent='需要澄清：'+(task.unresolvedRequirements||[]).join('；');
$('constraintWarnings').hidden=!task.constraintWarnings?.length;$('constraintWarnings').textContent='解析提示，生成后按实际几何检查：'+(task.constraintWarnings||[]).join('；');
$('rawParameters').textContent=task.parsingOutput||'等待 OpenCode 返回结构化参数。';
$('defaultValues').textContent=Object.keys(task.executionDefaults||{}).length?JSON.stringify(task.executionDefaults,null,2):'这份需求已明确指定全部基础构造参数。';
const names=['理解需求','确认规格','Rhino 构造','实测与截图','人的确认'];let done=status==='interpreting'?0:status==='awaiting_confirmation'?1:status==='building'?2:status==='review'?4:status==='accepted'?5:0;
if(status==='building'&&['validating','capturing','complete'].includes(task.progress?.stage))done=3;
$('steps').replaceChildren(...names.map((name,i)=>text('div',String(i+1).padStart(2,'0')+' / '+name,'step '+(i<done?'done':i===done?'active':''))));
const current=task.events[task.events.length-1];const progressLabels={building:'Rhino 正在执行项目专用构造程序。',validating:'正在从实际几何测量并检查构造要求。',capturing:'正在捕获 Rhino 的真实视口。',complete:'Rhino 已保存视口截图、可编辑模型和独立检查报告。'};$('current').textContent=progressLabels[task.progress?.stage]||current?.detail||'等待执行';
const labels={queued:'准备任务',interpreting:'正在理解需求',awaiting_confirmation:'等待规格确认',building:'Rhino 执行中',review:'结果待审阅',accepted:'设计师已确认',error:'执行未完成'};$('resultbadge').textContent=task.image&&dirty()?'新参数待提交 · 显示上次结果':labels[status]||status;
$('events').replaceChildren(...task.events.map(e=>{let node=text('div',e.title,'event');node.append(text('span',e.at.slice(11,19)+' · '+e.detail));return node}));
$('decisions').replaceChildren(...task.events.filter(e=>e.kind==='human').map(e=>{let node=text('div',e.title,'event');node.append(text('span',e.detail));return node}));
$('permissions').replaceChildren(...(task.permissions||[]).map(p=>{let node=text('div',p.permission+' · '+JSON.stringify(p.patterns||[]),'permission');for(const [label,reply] of [['允许本次','once'],['拒绝','reject']]){let b=text('button',label);b.onclick=()=>api(`/api/tasks/${task.id}/permission`,{id:p.id,reply}).catch(e=>toast(e.message));node.append(b)}return node}));
if(task.image&&task.report){$('preview').hidden=false;$('placeholder').hidden=true;const src=task.image+'?at='+encodeURIComponent(task.report.at);if($('preview').getAttribute('src')!==src)$('preview').src=src;
const m=task.report.measured;$('metrics').replaceChildren(...[['实测宽度',m.width],['实测高度',m.height],['板件数量',task.report.objectCount]].map(([label,value])=>{let el=document.createElement('div');el.append(text('strong',Number(value).toFixed(1)),text('span',label));return el}));
const relevant=task.report.checks.filter(c=>!c.parameter||Object.hasOwn(task.parameters||{},c.parameter));
const failures=relevant.filter(c=>c.pass===false),manual=relevant.filter(c=>c.pass==null),passed=relevant.filter(c=>c.pass===true);
const groups=task.report.codegen?[...Object.keys(task.parameters||{}).map(key=>({name:task.parameterSchema.properties[key].title,checks:relevant.filter(c=>c.parameter===key)})),...relevant.filter(c=>!c.parameter).map(c=>({name:c.name,checks:[c]}))]:relevant.map(c=>({name:c.name,checks:[c]}));
const failedGroups=groups.filter(g=>g.checks.some(c=>c.pass===false)),manualGroups=groups.filter(g=>!g.checks.some(c=>c.pass===false)&&g.checks.some(c=>c.pass==null)),passedGroups=groups.filter(g=>g.checks.length&&g.checks.every(c=>c.pass===true));
$('checks').replaceChildren(text('div',`${passedGroups.length} 项核对通过${failedGroups.length?' · '+failedGroups.length+' 项未满足':''}${manualGroups.length?' · '+manualGroups.length+' 项待确认':''}`,'summary '+(failedGroups.length?'failed':'')),...groups.map(group=>{
  const el=text('div',undefined,'check'),failed=group.checks.some(c=>c.pass===false),pending=group.checks.some(c=>c.pass==null),somePassed=group.checks.some(c=>c.pass===true),title=text('strong',group.name);
  title.append(text('span',failed?'未满足':pending?(somePassed?'构造已核对 ·待复核':'待人工确认'):'通过',failed?'fail':pending?'review':'pass'));el.append(title);
  const details=document.createElement('details');details.append(text('summary',`查看 ${group.checks.length} 条依据`));
  for(const c of group.checks){const row=text('div',c.name,'small');if(c.actual!=null&&c.threshold!=null)row.append(text('p',`${Number(c.actual).toFixed(1)} ${c.operator} ${c.threshold} ${c.unit||''}`));if(c.detail)row.append(text('p',c.detail));details.append(row)}
  if(pending)el.append(text('p',group.checks.filter(c=>c.pass==null).map(c=>c.detail).join('；')));
  el.append(details);return el;
}));
if(task.report.interpretations?.length){const details=document.createElement('details');details.append(text('summary','本次构造采用的解释'),...task.report.interpretations.map(item=>text('p',item,'small')));$('checks').append(details)}
if(task.report.referenceChecks?.length){const details=document.createElement('details');details.append(text('summary','系统默认参考项（非验收条件）'),...task.report.referenceChecks.map(c=>text('p',`${c.name}：${c.detail||[c.actual,c.operator,c.threshold,c.unit].join(' ')}。不作为你提出的要求判定。`,'small')));$('checks').append(details)}
const s=task.spec;const maxLevels=Math.floor((s.heightLimit-s.thickness)/(s.clearance+s.thickness));const heightCheck=task.report.checks.find(c=>c.id==='height');
const protectedLevel=Math.max(0,...(s.dividers||[]).map(d=>d.level));$('repair').hidden=heightCheck?.pass||maxLevels<1||maxLevels<protectedLevel||!Object.hasOwn(task.parameters||{},'levels');$('repair').disabled=status!=='review'||briefDirty();$('suggestion').textContent=heightCheck&&!heightCheck.pass?(maxLevels<protectedLevel?'限高修订会移除有分隔要求的层，请先人工调整层数或需求。':`保持板厚、净高和已指定分隔布局时，最多可做 ${maxLevels} 层。采用后会重新调用 Rhino 并获取新的截图。`):'';$('suggestion').className='note';$('suggestion').hidden=!$('suggestion').textContent;
if(task.report.codegen){$('repair').hidden=true;$('suggestion').textContent=failures.length?'请根据实测结果调整左侧要求后重新生成；项目构造不使用固定书架高度公式。':'';$('suggestion').hidden=!$('suggestion').textContent;}
$('downloads').hidden=false;$('modelLink').href=`/api/tasks/${task.id}/model.3dm`;$('reportLink').href=`/api/tasks/${task.id}/report.json`;
$('codeLink').hidden=!task.report.codegen;$('codeLink').href=`/api/tasks/${task.id}/construction.py`;
}else{$('preview').hidden=true;$('placeholder').hidden=false;$('downloads').hidden=true;$('repair').hidden=true;$('suggestion').textContent='';$('metrics').textContent='实际尺寸与几何文件将在执行后返回';$('checks').textContent=status==='building'?'等待 Rhino 返回实际测量报告。':'确认规格后进行检查。'}
if(status==='error'&&latestStatus!=='error')toast(current?.detail||'执行未完成');latestStatus=status;
lock();
}
$('brief').addEventListener('input',()=>{if(task)render()});
async function action(fn){actionVersion++;busy=true;lock();try{await fn()}catch(e){toast(e.message)}finally{busy=false;lock()}}
$('interpret').onclick=()=>action(async()=>{const model=$('model').value?JSON.parse($('model').value):null;task=await api('/api/tasks',{brief:$('brief').value,model});parameterForm.clear();updatedSpec=false;localStorage.setItem('studio-task',task.id);history.replaceState(null,'','/?task='+task.id);render()});
$('generate').onclick=()=>action(async()=>{task=await api(`/api/tasks/${task.id}/confirm`,{spec:spec()});render()});
$('repair').onclick=()=>action(async()=>{const s=task.spec;fill({...s,levels:Math.floor((s.heightLimit-s.thickness)/(s.clearance+s.thickness))});task=await api(`/api/tasks/${task.id}/confirm`,{spec:spec()});render()});
$('accept').onclick=()=>action(async()=>{task=await api(`/api/tasks/${task.id}/accept`,{});render()});
$('abort').onclick=()=>action(async()=>{task=await api(`/api/tasks/${task.id}/abort`,{});render()});
let healthBusy=false;
async function health(){if(healthBusy)return;healthBusy=true;try{const h=await api('/api/health');online=h.ready&&Object.values(h.mcp||{}).some(m=>m.status==='connected');$('connection').textContent=online?'OpenCode 已连接 · Rhino 工具已连接':h.ready?'OpenCode 已连接 · Rhino 工具未连接':'执行引擎启动中';if($('model').options.length===1){for(const m of h.models||[]){if(!/(gpt-6.1-sol$|deepseek-v4-pro$|gpt-5.4-mini$)/.test(m.modelID))continue;let option=text('option',m.name);option.value=JSON.stringify({providerID:m.providerID,modelID:m.modelID});$('model').append(option)}const preferred=[...$('model').options].find(x=>x.value.includes('gpt-6.1-sol'));if(preferred)$('model').value=preferred.value}lock()}catch(e){online=false;$('connection').textContent='本地服务未连接';lock()}finally{healthBusy=false}}
let polling=false;async function poll(){if(!task||polling||busy)return;polling=true;const id=task.id,version=actionVersion;try{const next=await api('/api/tasks/'+id);if(task?.id!==id||version!==actionVersion)return;task=next;render()}catch(e){$('current').textContent=e.message}finally{polling=false}}
const saved=new URLSearchParams(location.search).get('task')||localStorage.getItem('studio-task');if(saved){try{task=await api('/api/tasks/'+saved);localStorage.setItem('studio-task',task.id);$('brief').value=task.brief;if(task.spec){fill(task.spec);updatedSpec=true}render()}catch{localStorage.removeItem('studio-task')}}
await health();setInterval(poll,1800);setInterval(health,15000);

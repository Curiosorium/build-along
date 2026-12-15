const $=id=>document.getElementById(id);
let state={samples:[],capabilities:[],tasks:[]},active=null,online=false,working=false,uploadId=null;
const text=(tag,value,cls)=>{const e=document.createElement(tag);if(value!==undefined)e.textContent=value;if(cls)e.className=cls;return e};
async function api(route,data){const r=await fetch(route,{method:data===undefined?'GET':'POST',headers:{'content-type':'application/json'},body:data===undefined?undefined:JSON.stringify(data)});const j=await r.json();if(!r.ok)throw Error(j.error||'请求失败');return j}
function toast(s){$('toast').textContent=s;$('toast').style.display='block';setTimeout(()=>$('toast').style.display='none',6000)}
function selectTask(t){active=t;history.replaceState(null,'','/repair?task='+t.id);localStorage.setItem('repair-task',t.id);render()}
function image(id,url){const img=$(id),empty=$(id+'Empty');if(!url){img.hidden=true;empty.hidden=false;return}if(img.dataset.url!==url||img.dataset.failed==='true'){img.dataset.url=url;img.dataset.failed='false';img.onload=()=>{img.hidden=false;empty.hidden=true};img.onerror=()=>{img.dataset.failed='true';img.hidden=true;empty.hidden=false};img.src=url+(url.includes('?')?'&':'?')+'v='+(active?.status||'sample')+(img.dataset.failed==='true'?Date.now():'')} }
function model(){return $('model').value?JSON.parse($('model').value):null}
async function action(fn){working=true;render();try{await fn()}catch(e){toast(e.message)}finally{working=false;await refresh();render()}}
async function refresh(){state=await api('/api/repair/state');if(active){active=await api('/api/repair/tasks/'+active.id)}render()}
function render(){
  const busy=working||state.busy,ready=state.samples.length===2,cap=state.capabilities[0];
  $('setup').disabled=busy||!online;$('learn').disabled=busy||!online||!ready;$('reuse').disabled=busy||!online||!ready||!cap;
  $('publish').disabled=busy||active?.mode!=='learn'||active?.status!=='review'||!active?.report?.accepted;
  $('uploadLearn').disabled=busy||!online;$('uploadReuse').disabled=busy||!online||!cap;
  const first=state.tasks.find(t=>t.kind==='repair'&&t.mode==='learn'),second=state.tasks.find(t=>t.kind==='repair'&&t.mode==='reuse');
  $('showFirst').disabled=!first;$('showSecond').disabled=!second;$('showFirst').className=active?.mode==='learn'?'active':'';$('showSecond').className=active?.mode==='reuse'?'active':'';
  $('sampleLinks').replaceChildren(...state.samples.map(s=>{const a=text('a','下载'+s.title);a.href=`/api/repair/samples/${s.id}/input.3dm`;a.download=s.id+'.3dm';const p=document.createElement('p');p.append(a);return p}));
  $('capName').textContent=cap?.name||'从这次操作中保存方法';$('capBadge').textContent=cap?cap.version+' · 可调用':'尚未注册';
  $('capInfo').replaceChildren();$('capLinks').replaceChildren();
  if(cap){$('capInfo').append(text('div',cap.id+'\nSHA256 '+cap.packageHash,'hash'));for(const [name,file]of [['修改程序','repair.py'],['循环与回退','workflow.py'],['独立验收','validation.py'],['适用条件','CAPABILITY.md']]){const a=text('a',name);a.href=`/api/repair/capabilities/${cap.packageHash}/${file}`;a.target='_blank';$('capLinks').append(a)}}
  if(!active){image('before',ready?'/api/repair/samples/mouse/before.png':null);image('after',null);return}
  const statusLabels={running:'AI 执行中',review:'待你验收',published:'能力已注册',stopped:'安全停止',error:'任务未完成',complete:'样例已就绪',interrupted:'任务曾中断'};
  $('state').textContent=statusLabels[active.status]||active.status;$('current').textContent=active.progress?.detail||active.events.at(-1)?.detail||'';
  const names=active.kind==='setup'?['准备样例','保存文件','确认开口']:active.mode==='learn'?['诊断模型','编写修复','循环验收','保存能力']:['诊断新模型','匹配能力','调用原入口','验收与核对'];
  let done=active.report?3:active.diagnosis?1:0;if(active.status==='published'||active.reuseEvidence?.verified||active.kind==='setup'&&active.status==='complete')done=4;
  $('steps').replaceChildren(...names.map((name,i)=>text('div',name,'step '+(i<done?'done':i===done?'active':''))));
  $('events').replaceChildren(...active.events.map(e=>{const row=text('div',e.title,'event');row.append(text('small',e.at.slice(11,19)+' · '+e.detail));return row}));
  $('permissions').replaceChildren(...(active.permissions||[]).map(p=>{const row=text('div',p.permission+' / '+JSON.stringify(p.patterns||[]),'permission');for(const [label,reply]of [['允许本次','once'],['拒绝','reject']]){const b=text('button',label);b.onclick=()=>api(`/api/repair/tasks/${active.id}/permission`,{id:p.id,reply}).catch(e=>toast(e.message));row.append(b)}return row}));
  if(active.kind==='setup'){if(active.status==='complete')image('before','/api/repair/samples/mouse/before.png');return}
  $('modelTitle').textContent=(active.mode==='learn'?'第一次 / ':'第二次 / ')+active.inputTitle;
  const fallback=active.inputTitle==='鼠标形态测试壳'?'/api/repair/samples/mouse/before.png':active.inputTitle==='圆角设备测试壳'?'/api/repair/samples/device/before.png':null;
  image('before',active.diagnosis?active.assets.before:fallback);image('after',active.report?active.assets.after:null);
  $('downloads').replaceChildren();
  if(active.report){const r=active.report;$('metrics').replaceChildren(...[['裸边',r.before.nakedEdges+' → '+r.after.nakedEdges],['封闭状态',r.before.closed?'已封闭':r.after.closed?'开口 → 封闭':'仍有开口'],['采样最大偏差',r.after.maxSampledDeviation.toFixed(4)+' mm']].map(([label,value])=>{const item=document.createElement('div');item.append(text('b',value),text('span',label));return item}));
    $('checks').replaceChildren(text('div',r.accepted?'本次独立验收通过':'未满足全部验收条件',r.accepted?'badge-ok':'fail'),...r.checks.map(c=>{const row=text('div',undefined,'check'),title=text('b',c.title);title.append(text('span',c.pass?'通过':'未通过',c.pass?'pass':'fail'));row.append(title);if(c.detail)row.append(text('p',c.detail,'small'));return row}));
    for(const [label,file]of [['下载修复模型','result.3dm'],['查看验收报告','report.json'],['查看循环记录','workflow-trace.json']]){const a=text('a',label);a.href=`/api/repair/tasks/${active.id}/${file}`;a.target='_blank';$('downloads').append(a)}
  }else{$('metrics').textContent=active.diagnosis?`检测到 ${active.diagnosis.nakedEdges} 条裸边 / ${active.diagnosis.boundaryLoops} 个开口边界`:'等待实际几何诊断';$('checks').textContent='等待修复与独立验收。'}
  $('reuseEvidence').replaceChildren();
  if(active.reuseEvidence?.verified){const e=active.reuseEvidence;
    $('reuseEvidence').append(text('div','已核实：复用上次保存的能力','badge-ok'),text('p',`新模型：${active.diagnosis.objects} 个有效 Brep，${active.diagnosis.planarClosedLoops} 个闭合平面开口；匹配已有能力的适用条件。`),text('div',e.id+' / '+e.version+'\n包指纹 '+e.packageHash.slice(0,16)+'…\n程序指纹 '+e.repairHash.slice(0,16)+'…','hash'),text('p','✓ 独立 AI 会话\n✓ 调用库内已有入口\n✓ 能力代码保持不变','proof-lines'));
    const details=document.createElement('details');details.append(text('summary','展开匹配理由与完整复用证据'),text('p',e.selection.reason),text('div','包 SHA256: '+e.packageHash+'\n修改程序 SHA256: '+e.repairHash+'\n来源会话: '+e.sourceSessionId+'\n本次会话: '+e.newSessionId+'\n调用入口: '+e.actualEntrypoint,'hash'));$('reuseEvidence').append(details);
  }
  else if(active.mode==='reuse')$('reuseEvidence').append(text('p','正在基于新模型诊断匹配能力；只有实际执行和哈希核对完成后才显示已复用。'));
  else if(active.published)$('reuseEvidence').append(text('p','能力已由这次验收结果注册。点击第二次任务，查看 AI 是否选择它。'));
  else $('reuseEvidence').append(text('p','第一次任务将形成候选能力。修复通过后，请验收并保存，再换模型验证复用。'));
}
$('setup').onclick=()=>action(async()=>selectTask(await api('/api/repair/setup',{model:model()})));
$('learn').onclick=()=>action(async()=>selectTask(await api('/api/repair/tasks',{sample:'mouse',mode:'learn',model:model()})));
$('reuse').onclick=()=>action(async()=>selectTask(await api('/api/repair/tasks',{sample:'device',mode:'reuse',model:model()})));
$('publish').onclick=()=>action(async()=>{active=await api(`/api/repair/tasks/${active.id}/publish`,{});toast('已验收并保存自定义能力。现在可以换模型验证复用。')});
$('showFirst').onclick=()=>selectTask(state.tasks.find(t=>t.kind==='repair'&&t.mode==='learn'));
$('showSecond').onclick=()=>selectTask(state.tasks.find(t=>t.kind==='repair'&&t.mode==='reuse'));
async function upload(mode){const file=$('upload').files[0];if(!file)throw Error('先选择一个 .3dm 文件');const r=await fetch('/api/repair/upload',{method:'POST',headers:{'content-type':'application/octet-stream'},body:file});const data=await r.json();if(!r.ok)throw Error(data.error);selectTask(await api('/api/repair/tasks',{uploadId:data.id,mode,model:model()}))}
$('uploadLearn').onclick=()=>action(()=>upload('learn'));$('uploadReuse').onclick=()=>action(()=>upload('reuse'));
async function health(){try{const h=await api('/api/health');online=h.ready&&Object.entries(h.mcp||{}).some(([name,m])=>/rhino/i.test(name)&&m.status==='connected');$('connection').textContent=online?'OpenCode / Rhino 已连接':'执行引擎连接中';if($('model').options.length===1){for(const m of h.models||[])if(/gpt-6.1-sol$|deepseek-v4-pro$/.test(m.modelID)){const option=text('option',m.name);option.value=JSON.stringify({providerID:m.providerID,modelID:m.modelID});$('model').append(option)}const preferred=[...$('model').options].find(o=>o.value.includes('gpt-6.1-sol'));if(preferred)$('model').value=preferred.value}}catch{$('connection').textContent='本地服务未连接';online=false}render()}
await health();state=await api('/api/repair/state');const id=new URLSearchParams(location.search).get('task')||localStorage.getItem('repair-task');active=state.tasks.find(t=>t.id===id)||state.tasks.find(t=>t.kind==='repair')||state.tasks[0]||null;render();
let polling=false;setInterval(async()=>{if(polling||working)return;polling=true;try{await refresh()}catch(e){$('current').textContent=e.message}finally{polling=false}},1800);setInterval(health,15000);

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import {checkSpec, extractJSON, checkParameterSchema, explicitParameters, EXECUTION_DEFAULTS, scopeReport} from './domain.mjs';
import {createRepairController} from './repair-controller.mjs';
import {createPortableController} from './portable-controller.mjs';
import {createDirectoryController} from './directory-controller.mjs';
import {createImageBriefController} from './image-brief-controller.mjs';
import {createImageModelController} from './image-model-controller.mjs';
import {loadConfig,APP_ID} from './runtime-config.mjs';
import {createEngine} from './engine-client.mjs';
const ROOT = path.dirname(fileURLToPath(import.meta.url));
const config=loadConfig(ROOT);
const PROJECT = ROOT;
const RUNS = path.join(ROOT, 'runs');
fs.mkdirSync(RUNS, { recursive: true });
const PORT = config.uiPort;
const tasks = new Map();
for (const directory of fs.readdirSync(RUNS)) {
  try {
    const filename=path.join(RUNS,directory,'task.json');
    if(!fs.existsSync(filename))continue;
    const task=JSON.parse(fs.readFileSync(filename,'utf8'));
    const existing=tasks.get(task.id);
    if(!existing||fs.statSync(filename).mtimeMs>existing.recoveredMtime){
      task.recoveredMtime=fs.statSync(filename).mtimeMs;
      if(['queued','interpreting','building'].includes(task.status)){task.status='error';task.events.push({at:new Date().toISOString(),kind:'error',title:'本地服务曾中断',detail:'已恢复任务记录；可重新确认规格执行。'});}
      task.permissions=[];tasks.set(task.id,task);
    }
  }catch{/* Ignore incomplete files from an interrupted write. */}
}
const engine=createEngine(config);
const oc=(route,body,method)=>engine.request(route,body,method);
function record(task, kind, title, detail = '') {
  task.events.push({ at: new Date().toISOString(), kind, title, detail });
  fs.writeFileSync(path.join(task.dir, 'task.json'), JSON.stringify(task, null, 2));
}
function visible(task) {
  const { dir, seen, ...result } = task;
  return {...result,report:scopeReport(result.report,task.parameters),specOutdated:!!task.spec&&task.specVersion!==5};
}
async function callAgent(task, prompt, phase, attachments=[]) {
  let polling = false;
  const poll = async () => {
    if (polling) return; polling = true;
    try {
      const messages = await oc(`/session/${task.sessionID}/message?limit=20`);
      for (const msg of messages) for (const p of msg.parts || []) {
        if (p.type !== 'tool') continue;
        const key = (p.callID || p.id) + ':' + p.state?.status;
        if (task.seen.includes(key)) continue;
        task.seen.push(key);
        const state = p.state?.status;
        if (state === 'running' || state === 'completed' || state === 'error') {
          record(task, state === 'error' ? 'error' : 'tool', `${p.tool} · ${state}`, p.state?.error || p.state?.title || '实际工具调用');
        }
      }
      if(phase==='interpret'){
        const texts=messages.filter(msg=>msg.info?.role==='assistant').flatMap(msg=>(msg.parts||[]).filter(p=>p.type==='text').map(p=>p.text));
        task.parsingOutput=texts.join('\n');
      }
      const permissions = await oc('/permission');
      task.permissions = (Array.isArray(permissions) ? permissions : []).filter(p => p.sessionID === task.sessionID);
    } catch { /* request itself reports connection failures; a missed polling cycle is retried */ }
    finally { polling = false; }
  };
  const timer = setInterval(poll, 1500);
  try {
    const payload = { parts: [{ type: 'text', text: prompt },...attachments] };
    if (task.model||config.defaultModel) payload.model = task.model||config.defaultModel;
    const answer = await oc(`/session/${task.sessionID}/message`, payload);
    await poll();
    if (answer.info?.error) throw Error(JSON.stringify(answer.info.error));
    const text = (answer.parts || []).filter(p => p.type === 'text').map(p => p.text).join('\n');
    fs.writeFileSync(path.join(task.dir, phase + '-response.json'), JSON.stringify(answer, null, 2));
    task.lastAnswer = text;
    return text;
  } finally { clearInterval(timer); }
}
async function interpret(task) {
  try {
    task.status = 'interpreting'; record(task, 'stage', '理解需求', 'OpenCode 正在提取尺寸、储物层数和项目限高');
    const session = await oc('/session', { title: '构序 / ' + task.id }); task.sessionID = session.id;
    const dynamicPrompt=`你是设计工作台的结构化需求解析器。本轮不要调用工具，不建模。只输出一个JSON对象，格式必须为：\n{"parameters":{...实际参数值...},"parameterSchema":{"type":"object","title":"设计参数","properties":{...每个参数的JSON Schema...}},"assumptions":[],"unresolvedRequirements":[],"constraintWarnings":[]}\n用户需求：${task.brief}\n核心规则：前端没有固定字段表。用户提出的任何要求都必须进入parameters，并在parameterSchema.properties给出同名字段定义。参数名、中文title、type、description、单位unit、枚举enum、minimum/maximum由你根据需求输出。可用type: number,integer,string,boolean,object,array。object必须有properties，array必须有items，每个层级均须中文title。不使用$ref或脚本。数组可包含对象。没有值的字段不要放入schema；每个实际值都必须有对应schema。不要只提取尺寸，遗漏布局、材质、颜色、背板、抽屉等要求。\n当前几何执行器是书架模板，parameters必须包含厘米单位的width,depth,levels,thickness,clearance,heightLimit,dividers。未指定则默认120,32,4,2,35,180,[]。levels为储物净空间层数，总高=levels*clearance+(levels+1)*thickness。不要自动修复数值冲突。dividers为[{"level":1,"segments":2}]这种数组；层号自下而上从1开始，segments是左右等分格数。底部两层分隔开可理解为第1、2层各2格，并在assumptions明确这只是居中等分的待确认解释。dividers.items为含level与segments的object schema。\n额外参数必须如实保留并动态定义，例如用户要求材质、背板、颜色、圆角、抽屉，则各自提供相应参数及schema，不允许仅写到assumptions中，也不允许只返回已有字段。\n当前执行器只实现基本尺寸和等分竖隔板。对于额外构造功能，仍须在UI参数中表达，并在unresolvedRequirements说明执行器尚未实现，等待设计师处理；数值矛盾属于constraintWarnings，不属于未支持功能。assumptions说明默认值和歧义解释。\n除上述JSON对象外不要输出别的内容。`;
    const concisePrompt=`你是需求摘录器，不是方案发散器。本轮不要调用工具，只返回JSON：{"parameters":{},"parameterSchema":{"type":"object","title":"你的要求","properties":{}},"assumptions":[],"unresolvedRequirements":[],"constraintWarnings":[]}。\n用户原文：${task.brief}\n只把用户明确说出的设计要求提取为可编辑参数，不主动补充用户没说的尺寸、材质、颜色、背板、用途、场景、风格、预算等。“阅读角”等用途背景保留在原文即可，不要参数化。不要输出推导值、计数解释等额外参数。\nparameters只包含明确要求；parameterSchema.properties仅定义这些字段。每个根字段必须有sourceText，逐字引用对应用户原文片段，不能虚构。定义需包含type和简短中文title（尽量2–6字），可含unit、简短description、minimum/maximum、enum。可用number,integer,string,boolean,object,array，object需properties，array需items，各层需title。不使用$ref或代码。\n明确提到的书架尺寸使用width,depth,levels,thickness,clearance,heightLimit，均按厘米；没提到就不输出该字段，不要填默认值。明确分隔要求用dividers数组，每项含level（自下而上1起）及segments（左右等分格数）。例如“最下面两层分隔开”可摘录第1、2层各2格，在assumptions仅注明“分隔方式暂理解为居中等分，待确认”。没有分隔要求时，连dividers字段也不要输出。材质颜色等只在用户明确提出时提取。\n未指定的必需值由执行器管理，不是用户要求，不要放进parameters或schema。assumptions只保留必要的歧义说明，不能主动发散。当前执行器支持基础尺寸及等分竖隔板；额外明确构造需求仍须摘录为参数并在unresolvedRequirements注明尚未接入。尺寸矛盾放constraintWarnings，不自动修复。`;
    const parsed = extractJSON(await callAgent(task, concisePrompt+'\n执行方式更新（优先于上文的模板限制）：当前执行器已改为OpenCode按项目编写RhinoCommon脚本，不存在固定字段或构造功能白名单。顶部开放、两侧加固、背板、圆角等通常可通过脚本实现，不要写“尚未接入模板/执行器”。unresolvedRequirements只记录确实无法确定或需要额外资料的关键事项，不能把新构造当成不支持。可用合理且最小的构造解释时，在assumptions简短说明并交设计师确认，例如“两侧加固”可暂理解为两侧面各布置对角撑；不要声称已验证结构安全。parameters仍然仅摘录原文明确要求，不新增加固尺寸等参数。', 'interpret'));
    if(task.cancelled)return;
    if(!parsed.parameters||!Array.isArray(parsed.assumptions)||!Array.isArray(parsed.unresolvedRequirements))throw Error('模型未完整返回参数、解释假设和未解决需求，请重新解析。');
    const explicit=explicitParameters(parsed.parameterSchema,parsed.parameters,task.brief);
    task.parameterSchema=explicit.schema;task.parameters=explicit.parameters;
    task.executionDefaults=Object.fromEntries(Object.entries(EXECUTION_DEFAULTS).filter(([key])=>!Object.hasOwn(task.parameters,key)));
    task.spec = checkSpec({...task.executionDefaults,...task.parameters}); task.assumptions = parsed.assumptions;
    task.specVersion=5;
    task.parsingOutput=JSON.stringify(parsed,null,2);
    task.unresolvedRequirements=Array.isArray(parsed.unresolvedRequirements)?parsed.unresolvedRequirements:[];
    task.constraintWarnings=Array.isArray(parsed.constraintWarnings)?parsed.constraintWarnings:[];
    task.status = 'awaiting_confirmation'; record(task, 'stage', '规格已提取，等待确认', '参数可修改；确认后才提交 Rhino 执行');
  } catch(e) { task.status = 'error'; record(task, 'error', '需求解析未完成', e.message); }
}
async function generate(task) {
  try {
    task.status = 'building'; task.permissions = [];
    fs.writeFileSync(path.join(task.dir, 'spec.json'), JSON.stringify(task.spec, null, 2));
    fs.writeFileSync(path.join(task.dir,'requirements.json'),JSON.stringify({brief:task.brief,parameters:task.parameters,parameterSchema:task.parameterSchema,assumptions:task.assumptions},null,2));
    const template = fs.readFileSync(path.join(ROOT, 'rhino_runtime.py'), 'utf8');
    const code = 'JOB_DIR = ' + JSON.stringify(task.dir.replaceAll('\\','/')) + '\n' + template;
    fs.writeFileSync(path.join(task.dir, 'rhino_job.py'), code);
    record(task, 'stage', '编写项目构造程序', 'OpenCode 根据已确认要求编写 RhinoCommon 脚本，再执行独立检查与截图');
    const scriptPath = path.join(task.dir, 'rhino_job.py').replaceAll('\\','/');
    const prompt = `你是Rhino程序化建模工程师。用户授权你为当前任务编写并执行项目专用程序，不是给旧模板填参数。不要启动子代理，不要询问是否继续。\n先读取任务目录中的requirements.json和spec.json，以及接口约定 ${JSON.stringify(path.join(ROOT,'construction-contract.md'))}。完整实现已确认的每项要求；不要因为没有预置节点就跳过。语义有歧义时沿用requirements.json中的assumptions，具体构造解释写入inspection-plan.json的interpretations，不增加新的用户参数。\n在任务目录 ${task.dir} 创建：\n1. construction.py：用RhinoCommon定义build(doc,spec)，生成可编辑独立Brep构件并返回组件列表，具体结构按本项目需求编写。\n2. inspection-plan.json：按约定为用户要求给出可以从实际几何检查的计划；确实无法自动验证的事项标manual，不编造pass。\n然后通过Rhino MCP list_slots及spawn_slot创建独立Rhino实例，绝不清除用户原文档。在该slot用run_python执行：exec(compile(open(${JSON.stringify(scriptPath)}, encoding='utf-8').read(), ${JSON.stringify(scriptPath)}, 'exec'))\n这是已提供的独立执行/检查/截图包装器，不要修改rhino_job.py或运行时文件。若报错，修正你写的construction.py或inspection-plan.json并在新的空白Rhino文档重试。\n成功后读取report.json确认真实结果，简短报告slot ID及哪些待人工确认。文件只写到该任务目录。\n结果必须是Rhino真实视口截图preview.png、可编辑model.3dm和检查report.json，不是示意图。`;
    await callAgent(task, prompt, 'build');
    if(task.cancelled)return;
    const reportPath = path.join(task.dir, 'report.json');
    if (!fs.existsSync(reportPath)) throw Error('执行结束，但未找到 Rhino 检查报告；查看执行记录。');
    const report = JSON.parse(fs.readFileSync(reportPath,'utf8'));
    if (!Array.isArray(report.checks) || !report.checks.length || !report.measured) throw Error('Rhino 报告结构不完整');
    const png = path.join(task.dir, 'preview.png');
    if (!fs.existsSync(png) || fs.statSync(png).size < 1000) throw Error('没有有效的 Rhino 视口截图');
    if (!fs.existsSync(path.join(task.dir,'model.3dm'))) throw Error('未找到可编辑 Rhino 文件');
    task.report = report; task.image = `/api/tasks/${task.id}/preview.png`; task.status = 'review';
    record(task, 'stage', 'Rhino 结果已返回', `${report.objectCount} 个板件；截图、几何文件及实测报告已落盘`);
  } catch(e) { task.status = 'error'; record(task, 'error', '建模任务未完成', e.message); }
}
async function body(req) {
  let data = ''; for await (const chunk of req) { data += chunk; if (data.length > 30000) throw Error('请求过大'); }
  return data ? JSON.parse(data) : {};
}
function json(res, data, status=200) { res.writeHead(status, {'content-type':'application/json; charset=utf-8','cache-control':'no-store'});res.end(JSON.stringify(data)); }
function sameOrigin(req) { return !req.headers.origin || req.headers.origin === `http://127.0.0.1:${PORT}` || req.headers.origin === `http://localhost:${PORT}`; }
const repairController=createRepairController({root:ROOT,oc,callAgent,record,isReady:()=>engine.ready});
const portableController=createPortableController({root:ROOT,oc,callAgent,record,isReady:()=>engine.ready});
const imageBriefController=createImageBriefController({root:ROOT,oc,callAgent,record,isReady:()=>engine.ready,supportsImages:()=>engine.kind==='codex'});
let imageModelController;
const directoryController=createDirectoryController({root:ROOT,oc,callAgent,record,isReady:()=>engine.ready,defaultFolder:config.flowDirectory,resolveImageBrief:imageBriefController.confirmed,isOtherBusy:()=>imageModelController?.busy()||false});
imageModelController=createImageModelController({root:ROOT,oc,callAgent,record,isReady:()=>engine.ready,imageBriefs:imageBriefController,directory:directoryController.directory,isOtherBusy:directoryController.busy});
const server = http.createServer(async(req,res)=>{
  try {
    if (!['127.0.0.1',`127.0.0.1:${PORT}`,`localhost:${PORT}`].includes(req.headers.host)) return json(res,{error:'仅限本机访问'},403);
    if (!sameOrigin(req)) return json(res,{error:'来源不匹配'},403);
    const url = new URL(req.url,'http://127.0.0.1');
    if(req.method==='GET'&&url.pathname==='/api/app-info'){json(res,{appId:APP_ID,root:ROOT,port:PORT,engineMode:config.engineMode,rhinoVersion:config.rhinoVersion});return;}
    if(req.method==='POST'&&url.pathname==='/api/shutdown'){json(res,{ok:true});setTimeout(stop,100);return;}
    if(await imageModelController.handle(req,res,url))return;
    if(await imageBriefController.handle(req,res,url))return;
    if(await directoryController.handle(req,res,url))return;
    if(await portableController.handle(req,res,url))return;
    if(await repairController.handle(req,res,url))return;
    if (req.method==='GET' && url.pathname==='/api/health') {
      const health=await engine.health();let mcp=null,models=[];
      if(health){try{mcp=await oc('/mcp');const providers=await oc('/config/providers');for(const p of providers.providers||[])for(const [id,m] of Object.entries(p.models||{})){if(m.capabilities?.output?.text===false)continue;models.push({providerID:p.id,modelID:id,name:m.name||id})}}catch(e){engine.error=e.message}}
      return json(res,{ready:!!health,engineError:engine.error,mcp,models,enginePID:engine.pid,uiPID:process.pid,engineMode:config.engineMode,rhinoVersion:config.rhinoVersion});
    }
    if(req.method==='POST' && url.pathname==='/api/tasks'){
      if(!engine.ready)return json(res,{error:engine.error||'OpenCode 后台尚未就绪'},503);
      if([...tasks.values()].some(t=>['interpreting','building'].includes(t.status)))return json(res,{error:'已有任务正在执行，请等待或停止后再试'},409);
      const input=await body(req);if(typeof input.brief!=='string'||!input.brief.trim())throw Error('请填写设计需求');
      const id=crypto.randomUUID();const dir=path.join(RUNS,id);fs.mkdirSync(dir);
      const task={id,dir,brief:input.brief,status:'queued',events:[],seen:[],model:input.model||null,permissions:[]};tasks.set(id,task);void interpret(task);return json(res,visible(task),202);
    }
    const match=url.pathname.match(/^\/api\/tasks\/([a-f0-9-]+)(?:\/(.*))?$/);
    if(match){
      const task=tasks.get(match[1]);if(!task)return json(res,{error:'任务不存在'},404);
      const action=match[2];
      if(req.method==='GET'&&!action){
        if(task.status==='building'){
          try{const p=JSON.parse(fs.readFileSync(path.join(task.dir,'progress.json'),'utf8'));if(p.stage!==task.progress?.stage){task.progress=p;record(task,'stage',({building:'Rhino 正在构造板件',validating:'Rhino 几何实测检查',capturing:'Rhino 视口截图',complete:'Rhino 产物已保存'})[p.stage]||p.stage,p.detail);}}catch{}
        }
        return json(res,visible(task));
      }
      if(req.method==='POST'&&action==='confirm'){
        if(!['awaiting_confirmation','review','accepted','error'].includes(task.status))return json(res,{error:'当前任务无法提交建模'},409);
        if([...tasks.values()].some(t=>t.id!==task.id&&['interpreting','building'].includes(t.status)))return json(res,{error:'其他任务正在运行'},409);
        if(task.specVersion!==5)return json(res,{error:'请重新解析需求，以使用按项目生成程序的新执行方式。'},409);
        if(task.unresolvedRequirements?.length)return json(res,{error:'需求中仍有待澄清事项：'+task.unresolvedRequirements.join('；')},409);
        const input=await body(req);checkParameterSchema(task.parameterSchema,input.spec);task.parameters=input.spec;task.spec=checkSpec({...task.executionDefaults,...task.parameters});
        // New revision gets a new directory, so old screenshots and evidence remain intact.
        const revision=crypto.randomUUID();task.dir=path.join(RUNS,revision);fs.mkdirSync(task.dir);
        task.report=null;task.image=null;task.progress=null;task.cancelled=false;record(task,'human','设计师确认规格','提交 Rhino 执行');void generate(task);return json(res,visible(task),202);
      }
      if(req.method==='POST'&&action==='accept'){
        if(task.status!=='review')return json(res,{error:'当前没有可确认的结果'},409);
        task.status='accepted';record(task,'human','设计师确认当前结果','确认设计方向；承重与连接构造仍需专业复核');return json(res,visible(task));
      }
      if(req.method==='POST'&&action==='permission'){
        const input=await body(req);if(!(task.permissions||[]).some(p=>p.id===input.id))throw Error('授权请求不存在');
        if(!['once','reject'].includes(input.reply))throw Error('授权回复无效');
        await oc('/permission/'+encodeURIComponent(input.id)+'/reply',{reply:input.reply});record(task,'human','设计师响应执行授权',input.reply);return json(res,{ok:true});
      }
      if(req.method==='POST'&&action==='abort'){
        task.cancelled=true;if(task.sessionID)await oc(`/session/${task.sessionID}/abort`,{});task.status='error';record(task,'human','设计师停止任务','可查看记录及已生成文件；已提交到 Rhino 的脚本可能仍在完成');return json(res,visible(task));
      }
      const allowed={'preview.png':'image/png','model.3dm':'application/octet-stream','report.json':'application/json','construction.py':'text/plain; charset=utf-8','inspection-plan.json':'application/json'};
      if(req.method==='GET'&&allowed[action]){
        const filename=path.join(task.dir,action);if(!fs.existsSync(filename))return json(res,{error:'产物尚未生成'},404);
        if(action==='report.json')return json(res,scopeReport(JSON.parse(fs.readFileSync(filename,'utf8')),task.parameters));
        res.writeHead(200,{'content-type':allowed[action],'cache-control':'no-store'});fs.createReadStream(filename).pipe(res);return;
      }
    }
    if(req.method==='GET'&&['/glossary.js','/learning-view.js','/image-brief-view.js','/command-dictionary.js','/step-commands.js','/learning-paths-view.js'].includes(url.pathname)){res.writeHead(200,{'content-type':'text/javascript; charset=utf-8','cache-control':'no-store'});fs.createReadStream(path.join(ROOT,'public',url.pathname.slice(1))).pipe(res);return}
    if(req.method==='GET'&&['/','/repair','/repair-history','/flow-details.js','/flow-graph.js','/repair-live-app.js','/repair-live.css','/repair-app.js','/repair.css','/app.js','/parameter-form.js','/style.css'].includes(url.pathname)){
      const file=url.pathname==='/'?'repair-live.html':url.pathname==='/repair'?'repair-live.html':url.pathname==='/repair-history'?'repair.html':url.pathname.slice(1);const types={'index.html':'text/html; charset=utf-8','repair-live.html':'text/html; charset=utf-8','flow-details.js':'text/javascript; charset=utf-8','flow-graph.js':'text/javascript; charset=utf-8','repair-live-app.js':'text/javascript; charset=utf-8','repair-live.css':'text/css; charset=utf-8','repair.html':'text/html; charset=utf-8','repair-app.js':'text/javascript; charset=utf-8','repair.css':'text/css; charset=utf-8','app.js':'text/javascript; charset=utf-8','parameter-form.js':'text/javascript; charset=utf-8','style.css':'text/css; charset=utf-8'};
      res.writeHead(200,{'content-type':types[file],'cache-control':'no-store'});fs.createReadStream(path.join(ROOT,'public',file)).pipe(res);return;
    }
    return json(res,{error:'未找到接口'},404);
  }catch(e){json(res,{error:e.message},400)}
});
server.listen(PORT,'127.0.0.1',()=>console.log(`工作台 http://127.0.0.1:${PORT} / UI PID ${process.pid} / ${config.engineMode==='codex'?'Codex':'Engine'} PID ${engine.pid}`));
server.on('error',e=>{console.error(e.message);void engine.stop();process.exitCode=1});
let stopping=false;
async function stop(){
  if(stopping)return;stopping=true;
  await engine.stop();server.close(()=>process.exit(0));setTimeout(()=>process.exit(0),3000).unref();
}
process.on('SIGINT',stop);process.on('SIGTERM',stop);

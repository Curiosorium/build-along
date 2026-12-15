import fs from 'node:fs';
import path from 'node:path';
import {runtimeLayout,findMacRhino} from './platform-runtime.mjs';
export const APP_ID='rhino-repair-workbench';
export const CONFIG_DEFAULTS={uiPort:8787,engineMode:'codex',enginePort:4098,codexPath:'',codexModel:'',codexBaseUrl:'',codexApiKeyEnv:'STUDIO_CODEX_API_KEY',codexApprovalPolicy:'on-request',codexSandbox:'workspace-write',codexEffort:null,openCodeHome:'',externalEngineUrl:'http://127.0.0.1:4096',externalEngineUsername:'opencode',rhinoVersion:9,rhinoRouterPath:'',autoConnectRhino:true,defaultModel:null,flowDirectory:'./本地流程'};
export function loadConfig(root,env=process.env){
  const filename=path.join(root,'app.config.json');let raw={};
  if(fs.existsSync(filename)){try{raw=JSON.parse(fs.readFileSync(filename,'utf8').replace(/^\uFEFF/,''))}catch(e){throw Error('app.config.json 不是有效JSON：'+e.message)}}
  const config={codexHome:'',codexAutoApproveTools:false,...CONFIG_DEFAULTS,...raw};
  if(env.STUDIO_PORT)config.uiPort=Number(env.STUDIO_PORT);
  if(env.STUDIO_ENGINE_PORT)config.enginePort=Number(env.STUDIO_ENGINE_PORT);
  if(env.STUDIO_OPENCODE_HOME)config.openCodeHome=env.STUDIO_OPENCODE_HOME;
  if(env.STUDIO_RHINO_VERSION)config.rhinoVersion=Number(env.STUDIO_RHINO_VERSION);
  if(env.RHINO_MCP_ROUTER)config.rhinoRouterPath=env.RHINO_MCP_ROUTER;
  for(const key of ['uiPort','enginePort'])if(!Number.isInteger(config[key])||config[key]<1024||config[key]>65535)throw Error(key+' 必须是1024–65535的整数');
  if(config.uiPort===config.enginePort&&config.engineMode==='desktop')throw Error('界面端口与引擎端口不能相同');
  if(!['codex','desktop','external'].includes(config.engineMode))throw Error('engineMode 请选择codex、desktop或external');
  if(typeof config.codexPath!=='string'||typeof config.codexModel!=='string'||typeof config.codexHome!=='string')throw Error('codexPath/codexModel/codexHome 应为字符串');
  if(typeof config.codexBaseUrl!=='string'||!/^[A-Za-z_][A-Za-z0-9_]*$/.test(config.codexApiKeyEnv))throw Error('Codex中转地址或密钥环境变量名称无效');
  if(config.codexBaseUrl){const u=new URL(config.codexBaseUrl);if(!['http:','https:'].includes(u.protocol)||u.username||u.password||u.search||u.hash)throw Error('codexBaseUrl只填写不含凭据的API地址');config.codexBaseUrl=u.href.replace(/\/$/,'')}
  if(!['on-request','untrusted','never'].includes(config.codexApprovalPolicy))throw Error('Codex授权策略无效');
  if(typeof config.codexAutoApproveTools!=='boolean')throw Error('codexAutoApproveTools 应为true或false');
  if(!['workspace-write','read-only','danger-full-access'].includes(config.codexSandbox))throw Error('Codex沙箱模式无效');
  if(![8,9].includes(config.rhinoVersion))throw Error('rhinoVersion 请选择8或9');
  if(typeof config.autoConnectRhino!=='boolean')throw Error('autoConnectRhino 应为true或false');
  for(const key of ['flowDirectory','openCodeHome','rhinoRouterPath'])if(typeof config[key]!=='string')throw Error(key+' 应为路径字符串');
  if(!config.flowDirectory.trim())throw Error('flowDirectory 不能为空');
  if(config.defaultModel!==null&&(!config.defaultModel||typeof config.defaultModel.providerID!=='string'||typeof config.defaultModel.modelID!=='string'))throw Error('defaultModel 应为null或包含providerID/modelID的对象');
  if(config.engineMode==='external'){
    const url=new URL(config.externalEngineUrl);
    if(!['http:','https:'].includes(url.protocol)||!['127.0.0.1','localhost','[::1]'].includes(url.hostname)||url.username||url.password)throw Error('externalEngineUrl 必须是本机HTTP服务，凭据请放环境变量');
    config.externalEngineUrl=url.href.replace(/\/$/,'');
  }
  for(const key of ['flowDirectory','openCodeHome','rhinoRouterPath','codexPath','codexHome'])if(config[key])config[key]=path.resolve(root,config[key]);
  config.root=path.resolve(root);return config;
}
export function findCodex(config,env=process.env){
  if(config.codexPath){if(!fs.existsSync(config.codexPath))return null;return config.codexPath.endsWith('.js')?{command:process.execPath,args:[config.codexPath]}:{command:config.codexPath,args:[]}}
  const {triple,packageName:platformPackage,executable}=runtimeLayout();
  const bases=[env.APPDATA&&path.join(env.APPDATA,'npm'),...String(env.PATH||env.Path||'').split(path.delimiter)].filter(Boolean);
  for(const base of bases){
    const direct=path.join(base,executable);if(fs.existsSync(direct))return {command:direct,args:[]};
    const pkg=path.join(base,'node_modules','@openai','codex');
    for(const vendor of [path.join(pkg,'node_modules','@openai',platformPackage,'vendor'),path.join(base,'node_modules','@openai',platformPackage,'vendor'),path.join(pkg,'vendor')]){
      for(const native of [path.join(vendor,triple,'bin',executable),path.join(vendor,triple,'codex',executable)])if(fs.existsSync(native))return {command:native,args:[]};
    }
    const js=path.join(pkg,'bin','codex.js');if(fs.existsSync(js))return {command:process.execPath,args:[js]};
  }
  return null;
}
export function findDesktop(config,env=process.env){
  const candidates=config.openCodeHome?[config.openCodeHome]:[
    env.LOCALAPPDATA&&path.join(env.LOCALAPPDATA,'Programs','@opencode-aidesktop'),
    env.LOCALAPPDATA&&path.join(env.LOCALAPPDATA,'Programs','OpenCode'),
    env.ProgramFiles&&path.join(env.ProgramFiles,'OpenCode')
  ].filter(Boolean);
  for(const folder of candidates)if(fs.existsSync(path.join(folder,'OpenCode.exe'))&&fs.existsSync(path.join(folder,'resources','app.asar')))return folder;
  return null;
}
export function findRhino(config,env=process.env){
  if(process.platform==='darwin')return findMacRhino(config,env);
  const programFiles=env.ProgramW6432||env.ProgramFiles||'C:\\Program Files';
  const folder=path.join(programFiles,'Rhino '+config.rhinoVersion);
  const router=config.rhinoRouterPath||path.join(folder,'Plug-ins','RhinoAI','router','win-x64','rhino-mcp-router.exe');
  const exe=path.join(folder,'System','Rhino.exe');
  return {version:config.rhinoVersion,folder,exe,installed:fs.existsSync(exe),router,routerFound:fs.existsSync(router)};
}
export function engineEnvironment(config,password,env=process.env){
  const result={...env,ELECTRON_RUN_AS_NODE:'1',OPENCODE_SERVER_USERNAME:'opencode',OPENCODE_SERVER_PASSWORD:password,STUDIO_ENGINE_PORT:String(config.enginePort),OPENCODE_CLIENT:'studio'};
  const desktop=findDesktop(config,env);if(desktop)result.STUDIO_OPENCODE_HOME=desktop;
  const rhino=findRhino(config,env);
  if(config.autoConnectRhino&&rhino.routerFound){
    let existing={};if(env.OPENCODE_CONFIG_CONTENT){try{existing=JSON.parse(env.OPENCODE_CONFIG_CONTENT)}catch{throw Error('已有OPENCODE_CONFIG_CONTENT不是有效JSON，未覆盖它')}}
    result.OPENCODE_CONFIG_CONTENT=JSON.stringify({...existing,$schema:'https://opencode.ai/config.json',mcp:{...existing.mcp,rhino:{type:'local',command:[rhino.router,'--default-version',String(config.rhinoVersion)],enabled:true}}});
  }
  return result;
}

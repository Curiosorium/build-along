import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {spawn} from 'node:child_process';
import {findDesktop,engineEnvironment} from './runtime-config.mjs';
import {createCodexEngine} from './codex-engine.mjs';

export function createEngine(config){
  if(config.engineMode==='codex')return createCodexEngine(config);
  const owned=config.engineMode==='desktop',password=owned?crypto.randomBytes(32).toString('hex'):(process.env.STUDIO_ENGINE_PASSWORD||''),username=owned?'opencode':config.externalEngineUsername;
  const url=owned?`http://127.0.0.1:${config.enginePort}`:config.externalEngineUrl;
  const auth=password?'Basic '+Buffer.from(username+':'+password).toString('base64'):null;
  const state={owned,url,ready:false,error:'',child:null,get pid(){return this.child?.pid||null}};
  if(owned){
    try{
      const desktop=findDesktop(config);if(!desktop)throw Error('未找到兼容的OpenCode桌面版，请运行检查环境，或配置openCodeHome/external模式');
      const log=fs.openSync(path.join(config.root,'engine.log'),'a');
      const child=spawn(path.join(desktop,'OpenCode.exe'),[path.join(config.root,'engine.mjs')],{cwd:config.root,windowsHide:true,env:engineEnvironment(config,password),stdio:['ignore','pipe','pipe']});
      state.child=child;let tail='';
      child.stdout.on('data',b=>{fs.writeSync(log,b);tail=(tail+b.toString()).slice(-512);if(tail.includes('STUDIO_ENGINE_READY')){state.ready=true;state.error=''}});
      child.stderr.on('data',b=>fs.writeSync(log,b));
      child.on('error',e=>{state.ready=false;state.error=e.message});
      child.on('exit',code=>{state.ready=false;state.error='OpenCode后台退出 ('+code+')，请检查engine.log及端口配置'});
    }catch(e){state.error=e.message}
  }
  state.request=async(route,body,method=body===undefined?'GET':'POST',timeout=900000)=>{
    const response=await fetch(url+route+(route.includes('?')?'&':'?')+'directory='+encodeURIComponent(config.root),{
      method,headers:{...(auth?{authorization:auth}:{}),'content-type':'application/json'},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(timeout)});
    if(!response.ok)throw Error('OpenCode '+response.status+': '+(await response.text()).slice(0,500));
    return response.status===204?null:response.json();
  };
  state.health=async()=>{
    if(owned&&!state.ready)return null;
    try{const health=await state.request('/global/health',undefined,'GET',5000);state.ready=health?.healthy!==false;state.error='';return health}catch(e){if(!owned)state.ready=false;state.error=e.message;return null}
  };
  state.stop=async()=>{
    if(!owned)return; // An attached server belongs to the user, not this UI.
    try{await state.request('/instance/dispose',{},'POST',5000)}catch{}
    state.child?.kill();
  };
  return state;
}

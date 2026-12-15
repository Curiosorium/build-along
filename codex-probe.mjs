import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {loadConfig} from './runtime-config.mjs';
import {createCodexEngine} from './codex-engine.mjs';
const root=path.dirname(fileURLToPath(import.meta.url)),config={...loadConfig(root),engineMode:'codex'};
const engine=createCodexEngine(config);
try{
  await engine.initialized;console.log('HEALTH',JSON.stringify(await engine.health()));console.log('MCP',JSON.stringify(engine.mcp));
  console.log('MODELS',engine.models.slice(0,8).map(m=>({model:m.model,default:m.isDefault})));
  if(!engine.ready)throw Error(engine.error);
  if(process.argv.includes('--turn')){
    const thread=await engine.request('/session',{title:'Codex连接检查'});
    const result=await engine.request('/session/'+thread.id+'/message',{parts:[{type:'text',text:'只回复 CODEX_READY，不调用任何工具。'}]});
    console.log('TURN',JSON.stringify(result));
  }
}finally{await engine.stop()}

import fs from 'node:fs';
import path from 'node:path';
import net from 'node:net';
import {loadConfig,APP_ID} from './runtime-config.mjs';

export async function prepareWorkbenchPort(root){
  const config=loadConfig(root);
  for(let port=config.uiPort;port<=Math.min(65535,config.uiPort+100);port++){
    try{
      const response=await fetch('http://127.0.0.1:'+port+'/api/app-info',{signal:AbortSignal.timeout(700)});
      const info=await response.json();
      if(info.appId===APP_ID&&path.resolve(info.root)===config.root){
        if(port!==config.uiPort)savePort(root,port);
        return {...config,uiPort:port,existing:true};
      }
    }catch{}
    const free=await new Promise(resolve=>{
      const probe=net.createServer();probe.once('error',()=>resolve(false));
      probe.listen(port,'127.0.0.1',()=>probe.close(()=>resolve(true)));
    });
    if(free){
      if(port!==config.uiPort){savePort(root,port);console.log('原端口已占用，已自动改用 '+port+'。')}
      return {...config,uiPort:port,existing:false};
    }
    if(process.env.STUDIO_PORT)throw Error('指定的STUDIO_PORT端口已占用：'+config.uiPort);
  }
  throw Error('未找到可用端口，请关闭不再使用的工作台后重试');
}
function savePort(root,port){
  const filename=path.join(root,'app.config.json');
  const raw=JSON.parse(fs.readFileSync(filename,'utf8').replace(/^\uFEFF/,''));
  fs.writeFileSync(filename,JSON.stringify({...raw,uiPort:port},null,2)+'\n');
}

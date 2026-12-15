import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {prepareWorkbenchPort} from './workbench-port.mjs';
const config=await prepareWorkbenchPort(path.dirname(fileURLToPath(import.meta.url)));
const existing=config.existing;
async function secret(){
  if(!process.stdin.isTTY||!process.stdin.setRawMode)throw Error('请在终端设置 '+config.codexApiKeyEnv+' 后启动');
  process.stdout.write('临时 API Key（输入隐藏，仅本次运行有效）: ');
  return new Promise((resolve,reject)=>{
    let value='';process.stdin.setRawMode(true);process.stdin.resume();
    function finish(){process.stdin.setRawMode(false);process.stdin.pause();process.stdin.off('data',onData);process.stdout.write('\n')}
    function onData(buffer){for(const c of buffer.toString('utf8')){
      if(c==='\r'||c==='\n'){finish();value.trim()?resolve(value.trim()):reject(Error('未输入密钥'));return}
      if(c==='\u0003'){finish();reject(Error('已取消'));return}
      if(c==='\u007f'||c==='\b')value=value.slice(0,-1);else if(c>=' ')value+=c;
    }}process.stdin.on('data',onData);
  });
}
try{
  if(!existing&&config.engineMode==='codex'&&config.codexBaseUrl&&!process.env[config.codexApiKeyEnv])process.env[config.codexApiKeyEnv]=await secret();
  await import('./launch-repair.mjs');
}catch(e){console.error(e.message);process.exitCode=1}

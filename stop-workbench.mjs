import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {loadConfig,APP_ID} from './runtime-config.mjs';
const config=loadConfig(path.dirname(fileURLToPath(import.meta.url))),url='http://127.0.0.1:'+config.uiPort;
try{const info=await(await fetch(url+'/api/app-info')).json();if(info.appId!==APP_ID||path.resolve(info.root)!==config.root)throw Error('端口对应另一份程序，未停止它');const r=await fetch(url+'/api/shutdown',{method:'POST'});console.log(r.ok?'停止请求已提交':'停止失败')}catch(e){console.error(e.cause?.code==='ECONNREFUSED'?'工作台未运行':e.message)}

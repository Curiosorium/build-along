import {spawn} from 'node:child_process';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {APP_ID} from './runtime-config.mjs';
import {prepareWorkbenchPort} from './workbench-port.mjs';
import {browserCommand} from './platform-runtime.mjs';
const config=await prepareWorkbenchPort(path.dirname(fileURLToPath(import.meta.url))),url='http://127.0.0.1:'+config.uiPort;
async function available(){try{const r=await fetch(url+'/api/app-info',{signal:AbortSignal.timeout(1200)});if(!r.ok)return false;const info=await r.json();if(info.appId!==APP_ID||path.resolve(info.root)!==config.root)throw Error('该端口已被另一份程序占用，请修改uiPort');return true}catch(e){if(e.message.includes('端口'))throw e;return false}}
function open(){const browser=browserCommand(url+'/repair');const child=spawn(browser.command,browser.args,{stdio:'ignore',windowsHide:true});child.unref()}
if(await available()){open();console.log('已打开工作台。')}
else{await import('./server.mjs');for(let i=0;i<30;i++){if(await available()){open();break}await new Promise(r=>setTimeout(r,500))}}

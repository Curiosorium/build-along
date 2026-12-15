import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const source=path.dirname(fileURLToPath(import.meta.url)),base='http://127.0.0.1:8788',expectedPid=38480;
const info=await(await fetch(base+'/api/app-info')).json();const expectedRoot=path.join(source,'交付包','Rhino多路径教学版_Windows');
if(info.appId!=='rhino-repair-workbench'||path.resolve(info.root)!==expectedRoot)throw Error('Unexpected live instance');
for(const route of ['/api/image-model/state','/api/folder-repair/state'])if((await(await fetch(base+route)).json()).busy)throw Error('A task is active; do not restart it');
for(const file of ['image-model.mjs','image-model-controller.mjs','public/repair-live.html','public/repair-live-app.js'])fs.copyFileSync(path.join(source,file),path.join(info.root,file));
process._debugProcess(expectedPid);let targets;
for(let i=0;i<30;i++){try{targets=await(await fetch('http://127.0.0.1:9229/json/list')).json();break}catch{await new Promise(resolve=>setTimeout(resolve,100))}}
if(!targets?.length)throw Error('Cannot establish in-memory environment handoff');
const ws=new WebSocket(targets[0].webSocketDebuggerUrl);await new Promise((resolve,reject)=>{ws.onopen=resolve;ws.onerror=reject});let sequence=0;const pending=new Map();
ws.onmessage=event=>{const message=JSON.parse(event.data);if(pending.has(message.id)){pending.get(message.id)(message);pending.delete(message.id)}};
const evaluate=async expression=>{const id=++sequence;const response=new Promise(resolve=>pending.set(id,resolve));ws.send(JSON.stringify({id,method:'Runtime.evaluate',params:{expression,returnByValue:true}}));const message=await response;if(message.error||message.result?.exceptionDetails)throw Error('Runtime handoff failed');return message.result.result.value};
try{
 if(await evaluate('process.pid')!==expectedPid||path.resolve(await evaluate('process.cwd()'))!==expectedRoot)throw Error('Wrong inspected process');
 const args=['C:/Users/36049/AppData/Local/Temp/opencode/restart-owned-workbench.mjs',info.root,'8788'];
 const expression=`(()=>{const fs=process.getBuiltinModule('fs'),spawn=process.getBuiltinModule('child_process').spawn;const root=${JSON.stringify(info.root)};const child=spawn(process.execPath,${JSON.stringify(args)},{cwd:root,env:process.env,detached:true,windowsHide:true,stdio:['ignore',fs.openSync(root+'/validation-restart.log','a'),fs.openSync(root+'/validation-restart-error.log','a')]});child.unref();setTimeout(()=>process.getBuiltinModule('inspector').close(),500);return child.pid})()`;
 console.log('Replacement workbench PID',await evaluate(expression));
}finally{ws.close()}

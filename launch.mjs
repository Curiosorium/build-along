import {spawn} from 'node:child_process';
const url='http://127.0.0.1:8787';
async function available(){try{return (await fetch(url+'/api/health',{signal:AbortSignal.timeout(1200)})).ok}catch{return false}}
function open(){const child=spawn('cmd.exe',['/c','start','',url],{stdio:'ignore',windowsHide:true});child.unref()}
if(await available()){open();console.log('工作台已在运行，已打开浏览器。')}
else{await import('./server.mjs');for(let i=0;i<30;i++){if(await available()){open();break}await new Promise(r=>setTimeout(r,500))}}

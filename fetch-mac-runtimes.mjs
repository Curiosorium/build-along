import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {spawn,spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const cache='C:/Users/36049/AppData/Local/Temp/opencode/mac-runtimes-2418-0160';
fs.mkdirSync(cache,{recursive:true});
if(process.argv.includes('--background')){
 const child=spawn(process.execPath,[fileURLToPath(import.meta.url)],{detached:true,windowsHide:true,stdio:['ignore',fs.openSync(path.join(cache,'download.log'),'a'),fs.openSync(path.join(cache,'download-error.log'),'a')]});child.unref();console.log('Download PID',child.pid);process.exit(0);
}
async function downloadAttempt(url,filename,algorithm,expected){
 if(fs.existsSync(filename)&&crypto.createHash(algorithm).update(fs.readFileSync(filename)).digest('base64')===expected)return;
 console.log('Downloading',path.basename(filename));
 const response=await fetch(url,{signal:AbortSignal.timeout(90000)});if(!response.ok)throw Error('Download '+response.status+' '+url);
 const temp=filename+'.partial',fd=fs.openSync(temp,'w');let size=0,next=25*1024*1024;const hash=crypto.createHash(algorithm);
 try{for await(const chunk of response.body){fs.writeSync(fd,chunk);hash.update(chunk);size+=chunk.length;if(size>=next){console.log(path.basename(filename),Math.round(size/1024/1024)+' MB');next+=25*1024*1024}}}finally{fs.closeSync(fd)}
 if(hash.digest('base64')!==expected)throw Error('Checksum failed: '+filename);fs.renameSync(temp,filename);console.log('Verified',path.basename(filename),size);
}
async function download(url,filename,algorithm,expected){
 for(let attempt=0;attempt<3;attempt++)try{return await downloadAttempt(url+(attempt?'?retry='+Date.now():''),filename,algorithm,expected)}catch(error){console.log('Retry',path.basename(filename),attempt+1,error.message);if(attempt===2)throw error}
}
const shas=await(await fetch('https://npmmirror.com/mirrors/node/v24.18.0/SHASUMS256.txt')).text();
const provenance=[];
await Promise.all(['arm64','x64'].map(async arch=>{
 const nodeName='node-v24.18.0-darwin-'+arch+'.tar.gz';const sha=shas.split('\n').find(line=>line.trim().endsWith('  '+nodeName))?.split(/\s+/)[0];if(!sha)throw Error('Node checksum missing');
 const nodeUrl='https://npmmirror.com/mirrors/node/v24.18.0/'+nodeName;
 const meta=await(await fetch('https://registry.npmjs.org/@openai/codex/0.160.1-darwin-'+arch)).json();
 const codexName='codex-0.160.1-darwin-'+arch+'.tgz';
 await Promise.all([download(nodeUrl,path.join(cache,nodeName),'sha256',Buffer.from(sha,'hex').toString('base64')),download(meta.dist.tarball,path.join(cache,codexName),'sha512',meta.dist.integrity.replace(/^sha512-/,''))]);
 const unpack=path.join(cache,arch);fs.mkdirSync(unpack,{recursive:true});
 for(const [file,args]of [[nodeName,[nodeName.replace(/\.tar\.gz$/,'' )+'/bin/node',nodeName.replace(/\.tar\.gz$/,'' )+'/LICENSE']],[codexName,[]]]){
  const result=spawnSync('tar.exe',['-x','-f',path.join(cache,file),'-C',unpack,...args],{encoding:'utf8',timeout:60000});if(result.status!==0)throw Error(result.stderr);
 }
 provenance.push({arch,node:{version:'24.18.0',url:nodeUrl,sha256:sha},codex:{version:'0.160.1',url:meta.dist.tarball,integrity:meta.dist.integrity}});
 console.log('EXTRACTED',arch);
}));
fs.writeFileSync(path.join(cache,'provenance.json'),JSON.stringify(provenance,null,2));console.log('ALL_DOWNLOADS_COMPLETE');

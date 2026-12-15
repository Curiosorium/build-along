import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const root=path.dirname(fileURLToPath(import.meta.url));
const name='Rhino修复演示_Windows_x64_20261103T032051';
const output=path.join(root,'交付包'),zip=path.join(output,name+'.zip');
const files=['public/repair-live-app.js','codex-engine.mjs','runtime-config.mjs','directory-controller.mjs','task-permission.mjs'];
function patch(folder){
 for(const file of files)fs.copyFileSync(path.join(root,file),path.join(folder,file));
 const filename=path.join(folder,'app.config.json');const config=JSON.parse(fs.readFileSync(filename,'utf8'));config.codexAutoApproveTools=true;
 fs.writeFileSync(filename,JSON.stringify(config,null,2)+'\n');
}
const info=await(await fetch('http://127.0.0.1:8788/api/app-info')).json();
if(info.appId!=='rhino-repair-workbench'||!path.resolve(info.root).startsWith(path.resolve(output)+path.sep))throw Error('Unexpected live copy');
patch(info.root);console.log('当前解压版已更新（页面刷新即可加载防重复提交；后台自动授权在下次启动生效，当前实例由临时桥接接续）');
const stage=fs.mkdtempSync(path.join(output,'.auto-patch-'));
try{
 const unpack=spawnSync('tar.exe',['-x','-f',zip,'-C',stage],{encoding:'utf8',timeout:60000});if(unpack.status!==0)throw Error(unpack.stderr);
 const folder=path.join(stage,name);patch(folder);
 const readme=path.join(folder,'先读我_汇报快速开始.txt');fs.writeFileSync(readme,fs.readFileSync(readme,'utf8').replace('出现Rhino工具授权时点“允许本次”。','任务内部常规工具调用自动授权。')+'\r\n更新：开始执行后，任务内命令、文件编辑和Rhino工具调用自动授权；最终存储流程仍需点击“同意存储”。\r\n');
 const manifest=[];
 function walk(dir){for(const entry of fs.readdirSync(dir,{withFileTypes:true})){const file=path.join(dir,entry.name);if(entry.isDirectory())walk(file);else if(file!==path.join(folder,'文件校验.json'))manifest.push({path:path.relative(folder,file).replaceAll('\\','/'),bytes:fs.statSync(file).size,sha256:crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex')})}}
 walk(folder);fs.writeFileSync(path.join(folder,'文件校验.json'),JSON.stringify(manifest,null,2));
 const temporary=path.join(output,name+'.updated.zip');
 const packed=spawnSync('tar.exe',['-a','-c','-f',temporary,'-C',stage,name],{encoding:'utf8',timeout:120000});if(packed.status!==0)throw Error(packed.stderr);
 for(const file of files){const checked=spawnSync('tar.exe',['-x','-O','-f',temporary,name+'/'+file],{encoding:'utf8',timeout:10000});if(checked.status!==0||checked.stdout!==fs.readFileSync(path.join(folder,file),'utf8'))throw Error('Archive mismatch: '+file)}
 fs.renameSync(temporary,zip);console.log('ZIP已更新：'+zip);console.log('校验文件数：'+manifest.length);
}finally{fs.rmSync(stage,{recursive:true,force:true})}

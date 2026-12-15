import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const root=path.dirname(fileURLToPath(import.meta.url));
const dir=path.join(root,'交付包','Rhino修复演示_Windows_x64_20261103T032051');
for(const file of ['workbench-port.mjs','launch-repair.mjs','secret-start.mjs'])fs.copyFileSync(path.join(root,file),path.join(dir,file));
const readme=path.join(dir,'先读我_汇报快速开始.txt');
fs.writeFileSync(readme,fs.readFileSync(readme,'utf8').replace('若8787端口被另一份程序占用，先停止另一份，或修改app.config.json中的uiPort。','如果原端口被占用，启动器会自动选择空闲端口并记住，浏览器将自动打开实际地址。请解压到桌面等普通文件夹。'));
const manifest=[];
function walk(folder){for(const entry of fs.readdirSync(folder,{withFileTypes:true})){const file=path.join(folder,entry.name);if(entry.isDirectory())walk(file);else if(file!==path.join(dir,'文件校验.json'))manifest.push({path:path.relative(dir,file).replaceAll('\\','/'),bytes:fs.statSync(file).size,sha256:crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex')})}}
walk(dir);fs.writeFileSync(path.join(dir,'文件校验.json'),JSON.stringify(manifest,null,2));
const zip=dir+'.zip',temporary=dir+'.updated.zip';
const packed=spawnSync('tar.exe',['-a','-c','-f',temporary,'-C',path.dirname(dir),path.basename(dir)],{encoding:'utf8',timeout:120000});
if(packed.status!==0)throw Error(packed.stderr);
for(const file of ['workbench-port.mjs','launch-repair.mjs','secret-start.mjs']){
 const result=spawnSync('tar.exe',['-x','-O','-f',temporary,path.basename(dir)+'/'+file],{encoding:'utf8',timeout:10000});
 if(result.status!==0||result.stdout!==fs.readFileSync(path.join(dir,file),'utf8'))throw Error('Archive verification failed: '+file);
}
fs.renameSync(temporary,zip);
console.log('已更新并核对压缩包：'+zip);
console.log('文件数：'+manifest.length+'；大小：'+fs.statSync(zip).size);

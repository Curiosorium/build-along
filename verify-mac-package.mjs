import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const root=path.dirname(fileURLToPath(import.meta.url)),name='Rhino修复演示_Mac_通用版';
const zip=path.join(root,'交付包',name+'.zip'),fd=fs.openSync(zip,'r');
const footer=Buffer.alloc(22);fs.readSync(fd,footer,0,22,fs.statSync(zip).size-22);
if(footer.readUInt32LE(0)!==0x06054b50)throw Error('ZIP footer missing');
const central=Buffer.alloc(footer.readUInt32LE(12));fs.readSync(fd,central,0,central.length,footer.readUInt32LE(16));fs.closeSync(fd);
let p=0;const executable=[];
while(p<central.length){
 if(central.readUInt32LE(p)!==0x02014b50)throw Error('Invalid central directory');
 const length=central.readUInt16LE(p+28),extra=central.readUInt16LE(p+30),comment=central.readUInt16LE(p+32);
 const file=central.subarray(p+46,p+46+length).toString('utf8'),mode=(central.readUInt32LE(p+38)>>>16)&0o777;
 if(!(central.readUInt16LE(p+8)&0x800))throw Error('Unicode filename flag missing');
 if(/\.command$|\/node$|\/codex\/bin\/codex$/.test(file)){if(mode!==0o755)throw Error('Execution permission missing: '+file);executable.push(file)}
 p+=46+length+extra+comment;
}
if(executable.length!==7)throw Error('Expected 3 launch scripts and 4 native runtime entrypoints');
console.log('PASS ZIP Unicode and execution permissions');
const stage=fs.mkdtempSync('C:/Users/36049/AppData/Local/Temp/opencode/mac-unpack-');
const extracted=spawnSync('tar.exe',['-x','-f',zip,'-C',stage],{encoding:'utf8',timeout:60000});if(extracted.status!==0)throw Error(extracted.stderr);
const folder=path.join(stage,name),manifest=JSON.parse(fs.readFileSync(path.join(folder,'文件校验.json'),'utf8'));
for(const entry of manifest){
 const file=path.join(folder,entry.path),content=fs.readFileSync(file);
 if(crypto.createHash('sha256').update(content).digest('hex')!==entry.sha256)throw Error('Hash mismatch: '+entry.path);
 if(/\.exe$|(?:^|\/)(?:auth|task)\.json$/.test(entry.path))throw Error('Unexpected platform/session file');
 if(/\.(?:mjs|js|json|txt|md|html|py)$/.test(entry.path)&&/sk-[A-Za-z0-9_-]{25,}/.test(content.toString('utf8')))throw Error('Credential-like content');
}
if(fs.readdirSync(path.join(folder,'本地流程')).length)throw Error('Live flow directory is not empty');
const config=JSON.parse(fs.readFileSync(path.join(folder,'app.config.json'),'utf8'));if(!config.codexAutoApproveTools||!config.codexPath.startsWith('./runtime/darwin-'))throw Error('Mac config mismatch');
for(const file of ['启动修复演示.command','检查环境.command','停止工作台.command'])if(fs.readFileSync(path.join(folder,file),'utf8').includes('\r'))throw Error('Non-Unix script line endings');
for(const file of manifest.filter(entry=>entry.path.endsWith('.mjs')||entry.path.startsWith('public/')&&entry.path.endsWith('.js'))){const checked=spawnSync(process.execPath,['--check',path.join(folder,file.path)],{encoding:'utf8',timeout:10000});if(checked.status!==0)throw Error('Syntax: '+file.path+' '+checked.stderr)}
const report={zip,zipBytes:fs.statSync(zip).size,verifiedFiles:manifest.length,executableEntrypoints:executable.length,sha256:crypto.createHash('sha256').update(fs.readFileSync(zip)).digest('hex'),builtOn:'Windows',macExecutionTested:false,unpackedVerificationDirectory:folder};
fs.writeFileSync(path.join(root,'交付包','Mac版检查结果.json'),JSON.stringify(report,null,2));
console.log('PASS full extraction, file hashes, configuration, syntax and no credential/session files');console.log(JSON.stringify(report,null,2));

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {spawn,spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {writePortableZip} from './portable-zip.mjs';
const root=path.dirname(fileURLToPath(import.meta.url)),output=path.join(root,'交付包');
if(process.argv.includes('--background')){
 const child=spawn(process.execPath,[fileURLToPath(import.meta.url)],{cwd:root,detached:true,windowsHide:true,stdio:['ignore',fs.openSync(path.join(output,'mac-build.log'),'a'),fs.openSync(path.join(output,'mac-build-error.log'),'a')]});child.unref();console.log('Mac build PID',child.pid);process.exit(0);
}
const cache='C:/Users/36049/AppData/Local/Temp/opencode/mac-runtimes-2418-0160';
if(!fs.existsSync(path.join(cache,'provenance.json')))throw Error('Mac runtime downloads are incomplete');
const name='Rhino修复演示_Mac_通用版',dest=path.join(output,name);
if(fs.existsSync(dest))throw Error('Output exists; inspect it before rebuilding');
const original=fs.readdirSync(output).filter(file=>file.endsWith('.zip')&&!file.includes('Mac'));
if(original.length!==1)throw Error('Expected one Windows seed archive');
const stage=fs.mkdtempSync(path.join(output,'.mac-seed-'));
try{
 const extracted=spawnSync('tar.exe',['-x','-f',path.join(output,original[0]),'-C',stage,'--exclude','*/runtime'],{encoding:'utf8',timeout:60000});if(extracted.status!==0)throw Error(extracted.stderr);
 const folders=fs.readdirSync(stage,{withFileTypes:true}).filter(item=>item.isDirectory());if(folders.length!==1)throw Error('Unexpected seed root folders');
 fs.renameSync(path.join(stage,folders[0].name),dest);
}finally{fs.rmSync(stage,{recursive:true,force:true})}
for(const file of fs.readdirSync(dest))if(file.endsWith('.cmd'))fs.unlinkSync(path.join(dest,file));
const files=['server.mjs','domain.mjs','repair-controller.mjs','portable-controller.mjs','directory-controller.mjs','task-permission.mjs','runtime-config.mjs','platform-runtime.mjs','engine-client.mjs','engine.mjs','codex-engine.mjs','codex-rpc.mjs','rhino-mcp-host.mjs','flow-bundle.mjs','flow-directory.mjs','secret-start.mjs','launch-repair.mjs','workbench-port.mjs','stop-workbench.mjs','codex-doctor.mjs','mac-runtime.mjs'];
files.push('codex-input.mjs','image-brief.mjs','image-brief-controller.mjs','codex-image-probe.mjs','IMAGE-REQUIREMENTS.md');
files.push('image-model.mjs','image-model-controller.mjs','model-flow.mjs','IMAGE-TO-MODEL.md');
files.push('COMMAND-LEARNING.md');
files.push('learning-paths.mjs','TEACHING-PATHS.md','CLEAN-UI.md');
for(const file of files)fs.copyFileSync(path.join(root,file),path.join(dest,file));
fs.cpSync(path.join(root,'public'),path.join(dest,'public'),{recursive:true});
fs.cpSync(path.join(root,'repair-demo/runtime'),path.join(dest,'repair-demo/runtime'),{recursive:true,filter:file=>!file.includes('__pycache__')});
fs.copyFileSync(path.join(root,'repair-demo/IMAGE-MODEL-CONTRACT.md'),path.join(dest,'repair-demo/IMAGE-MODEL-CONTRACT.md'));
for(const [source,target]of [['mac-launch.command','启动修复演示.command'],['mac-check.command','检查环境.command'],['mac-stop.command','停止工作台.command']])fs.writeFileSync(path.join(dest,target),fs.readFileSync(path.join(root,source),'utf8').replace(/\r\n/g,'\n'));
const config={...JSON.parse(fs.readFileSync(path.join(root,'app.config.json'),'utf8')),uiPort:8787,codexPath:'./runtime/darwin-arm64/codex/bin/codex',codexHome:'./runtime/codex-home',codexAutoApproveTools:true,rhinoRouterPath:'',flowDirectory:'./本地流程'};
fs.writeFileSync(path.join(dest,'app.config.json'),JSON.stringify(config,null,2)+'\n');
const binaryChecks=[];
function checkMachO(file,arch){
 const fd=fs.openSync(file,'r'),head=Buffer.alloc(512);try{fs.readSync(fd,head,0,512,0)}finally{fs.closeSync(fd)}
 const expected=arch==='arm64'?0x0100000c:0x01000007,magic=head.readUInt32BE(0);let cpus=[];
 if(magic===0xcffaedfe)cpus=[head.readUInt32LE(4)];
 else if(magic===0xcafebabe||magic===0xcafebabf){const stride=magic===0xcafebabf?32:20;for(let i=0;i<head.readUInt32BE(4);i++)cpus.push(head.readUInt32BE(8+i*stride))}
 if(!cpus.includes(expected))throw Error('Wrong Mac binary architecture: '+file);
 binaryChecks.push({path:path.relative(dest,file).replaceAll('\\','/'),arch,cpuTypes:cpus});
}
for(const arch of ['arm64','x64']){
 const target=path.join(dest,'runtime','darwin-'+arch);fs.mkdirSync(target,{recursive:true});
 const node=path.join(cache,arch,'node-v24.18.0-darwin-'+arch);
 fs.copyFileSync(path.join(node,'bin/node'),path.join(target,'node'));
 fs.copyFileSync(path.join(node,'LICENSE'),path.join(dest,'第三方许可','Node-'+arch+'-LICENSE.txt'));
 const triple=(arch==='arm64'?'aarch64':'x86_64')+'-apple-darwin';
 fs.cpSync(path.join(cache,arch,'package/vendor',triple),path.join(target,'codex'),{recursive:true,filter:file=>!file.split(path.sep).includes('voice')});
 checkMachO(path.join(target,'node'),arch);checkMachO(path.join(target,'codex/bin/codex'),arch);
 console.log('Prepared Mac runtime',arch);
}
fs.copyFileSync(path.join(cache,'provenance.json'),path.join(dest,'第三方许可/运行环境来源.json'));
fs.writeFileSync(path.join(dest,'Mac构建检查.json'),JSON.stringify({builtOn:process.platform,macExecutionTested:false,binaries:binaryChecks},null,2));
const readme=`Rhino 智能修复工作台｜Mac 通用版\n\n适用：Apple Silicon（M系列）与Intel Mac；macOS 13.5及以上，另须满足所装Rhino的系统要求。\n内置：Node 24.18.0、Codex 0.160.1双架构运行文件，不必另外安装Node或Codex。\n\n第一次使用\n1. 完整解压到桌面或文稿等普通目录，不要在压缩包内或系统临时目录运行。\n2. 安装并激活Mac版Rhino。Rhino 8需在PackageManager中搜索安装McNeel官方“Rhino-MCP-Platform”；Rhino 9按官方插件可用情况处理。\n3. 在Rhino中运行一次MCPConnect，让插件准备好MCP Router。无需手动修改全局Codex配置。\n4. 双击“检查环境.command”，确认找到Rhino、Router及内置Codex。\n5. 双击“启动修复演示.command”，粘贴有效API Key后回车；输入隐藏。浏览器自动打开。\n\n演示顺序\n选择“现场演示素材/01_半圆外壳.3dm”，需求：修复平面缺口，形成有效封闭实体并保留原有曲面。\n验收后点击“存储”→“同意存储”。再点“+”开始下一个模型。\n选择“02_长方盒.3dm”，需求：修复底部有转折的盒子开口，保持底部转折，按需读取并调整已有流程。\n常规工具调用自动授权；正式存储仍须明确确认。\n\n版本与目录\n启动器自动识别芯片，并在默认版本未安装时选择已安装的Rhino 8或9。也可在app.config.json修改rhinoVersion。\n默认流程目录为程序旁的“本地流程”，可在界面更换；新版本不覆盖旧版。\n端口冲突时自动选择空闲端口，以自动打开的浏览器地址为准。\n如Router未找到，先在Rhino运行MCPConnect；必要时将其提供的Router完整路径填入rhinoRouterPath。\n\n退出\n双击“停止工作台.command”，仅停止这一份工作台。\n\n离线备用\n“离线演示.html”可直接打开；“汇报备用”有真实结果截图、修复后的3dm与验收报告。\n备用案例来自先前Windows/Rhino 9的真实测试，不是Mac实测结果。\n\n当前验证范围\n本包在Windows上构建，已检查双架构Mach-O文件、下载校验、平台路径逻辑、ZIP执行权限和文件完整性。\n尚未在真实Mac上执行完整修复，需在目标机先跑一个模型确认插件、Python与截图兼容性。\n包内不含Rhino或Rhino插件，也不含API Key、账号登录文件和旧任务会话。\n\n启动权限\nZIP已保留.command与运行文件的执行权限。如拷贝工具丢失权限，可在终端输入bash加空格，拖入“启动修复演示.command”后回车运行。\n若macOS提示访问目录或应用权限，请按系统提示确认本次操作。\n\n官方插件说明\nhttps://mcneel.github.io/RhinoAI/docs/getting-started/codex/\n`;
fs.writeFileSync(path.join(dest,'先读我_汇报快速开始.txt'),readme);
const manifest=[];
function walk(dir){for(const item of fs.readdirSync(dir,{withFileTypes:true})){const file=path.join(dir,item.name);if(item.isDirectory())walk(file);else if(item.name!=='文件校验.json'){
 if(/\.exe$|(?:^|\/)(?:auth|task)\.json$/.test(path.relative(dest,file).replaceAll('\\','/')))throw Error('Unexpected Windows or session file: '+file);
 manifest.push({path:path.relative(dest,file).replaceAll('\\','/'),bytes:fs.statSync(file).size,sha256:crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex')});
}}}
walk(dest);fs.writeFileSync(path.join(dest,'文件校验.json'),JSON.stringify(manifest,null,2));
console.log('Writing Mac ZIP',manifest.length,'files');
const result=writePortableZip(dest,dest+'.zip');console.log('MAC_PACKAGE_COMPLETE',JSON.stringify({directory:dest,zip:dest+'.zip',...result}));

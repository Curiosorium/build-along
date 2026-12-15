import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {findCodex,loadConfig} from './runtime-config.mjs';
const root=path.dirname(fileURLToPath(import.meta.url));
const output=path.join(root,'交付包');fs.mkdirSync(output,{recursive:true});
const name='Rhino修复演示_Windows_x64_'+new Date().toISOString().replace(/[-:]/g,'').slice(0,15);
const dest=path.join(output,name);fs.mkdirSync(dest);
const copy=(source,target)=>{fs.mkdirSync(path.dirname(target),{recursive:true});fs.cpSync(source,target,{recursive:true,filter:p=>!p.includes('__pycache__')})};
const files=['server.mjs','domain.mjs','repair-controller.mjs','portable-controller.mjs','directory-controller.mjs','runtime-config.mjs','engine-client.mjs','engine.mjs','codex-engine.mjs','codex-rpc.mjs','rhino-mcp-host.mjs','flow-bundle.mjs','flow-directory.mjs','secret-start.mjs','launch-repair.mjs','stop-workbench.mjs','codex-doctor.mjs','rhino_runtime.py','rhino_worker.py','construction-contract.md','CODEX-BACKEND.md','启动修复演示.cmd','停止工作台.cmd','检查环境.cmd'];
files.push('workbench-port.mjs');
files.push('task-permission.mjs');
files.push('platform-runtime.mjs');
files.push('codex-input.mjs','image-brief.mjs','image-brief-controller.mjs','codex-image-probe.mjs','IMAGE-REQUIREMENTS.md');
files.push('image-model.mjs','image-model-controller.mjs','model-flow.mjs','IMAGE-TO-MODEL.md');
files.push('COMMAND-LEARNING.md');
files.push('learning-paths.mjs','TEACHING-PATHS.md','CLEAN-UI.md');
for(const file of files)copy(path.join(root,file),path.join(dest,file));
for(const folder of ['public','现场演示素材','repair-demo/runtime'])copy(path.join(root,folder),path.join(dest,folder));
copy(path.join(root,'repair-demo/DIRECTORY-CONTRACT.md'),path.join(dest,'repair-demo/DIRECTORY-CONTRACT.md'));
copy(path.join(root,'repair-demo/IMAGE-MODEL-CONTRACT.md'),path.join(dest,'repair-demo/IMAGE-MODEL-CONTRACT.md'));
fs.mkdirSync(path.join(dest,'本地流程'));
fs.writeFileSync(path.join(dest,'package.json'),JSON.stringify({name:'rhino-repair-demo',private:true,type:'module',scripts:{start:'node server.mjs'}},null,2));
copy(process.execPath,path.join(dest,'runtime/node.exe'));
const binary=findCodex(loadConfig(root));if(!binary||!binary.command.endsWith('.exe'))throw Error('Native Codex not found');
copy(path.dirname(path.dirname(binary.command)),path.join(dest,'runtime/codex'));
const config={...JSON.parse(fs.readFileSync(path.join(root,'app.config.json'),'utf8')),codexPath:'./runtime/codex/bin/codex.exe',codexHome:'./runtime/codex-home',flowDirectory:'./本地流程',rhinoRouterPath:'',openCodeHome:''};
fs.writeFileSync(path.join(dest,'app.config.json'),JSON.stringify(config,null,2));
const licenses=path.join(dest,'第三方许可');fs.mkdirSync(licenses);
copy('C:/Users/36049/AppData/Local/Temp/opencode/node-v24.18.0-LICENSE.txt',path.join(licenses,'Node-LICENSE.txt'));
for(const file of ['LICENSE','NOTICE']){
 const response=await fetch('https://raw.githubusercontent.com/openai/codex/rust-v0.160.1/'+file,{signal:AbortSignal.timeout(15000)});
 if(!response.ok)throw Error('Codex '+file+' download failed: '+response.status);
 fs.writeFileSync(path.join(licenses,'Codex-'+file+'.txt'),await response.text());
}
const backup=path.join(dest,'汇报备用');fs.mkdirSync(backup);
const ids=['f987d9c9-fc8e-4523-94d5-69b3dd4a054d','3940a543-bd93-4751-853c-c270176176d9'];
for(let index=0;index<ids.length;index++){
 const source=path.join(root,'repair-demo/directory-tests',ids[index]);const title=index?'02_折角盒':'01_半圆外壳';
 for(const [file,suffix]of [['result.3dm','修复结果.3dm'],['report.json','验收报告.json'],['before.png','原始状态.png'],['after.png','修复结果.png']])copy(path.join(source,file),path.join(backup,title+'_'+suffix));
}
copy(path.join(root,'repair-demo/directory-tests/flows-codex_switch_0160'),path.join(backup,'已验收流程'));
for(const file of ['first-approved.png','folded-result.png','blank.png','test-run.json'])copy(path.join(root,'repair-demo/directory-tests/evidence',file),path.join(backup,file));
const instructions=`Rhino 修复演示｜汇报快速开始\r\n\r\n【先解压整个文件夹，不要直接在ZIP里运行】\r\n\r\n1. 实时演示：双击“启动修复演示.cmd”，粘贴有效API Key后回车（输入隐藏）。\r\n2. 浏览器打开 http://127.0.0.1:8787/repair，等待右上角“已连接”。\r\n3. 选择“现场演示素材/01_半圆外壳.3dm”，需求填：修复平面缺口，形成有效封闭实体并保留原有曲面。\r\n4. 点“执行”，出现Rhino工具授权时点“允许本次”。验收完成后点“存储”→“同意存储”。\r\n5. 点左下角“+”开始下一个模型，选择“02_长方盒.3dm”。需求填：修复底部有转折的盒子开口，保持底部转折，按需读取并调整已有流程。\r\n6. 展示流程适配、两块折角补面、裸边归零；确认后再存储新版本。\r\n\r\n【换电脑条件】\r\nWindows x64；安装并激活Rhino 9及对应RhinoAI插件；联网访问配置的中转站；有效API Key。\r\nNode 24.18.0、Codex 0.160.1及其辅助程序已内置，无需另装Node/npm。Rhino 8尚未实测。\r\n先双击“检查环境.cmd”可检查Rhino和插件路径。不要在汇报时临时升级或切换版本。\r\n若8787端口被另一份程序占用，先停止另一份，或修改app.config.json中的uiPort。\r\n\r\n【离线备用】\r\n直接双击“离线演示.html”，无需API、Rhino或网络。内容是已完成的真实测试截图和验收记录，不能执行新的修复。\r\n“汇报备用”还包含修复后的3dm、验收JSON、截图及已验证流程1.0.0/1.0.1。\r\n正式“本地流程”初始为空，供现场演示新建→存储→适配。备用流程没有自动导入正式目录。\r\n\r\n【凭据与退出】\r\n包里不含API Key、登录凭据或此前任务会话。密钥仅本次启动有效，关闭服务后需重新输入。\r\n停止时双击“停止工作台.cmd”。\r\n`;
fs.writeFileSync(path.join(dest,'先读我_汇报快速开始.txt'),'\ufeff'+instructions);
fs.writeFileSync(path.join(dest,'离线演示.html'),`<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>Rhino修复演示 · 已验证记录</title><style>body{margin:0;background:#f4f6f9;color:#26344a;font:16px/1.7 'Segoe UI','Microsoft YaHei',sans-serif}main{max-width:1400px;margin:auto;padding:28px}h1{font-size:26px;margin:0}p{color:#526078}nav{display:flex;gap:12px;margin:18px 0}button{padding:10px 24px;border:1px solid #cdd5de;background:white;border-radius:8px;cursor:pointer}button.active{background:#28364a;color:white}img{width:100%;border-radius:12px;border:1px solid #dde3ea}section[hidden]{display:none}.facts{padding:16px;background:white;border-radius:10px;margin:16px 0}</style><main><h1>Rhino修复演示</h1><p>已完成的真实测试记录 · Codex gpt-6.1-sol / Rhino 9 · 2026-11-03</p><nav><button class="active" onclick="show(0)">① 半圆外壳 · 新建流程</button><button onclick="show(1)">② 折角盒 · 调整已有流程</button></nav><section><div class="facts">平面缺口：1面 → 2面，裸边1 → 0，有效封闭；原曲面采样保持检查通过。明确批准后存储为1.0.0。</div><img src="汇报备用/first-approved.png" alt="半圆外壳真实修复结果"></section><section hidden><div class="facts">非共面开口：5面 → 7面，裸边6 → 0；新增两块补面，夹角约17.15°，保留底部转折。读取旧流程并适配，明确批准后生成1.0.1，旧版保持一致。</div><img src="汇报备用/folded-result.png" alt="折角盒真实修复结果"></section><p>此页可完全离线查看；实时修复请使用“启动修复演示.cmd”。验收报告与修复模型见“汇报备用”文件夹。</p></main><script>function show(n){document.querySelectorAll('section').forEach((e,i)=>e.hidden=i!==n);document.querySelectorAll('button').forEach((e,i)=>e.classList.toggle('active',i===n))}</script></html>`);
const manifest=[];
function walk(dir){for(const entry of fs.readdirSync(dir,{withFileTypes:true})){const file=path.join(dir,entry.name);if(entry.isDirectory())walk(file);else manifest.push({path:path.relative(dest,file).replaceAll('\\','/'),bytes:fs.statSync(file).size,sha256:crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex')})}}
walk(dest);fs.writeFileSync(path.join(dest,'文件校验.json'),JSON.stringify(manifest,null,2));
const zip=dest+'.zip';const packed=spawnSync('tar.exe',['-a','-c','-f',zip,'-C',output,name],{encoding:'utf8',timeout:120000});
if(packed.status!==0)throw Error('Archive failed: '+packed.stderr);
console.log(JSON.stringify({directory:dest,zip,files:manifest.length,zipBytes:fs.statSync(zip).size},null,2));

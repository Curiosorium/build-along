import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {spawn,spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {writePortableZip} from './portable-zip.mjs';
import {TERMS} from './public/glossary.js';
import {writeCommandDemo} from './create-command-demo.mjs';
import {writePathDemo} from './create-path-demo.mjs';
import {cleanOfflinePages} from './clean-ui-artifacts.mjs';
const root=path.dirname(fileURLToPath(import.meta.url)),output=path.join(root,'交付包');
if(process.argv.includes('--background')){const child=spawn(process.execPath,[fileURLToPath(import.meta.url),...process.argv.slice(2).filter(arg=>arg!=='--background')],{cwd:root,detached:true,windowsHide:true,stdio:['ignore',fs.openSync(path.join(output,'education-build.log'),'w'),fs.openSync(path.join(output,'education-build-error.log'),'w')]});child.unref();console.log('Education build PID',child.pid);process.exit(0)}
const sourceTest=path.join(root,'repair-demo/directory-tests/ed000001-0000-4000-8000-000000000001');
const lessons=JSON.parse(fs.readFileSync(path.join(sourceTest,'learning-steps.json'),'utf8'));
for(const platform of ['Windows','Mac']){
 const name=(process.argv.includes('--clean-ui')?'Rhino简洁教学版_':process.argv.includes('--execution-fix')?'Rhino多路径教学版_执行修正版_':process.argv.includes('--plan-fix')?'Rhino多路径教学版_修正版_':process.argv.includes('--paths')?'Rhino多路径教学版_':process.argv.includes('--commands')?'Rhino指令教学版_':process.argv.includes('--image-model')?'Rhino图片建模版_':process.argv.includes('--image-brief')?'Rhino图片集教学版_':'Rhino教学版_')+platform,dest=path.join(output,name);if(fs.existsSync(dest)&&!process.argv.includes('--refresh'))throw Error('Output already exists: '+dest);
 const seeds=fs.readdirSync(output).filter(file=>file.endsWith('.zip')&&!file.includes('教学版')&&!file.includes('图片建模版')&&(platform==='Mac'?file.includes('Mac'):!file.includes('Mac')));if(seeds.length!==1)throw Error('Expected one seed archive for '+platform);const seed=seeds[0];
 if(!fs.existsSync(dest)){
 const stage=fs.mkdtempSync(path.join(output,'.education-stage-'));
 try{
  const result=spawnSync('tar.exe',['-x','-f',path.join(output,seed),'-C',stage],{encoding:'utf8',timeout:60000});if(result.status!==0)throw Error(result.stderr);
  const folders=fs.readdirSync(stage,{withFileTypes:true}).filter(entry=>entry.isDirectory());if(folders.length!==1)throw Error('Unexpected package structure');fs.renameSync(path.join(stage,folders[0].name),dest);
 }finally{fs.rmSync(stage,{recursive:true,force:true})}
 }
 for(const file of ['server.mjs','directory-controller.mjs','task-permission.mjs','runtime-config.mjs','platform-runtime.mjs','launch-repair.mjs','workbench-port.mjs','codex-engine.mjs','codex-input.mjs','image-brief.mjs','image-brief-controller.mjs','image-model.mjs','image-model-controller.mjs','learning-paths.mjs','model-flow.mjs','codex-image-probe.mjs','IMAGE-REQUIREMENTS.md','IMAGE-TO-MODEL.md','EDUCATION.md','COMMAND-LEARNING.md','TEACHING-PATHS.md','CLEAN-UI.md'])fs.copyFileSync(path.join(root,file),path.join(dest,file));
 fs.cpSync(path.join(root,'public'),path.join(dest,'public'),{recursive:true});
 fs.cpSync(path.join(root,'repair-demo/runtime'),path.join(dest,'repair-demo/runtime'),{recursive:true,filter:file=>!file.includes('__pycache__')});
 fs.copyFileSync(path.join(root,'repair-demo/DIRECTORY-CONTRACT.md'),path.join(dest,'repair-demo/DIRECTORY-CONTRACT.md'));
 fs.copyFileSync(path.join(root,'repair-demo/IMAGE-MODEL-CONTRACT.md'),path.join(dest,'repair-demo/IMAGE-MODEL-CONTRACT.md'));
 const examples=path.join(dest,'教学示例');fs.mkdirSync(examples,{recursive:true});fs.cpSync(path.join(sourceTest,'steps'),path.join(examples,'steps'),{recursive:true});
 for(const file of ['learning-step-one-patch.png','learning-normal-definition.png','learning-steps.json'])fs.copyFileSync(path.join(sourceTest,file),path.join(examples,file));
 if(process.argv.includes('--commands')||process.argv.includes('--paths')){writeCommandDemo(dest,lessons);fs.copyFileSync(path.join(sourceTest,'learning-command-dictionary.png'),path.join(examples,'learning-command-dictionary.png'))}
 fs.writeFileSync(path.join(dest,'离线学习示例.html'),`<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>逐步学习 · 折角补面</title><style>body{margin:0;background:#f5f7fa;color:#304352;font:16px/1.8 system-ui,sans-serif}main{max-width:1200px;margin:auto;padding:24px}nav{display:flex;gap:8px;flex-wrap:wrap}button,a{font:inherit;color:#397e77;cursor:pointer}button{background:white;border:1px solid #ccdcd4;border-radius:6px;padding:6px 12px}figure{margin:20px 0}img{width:100%;max-height:560px;object-fit:contain;background:#a0a5aa;border-radius:10px}aside{background:white;padding:20px;border-radius:10px;margin-top:20px}a{text-decoration:underline dotted}p{margin:8px 0}small{color:#7c8992}</style><main><h1>逐步学习：折角开口怎样补齐</h1><p>Windows / Rhino 9 实际几何记录。选择步骤查看形态变化，点击词条查看解释。</p><nav id="steps"></nav><figure><img id="image" alt="本步模型"><figcaption><h2 id="title"></h2><p id="explanation"></p><p id="metrics"></p></figcaption></figure><aside><h2>术语词典</h2><nav id="terms"></nav><h3 id="name"></h3><p id="definition"></p><p id="example"></p><small id="note"></small></aside><p><small>本页可离线打开。教学测试使用真实模型与测试修复程序，不是新一次AI实时推理。Mac上完整修复仍待实机验证。</small></p></main><script>const steps=${JSON.stringify(lessons.steps).replaceAll('<','\\u003c')},terms=${JSON.stringify(TERMS).replaceAll('<','\\u003c')};const el=id=>document.getElementById(id);function show(i){const s=steps[i];el('image').src='教学示例/'+s.image;el('title').textContent=(i+1)+'. '+s.title;el('explanation').textContent=s.explanation;el('metrics').textContent='面数 '+s.metrics.faces+' · 裸边 '+s.metrics.nakedEdges+' · '+(s.metrics.closed?'封闭实体':'尚未封闭');}steps.forEach((s,i)=>{const b=document.createElement('button');b.textContent=(i+1)+'. '+s.title;b.onclick=()=>show(i);el('steps').append(b)});terms.forEach(t=>{const a=document.createElement('a');a.textContent=t.name;a.href='#'+t.id;a.onclick=()=>define(t);el('terms').append(a)});function define(t){el('name').textContent=t.name;el('definition').textContent=t.plain;el('example').textContent=t.example;el('note').textContent=t.note||'';}show(0);define(terms[0]);</script></html>`);
 const readme=path.join(dest,'先读我_汇报快速开始.txt');if(!fs.readFileSync(readme,'utf8').includes('教学版新增'))fs.appendFileSync(readme,'\n\n教学版新增：新任务在“逐步学习”查看实际修改截图；点击带下划线的术语查看通俗解释；可从“术语词典”搜索。旧任务无中间记录时请重新执行。旧流程未记录子步骤时只展示输入/轮次/结果，不补造截图。\n离线预览：双击“离线学习示例.html”。详细说明见EDUCATION.md。\n');
 if(process.argv.includes('--image-brief')&&!fs.readFileSync(readme,'utf8').includes('图片集需求：添加'))fs.appendFileSync(readme,'\n图片集需求：添加1至12张PNG/JPEG图片→填写关注点→归纳图片范式→修改并确认需求→选择Rhino模型执行。归纳模型必须支持图片输入。视觉一致性需人工复核；这不是训练新模型。真实中转站多图识别尚待有效Key联调，详见IMAGE-REQUIREMENTS.md。\n');
 if(process.argv.includes('--image-model')||process.argv.includes('--commands')||process.argv.includes('--paths')){
  const intro='新版：从图片直接生成模型\n\n默认选择“从图片生成模型”。添加参考图片，不必上传3dm，也不必填写需求，直接点“从图片生成”→查看自动提出的方案→“按这个方案生成”。每一步有截图和通俗解释。\n需要修复已有模型时，切换到“修复已有模型”。完整说明与真实验证范围见IMAGE-TO-MODEL.md。实时图片推理需要有效API Key；该版本的真实API端到端质量仍待验证。\n\n';
  const prior=fs.readFileSync(readme,'utf8');if(!prior.includes('新版：从图片直接生成模型'))fs.writeFileSync(readme,intro+prior);
  const references=path.join(root,'参考图片/Logitech_PRO系列');if(fs.existsSync(references)){fs.cpSync(path.join(references,'上传这6张'),path.join(dest,'鼠标示例参考图'),{recursive:true});fs.copyFileSync(path.join(references,'使用说明与来源.txt'),path.join(dest,'鼠标示例参考图/来源与使用说明.txt'))}
  const smoke=path.join(root,'repair-demo/image-model-runs/ed000002-0000-4000-8000-000000000002'),demo=path.join(dest,'空白建模机制验证示例');fs.mkdirSync(demo,{recursive:true});
  for(const file of ['after.png','result.3dm','report.json','learning-steps.json'])fs.copyFileSync(path.join(smoke,file),path.join(demo,file));
  const recorded=JSON.parse(fs.readFileSync(path.join(smoke,'learning-steps.json'),'utf8'));for(const step of recorded.steps){const target=path.join(demo,step.image);fs.mkdirSync(path.dirname(target),{recursive:true});fs.copyFileSync(path.join(smoke,step.image),target)}
  fs.writeFileSync(path.join(demo,'说明.txt'),'这是人工编写测试程序在真实Rhino9空白文档中生成的鼠标概念模型，用于验证几何执行、检查和截图。不是AI从参考图实际推理的结果。真实API端到端测试仍需有效Key。');
 }
 if(process.argv.includes('--commands')){const intro='指令教学版\n\n选择“逐步学习”中的一个步骤，在“本步实际指令”查看真实代码调用、源文件行号和参数摘要；点击指令名查看独立的指令词典。词典示例与相近手动操作仅用于练习，不冒充这次执行记录。旧任务需重新执行才能记录。\n离线预览：双击“离线指令学习.html”。完整说明见COMMAND-LEARNING.md。\n\n';const prior=fs.readFileSync(readme,'utf8');if(!prior.startsWith('指令教学版'))fs.writeFileSync(readme,intro+prior)}
 if(process.argv.includes('--paths')){writePathDemo(dest,root);const intro='多路径教学版\n\n选择“生成模型（文字 / 图片）”，输入目标（如建一个四层书架）或上传参考图，点“选择建模路径”。比较每条路径的思路、学习点与注意点，主动选一条再生成。新任务不自动勾选。完成后可点“同一个目标，尝试另一条建模路径”，保留上次结果并生成比较。\n离线预览：双击“离线建模路径比较.html”。例子为真实Rhino测试记录，但构造程序人工编写用于机制验证；真实模型API的自动路径规划质量仍需有效Key实测。完整说明见TEACHING-PATHS.md。\n\n';const prior=fs.readFileSync(readme,'utf8');if(!prior.startsWith('多路径教学版'))fs.writeFileSync(readme,intro+prior)}
 if(process.argv.includes('--execution-fix'))fs.appendFileSync(readme,'\n执行修正：每一步构造3dm由宿主自动保存，步骤下可下载；程序不再需要创建File3dm或备份图层。建模中断可重试原路径，保留失败记录。如果任务仍显示执行中，当前的“中断”截图可能属于正在修正的上一次尝试。\n');
 cleanOfflinePages(dest);
 const manifest=[];function walk(folder){for(const entry of fs.readdirSync(folder,{withFileTypes:true})){const file=path.join(folder,entry.name);if(entry.isDirectory())walk(file);else if(entry.name!=='文件校验.json')manifest.push({path:path.relative(dest,file).replaceAll('\\','/'),bytes:fs.statSync(file).size,sha256:crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex')})}}walk(dest);fs.writeFileSync(path.join(dest,'文件校验.json'),JSON.stringify(manifest,null,2));
 const zip=dest+'.zip';console.log('Writing',platform);const packed=writePortableZip(dest,zip);
 const verification=fs.mkdtempSync('C:/Users/36049/AppData/Local/Temp/opencode/education-unpack-');
 const extracted=spawnSync('tar.exe',['-x','-f',zip,'-C',verification],{encoding:'utf8',timeout:60000});if(extracted.status!==0)throw Error(extracted.stderr);
 for(const entry of manifest){const bytes=fs.readFileSync(path.join(verification,name,entry.path));if(crypto.createHash('sha256').update(bytes).digest('hex')!==entry.sha256)throw Error('Hash mismatch '+entry.path)}
 console.log('VERIFIED',JSON.stringify({platform,zip,files:manifest.length,bytes:packed.bytes}));
}
console.log('EDUCATION_PACKAGES_COMPLETE');

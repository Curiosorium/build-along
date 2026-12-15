import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawn} from 'node:child_process';
import {createCodexEngine} from './codex-engine.mjs';
import {loadConfig} from './runtime-config.mjs';
import {inspectImage,imageBriefPrompt,validateImageBrief} from './image-brief.mjs';
import {extractJSON} from './domain.mjs';
const root=path.dirname(fileURLToPath(import.meta.url)),args=process.argv.slice(2),initializeOnly=args.includes('--initialize-only');
if(args.includes('--background')){const folder=path.join(root,'repair-demo/image-brief-tests');fs.mkdirSync(folder,{recursive:true});const child=spawn(process.execPath,[fileURLToPath(import.meta.url),...args.filter(arg=>arg!=='--background')],{cwd:root,env:process.env,detached:true,windowsHide:true,stdio:['ignore',fs.openSync(path.join(folder,'probe.log'),'w'),fs.openSync(path.join(folder,'probe-error.log'),'w')]});child.unref();console.log('Image probe PID',child.pid);process.exit(0)}
if(initializeOnly&&!process.env.STUDIO_CODEX_API_KEY)process.env.STUDIO_CODEX_API_KEY='connection-probe-no-credential';
const filenames=args.filter(arg=>!arg.startsWith('--')).map(name=>path.resolve(name));
if(!initializeOnly&&(!filenames.length||filenames.length>12))throw Error('用法：node codex-image-probe.mjs <工作台目录内的图片1> <图片2>；需要临时API Key环境变量');
for(const file of filenames)inspectImage(fs.readFileSync(file));
const engine=createCodexEngine({...loadConfig(root),autoConnectRhino:false});
try{
 await engine.initialized;if(!engine.ready)throw Error(engine.error);
 const thread=await engine.request('/session',{analysisOnly:true});console.log('图片分析只读线程已初始化');
 if(!initializeOnly){const response=await engine.request('/session/'+thread.id+'/message',{parts:[{type:'text',text:imageBriefPrompt(filenames.map(name=>({name:path.basename(name)})))},...filenames.map(file=>({type:'localImage',path:file}))]});
 const text=response.parts.filter(part=>part.type==='text').map(part=>part.text).join('\n');const result=validateImageBrief(extractJSON(text),filenames.length);const target=path.join(root,'repair-demo/image-brief-tests/live-probe-result.json');fs.mkdirSync(path.dirname(target),{recursive:true});fs.writeFileSync(target,JSON.stringify({info:response.info,result},null,2));console.log('多图真实调用通过，结果：'+target)}
}finally{await engine.stop()}

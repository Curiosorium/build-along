import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=path.dirname(fileURLToPath(import.meta.url)),base='http://127.0.0.1:8787';
const info=await(await fetch(base+'/api/app-info')).json();
if(info.appId!=='rhino-repair-workbench'||!path.resolve(info.root).startsWith(path.join(root,'交付包')+path.sep))throw Error('Unexpected live app');
const backup=fs.mkdtempSync('C:/Users/36049/AppData/Local/Temp/opencode/ui-before-clean-');
const files=['repair-live.html','repair-live.css','repair-live-app.js','learning-view.js','step-commands.js','glossary.js','learning-paths-view.js','command-dictionary.js','image-brief-view.js','flow-graph.js'];
for(const file of files){fs.copyFileSync(path.join(info.root,'public',file),path.join(backup,file));fs.copyFileSync(path.join(root,'public',file),path.join(info.root,'public',file))}
console.log('Updated static UI:',info.root);console.log('Preserved previous UI:',backup);console.log('Backend remains running; refresh the page.');

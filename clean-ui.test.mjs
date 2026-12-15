import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {conciseTeachingText} from './public/glossary.js';
import {cleanOfflinePages} from './clean-ui-artifacts.mjs';
test('presentation removes defensive prose while retaining geometry instructions',()=>{
 assert.equal(conciseTeachingText('当前包含多个独立构造体，不一定是最终成品。'),'');
 assert.equal(conciseTeachingText('建立18毫米侧板。当前包含多个独立构造体，不一定是最终成品。加入三块层板。'),'建立18毫米侧板。加入三块层板。');
 assert.equal(conciseTeachingText('边界不共面，需要分别建立补面。'),'边界不共面，需要分别建立补面。');
 assert.equal(conciseTeachingText('本模型不代表可加工的施工方案。'),'');
});
test('offline presentation cleanup preserves scripts and is repeatable',()=>{
 const folder=fs.mkdtempSync(path.join(os.tmpdir(),'opencode','clean-offline-'));
 try{const filename=path.join(folder,'离线学习示例.html');fs.writeFileSync(filename,"<!doctype html><style>p{color:#999}</style><p>以下截图与调用记录来自测试。</p><small id=\"note\"></small><script>function define(t){el('note').textContent=t.note||'';}</script>");
 cleanOfflinePages(folder);cleanOfflinePages(folder);const html=fs.readFileSync(filename,'utf8');assert.equal(html.includes('<small'),false);assert.equal(html.includes('以下截图与调用记录'),false);assert.equal((html.match(/const conciseTeachingText=/g)||[]).length,1);assert.equal(html.includes("el('note')"),false);
 }finally{fs.rmSync(folder,{recursive:true,force:true})}
});
test('UI markup has controls and dictionaries without guidance paragraphs',()=>{
 const html=fs.readFileSync('public/repair-live.html','utf8');
 for(const id of ['taskMode','start','modelLearningPaths','generationChain','glossaryDialog','commandDictionaryDialog','saveDialog'])assert.ok(html.includes('id="'+id+'"'));
 for(const text of ['不一定是最终成品','词典中的用法示例不是','以下概念尺寸由各条路径共用','每张8MB','referenceHelp','referenceOptional'])assert.equal(html.includes(text),false,text);
 const view=fs.readFileSync('public/learning-view.js','utf8');assert.equal(view.includes('当前包含多个独立构造体'),false);assert.equal(view.includes('当前显示上一次尝试的中断记录'),false);
});

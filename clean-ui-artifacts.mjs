import fs from 'node:fs';
import path from 'node:path';
import {conciseTeachingText} from './public/glossary.js';

export function cleanOfflinePages(folder){
  for(const name of ['离线演示.html','离线学习示例.html','离线指令学习.html','离线建模路径比较.html']){
    const filename=path.join(folder,name);if(!fs.existsSync(filename))continue;
    let html=fs.readFileSync(filename,'utf8');
    html=html.replace("el('note').textContent=t.note||'';",'');
    html=html.replace(/<small(?:\s[^>]*)?>[\s\S]*?<\/small>/g,'');
    html=html.replace(/<p(?:\s[^>]*)?>[^<]*(?:以下截图与调用记录来自|调用发生在两次截图|已完成的真实测试记录|此页可完全离线|此页可离线|点击查看实际执行阶段|选择步骤查看形态变化|点击词条查看解释)[^<]*<\/p>/g,'');
    if(!html.includes('const conciseTeachingText='))html=html.replace('<script>','<script>\nconst conciseTeachingText='+conciseTeachingText.toString()+';\n');
    html=html.replaceAll('textContent=s.explanation','textContent=conciseTeachingText(s.explanation)');
    html=html.replaceAll('textContent=conciseTeachingText(s.explanation)',"textContent=['result','input','iteration'].includes(s.kind)?'':conciseTeachingText(s.explanation)");
    html=html.replaceAll("['容易误解的地方',c.note]","['用法要点',conciseTeachingText(c.note)]");
    html=html.replaceAll('用法示意：不是当前任务的执行记录','示例').replaceAll('用法示意（不是这次任务的执行记录）','示例').replaceAll('相近手动操作（供练习）','手动操作');
    html=html.replaceAll('本快照没有新的已记录建模调用。','暂无新指令').replaceAll('旧步骤没有指令记录，无法补推。','暂无记录');
    html=html.replaceAll('这是结果快照，没有新的建模调用。','暂无新指令');
    html=html.replaceAll('汇报备用/first-approved.png','汇报备用/01_半圆外壳_修复结果.png').replaceAll('汇报备用/folded-result.png','汇报备用/02_折角盒_修复结果.png');
    if(!html.includes('/* clean-ui */'))html=html.replace('</style>','/* clean-ui */body,p,small,figcaption{color:#24372c}body{background:#f5f7f3}p:empty{display:none}article,aside,figure{border-color:#e0e6df}button{color:#24372c}a{color:#315f83}</style>');
    for(const match of html.matchAll(/<script>([\s\S]*?)<\/script>/g))new Function(match[1]);
    fs.writeFileSync(filename,html);
  }
}

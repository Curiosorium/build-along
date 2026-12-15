import fs from 'node:fs';
import path from 'node:path';

export function codexInput(parts,root){
  return (parts||[]).map(part=>{
    if(part.type==='text'&&typeof part.text==='string')return {type:'text',text:part.text};
    if(part.type==='localImage'){
      if(typeof part.path!=='string'||!path.isAbsolute(part.path))throw Error('图片必须来自本次上传的本地文件');
      const relative=path.relative(root,part.path);if(relative==='..'||relative.startsWith('..'+path.sep)||path.isAbsolute(relative)||!fs.statSync(part.path).isFile())throw Error('图片路径不在工作台目录内');
      return {type:'localImage',path:part.path};
    }
    throw Error('不支持的模型输入类型：'+part.type);
  });
}

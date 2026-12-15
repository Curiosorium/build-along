import fs from 'node:fs';
import path from 'node:path';
import {modelHash} from './image-model.mjs';
export const MODEL_FILES=['construction.py','plan.json','manifest.json','CAPABILITY.md'];
export function modelFlowHash(files){return modelHash(MODEL_FILES.map(name=>[name,files[name]]))}
export function scanModelFlows(base){
  const root=path.join(base,'图片建模流程');if(!fs.existsSync(root))return [];
  const flows=[];
  for(const entry of fs.readdirSync(root,{withFileTypes:true})){const id=entry.name;if(!entry.isDirectory()||!/^[a-zA-Z0-9_-]{1,80}$/.test(id))continue;const versions=fs.readdirSync(path.join(root,id)).filter(name=>/^v\d+\.\d+\.\d+$/.test(name)).sort((a,b)=>b.localeCompare(a,undefined,{numeric:true}));
    for(const version of versions)try{const folder=path.join(root,id,version),bundle=JSON.parse(fs.readFileSync(path.join(folder,'model-flow.json'),'utf8'));const files=Object.fromEntries(MODEL_FILES.map(name=>[name,fs.readFileSync(path.join(folder,name),'utf8')]));if(modelFlowHash(files)!==bundle.hash||bundle.id!==id||'v'+bundle.version!==version)continue;flows.push({id,name:bundle.name,version:bundle.version,path:folder,hash:bundle.hash,objectType:bundle.objectType,...(bundle.learningPath?{learningPath:bundle.learningPath}:{})});break}catch{}
  }return flows;
}
export function commitModelFlow(base,bundle,approval){
  if(approval?.approved!==true||approval.expectedHash!==bundle.hash||modelFlowHash(bundle.files)!==bundle.hash)throw Error('需要明确同意当前通过验收的建模流程');
  if(!/^[a-zA-Z0-9_-]{1,80}$/.test(bundle.id)||!/^\d+\.\d+\.\d+$/.test(bundle.version))throw Error('建模流程标识无效');
  const destination=path.join(base,'图片建模流程',bundle.id,'v'+bundle.version);
  if(fs.existsSync(destination)){const existing=JSON.parse(fs.readFileSync(path.join(destination,'model-flow.json'),'utf8'));const files=Object.fromEntries(MODEL_FILES.map(name=>[name,fs.readFileSync(path.join(destination,name),'utf8')]));if(modelFlowHash(files)!==existing.hash)throw Error('已有建模版本内容变化，不能覆盖');if(existing.hash===bundle.hash)return {path:destination,id:bundle.id,version:bundle.version};throw Error('同版本建模流程已存在，不能覆盖')}
  const staging=destination+'.pending-'+Date.now();fs.mkdirSync(staging,{recursive:true});try{for(const file of MODEL_FILES)fs.writeFileSync(path.join(staging,file),bundle.files[file]);fs.writeFileSync(path.join(staging,'model-flow.json'),JSON.stringify(bundle,null,2));fs.writeFileSync(path.join(staging,'approval.json'),JSON.stringify({approvedAt:new Date().toISOString(),hash:bundle.hash}));fs.renameSync(staging,destination)}catch(error){fs.rmSync(staging,{recursive:true,force:true});throw error}return {path:destination,id:bundle.id,version:bundle.version};
}

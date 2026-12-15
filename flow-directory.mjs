import fs from 'node:fs';
import path from 'node:path';
import {FLOW_FILES,makeBundle,parseBundle,sha256} from './flow-bundle.mjs';

export function readDirectoryFlow(folder){
  const files=Object.fromEntries(FLOW_FILES.map(name=>[name,fs.readFileSync(path.join(folder,name),'utf8')]));
  const history=JSON.parse(fs.readFileSync(path.join(folder,'history.json'),'utf8'));
  const integrity=JSON.parse(fs.readFileSync(path.join(folder,'integrity.json'),'utf8'));
  const bundle=makeBundle(files,history);if(bundle.integrity.packageHash!==integrity.packageHash)throw Error('本地流程内容已变化，指纹不匹配');
  return parseBundle(Buffer.from(JSON.stringify(bundle)));
}
export function scanDirectory(folder){
  if(!fs.existsSync(folder))return [];
  const found=[];
  function add(location){try{const bundle=location.endsWith('.repairflow.json')?parseBundle(fs.readFileSync(location)):readDirectoryFlow(location);found.push({key:sha256(path.resolve(location)),path:location,bundle})}catch{}}
  for(const item of fs.readdirSync(folder,{withFileTypes:true})){
    if(item.name.includes('.pending-'))continue;
    const location=path.join(folder,item.name);
    if(item.isFile()&&item.name.endsWith('.repairflow.json'))add(location);
    if(item.isDirectory()){
      if(fs.existsSync(path.join(location,'manifest.json')))add(location);
      else for(const version of fs.readdirSync(location,{withFileTypes:true}))if(version.isDirectory()&&/^v\d+\.\d+\.\d+$/.test(version.name))add(path.join(location,version.name));
    }
  }
  found.sort((a,b)=>{const va=a.bundle.manifest.version.split('.').map(Number),vb=b.bundle.manifest.version.split('.').map(Number);return a.bundle.manifest.id.localeCompare(b.bundle.manifest.id)||vb[0]-va[0]||vb[1]-va[1]||vb[2]-va[2]});
  const latest=new Map();for(const entry of found)if(!latest.has(entry.bundle.manifest.id))latest.set(entry.bundle.manifest.id,entry);
  return [...latest.values()];
}
export function flowSummary(entry){const b=entry.bundle;return {key:entry.key,id:b.manifest.id,name:b.manifest.name,version:b.manifest.version,description:b.manifest.description||'',preconditions:b.manifest.preconditions||[],packageHash:b.integrity.packageHash,historyCount:b.history.length}}

export function commitFlow(folder,bundle,approval){
  if(approval?.approved!==true||approval?.expectedHash!==bundle.integrity.packageHash)throw Error('需要人工明确同意，且内容必须与待保存版本一致');
  parseBundle(Buffer.from(JSON.stringify(bundle)));
  const id=bundle.manifest.id,version=bundle.manifest.version;
  const destination=path.join(folder,id,'v'+version);
  if(fs.existsSync(destination)){
    const existing=readDirectoryFlow(destination);
    if(existing.integrity.packageHash===bundle.integrity.packageHash)return {path:destination,id,version,packageHash:bundle.integrity.packageHash};
    throw Error('目录中已有不同内容的同版本流程，请重新读取后生成新版本');
  }
  const staging=destination+'.pending-'+Date.now();fs.mkdirSync(staging,{recursive:true});
  try{
    for(const name of FLOW_FILES)fs.writeFileSync(path.join(staging,name),bundle.files[name]);
    fs.writeFileSync(path.join(staging,'history.json'),JSON.stringify(bundle.history,null,2));
    fs.writeFileSync(path.join(staging,'integrity.json'),JSON.stringify(bundle.integrity,null,2));
    fs.writeFileSync(path.join(staging,'approval.json'),JSON.stringify({approvedAt:new Date().toISOString(),approvedBy:'user',packageHash:bundle.integrity.packageHash},null,2));
    fs.renameSync(staging,destination);
  }catch(e){fs.rmSync(staging,{recursive:true,force:true});throw e}
  return {path:destination,id,version,packageHash:bundle.integrity.packageHash};
}

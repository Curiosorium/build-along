import crypto from 'node:crypto';
export const FLOW_FILES=['repair.py','acceptance.py','workflow.py','validation.py','workflow.json','manifest.json','CAPABILITY.md'];
export const sha256=data=>crypto.createHash('sha256').update(data).digest('hex');
export function packageHash(files){const hash=crypto.createHash('sha256');for(const name of FLOW_FILES){if(typeof files[name]!=='string')throw Error('流程包缺少 '+name);hash.update(name);hash.update(files[name]);}return hash.digest('hex')}
export function makeBundle(files,history=[]){const manifest=JSON.parse(files['manifest.json']);return {format:'gouxu.repair-flow',formatVersion:1,manifest,files,history,integrity:{packageHash:packageHash(files),fileHashes:Object.fromEntries(FLOW_FILES.map(name=>[name,sha256(files[name])]))}}}
export function parseBundle(bytes){
  let bundle;try{bundle=JSON.parse(bytes.toString('utf8'))}catch{throw Error('流程文件不是有效JSON，请上传下载得到的 .repairflow.json 文件')}
  if(bundle.format!=='gouxu.repair-flow'||bundle.formatVersion!==1)throw Error('流程包格式不兼容');
  const files=bundle.files;
  if(!files||Object.keys(files).some(name=>!FLOW_FILES.includes(name)))throw Error('流程包文件列表无效');
  if(FLOW_FILES.some(name=>typeof files[name]!=='string'||files[name].length>500000))throw Error('流程包代码缺失或过大');
  if(packageHash(files)!==bundle.integrity?.packageHash)throw Error('流程包校验失败：内容与指纹不一致');
  for(const name of FLOW_FILES)if(sha256(files[name])!==bundle.integrity.fileHashes?.[name])throw Error('流程文件校验失败：'+name);
  const manifest=JSON.parse(files['manifest.json']);
  if(!/^[a-zA-Z0-9_-]{1,80}$/.test(manifest.id||'')||!/^\d+\.\d+\.\d+$/.test(manifest.version||''))throw Error('流程名称或版本无效');
  if(JSON.stringify(bundle.manifest)!==JSON.stringify(manifest))throw Error('流程包清单不一致');
  if(!Array.isArray(bundle.history))throw Error('流程记录无效');
  return bundle;
}
export function nextVersion(version){const parts=version.split('.').map(Number);parts[2]++;return parts.join('.')}
export function updateBundle(input,report,taskId,filename,goal,update){
  const files={...input.files},manifest={...input.manifest,version:nextVersion(input.manifest.version)};
  const entry={taskId,inputFile:filename,goal,at:report.at,accepted:report.accepted,
    before:{closed:report.before.closed,nakedEdges:report.before.nakedEdges,faces:report.before.faces},
    after:{closed:report.after.closed,nakedEdges:report.after.nakedEdges,faces:report.after.faces,maxSampledDeviation:report.after.maxSampledDeviation},
    updateNote:update?.summary||'追加本次真实模型的修复及验收记录。'};
  files['manifest.json']=JSON.stringify({...manifest,validatedCases:input.history.length+1},null,2);
  files['CAPABILITY.md']+='\n\n## 验证记录 '+manifest.version+'\n'+entry.updateNote+'\n输入：'+filename+'；裸边 '+entry.before.nakedEdges+' → '+entry.after.nakedEdges+'；封闭：'+entry.after.closed+'。\n';
  return makeBundle(files,[...input.history,entry]);
}

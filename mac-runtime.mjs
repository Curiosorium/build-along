import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {findMacRhino} from './platform-runtime.mjs';

export function prepareMacRuntime(root,arch=process.arch){
  if(!['arm64','x64'].includes(arch))throw Error('不支持的Mac架构：'+arch);
  const filename=path.join(root,'app.config.json');
  const config=JSON.parse(fs.readFileSync(filename,'utf8').replace(/^\uFEFF/,''));
  const native=path.join(root,'runtime','darwin-'+arch);
  const codex=path.join(native,'codex/bin/codex');
  if(!fs.existsSync(codex))throw Error('Mac Codex运行文件缺失，请完整解压压缩包');
  function permissions(dir){for(const entry of fs.readdirSync(dir,{withFileTypes:true})){
    const file=path.join(dir,entry.name);if(entry.isDirectory()){permissions(file);continue}
    const fd=fs.openSync(file,'r'),header=Buffer.alloc(4);try{fs.readSync(fd,header,0,4,0)}finally{fs.closeSync(fd)}
    if(['cffaedfe','feedfacf','cafebabe','bebafeca'].includes(header.toString('hex')))fs.chmodSync(file,0o755);
  }}
  permissions(native);
  config.codexPath='./runtime/darwin-'+arch+'/codex/bin/codex';
  config.codexHome='./runtime/codex-home';
  if(!findMacRhino(config).installed){const other={...config,rhinoVersion:config.rhinoVersion===8?9:8};if(findMacRhino(other).installed){config.rhinoVersion=other.rhinoVersion;console.log('自动使用已安装的Rhino '+config.rhinoVersion)}}
  fs.writeFileSync(filename,JSON.stringify(config,null,2)+'\n');
  return findMacRhino(config);
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  try{
    if(process.platform!=='darwin')throw Error('此启动入口用于macOS');
    const rhino=prepareMacRuntime(path.dirname(fileURLToPath(import.meta.url)));
    console.log('Mac '+process.arch+' / Rhino '+rhino.version);
    if(!process.argv.includes('--check')){
      if(!rhino.installed)throw Error('未找到Rhino应用，请先安装Rhino 8或9');
      if(!rhino.routerFound)throw Error('未找到Rhino MCP Router。请先在Rhino运行MCPConnect；Rhino 8需先用PackageManager安装Rhino-MCP-Platform。');
    }
  }catch(error){console.error(error.message);process.exitCode=1}
}

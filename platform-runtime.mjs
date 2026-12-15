import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

export function runtimeLayout(platform=process.platform,arch=process.arch){
  const arm=arch==='arm64';
  if(platform==='darwin')return {executable:'codex',triple:(arm?'aarch64':'x86_64')+'-apple-darwin',packageName:'codex-darwin-'+(arm?'arm64':'x64')};
  return {executable:'codex.exe',triple:(arm?'aarch64':'x86_64')+'-pc-windows-msvc',packageName:'codex-win32-'+(arm?'arm64':'x64')};
}
export function macRhinoLocations(config,env=process.env){
  const home=env.HOME||os.homedir();
  const bundles=config.rhinoVersion===8?['Rhino 8.app']:['Rhino 9.app','RhinoBETA.app','RhinoWIP.app'];
  const apps=bundles.map(bundle=>path.posix.join('/Applications',bundle));
  const routers=config.rhinoRouterPath?[config.rhinoRouterPath]:[
    ...(env.RHINO_MCP_HOME?[path.posix.join(env.RHINO_MCP_HOME,'ai/bin/rhino-mcp-router')]:[]),
    path.posix.join(home,'Library/Application Support/McNeel/Rhinoceros/ai/bin/rhino-mcp-router'),
    path.posix.join(home,'.config/McNeel/Rhinoceros/ai/bin/rhino-mcp-router')
  ];
  return {apps,routers};
}
export function findMacRhino(config,env=process.env,exists=fs.existsSync){
  const {apps,routers}=macRhinoLocations(config,env);
  const folder=apps.find(exists)||apps[0],router=routers.find(exists)||routers[0];
  return {version:config.rhinoVersion,folder,exe:folder,installed:exists(folder),router,routerFound:exists(router)};
}
export function browserCommand(url,platform=process.platform){
  if(platform==='darwin')return {command:'/usr/bin/open',args:[url]};
  return {command:'cmd.exe',args:['/c','start','',url]};
}

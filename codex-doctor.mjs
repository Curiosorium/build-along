import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {loadConfig,findCodex,findRhino,APP_ID} from './runtime-config.mjs';
const root=path.dirname(fileURLToPath(import.meta.url));
try{
  const config=loadConfig(root),binary=findCodex(config),rhino=findRhino(config);
  console.log('工作台：'+root);console.log('后台：'+config.engineMode);console.log('Node：'+process.version);
  if(binary){const version=spawnSync(binary.command,[...binary.args,'--version'],{encoding:'utf8',windowsHide:true,timeout:10000});console.log('Codex：'+(version.stdout?.trim()||'未能读取版本'));console.log('入口：'+binary.command)}else console.log('[缺少] Codex CLI：请安装或设置codexPath');
  console.log('Rhino '+rhino.version+'：'+(rhino.installed?'找到程序':'未找到程序'));
  console.log('Rhino MCP Router：'+(rhino.routerFound?rhino.router:'未找到，请安装对应版本RhinoAI插件'));
  if(rhino.version===8)console.log('说明：Rhino 8参数可配置；此机器完整修复实测为Rhino 9，8需验证兼容插件。');
  console.log('模型：'+(config.codexModel||'继承Codex配置'));
  console.log('API：'+(config.codexBaseUrl||'继承Codex配置'));
  console.log('密钥：'+(config.codexBaseUrl?(process.env[config.codexApiKeyEnv]?'当前终端环境已设置':'当前终端未设置，启动时可隐藏输入'):'使用Codex登录配置'));
  const url='http://127.0.0.1:'+config.uiPort;
  try{const info=await(await fetch(url+'/api/app-info',{signal:AbortSignal.timeout(1500)})).json();if(info.appId!==APP_ID||path.resolve(info.root)!==config.root)throw Error('端口属于其他实例');const h=await(await fetch(url+'/api/health',{signal:AbortSignal.timeout(15000)})).json();console.log('运行中的后台：'+h.engineMode+' / '+(h.ready?'已就绪':'未就绪'));console.log('Rhino工具：'+(h.mcp?.rhino?.status||'未连接'));if(h.engineError)console.log('错误：'+h.engineError)}catch(e){console.log('本地服务：未连接（可双击启动修复演示.cmd）')}
}catch(e){console.error('配置检查失败：'+e.message);process.exitCode=1}

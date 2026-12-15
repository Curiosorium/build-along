import { pathToFileURL } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';
const install = process.env.STUDIO_OPENCODE_HOME || path.join(process.env.LOCALAPPDATA, 'Programs', '@opencode-aidesktop');
try {
  const chunks = path.join(install, 'resources', 'app.asar', 'out', 'main', 'chunks');
  const filename = fs.readdirSync(chunks).find(name => /^node-.*\.js$/.test(name));
  if(!filename) throw Error('未找到桌面版 OpenCode 后台模块，请检查安装路径或版本');
  const modulePath = path.join(chunks, filename);
  const { Server } = await import(pathToFileURL(modulePath).href);
  const listener = await Server.listen({ hostname: '127.0.0.1', port: Number(process.env.STUDIO_ENGINE_PORT || 4098), username: 'opencode', password: process.env.OPENCODE_SERVER_PASSWORD, cors: [] });
  console.log('STUDIO_ENGINE_READY');
  process.on('SIGTERM', async () => { await listener.stop(); process.exit(0); });
} catch (e) { console.error(e.stack || e.message); process.exit(1); }

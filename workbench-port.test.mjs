import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import {prepareWorkbenchPort} from './workbench-port.mjs';

test('two extracted copies select separate ports and reuse only their own instance',async()=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'opencode','workbench-port-'));
  let owner=path.join(root,'another-copy');
  const server=http.createServer((req,res)=>res.end(JSON.stringify({appId:'rhino-repair-workbench',root:owner})));
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const port=server.address().port;
  try{
    fs.writeFileSync(path.join(root,'app.config.json'),JSON.stringify({uiPort:port}));
    const moved=await prepareWorkbenchPort(root);
    assert.ok(moved.uiPort>port);assert.equal(moved.existing,false);
    assert.equal(JSON.parse(fs.readFileSync(path.join(root,'app.config.json'))).uiPort,moved.uiPort);
    owner=root;fs.writeFileSync(path.join(root,'app.config.json'),JSON.stringify({uiPort:port}));
    const existing=await prepareWorkbenchPort(root);
    assert.equal(existing.existing,true);assert.equal(existing.uiPort,port);
  }finally{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));fs.rmSync(root,{recursive:true,force:true})}
});

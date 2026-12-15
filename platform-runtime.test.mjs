import test from 'node:test';
import assert from 'node:assert/strict';
import {runtimeLayout,macRhinoLocations,findMacRhino,browserCommand} from './platform-runtime.mjs';

test('Mac runtimes select native Apple and Intel executables while retaining Windows naming',()=>{
  assert.equal(runtimeLayout('darwin','arm64').triple,'aarch64-apple-darwin');
  assert.equal(runtimeLayout('darwin','x64').triple,'x86_64-apple-darwin');
  assert.equal(runtimeLayout('darwin','arm64').executable,'codex');
  assert.equal(runtimeLayout('win32','x64').executable,'codex.exe');
  assert.deepEqual(browserCommand('http://localhost:8787/repair','darwin'),{command:'/usr/bin/open',args:['http://localhost:8787/repair']});
});
test('Mac finds Rhino BETA and a user-staged Router without Windows paths',()=>{
  const env={HOME:'/Users/demo'};
  const locations=macRhinoLocations({rhinoVersion:9},env);
  const existing=new Set(['/Applications/RhinoBETA.app',locations.routers[0]]);
  const rhino=findMacRhino({rhinoVersion:9},env,p=>existing.has(p));
  assert.equal(rhino.folder,'/Applications/RhinoBETA.app');assert.equal(rhino.routerFound,true);assert.equal(rhino.installed,true);
  assert.equal(macRhinoLocations({rhinoVersion:8},env).apps[0],'/Applications/Rhino 8.app');
  assert.deepEqual(macRhinoLocations({rhinoVersion:8,rhinoRouterPath:'/custom/router'},env).routers,['/custom/router']);
});

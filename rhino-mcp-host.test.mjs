import test from 'node:test';
import assert from 'node:assert/strict';
import {startRhinoMcpHost} from './rhino-mcp-host.mjs';

test('desktop MCP host authenticates clients and forwards real stdio JSON-RPC',async()=>{
  const fixture=`import readline from 'node:readline';readline.createInterface({input:process.stdin}).on('line',line=>{const m=JSON.parse(line);if(m.jsonrpc!=='2.0')process.exit(2);if('id' in m)console.log(JSON.stringify({jsonrpc:'2.0',id:m.id,result:{method:m.method,params:m.params}}))});`;
  const host=await startRhinoMcpHost({router:process.execPath,args:['--input-type=module','-e',fixture]},9);
  try{
    assert.equal(new URL(host.url).hostname,'127.0.0.1');
    assert.equal((await fetch(host.url)).status,401);
    const headers={authorization:'Bearer '+host.token,'content-type':'application/json'};
    assert.equal((await fetch(host.url,{headers:{...headers,origin:'https://example.com'}})).status,403);
    assert.equal((await fetch(host.url+'-unknown',{headers})).status,404);
    const response=await fetch(host.url,{method:'POST',headers,body:JSON.stringify({jsonrpc:'2.0',id:'client-id',method:'tools/list',params:{cursor:'next'}})});
    assert.deepEqual(await response.json(),{jsonrpc:'2.0',id:'client-id',result:{method:'tools/list',params:{cursor:'next'}}});
    const notification=await fetch(host.url,{method:'POST',headers,body:JSON.stringify({jsonrpc:'2.0',method:'notifications/initialized'})});
    assert.equal(notification.status,202);
  }finally{await host.stop()}
});

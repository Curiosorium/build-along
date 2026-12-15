import http from 'node:http';
import {randomBytes,timingSafeEqual} from 'node:crypto';
import {CodexRpc} from './codex-rpc.mjs';

async function waitForDocument(result){
  const text=result.content?.find(item=>item.type==='text')?.text;
  let slot;try{slot=JSON.parse(text).payload}catch{return}
  if(!slot?.slotId||!Number.isInteger(slot.port))return;
  const deadline=Date.now()+45000;
  while(Date.now()<deadline){
    try{
      const response=await fetch('http://127.0.0.1:'+slot.port+'/',{method:'POST',headers:{'content-type':'application/json'},signal:AbortSignal.timeout(2500),body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name:'get_context',arguments:{}}})});
      const body=await response.json();
      if(body.result?.content?.some(item=>{try{return !!JSON.parse(item.text).document}catch{return false}}))return;
    }catch{}
    await new Promise(resolve=>setTimeout(resolve,500));
  }
  throw Error('Rhino实例已启动，但45秒内文档接口未就绪：'+slot.slotId);
}

// Desktop Rhino belongs to the application host. Codex connects using the
// standard authenticated MCP HTTP transport and retains its own sandbox policy.
export async function startRhinoMcpHost(rhino,version,options={}){
  const token=randomBytes(32).toString('hex');
  const rpc=new CodexRpc(rhino.router,rhino.args||['--default-version',String(version)],{...options,jsonrpc:true});
  const streams=new Set();
  rpc.on('notification',message=>{for(const response of streams)response.write('event: message\ndata: '+JSON.stringify(message)+'\n\n')});
  rpc.on('request',message=>{
    if(!streams.size){rpc.reject(message.id,'No MCP client connected');return}
    for(const response of streams)response.write('event: message\ndata: '+JSON.stringify(message)+'\n\n');
  });
  const server=http.createServer(async(req,res)=>{
    const supplied=Buffer.from(req.headers.authorization||'');
    const expected=Buffer.from('Bearer '+token);
    if(supplied.length!==expected.length||!timingSafeEqual(supplied,expected)){res.writeHead(401);res.end();return}
    if(req.url!=='/mcp'){res.writeHead(404);res.end();return}
    if(req.headers.origin){res.writeHead(403);res.end();return}
    if(req.method==='GET'){
      res.writeHead(200,{'content-type':'text/event-stream','cache-control':'no-cache'});res.write(': connected\n\n');streams.add(res);req.on('close',()=>streams.delete(res));return;
    }
    if(req.method==='DELETE'){res.writeHead(200);res.end();return}
    if(req.method!=='POST'){res.writeHead(405);res.end();return}
    let id=null;
    try{
      let size=0;const chunks=[];
      for await(const chunk of req){size+=chunk.length;if(size>16*1024*1024)throw Error('MCP request too large');chunks.push(chunk)}
      const message=JSON.parse(Buffer.concat(chunks).toString('utf8'));id=message.id;
      if(message.jsonrpc!=='2.0'||Array.isArray(message))throw Error('Invalid MCP request');
      if(!message.method){rpc.send(message);res.writeHead(202);res.end();return}
      if(!Object.hasOwn(message,'id')){rpc.notify(message.method,message.params);res.writeHead(202);res.end();return}
      const result=await rpc.request(message.method,message.params,600000);
      if(message.method==='tools/call'&&message.params?.name==='spawn_slot')await waitForDocument(result);
      res.writeHead(200,{'content-type':'application/json'});res.end(JSON.stringify({jsonrpc:'2.0',id,result}));
    }catch(error){res.writeHead(200,{'content-type':'application/json'});res.end(JSON.stringify({jsonrpc:'2.0',id,error:{code:-32603,message:error.message}}))}
  });
  try{await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve)})}catch(error){await rpc.stop();throw error}
  return {url:'http://127.0.0.1:'+server.address().port+'/mcp',token,pid:rpc.child.pid,
    async stop(){for(const response of streams)response.end();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));await rpc.stop()}};
}

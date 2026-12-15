import {spawn} from 'node:child_process';
import readline from 'node:readline';
import {EventEmitter} from 'node:events';

export class CodexRpc extends EventEmitter{
  constructor(command,args,options={}){
    super();this.sequence=0;this.pending=new Map();this.closed=false;this.jsonrpc=options.jsonrpc===true;
    this.child=spawn(command,args,{cwd:options.cwd,env:options.env||process.env,windowsHide:true,stdio:['pipe','pipe','pipe']});
    this.child.stderr.on('data',data=>options.onStderr?.(data.toString().replace(/sk-[A-Za-z0-9_-]{8,}/g,'[redacted]')));
    const lines=readline.createInterface({input:this.child.stdout});
    lines.on('line',line=>{
      let message;try{message=JSON.parse(line)}catch{return}
      if(message.method){this.emit(Object.hasOwn(message,'id')?'request':'notification',message);return}
      const pending=this.pending.get(String(message.id));if(!pending)return;
      this.pending.delete(String(message.id));clearTimeout(pending.timer);
      if(message.error)pending.reject(Error(message.error.message||JSON.stringify(message.error)));else pending.resolve(message.result);
    });
    const closed=error=>{if(this.closed)return;this.closed=true;for(const pending of this.pending.values()){clearTimeout(pending.timer);pending.reject(error)}this.pending.clear();this.emit('closed',error)};
    this.child.on('error',e=>closed(e));this.child.on('exit',(code,signal)=>closed(Error('Codex后台退出 ('+(signal||code)+')')));
    this.child.stdin.on('error',()=>{});
  }
  send(message){if(this.closed)throw Error('Codex连接已关闭');this.child.stdin.write(JSON.stringify(this.jsonrpc?{jsonrpc:'2.0',...message}:message)+'\n')}
  request(method,params={},timeout=45000){return new Promise((resolve,reject)=>{const id=++this.sequence;const timer=setTimeout(()=>{this.pending.delete(String(id));reject(Error('Codex请求超时：'+method))},timeout);timer.unref();this.pending.set(String(id),{resolve,reject,timer});try{this.send({id,method,params})}catch(e){clearTimeout(timer);this.pending.delete(String(id));reject(e)}})}
  notify(method,params={}){this.send({method,params})}
  reply(id,result){this.send({id,result})}
  reject(id,message){this.send({id,error:{code:-32601,message}})}
  async stop(){if(this.closed)return;const exited=new Promise(resolve=>this.child.once('exit',resolve));this.child.stdin.end();await Promise.race([exited,new Promise(r=>setTimeout(r,2500))]);if(!this.closed)this.child.kill()}
}

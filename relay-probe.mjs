const base=(process.env.STUDIO_CODEX_BASE_URL||'https://ai.meowalive.com/v1').replace(/\/$/,'');
const key=process.env.STUDIO_CODEX_API_KEY;if(!key)throw Error('缺少临时测试环境变量STUDIO_CODEX_API_KEY');
const redact=value=>String(value).replaceAll(key,'[redacted]').replace(/sk-[A-Za-z0-9_-]{8,}/g,'[redacted]');
const headers={authorization:'Bearer '+key,'content-type':'application/json'};
async function request(route,body){const r=await fetch(base+route,{method:body?'POST':'GET',headers,body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(90000)});const text=await r.text();let json;try{json=JSON.parse(text)}catch{throw Error('非JSON响应 '+r.status+' '+redact(text.slice(0,200)))}if(!r.ok)throw Error('中转站 '+r.status+' '+redact(json.error?.message||JSON.stringify(json).slice(0,500)));return json}
const models=await request('/models');const ids=(models.data||[]).map(x=>x.id);const matches=ids.filter(x=>/6[._-]?1.*sol|sol.*6[._-]?1/i.test(x));console.log('MODEL_MATCHES',JSON.stringify(matches));
const model=matches.includes('gpt-6.1-sol')?'gpt-6.1-sol':matches[0]||'gpt-6.1-sol';
const response=await request('/responses',{model,input:'Only reply RELAY_READY. Do not call tools.',max_output_tokens:256,reasoning:{effort:'low'}});
const text=(response.output||[]).filter(x=>x.type==='message').flatMap(x=>(x.content||[]).filter(c=>c.type==='output_text').map(c=>c.text)).join('');console.log('RESPONSES',JSON.stringify({model:response.model,status:response.status,text:redact(text)}));
const tool=await request('/responses',{model,input:'Call compat_probe with value ready.',max_output_tokens:256,reasoning:{effort:'low'},tools:[{type:'function',name:'compat_probe',description:'Return a compatibility test argument. No action is executed.',parameters:{type:'object',properties:{value:{type:'string'}},required:['value'],additionalProperties:false},strict:true}],tool_choice:{type:'function',name:'compat_probe'}});
const call=(tool.output||[]).find(x=>x.type==='function_call');if(!call)throw Error('未返回工具调用');console.log('TOOL_CALL',JSON.stringify({name:call.name,arguments:call.arguments}));
const stream=await fetch(base+'/responses',{method:'POST',headers,body:JSON.stringify({model,input:'Only reply STREAM_READY.',stream:true,max_output_tokens:256,reasoning:{effort:'low'}}),signal:AbortSignal.timeout(90000)});
if(!stream.ok)throw Error('流式接口失败 '+stream.status+' '+redact((await stream.text()).slice(0,300)));
const reader=stream.body.getReader(),decoder=new TextDecoder();let buffer='',types=new Set();
for(;;){const {value,done}=await reader.read();if(done)break;buffer+=decoder.decode(value,{stream:true});let cut;while((cut=buffer.indexOf('\n'))>=0){const line=buffer.slice(0,cut).trim();buffer=buffer.slice(cut+1);if(line.startsWith('data:')&&!line.includes('[DONE]'))try{const item=JSON.parse(line.slice(5));if(item.type)types.add(item.type)}catch{}}}
if(!types.has('response.completed'))throw Error('流式响应缺少response.completed');console.log('STREAM_EVENTS',JSON.stringify([...types]));console.log('PASS relay Responses, function calling and streaming.');

import {commandById} from './command-dictionary.js';
const el=(tag,value,cls)=>{const node=document.createElement(tag);if(value!==undefined)node.textContent=value;if(cls)node.className=cls;return node};
export function renderStepCommands(container,step){
  container.replaceChildren();const data=step.instructions;
  container.append(el('h3','本步实际指令'));
  if(!data?.calls?.length){container.hidden=true;return}container.hidden=false;
  const preparationIds=new Set(['naked-edges','join-curves','try-plane','polyline-points','duplicate']);
  const preparation=el('details',undefined,'preparation-calls');const prepSummary=el('summary','');preparation.append(prepSummary);let prepCount=0;
  for(const [index,call]of data.calls.entries()){
    const card=el('article',undefined,'instruction-card');const heading=el('div',undefined,'instruction-heading');
    const dictionary=commandById(call.dictionaryId),link=el(dictionary?'a':'strong',(index+1)+'. '+(dictionary?.title||call.api));if(dictionary){link.href='#command='+call.dictionaryId;link.dataset.command=call.dictionaryId;link.className='command-link'}heading.append(link,el('span',call.kind==='rhino_command'?'Rhino命令调用':'代码调用'));
    card.append(heading,el('code',call.api));if(call.status==='raised')card.append(el('p',call.error,'instruction-error'));
    if(call.commandText){card.append(el('h4','Rhino 命令'));card.append(el('pre',call.commandText));if(call.commandTruncated)card.append(el('small','命令已截断'))}
    const details=el('details');details.append(el('summary','实际代码与参数'));
    const pre=el('pre',call.code);pre.setAttribute('data-no-terms','');details.append(pre);
    if(call.codeTruncated)details.append(el('p','代码已截断'));
    details.append(el('p','位置：'+call.source.file+':'+call.source.line+(call.source.endLine!==call.source.line?'–'+call.source.endLine:'')));
    const hash=el('small','源码指纹：'+call.source.sha256.slice(0,12));hash.title=call.source.sha256;details.append(hash);
    details.append(el('pre',JSON.stringify({位置参数:call.arguments,命名参数:call.keywordArguments||{}},null,2)));
    if(call.status==='returned')details.append(el('pre',JSON.stringify({返回:call.result},null,2)));
    const copy=el('button','复制代码片段');copy.type='button';copy.disabled=call.codeTruncated===true;copy.onclick=async()=>{try{await navigator.clipboard.writeText(call.code);copy.textContent='已复制'}catch{copy.textContent='请展开后选择代码复制'}};details.append(copy);card.append(details);
    if(preparationIds.has(call.dictionaryId)&&call.status!=='raised'){preparation.append(card);prepCount++}else container.append(card);
  }
  if(prepCount){prepSummary.textContent='准备与检查 · '+prepCount;container.append(preparation)}
  if(data.omitted)container.append(el('p','另有 '+data.omitted+' 次调用'));
}

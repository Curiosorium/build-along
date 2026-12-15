import {checkResult,operationMetric} from './flow-details.js';
export function flowState(task,workflow){
  const declared=Number(workflow?.maxIterations??3),maximum=Math.max(1,Math.min(3,Number.isFinite(declared)?Math.trunc(declared):3));
  const trace=task?.report?.trace||[];
  const result={maximum,rounds:trace.length,retried:trace.length>1,nodes:{diagnose:'idle',repair:'idle',test:'idle',decision:'idle',retry:'idle',finish:'idle',stop:'idle'},edges:{}};
  if(!task)return result;
  const n=result.nodes,p=task.progress?.stage;
  if(task.diagnosis||['diagnosed','repairing','validating','complete','stopped'].includes(p))n.diagnose='done';
  else if(task.status==='running'&&task.events?.some(e=>e.title?.startsWith('rhino_run_python')))n.diagnose='active';
  if(p==='repairing'){n.repair='active';result.edges.toRepair='active';}
  if(p==='validating'){n.repair='done';n.test='active';result.edges.toRepair='done';result.edges.toTest='active';}
  const accepted=task.report?.accepted??(p==='complete'?true:p==='stopped'?false:undefined);
  if(accepted!==undefined){n.diagnose='done';n.repair='done';n.test=accepted?'done':'failed';n.decision=accepted?'done':'failed';result.edges.toRepair='done';result.edges.toTest='done';result.edges.toDecision=accepted?'done':'failed';
    if(accepted){n.finish='done';result.edges.accept='done'}else{n.retry='failed';n.stop='failed';result.edges.reject='failed';result.edges.stop='failed'}
    if(result.retried){result.edges.loop='done';n.retry=accepted?'done':'failed';}
  }
  if((task.status==='error'||task.status==='interrupted')&&accepted===undefined){n.stop='failed';}
  return result;
}

export function drawFlow(container,task,source){
  if(!source?.workflow){container.hidden=true;container.replaceChildren();delete container.dataset.renderKey;return}
  const details=source.details||{operations:[{id:'custom',label:'读取修复程序定义',api:'repair.py',kind:'custom'}],checks:[{id:'custom',label:'读取验收程序定义',rule:'acceptance.py'}],guards:[]};
  const state=flowState(task,source.workflow),key=JSON.stringify([source.filename,source.version,state,details,task?.report?.after,task?.diagnosis]);
  container.hidden=false;if(container.dataset.renderKey===key)return;container.dataset.renderKey=key;
  const top=document.createElement('div');top.className='flow-graph-bar';
  const filename=document.createElement('span');filename.textContent=source.filename||'workflow.json';filename.title=source.filename||'workflow.json';
  const meta=document.createElement('span');meta.textContent=(source.version?'v'+source.version+' · ':'')+(state.rounds?state.rounds+' / '+state.maximum+' 轮':'≤ '+state.maximum+' 轮');top.append(filename,meta);
  const NS='http://www.w3.org/2000/svg';
  const element=(tag,attributes={})=>{const el=document.createElementNS(NS,tag);for(const [name,value]of Object.entries(attributes))el.setAttribute(name,value);return el};
  const count=Math.max(details.operations.length,details.checks.length,3),topY=36,groupHeight=68+count*46,bottom=topY+groupHeight,centerY=topY+groupHeight*.45,retryY=centerY+110,loopY=Math.max(bottom+40,retryY+45),height=loopY+24;
  const svg=element('svg',{viewBox:`0 0 1120 ${height}`,class:'flow-diagram detailed',role:'img','aria-label':'上传程序的具体修复操作、验收判据和循环'});
  svg.style.height=Math.max(290,Math.min(420,height))+'px';
  const defs=element('defs');
  for(const name of ['idle','active','done','failed']){const marker=element('marker',{id:'fg-arrow-'+name,viewBox:'0 0 8 8',refX:7,refY:4,markerWidth:6,markerHeight:6,orient:'auto-start-reverse'});marker.append(element('path',{d:'M1 1L7 4L1 7',class:'arrow-head '+name}));defs.append(marker)}svg.append(defs);
  function edge(name,d){const status=state.edges[name]||'idle';const el=element('path',{d,class:'flow-edge '+status,'data-edge':name,'marker-end':'url(#fg-arrow-'+status+')'});svg.append(el)}
  edge('toTest',`M336 ${centerY}H416`);edge('toDecision',`M736 ${centerY}H820`);edge('accept',`M920 ${centerY}H982`);
  edge('reject',`M870 ${centerY+32}V${retryY-32}`);edge('stop',`M920 ${retryY}H982`);edge('loop',`M820 ${retryY}H778V${loopY}H176V${bottom}`);
  function label(value,x,y,cls='flow-label'){const el=element('text',{x,y,class:cls,'text-anchor':'middle'});el.textContent=value;svg.append(el)}
  function sourceText(item){return [item.source,item.helper].filter(Boolean).map(s=>`${s.file}:${s.line}\n${s.code}`).join('\n\n')}
   function group(name,x,title,file){const g=element('g',{class:'flow-node flow-group '+state.nodes[name],'data-node':name});g.append(element('rect',{x,y:topY,width:320,height:groupHeight,rx:10}));const t=element('text',{x:x+14,y:topY+24,class:'group-title'});t.textContent=title;g.append(t);svg.append(g);return g}
  const repair=group('repair',16,'具体修改','repair.py'),testing=group('test',416,'验收判据','acceptance.py + validation.py');
  function row(parent,x,index,item,subtitle,metric,passed,isCheck){
    const y=topY+40+index*46,g=element('g',{class:'detail-row'+(passed===true?' checked':passed===false?' rejected':''),[isCheck?'data-check':'data-operation']:item.id});
    g.append(element('rect',{x:x+10,y,width:300,height:40,rx:5}));
    const title=element('text',{x:x+20,y:y+16,class:'detail-title'});const max=metric?14:19;title.textContent=item.label.length>max?item.label.slice(0,max-1)+'…':item.label;
    const sub=element('text',{x:x+20,y:y+32,class:'detail-rule'});sub.textContent=subtitle.length>42?subtitle.slice(0,41)+'…':subtitle;
    g.append(title,sub);
    if(metric){const m=element('text',{x:x+300,y:y+16,class:'detail-metric','text-anchor':'end'});m.textContent=metric;g.append(m)}
    const tip=element('title');tip.textContent=item.label+'\n'+subtitle+'\n\n'+sourceText(item);g.append(tip);parent.append(g);
  }
  details.operations.forEach((op,index)=>{const shown=op.when==='planar_boundary'&&task?.diagnosis?.allBoundariesPlanar===false?{...op,label:'共面分支：平面封口'}:op;row(repair,16,index,shown,op.api||'',operationMetric(op,task),null,false)});
  details.checks.forEach((check,index)=>{const actual=checkResult(check,task?.report);row(testing,416,index,check,check.rule||'',actual.value,actual.pass,true)});
  function node(name,x,y,title){const g=element('g',{class:'flow-node '+state.nodes[name],'data-node':name});g.append(element('rect',{x,y,width:122,height:56,rx:8}));const t=element('text',{x:x+61,y:y+33,class:'node-title','text-anchor':'middle'});t.textContent=title;g.append(t);svg.append(g)}
  node('finish',982,centerY-28,'完成');node('stop',982,retryY-28,'回退 / 停止');
  function diamond(name,cx,cy,title){const g=element('g',{class:'flow-node decision '+state.nodes[name],'data-node':name});g.append(element('path',{d:`M${cx} ${cy-32}L${cx+47} ${cy}L${cx} ${cy+32}L${cx-47} ${cy}Z`}));const t=element('text',{x:cx,y:cy+5,class:'node-title','text-anchor':'middle'});t.textContent=title;g.append(t);svg.append(g)}
  diamond('decision',870,centerY,'全部通过？');diamond('retry',870,retryY,'可继续？');
  label('是',951,centerY-10);label('否',886,centerY+59);label('否',951,retryY-10);label('重试',475,loopY-10);
  container.replaceChildren(top,svg);
}

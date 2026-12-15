import {linkTerms} from './glossary.js';
import {renderStepCommands} from './step-commands.js';

export function renderStepDetail(container,task,step){
  container.replaceChildren();
  const base=(task.kind==='image-model'?'/api/image-model':'/api/folder-repair')+'/tasks/'+encodeURIComponent(task.id)+'/';
  if(step.metrics){
    const metrics=document.createElement('p');metrics.className='step-detail-metrics';
    metrics.textContent='面数 '+step.metrics.faces+' · 裸边 '+step.metrics.nakedEdges+' · '+(step.metrics.closed?'封闭':'未封闭');container.append(metrics);linkTerms(metrics);
  }
  if(step.model){
    const download=document.createElement('a');download.className='step-detail-download';download.textContent='下载这一步的构造模型';download.href=base+step.model;container.append(download);
  }
  const commands=document.createElement('section');commands.className='step-commands';commands.setAttribute('aria-label','本步指令');commands.setAttribute('data-no-terms','');
  renderStepCommands(commands,step);container.append(commands);
}

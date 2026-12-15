import {conciseTeachingText} from './glossary.js';
const node=(tag,value)=>{const element=document.createElement(tag);if(value!==undefined)element.textContent=value;return element};
export function drawLearningPaths(container,plan,selected,{disabled=false,onChange=()=>{}}={}){
  container.replaceChildren();const paths=plan.learningPaths||[];
  if(!paths.length){return}
  for(const [index,path]of paths.entries()){
    const card=node('label');card.className='learning-path-card';const heading=node('div');heading.className='path-card-heading';
    const input=document.createElement('input');input.type='radio';input.name='learningPath';input.value=path.id;input.checked=selected===path.id;input.disabled=disabled;input.onchange=()=>onChange(path.id);
    heading.append(input,node('strong',String.fromCharCode(65+index)+' · '+path.title));card.append(heading,node('p',conciseTeachingText(path.principle)));
    for(const [title,items]of [['学习重点',path.learningGoals],['方法特点',path.advantages],['操作要点',path.tradeoffs]]){const values=items.map(conciseTeachingText).filter(Boolean);if(!values.length)continue;card.append(node('h4',title));const list=node('ul');for(const item of values)list.append(node('li',item));card.append(list)}
    const instructions=node('div');instructions.className='path-instructions';instructions.append(node('small','核心操作：'));
    for(const item of path.coreInstructions){const link=node('a',item.title);link.href='#command='+item.id;link.dataset.command=item.id;link.className='command-link';instructions.append(link,document.createTextNode(' '))}
    card.append(instructions);container.append(card);
  }
}
export function drawPathSteps(container,plan,selected){
  container.replaceChildren();const path=plan.learningPaths?.find(path=>path.id===selected);
  const steps=path?path.steps:plan.learningPaths?.length?[]:plan.steps;
  if(!steps.length){return}
  for(const step of steps)container.append(node('li',step.title+'：'+conciseTeachingText(step.explanation)));
}
export function drawPathResults(container,task,testing=false){
  const results=task?.relatedPaths||[];container.hidden=results.length<2;
  if(container.hidden){delete container.dataset.key;return}
  const key=JSON.stringify(results);if(container.dataset.key===key)return;container.dataset.key=key;container.replaceChildren(node('h3','路径对比'));
  const grid=node('div');grid.className='path-result-grid';
  for(const result of results){const card=node('article'),image=document.createElement('img');image.src=result.image;image.alt=result.path;const size=result.dimensionsMm;card.append(node('h4',result.path),image,node('p','宽 '+size.width+' × 长/深 '+size.length+' × 高 '+size.height+' 毫米'));const open=node('a','查看这条路径的步骤');open.href='/repair?modelJob='+result.id+(testing?'&test=1':'');const download=node('a','下载该模型');download.href=result.model;card.append(open,document.createTextNode(' · '),download);grid.append(card)}container.append(grid);
}

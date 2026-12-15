// Generic data-only form renderer. No bookshelf field names or layouts live here.
export class ParameterForm {
  constructor(container,onChange){this.container=container;this.onChange=onChange;this.draft={};this.schema=null;}
  load(schema,values){this.schema=schema;this.draft=Object.fromEntries(Object.keys(schema.properties||{}).map(key=>[key,structuredClone(values[key])]));this.render();}
  clear(){this.schema=null;this.draft={};this.container.replaceChildren();}
  value(){return structuredClone(this.draft);}
  disabled(value){this.container.querySelectorAll('input,select,button,textarea').forEach(el=>el.disabled=value);}
  render(){this.container.replaceChildren();if(!this.schema)return;for(const [key,rule]of Object.entries(this.schema.properties||{}))this.container.append(this.node(rule,this.draft[key],[key]));}
  update(path,value){let target=this.draft;for(const key of path.slice(0,-1))target=target[key];target[path.at(-1)]=value;this.onChange();}
  element(tag,text,className){const el=document.createElement(tag);if(text!==undefined)el.textContent=text;if(className)el.className=className;return el;}
  initial(rule){if(Object.hasOwn(rule,'default'))return structuredClone(rule.default);if(rule.enum?.length)return rule.enum[0];if(rule.type==='object')return Object.fromEntries(Object.entries(rule.properties||{}).map(([key,r])=>[key,this.initial(r)]));if(rule.type==='array')return [];if(rule.type==='boolean')return false;if(['integer','number'].includes(rule.type))return rule.minimum??0;return '';}
  node(rule,value,path){
    const title=rule.title||String(path.at(-1));
    if(rule.type==='object'){
      const box=this.element('section',undefined,'parameter-group');box.append(this.element('h3',title));
      if(rule.description)box.append(this.element('p',rule.description,'small'));
      for(const [key,child]of Object.entries(rule.properties||{}))box.append(this.node(child,value[key],[...path,key]));return box;
    }
    if(rule.type==='array'){
      const box=this.element('section',undefined,'parameter-group');box.dataset.parameterPath=JSON.stringify(path);box.append(this.element('h3',title));
      if(rule.description)box.append(this.element('p',rule.description,'small'));
      if(!value.length)box.append(this.element('p','暂无条目，可按需求添加。','small'));
      value.forEach((item,index)=>{const row=this.element('div',undefined,'parameter-item');row.append(this.node(rule.items,item,[...path,index]));const remove=this.element('button','删除此项','array-action');remove.type='button';remove.onclick=()=>{const next=value.filter((_,i)=>i!==index);this.update(path,next);this.render();};row.append(remove);box.append(row);});
      const add=this.element('button','＋ 添加'+title,'array-action');add.type='button';add.onclick=()=>{if(value.length>=Math.min(rule.maxItems??30,30))return;this.update(path,[...value,this.initial(rule.items)]);this.render();};box.append(add);return box;
    }
    const block=this.element('div',undefined,'dynamic-field');const label=this.element('label',undefined,'field');label.append(this.element('span',title+(rule.unit?' / '+rule.unit:'')+(rule['x-execution']==='context'?'（背景）':'')));
    let input;
    if(Array.isArray(rule.enum)){
      input=this.element('select');for(const option of rule.enum){const el=this.element('option',String(option));el.value=JSON.stringify(option);input.append(el)}input.value=JSON.stringify(value);input.addEventListener('change',()=>this.update(path,JSON.parse(input.value)));
    }else if(rule.type==='boolean'){
      input=this.element('input');input.type='checkbox';input.checked=value;input.addEventListener('change',()=>this.update(path,input.checked));
    }else{
      input=this.element('input');const numeric=['integer','number'].includes(rule.type);input.type=numeric?'number':'text';input.value=value;
      if(numeric){input.step=rule.type==='integer'?'1':'any';if(typeof rule.minimum==='number')input.min=rule.minimum;if(typeof rule.maximum==='number')input.max=rule.maximum;}
      input.addEventListener('input',()=>this.update(path,numeric?(input.value===''?null:Number(input.value)):input.value));
    }
    input.id=path.length===1?String(path[0]):'param-'+path.join('-');input.dataset.parameterPath=JSON.stringify(path);input.setAttribute('aria-label',title);if(rule.description)input.title=rule.description;label.append(input);block.append(label);return block;
  }
}

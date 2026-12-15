export function extractJSON(text) {
  const clean = text.replace(/```(?:json)?/g, '').trim();
  const begin = clean.indexOf('{'), end = clean.lastIndexOf('}');
  if (begin < 0 || end < begin) throw Error('AI 未返回结构化规格。请展开执行记录查看原因。');
  return JSON.parse(clean.slice(begin, end + 1));
}
export function checkSpec(raw) {
  const limits = { width:[50,240],depth:[20,60],levels:[1,10],thickness:[1,5],clearance:[15,60],heightLimit:[50,300] };
  const result = JSON.parse(JSON.stringify(raw ?? {}));
  for (const [k,[min,max]] of Object.entries(limits)) {
    if(!raw || !['number','string'].includes(typeof raw[k]))throw Error(`规格 ${k} 缺失或类型不正确`);
    const n = Number(raw[k]);
    if (!Number.isFinite(n) || n < min || n > max) throw Error(`规格 ${k} 需在 ${min}–${max} 之间`);
    result[k] = n;
  }
  if (!Number.isInteger(result.levels)) throw Error('储物层数必须是整数');
  if (result.width <= 2 * result.thickness) throw Error('宽度需大于侧板厚度之和');
  const dividers = raw.dividers ?? [];
  if(!Array.isArray(dividers))throw Error('分隔布局必须是数组');
  const occupied = new Set();
  result.dividers = dividers.map(item=>{
    const level=Number(item?.level),segments=Number(item?.segments);
    if(!Number.isInteger(level)||level<1||level>result.levels)throw Error('分隔所在层必须在当前储物层范围内（自下而上从1开始）');
    if(!Number.isInteger(segments)||segments<2||segments>6)throw Error('每层分格数必须是2–6之间的整数');
    if(occupied.has(level))throw Error('同一层的分隔设置不能重复');
    occupied.add(level);
    if((result.width-(segments+1)*result.thickness)/segments<=0)throw Error('分隔后净宽不足，请减少分格数或板厚');
    return {level,segments};
  }).sort((a,b)=>a.level-b.level);
  return result;
}

// Validate a data-only subset of JSON Schema. Schema text is never executed.
export function checkParameterSchema(schema, parameters) {
  let count=0;
  function visit(rule,value,path,depth){
    if(depth>8||++count>200)throw Error('参数结构过于复杂，请缩小需求范围');
    if(!rule||typeof rule!=='object'||typeof rule.title!=='string')throw Error(`参数 ${path} 缺少中文名称`);
    const type=rule.type;
    if(type==='object'){
      if(!value||typeof value!=='object'||Array.isArray(value)||!rule.properties||typeof rule.properties!=='object')throw Error(`参数 ${path} 对象结构无效`);
      for(const key of Object.keys(value)){
        if(['__proto__','constructor','prototype'].includes(key))throw Error('参数名不允许使用保留字段');
        if(!Object.hasOwn(rule.properties,key))throw Error(`参数 ${path}.${key} 没有对应表单定义`);
        visit(rule.properties[key],value[key],path+'.'+key,depth+1);
      }
      for(const key of Object.keys(rule.properties))if(!Object.hasOwn(value,key))throw Error(`参数 ${path}.${key} 没有实际数值`);
    }else if(type==='array'){
      if(!Array.isArray(value)||!rule.items)throw Error(`参数 ${path} 数组结构无效`);
      value.forEach((item,index)=>visit(rule.items,item,path+'['+index+']',depth+1));
    }else if(type==='number'||type==='integer'){
      if(typeof value!=='number'||!Number.isFinite(value)||(type==='integer'&&!Number.isInteger(value)))throw Error(`参数 ${path} 数值类型不正确`);
    }else if(type==='string'||type==='boolean'){
      if(typeof value!==type)throw Error(`参数 ${path} 类型不正确`);
    }else throw Error(`参数 ${path} 的类型 ${type} 暂不支持`);
    if(Array.isArray(rule.enum)&&!rule.enum.some(item=>JSON.stringify(item)===JSON.stringify(value)))throw Error(`参数 ${path} 不在可选值中`);
    if(typeof value==='number'&&((typeof rule.minimum==='number'&&value<rule.minimum)||(typeof rule.maximum==='number'&&value>rule.maximum)))throw Error(`参数 ${path} 超出表单定义的范围`);
  }
  visit(schema,parameters,'parameters',0);
  return schema;
}

export function explicitParameters(schema,parameters,brief){
  checkParameterSchema(schema,parameters);
  const properties={},values={};
  for(const [key,rule]of Object.entries(schema.properties)){
    if(rule['x-execution']==='context')continue;
    if(typeof rule.sourceText!=='string'||!rule.sourceText.trim()||!brief.includes(rule.sourceText))throw Error(`参数“${rule.title}”没有对应的需求原文，请重新解析`);
    properties[key]=rule;values[key]=parameters[key];
  }
  return {schema:{...schema,properties},parameters:values};
}
export const EXECUTION_DEFAULTS={width:120,depth:32,levels:4,thickness:2,clearance:35,heightLimit:180,dividers:[]};

export function scopeReport(report,parameters){
  if(!report?.codegen)return report;
  const checks=[],referenceChecks=[...(report.referenceChecks||[])];
  for(const check of report.checks||[]){
    if(check.parameter&&!Object.hasOwn(parameters||{},check.parameter))referenceChecks.push({...check,scope:'reference',scopeNote:'系统默认参考项，不是用户提出的验收条件。'});
    else checks.push(check);
  }
  return {...report,checks,referenceChecks};
}

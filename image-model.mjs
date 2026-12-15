import crypto from 'node:crypto';
import {validateLearningPaths} from './learning-paths.mjs';

export function validateModelPlan(raw,options={}){
  const swappedAxis=Array.isArray(raw?.assumptions)?raw.assumptions.findIndex(value=>typeof value==='string'&&/\blength\b\s*(?:表示|代表|对应|=)[^，,；;。\n]*(?:左右|横向|X方向)/i.test(value)&&/\bwidth\b\s*(?:表示|代表|对应|=)[^，,；;。\n]*(?:前后|深度|总深|Y方向)/i.test(value)):-1;
  if(swappedAxis>=0){
    const dims=raw.dimensionsMm;
    raw={...raw,dimensionsMm:{...dims,width:dims.length,length:dims.width},assumptions:raw.assumptions.map((value,index)=>index===swappedAxis?'尺寸字段已按执行器约定规范：width为X方向左右宽度，length为Y方向前后深度；保持方案明确描述的物理尺寸不变。':value)};
  }
  const text=(value,label,max=2000)=>{if(typeof value!=='string'||!value.trim()||value.length>max)throw Error('建模方案缺少或包含无效字段：'+label);return value.trim()};
  const dimensionsMm={};for(const axis of ['length','width','height']){const value=raw?.dimensionsMm?.[axis];if(typeof value!=='number'||!Number.isFinite(value)||value<1||value>20000)throw Error('建议尺寸必须是1至20000毫米的数值');dimensionsMm[axis]=value}
  const strings=(values,label)=>{if(!Array.isArray(values)||values.length>24)throw Error('建模方案字段无效：'+label);return values.map(value=>text(value,label))};
  const paths=validateLearningPaths(raw.learningPaths,{required:options.requireLearningPaths===true});
  if(!Array.isArray(raw.parts)||!raw.parts.length||raw.parts.length>40)throw Error('建模方案必须包含部件');
  const steps=(raw.steps===undefined||Array.isArray(raw.steps)&&!raw.steps.length)&&paths.length?paths[0].steps:raw.steps;
  if(!Array.isArray(steps)||!steps.length||steps.length>30)throw Error('建模方案必须包含步骤');
  const result={title:text(raw.title,'名称',120),objectType:text(raw.objectType,'物体类型',120),summary:text(raw.summary,'建模说明'),dimensionsMm,dimensionBasis:'concept_assumption',assumptions:[...new Set(['未明确的绝对尺寸按概念建议值处理；无标尺图片不能作为精确测量依据。',...strings(raw.assumptions,'假设')])],parts:raw.parts.map(part=>({name:text(part.name,'部件名称',120),role:text(part.role,'部件角色',80),purpose:text(part.purpose,'部件作用')})),steps:steps.map(step=>({title:text(step.title,'步骤标题',120),explanation:text(step.explanation,'步骤说明')})),manualChecks:strings(raw.manualChecks,'人工检查')};
  if(paths.length)result.learningPaths=paths;
  return result;
}
export const modelHash=value=>crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');
export function modelPlanPrompt(reference,hint){
  const textOnly=reference?.source==='text_requirement';
  return `${textOnly?'根据用户的文字目标':'根据用户参考图和已归纳的图片特征'}，为完全不会建模的初学者提出从零创建可编辑Rhino概念模型的方案。只分析，不调用工具或修改文件。
用户说明：${hint||'请自动识别物体，并给出合理的概念建模方案。'}
${textOnly?'本次没有图片，不要编造看过的图片。':'图片归纳数据：'+JSON.stringify(reference.result)}
新手不需要先总结特征或准备3dm。你要推导合理的部件划分、建模步骤和默认尺寸。用户明确的尺寸优先采用，未提供的尺寸标明建议值；没有标尺时不宣称来自测量。使用毫米单位。描述可见或明确要求的外观，不编造精密内部机械，说明概念化与遮挡部分的假设。
尺寸轴约定固定：width是X方向左右宽度，length是Y方向前后长度/深度，height是Z方向高度。不要把length当成左右宽度；摘要、部件尺寸和assumptions必须使用同一约定。
只返回JSON：{"title":"方案名称","objectType":"物体类别","summary":"给初学者看的说明","dimensionsMm":{"length":120,"width":65,"height":40},"assumptions":["尺寸及隐藏部分的假设"],"parts":[{"name":"部件中文名称","role":"ASCII_role","purpose":"作用"}],"steps":[{"title":"一步操作","explanation":"通俗解释"}],"manualChecks":["需要人工核对的外观要求"]}。上面的尺寸仅是JSON格式示例，不是任何物体都用这个大小。`;
}

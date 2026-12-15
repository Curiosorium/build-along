import {commandById} from './public/command-dictionary.js';

const text=(value,label,max=1600)=>{if(typeof value!=='string'||!value.trim()||value.length>max)throw Error('教学路径字段无效：'+label);return value.trim()};
const texts=(values,label)=>{if(!Array.isArray(values)||!values.length||values.length>12)throw Error('教学路径需要'+label);return values.map(value=>text(value,label))};
const analysisIds=new Set(['try-plane','polyline-points','naked-edges','join-curves','duplicate','rhino-command','scale-transform','translation-transform','rotation-transform']);
export function validateLearningPaths(raw,{required=false}={}){
  if(raw===undefined&&!required)return [];
  if(!Array.isArray(raw)||raw.length<2||raw.length>3)throw Error('请提供2至3条可比较的教学建模路径');
  const paths=raw.map(item=>{
    if(!item||typeof item!=='object')throw Error('教学路径必须是有效对象');
    if(!/^[a-z][a-z0-9_-]{0,59}$/.test(item.id||''))throw Error('教学路径标识无效');
    if(!['assembly','boolean','surface','other'].includes(item.method))throw Error('教学路径方法无效');
    if(!Array.isArray(item.coreInstructionIds)||!item.coreInstructionIds.length||item.coreInstructionIds.length>8)throw Error('每条路径需要核心操作');
    const coreInstructionIds=[...new Set(item.coreInstructionIds)];
    if(coreInstructionIds.some(id=>!commandById(id)||analysisIds.has(id)))throw Error('教学路径核心操作须为已支持的建模操作');
    if(item.method==='boolean'&&!coreInstructionIds.some(id=>id.startsWith('boolean-')))throw Error('布尔路径必须包含实际布尔操作');
    if(!Array.isArray(item.steps)||!item.steps.length||item.steps.length>20)throw Error('教学路径缺少操作步骤');
    return {id:item.id,title:text(item.title,'名称',100),method:item.method,principle:text(item.principle,'建模思路'),learningGoals:texts(item.learningGoals,'学习目标'),advantages:texts(item.advantages,'适用优点'),tradeoffs:texts(item.tradeoffs,'注意点'),coreInstructionIds,coreInstructions:coreInstructionIds.map(id=>({id,title:commandById(id).title})),steps:item.steps.map(step=>({title:text(step.title,'步骤标题',120),explanation:text(step.explanation,'步骤解释')}))};
  });
  if(new Set(paths.map(item=>item.id)).size!==paths.length)throw Error('教学路径标识不能重复');
  if(new Set(paths.map(item=>item.method+':'+[...item.coreInstructionIds].sort().join(','))).size!==paths.length)throw Error('教学路径需要不同的核心方法，不能只改标题');
  return paths;
}
export function chooseLearningPath(plan,id){
  if(!plan.learningPaths?.length)return {...plan};
  const selected=plan.learningPaths.find(item=>item.id===id);if(!selected)throw Error('请先选择一条教学建模路径');
  return {...plan,selectedPathId:selected.id,selectedPath:selected,steps:selected.steps};
}
export function verifyPathEvidence(plan,report,learning){
  if(!plan.selectedPath)return;
  const selected=plan.selectedPath;
  if(report.teachingPath?.id!==selected.id||report.teachingPath?.coreOperationsObserved!==true)throw Error('实际执行尚未核对通过所选教学路径');
  if(learning?.context?.learningPath?.id!==selected.id)throw Error('步骤截图上下文不属于所选教学路径');
  const observed=new Set((learning?.steps||[]).flatMap(step=>(step.instructions?.calls||[]).filter(call=>call.source?.file==='construction.py'&&call.source?.sha256===report.sourceHash&&call.status==='returned'&&call.result!==null&&call.result!==false&&!(call.result&&typeof call.result==='object'&&call.result.count===0)).map(call=>call.dictionaryId)));
  if(selected.coreInstructionIds.some(id=>!observed.has(id)))throw Error('步骤记录缺少所选路径的核心指令，不能存为该教学路径');
}
export function learningPathsPrompt(){return `\n教学模式更新（优先于前文单一路径格式）：最终JSON保留共同目标、dimensionsMm、parts、assumptions和manualChecks，同时必须增加learningPaths，提供2至3条用于学生学习和比较的可行建模路径。它们达到同一目标、沿用同一尺寸与主要可见特征，不能把不同外形、不同功能或“快/慢、好/坏”当作路径差异。不要暗中替学生选择。\n书架等板式家具适合比较逐块建板件再装配，与建立整体体块再用布尔差集切出空间；曲面产品可以比较截面放样、曲面构造与实体切割等真正不同的方法。不能强迫不合适的物体使用某种算法。说明学习点、优点与局限，保持中立，不把其中一条说成唯一正确。\nlearningPaths格式：[{"id":"panels","title":"逐块板件构造","method":"assembly","principle":"先分别建立板件，再安排位置","learningGoals":["理解板厚和部件关系"],"advantages":["便于单独编辑部件"],"tradeoffs":["需要注意板件连接"],"coreInstructionIds":["box"],"steps":[{"title":"建立板件","explanation":"通俗说明"}]},{"id":"subtract","title":"整体体块减法","method":"boolean","principle":"从整体体块切出需要的空格","learningGoals":["理解布尔差集与实体空间"],"advantages":["突出减法思路"],"tradeoffs":["切割体、公差会影响结果"],"coreInstructionIds":["box","boolean-difference"],"steps":[{"title":"构造切割体","explanation":"通俗说明"}]}]。这里只是书架示例，要按当前物体给出真实可行的方法。method可选assembly、boolean、surface、other。coreInstructionIds是后续必须真正执行且返回可用结果的关键操作，不要填分析、解释或仅创建变换矩阵的步骤。\n可用核心指令标识：box,sphere,cylinder,circle,polyline,planar-brep,cap-planar,join-breps,boolean-difference,boolean-intersection,boolean-union,loft,sweep,pipe,corner-surface,edge-surface,patch,ruled-surface,extrude,fillet,offset,trim,split,apply-transform,to-brep,to-nurbs,flip。不同路径须有不同的核心方法，不要只换标题。根steps可保留第一条路径作为定义摘要，但执行前将由学生选择的路径覆盖。若无法给出两条可信路径，应如实说明约束，不能编造可执行承诺。`;}

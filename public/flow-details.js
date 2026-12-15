// Read-only, conservative recognition of known Rhino calls and actual check fields.
// Unknown code is left explicit; this is not a general Python program verifier.
function masked(source,hideStrings){
  const out=source.split('');let i=0;
  const blank=(a,b)=>{for(let j=a;j<b;j++)if(out[j]!=='\n'&&out[j]!=='\r')out[j]=' '};
  while(i<source.length){
    if(source[i]==='#'){let end=source.indexOf('\n',i);if(end<0)end=source.length;blank(i,end);i=end;continue}
    const quote=source[i];
    if(quote==='"'||quote==="'"){
      const triple=source.slice(i,i+3)===quote.repeat(3),start=i,width=triple?3:1;i+=width;
      while(i<source.length){if(source[i]==='\\'){i+=2;continue}if(source.slice(i,i+width)===quote.repeat(width)){i+=width;break}i++}
      if(hideStrings||triple)blank(start,i);continue;
    }i++;
  }return out.join('');
}
function evidence(source,index,file){const line=source.slice(0,index).split('\n').length;return {file,line,code:source.split('\n')[line-1]?.trim()||''}}
function locate(source,expression,file,strings=true){const match=expression.exec(masked(source,strings));return match?evidence(source,match.index,file):null}
export function analyzeFlowFiles(files={}){
  const repair=files['repair.py']||'',acceptance=files['acceptance.py']||'',validation=files['validation.py']||'';
  const operations=[];
  const call=(name)=>locate(repair,new RegExp('\\.'+name+'\\s*\\('),'repair.py');
  const push=(id,label,api,source,kind=id)=>{if(source)operations.push({id,label,api,source,kind})};
  push('join','接合可连接曲面','Brep.JoinBreps',call('JoinBreps'));
  push('merge','合并共面分面','Brep.MergeCoplanarFaces',call('MergeCoplanarFaces'));
  push('merge_all','合并全部共面分面','Brep.MergeAllCoplanarFaces',call('MergeAllCoplanarFaces'),'merge');
  const edges=call('DuplicateNakedEdgeCurves'),joined=call('JoinCurves');
  if(edges)push('boundary',joined?'提取并拼接裸边':'提取裸边',joined?'DuplicateNakedEdgeCurves · JoinCurves':'DuplicateNakedEdgeCurves',edges);
  const planar=call('TryGetPlane'),closed=locate(repair,/\.IsClosed\b/,'repair.py');
  if(planar)push('planarity',closed?'开口闭合且共面？':'开口是否共面？',closed?'IsClosed · TryGetPlane':'TryGetPlane',planar);
  const cap=call('CapPlanarHoles');
  push('cap','添加平面封口面','Brep.CapPlanarHoles',cap);
  if(cap){const lines=masked(repair,false).split('\n'),previous=lines[cap.line-2]||'',current=lines[cap.line-1]||'';
    if(/if\s+all\(.*TryGetPlane/.test(previous)||/if\s+supported\s+else/.test(current))operations.find(o=>o.id==='cap').when='planar_boundary';
  }
  push('planar_face','建立平面面片','Brep.CreatePlanarBreps',call('CreatePlanarBreps'),'cap');
  push('polyline','提取折线转折顶点','Curve.TryGetPolyline',call('TryGetPolyline'));
  push('edge_surface','沿边界建立补面','Brep.CreateEdgeSurface',call('CreateEdgeSurface'),'cap');
  push('corner_face','按转折顶点建立面片','Brep.CreateFromCornerPoints',call('CreateFromCornerPoints'),'cap');
  push('patch','拟合边界补面','Brep.CreatePatch',call('CreatePatch'),'cap');
  push('ruled','建立直纹补面','Surface.CreateRuledSurface',call('CreateRuledSurface'),'cap');
  push('trim','修剪曲面','Trim',call('Trim'));
  push('split','分割曲面','Split',call('Split'));
  operations.sort((a,b)=>a.source.line-b.source.line);
  if(!operations.length)operations.push({id:'custom',label:'自定义几何操作',api:'repair_step · 需查看源码',kind:'custom',source:locate(repair,/def\s+repair_step\s*\(/,'repair.py')});
  const checks=[];
  const titles=[...masked(acceptance,false).matchAll(/['"]title['"]\s*:\s*(['"])(.*?)\1/g)];
  for(let i=0;i<titles.length;i++){
    const match=titles[i],part=masked(acceptance,false).slice(match.index,titles[i+1]?.index??acceptance.length);
    const pass=part.match(/['"]pass['"]\s*:\s*([^\n,}]+)/)?.[1]?.trim()||'';
    let key='custom_'+i,label=match[2],rule=pass||'脚本条件，需查看源码',helper=null;
    if(/\[['"]valid['"]\]/.test(pass)){key='valid';label='几何有效';rule='每个 Brep 的 IsValid = True';helper=locate(validation,/\.IsValid\b/,'validation.py')}
    else if(/\[['"]closed['"]\]/.test(pass)){key='closed';label='形成封闭实体';rule='每个 Brep 的 IsSolid = True';helper=locate(validation,/\.IsSolid\b/,'validation.py')}
    else if(/\[['"]nakedEdges['"]\]/.test(pass)){key='naked';label='裸边数 = 0';rule='统计 Naked 边，结果必须为 0';helper=locate(validation,/EdgeAdjacency\.Naked/,'validation.py')}
    else if(/\[['"]originalPreserved['"]\]/.test(pass)){
      key='preserved';label='原有曲面保持（近似）';
      const factor=masked(validation,false).match(/maximum\s*<=\s*tolerance\s*\*\s*([\d.]+)/);
      rule=factor?'采样偏差 ≤ '+factor[1]+'×公差；包围盒、面积约束':'采样距离、包围盒、表面积检查';
      helper=locate(validation,/preserved\s*=/,'validation.py');
    }
    checks.push({id:key,label,rule,sourceTitle:match[2],source:evidence(acceptance,match.index,'acceptance.py'),helper});
  }
  if(!checks.length){
    const returnsEvaluate=locate(acceptance,/\bevaluate\s*\(/,'acceptance.py');
    if(returnsEvaluate){
      for(const [id,label,rule,pattern]of [['valid','几何有效','IsValid = True',/\.IsValid\b/],['closed','形成封闭实体','IsSolid = True',/\.IsSolid\b/],['naked','裸边数 = 0','Naked 边数量 = 0',/EdgeAdjacency\.Naked/],['preserved','原有曲面保持（近似）','采样距离、包围盒、表面积约束',/preserved\s*=/]]){
        const helper=locate(validation,pattern,'validation.py');if(helper)checks.push({id,label,rule,source:returnsEvaluate,helper});
      }
    }else checks.push({id:'custom',label:'自定义验收条件',rule:'未自动识别，请查看验收源码',source:locate(acceptance,/def\s+validate\s*\(/,'acceptance.py')});
  }
  const guards=[];
  if(locate(repair,/\.IsSolid\b/,'repair.py'))guards.push('已封闭对象跳过');
  return {operations,checks,guards,source:'program_calls'};
}

export function checkResult(check,report){
  if(!report)return {pass:null,value:''};
  const actual=report.customAcceptance?.checks?.find(c=>c.title===check.sourceTitle||c.name===check.sourceTitle);
  const a=report.after||{};let value='',pass=typeof actual?.pass==='boolean'?actual.pass:null;
  if(check.id==='valid'&&typeof a.valid==='boolean'){pass??=a.valid;value=a.valid?'True':'False'}
  if(check.id==='closed'&&typeof a.closed==='boolean'){pass??=a.closed;value=a.closed?'True':'False'}
  if(check.id==='naked'&&typeof a.nakedEdges==='number'){pass??=a.nakedEdges===0;value=String(a.nakedEdges)}
  if(check.id==='preserved'){if(typeof a.originalPreserved==='boolean')pass??=a.originalPreserved;value=typeof a.maxSampledDeviation==='number'?a.maxSampledDeviation.toFixed(4)+' mm':''}
  return {pass,value};
}
export function operationMetric(operation,task){
  const before=task?.report?.before,after=task?.report?.after;
  if(operation.when==='planar_boundary'&&task?.diagnosis?.allBoundariesPlanar===false)return '需共面边界';
  if(operation.kind==='join'&&before&&after)return before.objects+' → '+after.objects+' 个对象';
  if(['merge','cap'].includes(operation.kind)&&before&&after)return before.faces+' → '+after.faces+' 个面';
  if(operation.kind==='boundary'&&task?.diagnosis)return task.diagnosis.nakedEdges+' 条裸边';
  if(operation.kind==='planarity'&&task?.diagnosis)return task.diagnosis.planarClosedLoops+' 个平面环';
  return '';
}

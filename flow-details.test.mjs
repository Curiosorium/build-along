import {test} from 'node:test';
import assert from 'node:assert/strict';
import {analyzeFlowFiles,checkResult,operationMetric} from './public/flow-details.js';
const files={
  'repair.py':`"""Example only: Brep.MergeCoplanarFaces(fake)."""\n# Brep.MergeAllCoplanarFaces(fake)\ndef repair_step(breps,tolerance,iteration):\n    joined = Rhino.Geometry.Brep.JoinBreps(breps,tolerance)\n    edges = brep.DuplicateNakedEdgeCurves(True,False)\n    loops = Rhino.Geometry.Curve.JoinCurves(edges,tolerance)\n    supported = all(c.IsClosed and c.TryGetPlane(tolerance)[0] for c in loops)\n    return brep.CapPlanarHoles(tolerance)\n`,
  'acceptance.py':`from validation import evaluate\ndef validate(original,candidate,tolerance):\n    measured=evaluate(original,candidate,tolerance)\n    checks=[\n       {'title':'有效 Brep','pass':bool(measured['valid'])},\n       {'title':'全部为封闭实体','pass':bool(measured['closed'])},\n       {'title':'裸边归零','pass':measured['nakedEdges']==0},\n       {'title':'原面保持','pass':bool(measured['originalPreserved'])}\n    ]\n    return {'accepted':all(c['pass'] for c in checks),'checks':checks}\n`,
  'validation.py':`valid=all(b.IsValid for b in breps)\nclosed=all(b.IsSolid for b in breps)\nnaked=sum(e.Valence==Rhino.Geometry.EdgeAdjacency.Naked for e in edges)\npreserved = maximum<=tolerance*2 and box_difference<=tolerance*2 and after_area>=before_area-tolerance*tolerance\n`
};
test('distinguishes joining surfaces and adding a cap from merging coplanar faces',()=>{
  const detail=analyzeFlowFiles(files);
  assert.deepEqual(detail.operations.map(o=>o.id),['join','boundary','planarity','cap']);
  assert.equal(detail.operations.at(-1).label,'添加平面封口面');assert.equal(detail.operations.at(-1).source.line,8);
  assert.ok(detail.operations.every(o=>!o.label.includes('合并')),'Comments and docstrings must not invent merge operations');
});
test('only shows coplanar merge when the program really contains that call',()=>{
  const detail=analyzeFlowFiles({...files,'repair.py':files['repair.py']+'    brep.MergeCoplanarFaces(tolerance)\n'});
  assert.ok(detail.operations.some(o=>o.id==='merge'&&o.label==='合并共面分面'));
});
test('expands actual acceptance fields with concrete geometry criteria and source evidence',()=>{
  const detail=analyzeFlowFiles(files);assert.deepEqual(detail.checks.map(c=>c.id),['valid','closed','naked','preserved']);
  assert.match(detail.checks[3].rule,/2×公差/);assert.equal(detail.checks[0].source.file,'acceptance.py');assert.equal(detail.checks[0].helper.file,'validation.py');
});
test('unexecuted definitions stay neutral and real custom failures override host success',()=>{
  const check=analyzeFlowFiles(files).checks[0];assert.deepEqual(checkResult(check,null),{pass:null,value:''});
  assert.equal(checkResult(check,{after:{valid:true},customAcceptance:{checks:[{title:'有效 Brep',pass:false}]}}).pass,false);
  assert.equal(operationMetric({kind:'join'},{report:{before:{objects:1},after:{objects:1}}}),'1 → 1 个对象');
});

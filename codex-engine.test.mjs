import {test} from 'node:test';
import assert from 'node:assert/strict';
import {codexToolPart,approvalReply} from './codex-engine.mjs';
test('actual MCP and file events are mapped without fabricated progress or tool output',()=>{
  const p=codexToolPart({id:'1',type:'mcpToolCall',server:'rhino',tool:'run_python',status:'inProgress',arguments:{script:'secret-free code'}},'turn');
  assert.equal(p.tool,'rhino_run_python');assert.equal(p.state.status,'running');assert.equal(p.turnId,'turn');assert.equal(p.result,undefined);
  const f=codexToolPart({id:'2',type:'fileChange',status:'completed',changes:[{path:'candidate/repair.py'}]},'turn',true);
  assert.equal(f.tool,'apply_patch');assert.match(f.state.title,/repair.py/);
});
test('private reasoning items are not converted to UI parts',()=>assert.equal(codexToolPart({type:'reasoning',text:'private'},'turn'),null));
test('approval replies preserve one-time scope and explicit refusal',()=>{
  assert.deepEqual(approvalReply('item/commandExecution/requestApproval',{}, {reply:'once'}),{decision:'accept'});
  assert.deepEqual(approvalReply('item/fileChange/requestApproval',{}, {reply:'reject'}),{decision:'decline'});
  assert.deepEqual(approvalReply('item/permissions/requestApproval',{permissions:{network:{enabled:true}}},{reply:'reject'}),{permissions:{},scope:'turn'});
});

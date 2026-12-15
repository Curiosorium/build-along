import {test} from 'node:test';
import assert from 'node:assert/strict';
import {flowState} from './public/flow-graph.js';
const workflow={maxIterations:3,steps:['diagnose','repair_step','validate','accept_or_rollback']};
test('selecting a file shows a definition without implying it has run',()=>{
  const state=flowState(null,workflow);assert.equal(state.rounds,0);assert.equal(state.maximum,3);assert.ok(Object.values(state.nodes).every(s=>s==='idle'));
});
test('repair and test highlights use actual distinct runtime stages',()=>{
  const repairing=flowState({mode:'reuse',status:'running',diagnosis:{},progress:{stage:'repairing'}},workflow);
  assert.equal(repairing.nodes.repair,'active');assert.equal(repairing.nodes.test,'idle');
  const checking=flowState({mode:'reuse',status:'running',progress:{stage:'validating'}},workflow);
  assert.equal(checking.nodes.repair,'done');assert.equal(checking.nodes.test,'active');assert.equal(checking.nodes.finish,'idle');
});
test('one successful real iteration never invents a retry',()=>{
  const state=flowState({mode:'reuse',status:'review',report:{accepted:true,trace:[{iteration:1,action:'accept'}]}},workflow);
  assert.equal(state.rounds,1);assert.equal(state.retried,false);assert.equal(state.nodes.finish,'done');assert.equal(state.edges.loop,undefined);assert.equal(state.nodes.stop,'idle');
});
test('rollback and recorded retries do not appear as successful completion',()=>{
  const state=flowState({mode:'reuse',status:'stopped',report:{accepted:false,trace:[{iteration:1},{iteration:2,action:'rollback_stop'}]}},workflow);
  assert.equal(state.retried,true);assert.equal(state.nodes.stop,'failed');assert.equal(state.nodes.finish,'idle');assert.equal(state.edges.loop,'done');
});

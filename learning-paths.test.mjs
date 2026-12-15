import test from 'node:test';
import assert from 'node:assert/strict';
import {validateLearningPaths,chooseLearningPath,verifyPathEvidence} from './learning-paths.mjs';
import {validateModelPlan} from './image-model.mjs';
import {bookcasePlan,bookcasePaths} from './teaching-path-fixtures.mjs';

test('teaching paths keep one goal and dimensions but use different operations and steps',()=>{
 const plan=validateModelPlan(bookcasePlan,{requireLearningPaths:true});
 const direct=chooseLearningPath(plan,'panels'),subtractive=chooseLearningPath(plan,'subtract');
 assert.deepEqual(direct.dimensionsMm,subtractive.dimensionsMm);assert.equal(direct.title,subtractive.title);
 assert.notDeepEqual(direct.steps,subtractive.steps);assert.equal(direct.selectedPath.method,'assembly');assert.equal(subtractive.selectedPath.method,'boolean');
 assert.throws(()=>chooseLearningPath(plan),/选择/);assert.throws(()=>chooseLearningPath(plan,'fake'),/选择/);
 assert.equal(plan.selectedPath,undefined);
});
test('valid path-local steps do not require a duplicate root summary or choose a path for the student',()=>{
 const raw={...bookcasePlan};delete raw.steps;
 const plan=validateModelPlan(raw,{requireLearningPaths:true});assert.deepEqual(plan.steps,plan.learningPaths[0].steps);assert.equal(plan.selectedPathId,undefined);
 assert.equal(chooseLearningPath(plan,'subtract').steps[0].title,'建立整体体块');
 assert.doesNotThrow(()=>validateModelPlan({...raw,steps:[]},{requireLearningPaths:true}));
 assert.throws(()=>validateModelPlan({...raw,learningPaths:undefined}),/包含步骤/);
 assert.throws(()=>validateModelPlan({...raw,learningPaths:[{...bookcasePaths[0],steps:[]},bookcasePaths[1]]},{requireLearningPaths:true}),/缺少操作步骤/);
});
test('an explicit alternate axis declaration is normalized once without guessing unspecified dimensions',()=>{
 const raw={...bookcasePlan,dimensionsMm:{length:800,width:300,height:1600},assumptions:['length表示左右总宽，width表示前后总深，height表示总高；单位统一为毫米。']};
 const result=validateModelPlan(raw);assert.deepEqual(result.dimensionsMm,{length:300,width:800,height:1600});assert.deepEqual(validateModelPlan(result).dimensionsMm,result.dimensionsMm);
 assert.deepEqual(validateModelPlan({...raw,assumptions:[]}).dimensionsMm,raw.dimensionsMm);
});
test('path validation rejects duplicate methods, missing alternatives and unsupported core evidence',()=>{
 assert.throws(()=>validateLearningPaths([bookcasePaths[0]],{required:true}),/2至3/);
 assert.throws(()=>validateLearningPaths([bookcasePaths[0],{...bookcasePaths[0],id:'another',title:'换一个标题'}]),/不同/);
 assert.throws(()=>validateLearningPaths([{...bookcasePaths[0],coreInstructionIds:['try-plane']},bookcasePaths[1]]),/建模操作/);
 assert.throws(()=>validateLearningPaths([bookcasePaths[0],{...bookcasePaths[1],coreInstructionIds:['box']}]),/实际布尔/);
 assert.deepEqual(validateLearningPaths(undefined),[]);
});
test('a selected subtraction path cannot pass on a title or a failed/empty Boolean attempt',()=>{
 const plan=chooseLearningPath(validateModelPlan(bookcasePlan),'subtract');
 const report={sourceHash:'source-hash',teachingPath:{id:'subtract',coreOperationsObserved:true}};
 const calls=[{dictionaryId:'box',status:'returned',result:{type:'Brep'}},{dictionaryId:'boolean-difference',status:'raised',error:'failed'}];
 const learning=()=>({context:{learningPath:{id:'subtract'}},steps:[{instructions:{calls:calls.map(call=>({...call,source:{file:'construction.py',sha256:'source-hash'}}))}}]});
 assert.throws(()=>verifyPathEvidence(plan,report,learning()),/核心指令/);
 calls[1]={dictionaryId:'boolean-difference',status:'returned',result:{count:0}};
 assert.throws(()=>verifyPathEvidence(plan,report,learning()),/核心指令/);
 calls[1].result={type:'Brep[]',count:1};assert.doesNotThrow(()=>verifyPathEvidence(plan,report,learning()));
 assert.throws(()=>verifyPathEvidence(plan,{...report,sourceHash:'other-source'},learning()),/核心指令/);
 assert.throws(()=>verifyPathEvidence(plan,{teachingPath:{id:'panels',coreOperationsObserved:true}},{steps:[]}),/所选/);
});

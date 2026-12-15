import {test} from 'node:test';
import assert from 'node:assert/strict';
import {checkSpec,extractJSON,checkParameterSchema,explicitParameters,EXECUTION_DEFAULTS,scopeReport} from './domain.mjs';
const valid={width:120,depth:32,levels:6,thickness:2,clearance:35,heightLimit:180};
test('keeps a conflicting requirement for explicit review, rather than silently repairing it',()=>{
  assert.equal(checkSpec(valid).levels,6);
  assert.equal(valid.levels*valid.clearance+(valid.levels+1)*valid.thickness,224);
});
test('rejects missing dimensions, noninteger levels and malformed types',()=>{
  for(const patch of [{width:undefined},{levels:2.5},{thickness:true},{width:Infinity},{depth:-1},{levels:100}])assert.throws(()=>checkSpec({...valid,...patch}));
});
test('normalizes numeric fields while preserving model-discovered extra parameters',()=>{
  assert.deepEqual(checkSpec({...valid,width:'120',woodSpecies:'oak',hasBackPanel:true}),{...valid,woodSpecies:'oak',hasBackPanel:true,dividers:[]});
});
test('preserves bottom two shelf dividers in normalized specifications',()=>{
  assert.deepEqual(checkSpec({...valid,dividers:[{level:2,segments:2},{level:1,segments:2}]}).dividers,[{level:1,segments:2},{level:2,segments:2}]);
});
test('rejects divider layouts outside the model or with ambiguous duplicate levels',()=>{
  for(const dividers of [[{level:7,segments:2}],[{level:1,segments:1}],[{level:1,segments:2.5}],[{level:1,segments:2},{level:1,segments:3}]])assert.throws(()=>checkSpec({...valid,dividers}));
});
test('accepts fenced structured model output but rejects absent or malformed JSON',()=>{
  assert.deepEqual(extractJSON('```json\n'+JSON.stringify(valid)+'\n```'),valid);
  assert.throws(()=>extractJSON('I cannot complete this task.'));
  assert.throws(()=>extractJSON('{width:120}'));
});
test('model-defined fields of different types do not require a fixed frontend field table',()=>{
  const schema={type:'object',title:'项目参数',properties:{finish:{type:'string',title:'饰面',enum:['原木','白色']},rounded:{type:'boolean',title:'圆角'},slots:{type:'array',title:'分区',items:{type:'object',title:'分区项',properties:{index:{type:'integer',title:'编号',minimum:1}}}}}};
  const values={finish:'原木',rounded:true,slots:[{index:2}]};
  assert.equal(checkParameterSchema(schema,values),schema);
  assert.throws(()=>checkParameterSchema(schema,{...values,ignored:'must have schema'}));
  assert.throws(()=>checkParameterSchema(schema,{...values,rounded:'true'}));
  assert.throws(()=>checkParameterSchema(schema,{...values,finish:'not in enum'}));
});
test('only explicit quoted requirements enter the main form; defaults remain separate',()=>{
  const schema={type:'object',title:'要求',properties:{width:{type:'number',title:'宽度',sourceText:'宽120厘米'},usage:{type:'string',title:'场景','x-execution':'context'}}};
  const result=explicitParameters(schema,{width:120,usage:'阅读角'},'为阅读角做个宽120厘米的书架');
  assert.deepEqual(result.parameters,{width:120});
  assert.deepEqual(Object.keys(result.schema.properties),['width']);
  assert.equal(checkSpec({...EXECUTION_DEFAULTS,...result.parameters}).depth,32);
  assert.throws(()=>explicitParameters({...schema,properties:{color:{type:'string',title:'颜色',sourceText:'白色'}}},{color:'白色'},'宽120厘米'));
});
test('default references retain their measured values but do not become user acceptance conditions',()=>{
  const report={codegen:true,checks:[{id:'geometry',pass:true},{parameter:'openTop',pass:true},{parameter:'heightLimit',actual:222,threshold:180,pass:false}]};
  const scoped=scopeReport(report,{levels:6,openTop:true});
  assert.equal(scoped.checks.length,2);assert.equal(scoped.referenceChecks[0].actual,222);assert.equal(scoped.referenceChecks[0].pass,false);
  assert.equal(report.checks.length,3);
});

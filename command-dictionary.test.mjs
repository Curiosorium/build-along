import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {COMMANDS,commandById,searchCommands} from './public/command-dictionary.js';
test('instruction dictionary has usable entries for each observed operation',()=>{
  const script="import ast,json; t=ast.parse(open('repair-demo/runtime/command_trace.py',encoding='utf-8').read()); print(json.dumps(next(ast.literal_eval(n.value) for n in t.body if isinstance(n,ast.Assign) and any(isinstance(x,ast.Name) and x.id=='OPERATIONS' for x in n.targets))))";
  const result=spawnSync('python',['-B','-c',script],{encoding:'utf8'});assert.equal(result.status,0,result.stderr);
  const operations=JSON.parse(result.stdout);for(const id of Object.values(operations))assert.ok(commandById(id),'Missing '+id);
  assert.equal(new Set(COMMANDS.map(command=>command.id)).size,COMMANDS.length);
  for(const command of COMMANDS)for(const field of ['plain','inputs','outputs','note','example'])assert.ok(typeof command[field]==='string'&&command[field].trim().length>0,command.id+': '+field);
});
test('dictionary searches actual API names and explains matrix creation vs applying a transform',()=>{
  assert.ok(searchCommands('JoinBreps').some(item=>item.id==='join-breps'));
  assert.ok(searchCommands('布尔').some(item=>item.id==='boolean-difference'));
  assert.match(commandById('scale-transform').outputs,/还没有改变/);
  assert.match(commandById('apply-transform').plain,/真正/);
  assert.match(commandById('planar-brep').note,/不共面/);
  assert.equal(searchCommands('unlisted-unknown-instruction').length,0);
});

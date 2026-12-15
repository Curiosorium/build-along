import test from 'node:test';
import assert from 'node:assert/strict';
import {isRoutineToolApproval} from './codex-engine.mjs';
test('task tool auto-approval covers commands and Rhino consent without answering user questions',()=>{
  assert.equal(isRoutineToolApproval('item/commandExecution/requestApproval',{}),true);
  const params={serverName:'rhino',mode:'form',message:'Allow the rhino MCP server to run tool "run_python"?',requestedSchema:{type:'object',properties:{}}};
  assert.equal(isRoutineToolApproval('mcpServer/elicitation/request',params),true);
  assert.equal(isRoutineToolApproval('mcpServer/elicitation/request',{...params,serverName:'other'}),false);
  assert.equal(isRoutineToolApproval('mcpServer/elicitation/request',{...params,requestedSchema:{properties:{answer:{type:'string'}}}}),false);
  assert.equal(isRoutineToolApproval('item/tool/requestUserInput',{}),false);
  assert.equal(isRoutineToolApproval('item/permissions/requestApproval',{}),false);
});

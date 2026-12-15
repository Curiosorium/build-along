// Reviewer for one explicitly identified isolated integration task. Never grants
// filesystem/network escalation or workflow-directory storage approval.
const id=process.argv[2],base='http://127.0.0.1:8787/api/folder-repair/tasks/'+id;
if(!/^[a-f0-9-]+$/.test(id||''))throw Error('Provide an isolated test task ID');
const seen=new Set();
for(let i=0;i<600;i++){
  const task=await(await fetch(base)).json();if(!task.test||!task.directory?.includes('flows-codex_switch_0160'))throw Error('Not the authorized isolated Codex integration');
  if(task.status!=='running'){console.log('Test task ended:',task.status);break}
  for(const p of task.permissions||[])if(!seen.has(p.id)){
    if(p.type!=='mcpForm'||Object.keys(p.schema?.properties||{}).length||!/^Allow the rhino MCP server to run tool "(?:spawn_slot|run_python|list_slots|get_context)"\?$/.test(p.message||''))throw Error('Unreviewed permission: '+JSON.stringify(p));
    seen.add(p.id);const r=await fetch(base+'/permission',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({id:p.id,reply:'once',content:{}})});if(!r.ok)throw Error(await r.text());console.log('Granted one task-scoped test action:',p.message);
  }
  await new Promise(r=>setTimeout(r,1000));
}

// Validate against the engine's live requests rather than a polling snapshot.
export async function replyTaskPermission(task,data,oc){
  if(typeof data.id!=='string'||!['once','reject'].includes(data.reply))throw Error('授权回复格式无效');
  const permissions=await oc('/permission');
  task.permissions=(Array.isArray(permissions)?permissions:[]).filter(p=>p.sessionID===task.sessionID);
  if(!task.permissions.some(p=>p.id===data.id))return {ok:true,stale:true};
  await oc('/permission/'+encodeURIComponent(data.id)+'/reply',{reply:data.reply,answers:data.answers,content:data.content});
  task.permissions=task.permissions.filter(p=>p.id!==data.id);
  return {ok:true};
}

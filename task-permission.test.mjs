import test from 'node:test';
import assert from 'node:assert/strict';
import {replyTaskPermission} from './task-permission.mjs';
test('an old cached approval cannot approve a reused ID in another thread',async()=>{
  const task={sessionID:'old-thread',permissions:[{id:'codex-0',sessionID:'old-thread'}]};
  const calls=[];const oc=async route=>{calls.push(route);return [{id:'codex-0',sessionID:'new-thread'}]};
  assert.deepEqual(await replyTaskPermission(task,{id:'codex-0',reply:'once'},oc),{ok:true,stale:true});
  assert.deepEqual(calls,['/permission']);assert.deepEqual(task.permissions,[]);
});
test('a live request is answerable before the next polling snapshot and repeat is harmless',async()=>{
  const task={sessionID:'thread',permissions:[]};let live=[{id:'codex-1',sessionID:'thread'}],count=0;
  const oc=async(route,body)=>{if(route==='/permission')return live;count++;assert.equal(body.reply,'reject');live=[]};
  assert.deepEqual(await replyTaskPermission(task,{id:'codex-1',reply:'reject'},oc),{ok:true});
  assert.deepEqual(await replyTaskPermission(task,{id:'codex-1',reply:'reject'},oc),{ok:true,stale:true});
  assert.equal(count,1);
});

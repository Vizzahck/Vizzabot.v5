import test from 'node:test';
import assert from 'node:assert/strict';
import {beginActivity,endActivity,stopActivities,activitySocket} from '../src/core/activities.js';
import stop from '../src/commands/admin/stop.js';
test('stop cancels only activities from the selected chat',()=>{
 const a=beginActivity('chat-a','playalbum'),b=beginActivity('chat-b','transcrever');
 try{
  assert.deepEqual(stopActivities('chat-a'),['playalbum']);
  assert.equal(a.signal.aborted,true);
  assert.equal(b.signal.aborted,false);
  assert.deepEqual(stopActivities('chat-a'),[]);
 }finally{endActivity('chat-a',a);endActivity('chat-b',b);}
});
test('cancelled activity cannot initiate another send',async()=>{
 const job=beginActivity('chat-a','playalbum');
 let sent=0;
 const sock=activitySocket({sendMessage:async()=>{sent++;}},job.signal);
 try{
  await sock.sendMessage('chat-a',{text:'before'});
  stopActivities('chat-a');
  assert.throws(()=>sock.sendMessage('chat-a',{text:'after'}),{name:'AbortError'});
  assert.equal(sent,1);
 }finally{endActivity('chat-a',job);}
});
test('ordinary private user cannot cancel jobs',async()=>{
 const job=beginActivity('private@s.whatsapp.net','playalbum');
 try{
  await stop.execute({chat:'private@s.whatsapp.net',sender:'private@s.whatsapp.net',isOwner:false,isBotAdmin:false,sock:{},reply:async()=>{},config:{prefix:'!'}});
  assert.equal(job.signal.aborted,false);
 }finally{endActivity('private@s.whatsapp.net',job);}
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { messageSentAt } from '../src/core/activity.js';
import { formatTerminalRecord } from '../src/core/terminal.js';

test('uses WhatsApp original timestamp, including protobuf Long',()=>{
 const seconds=1796099160;
 for(const value of [seconds,String(seconds),BigInt(seconds),{toString:()=>String(seconds)}]){
  assert.equal(messageSentAt({messageTimestamp:value}),seconds*1000);
 }
 for(const value of [undefined,null,0,-1,NaN,'bad',1.5])assert.equal(messageSentAt({messageTimestamp:value}),null);
});
test('message line includes original date in the device timezone',()=>{
 const sentAt=new Date(2026,11,1,4,26).getTime();
 const record={activity:'received',chatType:'private',messageType:'text',sentAt,level:30};
 assert.equal(formatTerminalRecord(record).text,'📩 MENSAGEM  PRIVADO [01/12, 04:26]  ·  text');
 assert.match(formatTerminalRecord({...record,sentAt:null}).text,/envio desconhecido/);
 assert.equal(formatTerminalRecord({activity:'command',command:'ping',chatType:'group',level:30}).text,'⚡ COMANDO  GRUPO  ·  !ping');
});

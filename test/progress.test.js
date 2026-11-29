import test from 'node:test';
import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
import { createProgress } from '../src/core/progress.js';

function mockSocket({rejectEdits=false}={}){
 const messages=[];
 const key={remoteJid:'chat',id:'status-id',fromMe:true};
 return {messages,key,sock:{async sendMessage(chat,payload){
  messages.push(payload);
  if(payload.edit&&rejectEdits)throw Error('Edit unavailable');
  return {key};
 }}};
}
test('edits one status in place, cycles dots and ends with confirmed success',async()=>{
 const {messages,key,sock}=mockSocket();
 const p=createProgress(sock,'chat',{intervalMs:5,maxEdits:4});
 await p.stage('🎵 Procurando áudio...');
 for(let i=0;i<100&&messages.length<5;i++)await delay(5);
 p.success('✅ Áudio encontrado!');
 await p.finish();
 assert.deepEqual(messages.slice(0,5).map(m=>m.text),['🎵 Procurando áudio.','🎵 Procurando áudio..','🎵 Procurando áudio...','🎵 Procurando áudio....','🎵 Procurando áudio.']);
 assert.ok(messages.slice(1).every(m=>m.edit===key));
 assert.equal(messages.at(-1).text,'✅ Áudio encontrado!');
 const count=messages.length;
 await delay(20);
 assert.equal(messages.length,count);
});
test('abort finalizes immediately and subsequent finish does not send again',async()=>{
 const {messages,sock}=mockSocket();
 const ac=new AbortController();
 const p=createProgress(sock,'chat',{signal:ac.signal,intervalMs:5});
 await p.stage('💿 Processando faixa 1/20');
 ac.abort();
 await p.finish();
 assert.equal(messages.at(-1).text,'🛑 Atividade cancelada.');
 const count=messages.length;
 await delay(20);
 await p.finish();
 assert.equal(messages.length,count);
});
test('unsupported edits fall back to one final status message',async()=>{
 const {messages,sock}=mockSocket({rejectEdits:true});
 const p=createProgress(sock,'chat');
 await p.stage('Buscando');
 p.failure();
 await p.finish();
 assert.equal(messages.at(-1).edit,undefined);
 assert.equal(messages.at(-1).text,'❌ Não foi possível concluir.');
});
test('no explicit result is not reported as success',async()=>{
 const {messages,sock}=mockSocket();
 const p=createProgress(sock,'chat');
 await p.stage('Buscando');
 await p.finish();
 assert.match(messages.at(-1).text,/Processamento encerrado/);
});

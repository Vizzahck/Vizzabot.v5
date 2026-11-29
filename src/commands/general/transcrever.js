import { spawn } from 'node:child_process';
import { mkdtemp,writeFile,readFile,rm,access,stat } from 'node:fs/promises';
import { homedir,tmpdir } from 'node:os';
import { join } from 'node:path';
import { downloadContentFromMessage } from '@whiskeysockets/baileys';

const LIMIT=20*1024*1024,MAX_SECONDS=180;
const whisperDir=join(homedir(),'.local','share','vizzabot-whisper');
let busy=false;
export function transcriptionSource(msg){
 const base=msg?.message?.ephemeralMessage?.message||msg?.message||{};
 const quoted=Object.values(base).find(x=>x?.contextInfo?.quotedMessage)?.contextInfo?.quotedMessage;
 for(const m of [base,quoted?.ephemeralMessage?.message||quoted]){
  for(const kind of ['audio','video']){
   if(m?.[kind+'Message']&&!m[kind+'Message'].viewOnce)return {kind,media:m[kind+'Message']};
  }
 }
 return null;
}
function run(bin,args,signal,timeout){
 return new Promise((resolve,reject)=>{
  if(signal?.aborted)return reject(signal.reason);
  const p=spawn(bin,args,{stdio:'ignore',detached:process.platform!=='win32'});
  const kill=()=>{try{if(process.platform!=='win32'&&p.pid)process.kill(-p.pid,'SIGKILL');else p.kill('SIGKILL');}catch{}};
  const timer=setTimeout(kill,timeout);
  const clean=()=>{clearTimeout(timer);signal?.removeEventListener('abort',kill);};
  signal?.addEventListener('abort',kill,{once:true});
  if(signal?.aborted)kill();
  p.once('error',e=>{clean();reject(e);});
  p.once('close',code=>{clean();if(signal?.aborted)return reject(signal.reason);code===0?resolve():reject(Error('Conversão ou transcrição falhou'));});
 });
}
export default {
 name:'transcrever',aliases:['transcricao','transcrição','transcribe'],category:'Ferramentas',
 description:'Transcreve fala de áudio ou vídeo localmente (até 3 minutos)',
 async execute(ctx){
  const source=transcriptionSource(ctx.msg);
  if(!source)return ctx.reply('Responda a um áudio ou vídeo que você tem permissão para transcrever com '+ctx.config.prefix+'transcrever.');
  const lang=(ctx.args[0]||'auto').toLowerCase();
  if(!['auto','pt','en','es','fr','it','de','ja'].includes(lang))return ctx.reply('Idiomas: auto, pt, en, es, fr, it, de, ja. Exemplo: '+ctx.config.prefix+'transcrever pt');
  if(Number(source.media.fileLength)>LIMIT||Number(source.media.seconds)>MAX_SECONDS)return ctx.reply('Limite: 20 MB e 3 minutos de áudio ou vídeo.');
  if(busy)return ctx.reply('Já existe uma transcrição em andamento.');
  const cli=process.env.WHISPER_CLI||join(whisperDir,'whisper.cpp','build','bin','whisper-cli');
  const model=process.env.WHISPER_MODEL||join(whisperDir,'whisper.cpp','models','ggml-base.bin');
  busy=true;let dir;
  try{
   try{await Promise.all([access(cli),access(model)]);}catch{return await ctx.reply('Reconhecimento de voz ainda não instalado. No Termux, na pasta do bot, execute bash termux/install-whisper.sh uma vez.');}
   ctx.signal?.throwIfAborted();
   await ctx.progress?.stage('🎙️ Preparando áudio para transcrição');
   dir=await mkdtemp(join(tmpdir(),'vizzabot-stt-'));
   const input=join(dir,'input.media'),wav=join(dir,'audio.wav'),out=join(dir,'transcricao');
   const stream=await downloadContentFromMessage(source.media,source.kind);
   const abortStream=()=>stream.destroy?.();
   ctx.signal?.addEventListener('abort',abortStream,{once:true});
   const chunks=[];let n=0;
   try{
    for await(const chunk of stream){ctx.signal?.throwIfAborted();n+=chunk.length;if(n>LIMIT){stream.destroy?.();throw Error('Mídia grande');}chunks.push(chunk);}
   }finally{ctx.signal?.removeEventListener('abort',abortStream);}
   ctx.signal?.throwIfAborted();
   await writeFile(input,Buffer.concat(chunks));
   await run('ffmpeg',['-nostdin','-hide_banner','-loglevel','error','-y','-i',input,'-map','0:a:0','-vn','-t',String(MAX_SECONDS),'-ar','16000','-ac','1','-c:a','pcm_s16le',wav],ctx.signal,60000);
   await ctx.progress?.stage('📝 Transcrevendo fala');
   await run(cli,['-m',model,'-f',wav,'-l',lang,'-t','2','-ng','-otxt','-of',out],ctx.signal,600000);
   const file=out+'.txt';
   if((await stat(file)).size>128*1024)throw Error('Transcrição grande');
   const result=(await readFile(file,'utf8')).trim();
   if(!result){ctx.progress?.failure('🔎 Nenhuma fala compreensível identificada.');return ctx.reply('Não identifiquei fala compreensível.');}
   if(result.length<=3500){await ctx.reply('📝 *TRANSCRIÇÃO AUTOMÁTICA*\n\n'+result+'\n\nPode conter erros de reconhecimento.');ctx.progress?.success('✅ Transcrição concluída!');return;}
   await ctx.sock.sendMessage(ctx.chat,{document:Buffer.from(result,'utf8'),mimetype:'text/plain',fileName:'transcricao.txt',caption:'Transcrição automática. Pode conter erros de reconhecimento.'});
   ctx.progress?.success('✅ Transcrição concluída!');
  }catch{
   ctx.progress?.failure('❌ Falha na transcrição.');
   if(!ctx.signal?.aborted)await ctx.reply('Não consegui transcrever. Verifique se a mídia tem áudio, se o Whisper está instalado e se há memória disponível.');
  }finally{try{if(dir)await rm(dir,{recursive:true,force:true});}finally{busy=false;}}
 }
};

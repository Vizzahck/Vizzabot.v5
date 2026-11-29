// One editable status per command, with sequential, rate-limited edits.
export function createProgress(sock,chat,{signal,intervalMs=2500,maxEdits=120,options}={}){
 let key,base='',dots=1,timer,pending=Promise.resolve(),started=false,closed=false,edits=0,editing=true,outcome;
 const clear=()=>{if(timer){clearTimeout(timer);timer=undefined;}};
 const enqueue=fn=>{pending=pending.then(fn).catch(()=>{});return pending;};
 const sendEdit=async text=>{
  if(!key||!editing)return false;
  try{await sock.sendMessage(chat,{text,edit:key});return true;}
  catch{editing=false;return false;}
 };
 function schedule(){
  if(closed||signal?.aborted||!key||!editing||edits>=maxEdits)return;
  timer=setTimeout(()=>{
   timer=undefined;
   if(closed||signal?.aborted)return;
   dots=dots%4+1;
   enqueue(async()=>{
    if(closed||signal?.aborted)return;
    edits++;
    await sendEdit(base+'.'.repeat(dots));
   }).then(schedule);
  },intervalMs);
  timer.unref?.();
 }
 let finishing;
 const stop=()=>{clear();void api.finish();};
 const api={
  async stage(label){
   if(closed||signal?.aborted)return;
   const next=String(label).trim().replace(/[.…]+$/u,'');
   if(!next)return;
   if(base!==next)dots=1;
   base=next;
   if(started)return;
   started=true;
   await enqueue(async()=>{
    if(closed||signal?.aborted)return;
    try{
     const sent=await sock.sendMessage(chat,{text:base+'.'},options);
     if(sent?.key?.id)key=sent.key;
    }catch{editing=false;}
   });
   schedule();
  },
  success(text='✅ Concluído com sucesso!'){outcome=text;},
  failure(text='❌ Não foi possível concluir.'){outcome=text;},
  finish(error=false){
   if(finishing)return finishing;
   closed=true;clear();signal?.removeEventListener('abort',stop);
   finishing=(async()=>{
    await pending;
    if(!key)return;
    const final=signal?.aborted?'🛑 Atividade cancelada.':error?'❌ Não foi possível concluir.':outcome||'ℹ️ Processamento encerrado. Confira a resposta.';
    if(!await sendEdit(final)){
     try{await sock.sendMessage(chat,{text:final});}catch{}
    }
   })();
   return finishing;
  }
 };
 signal?.addEventListener('abort',stop,{once:true});
 if(signal?.aborted)stop();
 return api;
}

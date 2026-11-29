// Track interruptible work independently for each WhatsApp chat.
const active=new Map();
export function beginActivity(chat,name){
 const controller=new AbortController();
 const job={name,signal:controller.signal,controller};
 if(!active.has(chat))active.set(chat,new Set());
 active.get(chat).add(job);
 return job;
}
export function endActivity(chat,job){
 const jobs=active.get(chat);
 if(!jobs)return;
 jobs.delete(job);
 if(!jobs.size)active.delete(chat);
}
export function stopActivities(chat){
 const jobs=[...(active.get(chat)||[])].filter(j=>!j.signal.aborted);
 for(const job of jobs)job.controller.abort();
 return jobs.map(j=>j.name);
}
export function activitySocket(sock,signal){
 return new Proxy(sock,{
  get(target,key){
   if(key==='sendMessage')return (...args)=>{
    signal.throwIfAborted();
    return target.sendMessage(...args);
   };
   const value=Reflect.get(target,key,target);
   return typeof value==='function'?value.bind(target):value;
  }
 });
}

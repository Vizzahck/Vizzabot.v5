import { groupRoles } from '../../core/group.js';
import { stopActivities } from '../../core/activities.js';
export default {
 name:'stop',aliases:['pararatividade'],category:'Administração',
 description:'Cancela atividades em andamento neste chat (dono ou administrador)',
 async execute(ctx){
  if(!ctx.isOwner&&!ctx.isBotAdmin){
   const roles=await groupRoles(ctx.sock,ctx.chat,ctx.sender,false,false);
   if(!roles.admin)return ctx.reply('⛔ Somente o dono ou administradores podem parar atividades.');
  }
  const stopped=stopActivities(ctx.chat);
  if(!stopped.length)return ctx.reply('Nenhuma atividade cancelável em andamento neste chat.');
  await ctx.reply('🛑 Cancelamento solicitado: '+[...new Set(stopped)].map(n=>ctx.config.prefix+n).join(', ')+'. O bot continua ligado.');
 }
};

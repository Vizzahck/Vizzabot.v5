import { spawn } from 'node:child_process';
import { mkdtemp, readdir, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const MAX_BYTES=45*1024*1024;
export function isHttpUrl(value){try{const u=new URL(value);return ['http:','https:'].includes(u.protocol);}catch{return false;}}
export function queryTarget(input){const value=input.trim();if(!value||value.length>250)throw Error('Pesquisa vazia ou muito longa');return isHttpUrl(value)?value:'ytsearch1:'+value;}
export function formatInfo(info){
 const duration=Number(info.duration);
 const time=Number.isFinite(duration)&&duration>0?Math.floor(duration/60)+':'+String(Math.floor(duration%60)).padStart(2,'0'):'Não informada';
 const published=/^\d{8}$/.test(String(info.upload_date||''))?String(info.upload_date).replace(/^(\d{4})(\d{2})(\d{2})$/,'$3/$2/$1'):'Não informada';
 const views=Number.isFinite(Number(info.view_count))?Number(info.view_count).toLocaleString('pt-BR'):'Não informadas';
 return '❗ *DOWNLOAD* ❗\n\n🎵 *Título:* '+String(info.title||'Não informado').slice(0,140)+'\n👤 *Canal:* '+String(info.uploader||info.channel||'Não informado').slice(0,100)+'\n📅 *Publicado:* '+published+'\n👁️ *Visualizações:* '+views+'\n⏱️ *Duração:* '+time+'\n🔗 '+String(info.webpage_url||'').slice(0,220);
}
export function resolvedEntry(info){
 if(info?._type==='playlist'||Array.isArray(info?.entries)){
  const entry=info.entries?.find(x=>x&&x.id);
  if(!entry)throw Error('Pesquisa sem resultados');
  return entry.webpage_url||entry.url||(entry.id?'https://www.youtube.com/watch?v='+encodeURIComponent(entry.id):null);
 }
 return null;
}
function run(bin,args,{timeoutMs=90000,maxOutput=2*1024*1024,signal}={}){
 return new Promise((resolve,reject)=>{
  if(signal?.aborted)return reject(signal.reason);
  let out='',err='';
  const child=spawn(bin,args,{stdio:['ignore','pipe','pipe'],detached:process.platform!=='win32'});
  const kill=()=>{try{if(process.platform!=='win32'&&child.pid)process.kill(-child.pid,'SIGKILL');else child.kill('SIGKILL');}catch{}};
  const timer=setTimeout(kill,timeoutMs);
  const cleanup=()=>{clearTimeout(timer);signal?.removeEventListener('abort',kill);};
  signal?.addEventListener('abort',kill,{once:true});
  if(signal?.aborted)kill();
  child.stdout.on('data',chunk=>{out+=chunk;if(out.length>maxOutput)kill();});
  child.stderr.on('data',chunk=>{err+=chunk;if(err.length>maxOutput)kill();});
  child.once('error',e=>{cleanup();reject(e);});
  child.once('close',code=>{cleanup();if(signal?.aborted)return reject(signal.reason);code===0?resolve(out):reject(Error('yt-dlp falhou ('+code+'): '+err.slice(-400)));});
 });
}
export async function inspect(target,signal){
 const raw=await run('yt-dlp',['--no-playlist','--dump-single-json','--no-warnings',target],{signal});
 let info=JSON.parse(raw);
 const entry=resolvedEntry(info);
 if(entry){
  const url=isHttpUrl(entry)?entry:('https://www.youtube.com/watch?v='+encodeURIComponent(entry));
  const detail=await run('yt-dlp',['--no-playlist','--dump-single-json','--no-warnings',url],{signal});
  info=JSON.parse(detail);
 }
 if(info.is_live||info.live_status==='is_live')throw Error('Transmissões ao vivo não são suportadas');
 if(Number(info.duration)>3600)throw Error('Mídia maior que uma hora');
 if(!info.webpage_url||!isHttpUrl(info.webpage_url))throw Error('URL de mídia não resolvida');
 return info;
}
export async function download(target,kind,dir,signal){const template=join(dir,'media.%(ext)s');const args=['--no-playlist','--no-warnings','--socket-timeout','20','--retries','2','--max-filesize','45M','--output',template];if(kind==='audio')args.push('-x','--audio-format','mp3','--audio-quality','5');else args.push('-f','bv*[height<=720]+ba/b[height<=720]/b','--merge-output-format','mp4','--recode-video','mp4');args.push(target);await run('yt-dlp',args,{timeoutMs:180000,maxOutput:4*1024*1024,signal});const names=(await readdir(dir)).filter(x=>x.startsWith('media.')&&!x.endsWith('.part'));if(!names.length)throw Error('Arquivo não encontrado após download');const file=join(dir,names[0]);if((await stat(file)).size>MAX_BYTES)throw Error('Arquivo maior que 45 MB');return {buffer:await readFile(file),name:names[0]};}
export const mediaCommands=['play','video','mp4','ytdoc'].map(kind=>({
 name:kind,aliases:kind==='play'?['musica','audio','ytmp3']:kind==='video'?['ytmp4','videoyt']:[],category:'Pesquisa e Downloads',
 description:kind==='ytdoc'?'Envia áudio MP3 como documento':kind==='play'?'Baixa áudio por link ou nome':'Baixa vídeo por link ou nome',
 async execute(ctx){
  const search=ctx.args.join(' ').trim();
  if(!search)return ctx.reply('Uso: '+ctx.config.prefix+kind+' nome ou link');
  let dir;
  try{
   const target=queryTarget(search);
   const info=await inspect(target,ctx.signal);
   await ctx.progress?.stage(kind==='play'||kind==='ytdoc'?'✅ Áudio encontrado • preparando arquivo':'✅ Vídeo encontrado • preparando arquivo');
   const url=info.webpage_url&&isHttpUrl(info.webpage_url)?info.webpage_url:target;
   const caption=formatInfo(info)+(kind==='mp4'?'\n📝 *Descrição:* '+String(info.description||'Não informada').slice(0,650):'');
   // Self-chat replies should not quote messages from the same account.
   const sendOptions=ctx.msg.key?.fromMe && !ctx.chat.endsWith('@g.us') ? undefined : {quoted:ctx.msg};
   if(kind==='play'&&info.thumbnail&&isHttpUrl(info.thumbnail)){
    try{await ctx.sock.sendMessage(ctx.chat,{image:{url:info.thumbnail},caption},sendOptions);}catch{await ctx.reply(caption);}
   }else if(kind==='play')await ctx.reply(caption);
   dir=await mkdtemp(join(tmpdir(),'vizzabot-media-'));
   const file=await download(url,['play','ytdoc'].includes(kind)?'audio':'video',dir,ctx.signal);
   await ctx.progress?.stage('📤 Enviando '+(['play','ytdoc'].includes(kind)?'áudio':'vídeo'));
   if(kind==='play')await ctx.sock.sendMessage(ctx.chat,{audio:file.buffer,mimetype:'audio/mpeg',fileName:(String(info.title||'audio').replace(/[\\\\/:*?\"<>|]/g,'').slice(0,80)||'audio')+'.mp3'},sendOptions);
   else if(kind==='ytdoc')await ctx.sock.sendMessage(ctx.chat,{document:file.buffer,mimetype:'audio/mpeg',fileName:'audio.mp3',caption},sendOptions);
   else await ctx.sock.sendMessage(ctx.chat,{video:file.buffer,mimetype:'video/mp4',caption},sendOptions);
   ctx.progress?.success(['play','ytdoc'].includes(kind)?'✅ Áudio enviado com sucesso!':'✅ Vídeo enviado com sucesso!');
  }catch(error){const detail=String(error.message||'').replace(/https?:\/\/\S+/g,'[URL]').slice(-400);ctx.logger.warn({command:kind},'Falha no download: '+detail);throw error;}
  finally{if(dir)await rm(dir,{recursive:true,force:true}).catch(()=>{});}
 }
}));
mediaCommands.push({name:'buscarletra',aliases:[],category:'Pesquisa e Downloads',description:'Busca fontes de letras por música e artista',async execute(ctx){
 const q=ctx.args.join(' ').trim();
 if(!q||q.length>200)return ctx.reply('Uso: '+ctx.config.prefix+'buscarletra música artista');
 const query=encodeURIComponent(q+' letra');
 await ctx.reply('🎵 Busca de letra: '+q+'\nhttps://www.google.com/search?q='+query+'%20site%3Aletras.mus.br\nhttps://www.google.com/search?q='+query+'%20site%3Agenius.com');
 ctx.progress?.success('✅ Links de pesquisa preparados!');
}});
mediaCommands.push({name:'ytsearch',aliases:[],category:'Pesquisa e Downloads',description:'Pesquisa cinco vídeos no YouTube sem baixar',async execute(ctx){
 const q=ctx.args.join(' ').trim();
 if(q.length<2||q.length>200)return ctx.reply('Uso: '+ctx.config.prefix+'ytsearch nome');
 try{
 const raw=await run('yt-dlp',['--flat-playlist','--dump-single-json','--no-warnings','--','ytsearch5:'+q],{timeoutMs:30000});
 const entries=JSON.parse(raw).entries||[];
 const results=entries.filter(e=>e&&/^[A-Za-z0-9_-]{11}$/.test(e.id||'')).slice(0,5);
 await ctx.reply(results.length?results.map((e,i)=>(i+1)+'. '+String(e.title||'Sem título').slice(0,150)+'\nCanal: '+String(e.channel||e.uploader||'Não informado').slice(0,100)+'\nhttps://www.youtube.com/watch?v='+e.id).join('\n\n'):'Nenhum resultado.');
 if(results.length)ctx.progress?.success('✅ Vídeos encontrados com sucesso!');else ctx.progress?.failure('🔎 Nenhum vídeo encontrado.');
 }catch{ctx.progress?.failure();await ctx.reply('Pesquisa indisponível. Verifique o yt-dlp e a conexão.');}
}});

export const musicCatalogCommands=['deezer','album','topmusicas'].map(name=>({
 name,aliases:[],category:'Pesquisa e Downloads',
 description:name==='album'?'Pesquisa álbuns':name==='topmusicas'?'Consulta músicas populares no Brasil':'Pesquisa músicas no catálogo',
 async execute(ctx){
  const q=ctx.args.join(' ').trim();
  if(name!=='topmusicas'&&(!q||q.length>150))return ctx.reply('Uso: '+ctx.config.prefix+name+' nome');
  const params=new URLSearchParams({country:'BR',limit:'5',media:'music',explicit:'No'});
  params.set('entity',name==='album'?'album':'song');
  params.set('term',name==='topmusicas'?'':q);
  try{
   const url=name==='topmusicas'?'https://rss.applemarketingtools.com/api/v2/br/music/most-played/10/songs.json':'https://itunes.apple.com/search?'+params;
   const res=await fetch(url,{signal:AbortSignal.timeout(10000),redirect:'error'});
   if(!res.ok)throw Error('Catálogo indisponível');
   const json=await res.json();
   const items=(name==='topmusicas'?json.feed?.results:json.results)||[];
   const rows=items.slice(0,5).map((x,i)=>{
    const title=String(x.trackName||x.collectionName||x.name||'Sem título').slice(0,120);
    const artist=String(x.artistName||'Não informado').slice(0,100);
    const link=name==='deezer'?'https://www.deezer.com/search/'+encodeURIComponent(title+' '+artist):String(x.trackViewUrl||x.collectionViewUrl||x.url||'');
    const date=typeof x.releaseDate==='string'?x.releaseDate.slice(0,10).split('-').reverse().join('/'):'Não informada';
    const genre=x.primaryGenreName||'Não informado';
    const details=name==='album'?'\nGênero: '+genre+'\nLançamento: '+date+'\nFaixas: '+(x.trackCount??'Não informado')+'\nDescrição: Álbum de '+artist+(x.primaryGenreName?' no gênero '+genre:'')+'. '+(x.trackCount?'Contém '+x.trackCount+' faixas.':'') : name==='deezer'?'\nÁlbum: '+(x.collectionName||'Não informado')+'\nGênero: '+genre+'\nLançamento: '+date:'';
    return (i+1)+'. *'+title+'*\nArtista: '+artist+details+'\n'+(isHttpUrl(link)?link:'')+(name==='album'&&parseAlbumLink(link)?'\nFaixas: '+ctx.config.prefix+'playalbum '+link:'');
   });
   if(name==='album'&&items[0]?.artworkUrl100&&isHttpUrl(items[0].artworkUrl100)){
    try{await ctx.sock.sendMessage(ctx.chat,{image:{url:items[0].artworkUrl100},caption:rows.join('\n\n')});ctx.progress?.success('✅ Álbuns encontrados com sucesso!');return;}catch{}
   }
   await ctx.reply(rows.length?rows.join('\n\n'):'Nenhum resultado encontrado.');
   if(rows.length)ctx.progress?.success('✅ Resultados encontrados com sucesso!');else ctx.progress?.failure('🔎 Nenhum resultado encontrado.');
  }catch{ctx.progress?.failure();await ctx.reply('Catálogo temporariamente indisponível.');}
 }
}));

export const repositoryCommands=[{
 name:'gitclone',aliases:[],category:'Pesquisa e Downloads',description:'Envia o ZIP de um repositório público do GitHub',
 async execute(ctx){
 const match=ctx.args.join(' ').trim().match(/^(?:https:\/\/(?:www\.)?github\.com\/)?([A-Za-z0-9-]+)\/([A-Za-z0-9_.-]+)\/?$/);
 if(!match)return ctx.reply('Uso: '+ctx.config.prefix+'gitclone https://github.com/dono/repositorio');
 const [,owner,raw]=match;const repo=raw.replace(/\.git$/,'');
 if(!repo||repo==='.'||repo==='..')return ctx.reply('Repositório inválido.');
 try{
 const res=await fetch('https://api.github.com/repos/'+owner+'/'+repo,{signal:AbortSignal.timeout(15000),headers:{Accept:'application/vnd.github+json','User-Agent':'Vizzabot-V5'}});
 if(!res.ok)throw Error('GitHub HTTP '+res.status);
 const data=await res.json();
 if(data.private||!data.default_branch)throw Error('Repositório não público');
 const url='https://codeload.github.com/'+owner+'/'+repo+'/zip/refs/heads/'+encodeURIComponent(data.default_branch);
 const zip=await fetch(url,{signal:AbortSignal.timeout(60000),redirect:'error'});
 if(!zip.ok||!zip.body)throw Error('ZIP HTTP '+zip.status);
 const reader=zip.body.getReader();let size=0;const chunks=[];
 try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>MAX_BYTES)throw Error('ZIP maior que 45 MB');chunks.push(Buffer.from(value));}}finally{await reader.cancel().catch(()=>{});}
 await ctx.progress?.stage('📤 Enviando repositório');
 await ctx.sock.sendMessage(ctx.chat,{document:Buffer.concat(chunks),mimetype:'application/zip',fileName:repo+'.zip'});
 ctx.progress?.success('✅ Repositório enviado com sucesso!');
 }catch(e){ctx.progress?.failure();ctx.logger?.warn?.({message:e.message},'Falha gitclone');await ctx.reply('Não consegui obter o ZIP público: '+(/^(GitHub HTTP|ZIP HTTP|ZIP maior)/.test(e.message)?e.message:'falha de conexão ou envio')+'.');}
 }
}];

export const instagramImageCommands=['ig-img','ig-image','insta-imagem'].map(name=>({
 name,aliases:[],category:'Pesquisa e Downloads',description:'Obtém imagens de publicação pública do Instagram via gallery-dl',
 async execute(ctx){
 const input=ctx.args.join(' ').trim();
 const match=input.match(/^https:\/\/(?:www\.)?instagram\.com\/p\/([A-Za-z0-9_-]{3,40})\/?(?:\?[^#\s]*)?$/);
 if(!match)return ctx.reply('Informe o link de uma publicação pública do Instagram.');
 let dir;
 try{
 dir=await mkdtemp(join(tmpdir(),'vizzabot-ig-'));
 await run('gallery-dl',['--ignore-config','--no-input','--range','1-5','-D',dir,'https://www.instagram.com/p/'+match[1]+'/'],{timeoutMs:60000});
 const files=(await readdir(dir)).filter(n=>/\.(jpg|jpeg|png)$/i.test(n)).slice(0,5);
 if(!files.length){ctx.progress?.failure('🔎 Nenhuma imagem encontrada.');return ctx.reply('Nenhuma imagem disponível nessa publicação.');}
 let sent=0;
 for(const name of files){
 const file=join(dir,name);
 if((await stat(file)).size>8*1024*1024)continue;
 await ctx.sock.sendMessage(ctx.chat,{image:await readFile(file)});sent++;
 }
 if(sent)ctx.progress?.success('✅ '+sent+' imagem(ns) enviada(s)!');else ctx.progress?.failure('❌ Nenhuma imagem dentro do limite.');
 }catch{ctx.progress?.failure();await ctx.reply('Não foi possível obter imagens públicas. Confira se gallery-dl está instalado e se a publicação está acessível sem login.');}
 finally{if(dir)await rm(dir,{recursive:true,force:true}).catch(()=>{});}
 }
}));

export const finalDownloadCommands=[{
 name:'videopralink',aliases:[],category:'Pesquisa e Downloads',description:'Hospeda vídeo próprio com confirmação explícita',
 async execute(ctx){
 if(!ctx.config.imageLinksEnabled)return ctx.reply('Hospedagem pública desativada na configuração local.');
 const m=ctx.msg.message?.ephemeralMessage?.message||ctx.msg.message||{};
 const video=m.videoMessage;
 if(!video||ctx.args.join(' ').trim()!=='confirmar')return ctx.reply('Envie seu próprio vídeo com a legenda !videopralink confirmar. O arquivo ficará público; não envie conteúdo privado ou de terceiros.');
 const limit=8*1024*1024;
 if(Number(video.fileLength)>limit||video.mimetype!=='video/mp4')return ctx.reply('Somente MP4 de até 8 MB.');
 try{
 const {downloadContentFromMessage}=await import('@whiskeysockets/baileys');
 const stream=await downloadContentFromMessage(video,'video');
 let size=0;const chunks=[];
 for await(const chunk of stream){size+=chunk.length;if(size>limit){stream.destroy?.();throw Error('Limite excedido');}chunks.push(chunk);}
 const form=new FormData();form.append('reqtype','fileupload');form.append('fileToUpload',new Blob(chunks,{type:'video/mp4'}),'video.mp4');
 const res=await fetch('https://catbox.moe/user/api.php',{method:'POST',body:form,signal:AbortSignal.timeout(30000),redirect:'error'});
 const url=(await res.text()).trim();
 if(!res.ok||!/^https:\/\/files\.catbox\.moe\/[A-Za-z0-9._-]+$/.test(url))throw Error('Upload recusado');
 await ctx.reply('Link público: '+url);
 ctx.progress?.success('✅ Link gerado com sucesso!');
 }catch{ctx.progress?.failure();await ctx.reply('Não foi possível hospedar o vídeo.');}
 }
}];


finalDownloadCommands.push({
 name:'qrcode',aliases:['linkqr'],category:'Pesquisa e Downloads',description:'Transforma link HTTP ou HTTPS em QR Code local',
 async execute(ctx){
 const value=ctx.args.join(' ').trim();let url;
 try{url=new URL(value);}catch{return ctx.reply('Uso: '+ctx.config.prefix+'qrcode https://exemplo.com');}
 if(!['http:','https:'].includes(url.protocol)||url.username||url.password||value.length>1000)return ctx.reply('Informe um link HTTP ou HTTPS válido de até 1000 caracteres.');
 try{
 const {default:QR}=await import('qrcode');
 const image=await QR.toBuffer(value,{type:'png',width:768,margin:4,errorCorrectionLevel:'M'});
 await ctx.sock.sendMessage(ctx.chat,{image,caption:'QR Code gerado. Confira o endereço antes de abrir: '+value});
 ctx.progress?.success('✅ QR Code gerado com sucesso!');
 }catch{ctx.progress?.failure();await ctx.reply('Não foi possível gerar o QR Code. Confira se as dependências estão instaladas.');}
 }
});

export function parseAlbumLink(value){
 if(typeof value!=='string'||value.length>500)return null;
 try{
  const u=new URL(value);
  if(u.protocol!=='https:'||!['music.apple.com','itunes.apple.com'].includes(u.hostname)||u.username||u.password||u.port)return null;
  const m=u.pathname.match(/^\/([a-z]{2})\/album\/(?:[^/]+\/)?(?:id)?(\d{1,18})\/?$/i);
  return m?{country:m[1].toUpperCase(),id:m[2]}:null;
 }catch{return null;}
}
export function albumTracks(data,id,country){
 const rows=Array.isArray(data?.results)?data.results:[];
 const album=rows.find(x=>x?.wrapperType==='collection'&&String(x.collectionId)===id);
 if(!album)return null;
 const seen=new Set();
 const tracks=rows.filter(x=>x?.wrapperType==='track'&&x.kind==='song'&&String(x.collectionId)===id&&/^\d{1,18}$/.test(String(x.trackId))&&typeof x.trackName==='string').sort((a,b)=>(Number(a.discNumber)||1)-(Number(b.discNumber)||1)||(Number(a.trackNumber)||0)-(Number(b.trackNumber)||0)).filter(x=>{const key=String(x.trackId);if(seen.has(key))return false;seen.add(key);return true;}).map(x=>({
  title:String(x.trackCensoredName||x.trackName).slice(0,150),
  artist:String(x.artistName||album.artistName||'Não informado').slice(0,100),
  disc:Number(x.discNumber)||1,number:Number(x.trackNumber)||0,duration:Number(x.trackTimeMillis)/1000||0,
  url:'https://music.apple.com/'+country.toLowerCase()+'/album/'+id+'?i='+String(x.trackId)
 }));
 return {title:String(album.collectionCensoredName||album.collectionName||'Álbum').slice(0,150),artist:String(album.artistName||'Não informado').slice(0,100),expected:Number(album.trackCount)||0,tracks};
}

const normalizedTrackText=s=>String(s||'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
export function albumYouTubeQuery(track){
 return (track.artist+' '+track.title+' official audio').replace(/\s+/g,' ').trim().slice(0,250);
}
export function matchingAlbumVideo(entries,track){
 const title=normalizedTrackText(track.title),artist=normalizedTrackText(track.artist);
 if(!title||!artist||artist==='nao informado')return null;
 return (Array.isArray(entries)?entries:[]).find(e=>{
  if(!e||!/^[A-Za-z0-9_-]{11}$/.test(e.id||''))return false;
  const t=normalizedTrackText(e.title),channel=normalizedTrackText(e.channel||e.uploader);
  const padded=' '+t+' ';
  if(!padded.includes(' '+title+' '))return false;
  if(!(' '+channel+' ').includes(' '+artist+' ')&&!padded.includes(' '+artist+' '))return false;
  if(/\b(cover|karaoke|reaction|tutorial|letra|lyrics|sped up|slowed|remix|ao vivo|live)\b/.test(t)&&!/\b(cover|karaoke|reaction|tutorial|letra|lyrics|sped up|slowed|remix|ao vivo|live)\b/.test(title))return false;
  if(track.duration>0&&Number(e.duration)>0&&Math.abs(Number(e.duration)-track.duration)>Math.max(12,track.duration*0.08))return false;
  return true;
 })||null;
}
export function reusableAlbumRecording(info){
 return typeof info?.license==='string'&&/^Creative Commons Attribution(?: license)?(?: \(reuse allowed\))?$/i.test(info.license.trim())&&!(Number(info.age_limit)>0);
}
async function findAlbumVideo(track,signal){
 const q=albumYouTubeQuery(track);
 const fallback='https://www.youtube.com/results?search_query='+encodeURIComponent(q);
 try{
  const raw=await run('yt-dlp',['--flat-playlist','--dump-single-json','--no-warnings','--','ytsearch5:'+q],{timeoutMs:30000,signal});
  const entry=matchingAlbumVideo(JSON.parse(raw).entries,track);
  return entry?{url:'https://www.youtube.com/watch?v='+entry.id,matched:true}:{url:fallback,matched:false};
 }catch{signal?.throwIfAborted();return {url:fallback,matched:false};}
}

const albumRequests=new Set();
mediaCommands.push({
 name:'playalbum',aliases:['faixasalbum','albumtracks'],category:'Pesquisa e Downloads',
 description:'Pesquisa as faixas de um álbum no YouTube; áudio quando a licença permite reutilização',
 async execute(ctx){
  const parsed=parseAlbumLink(ctx.args.join(' ').trim());
  if(!parsed)return ctx.reply('Uso: '+ctx.config.prefix+'playalbum https://music.apple.com/br/album/nome/123456789\nUse um link recebido de '+ctx.config.prefix+'album.');
  if(albumRequests.has(ctx.chat)||albumRequests.size>=4)return ctx.reply('Consulta de álbum em andamento. Tente novamente depois.');
  albumRequests.add(ctx.chat);
  try{
   const url='https://itunes.apple.com/lookup?'+new URLSearchParams({id:parsed.id,country:parsed.country,entity:'song',limit:'200'});
   const res=await fetch(url,{signal:ctx.signal?AbortSignal.any([ctx.signal,AbortSignal.timeout(15000)]):AbortSignal.timeout(15000),redirect:'error'});
   if(!res.ok||!res.body)throw Error('Catálogo indisponível');
   let size=0;const parts=[];
   for await(const chunk of res.body){size+=chunk.length;if(size>2*1024*1024)throw Error('Resposta grande');parts.push(chunk);}
   const album=albumTracks(JSON.parse(Buffer.concat(parts).toString('utf8')),parsed.id,parsed.country);
   if(!album?.tracks.length){ctx.progress?.failure('🔎 Nenhuma faixa encontrada.');return ctx.reply('Nenhuma faixa encontrada para este álbum na região informada.');}
   await ctx.reply('💿 *'+album.title+'*\nArtista: '+album.artist+'\nFaixas encontradas: '+album.tracks.length+(album.expected?' de '+album.expected:'')+'\nPesquisando as faixas no YouTube em ordem. Áudio apenas para gravações com licença de reutilização confirmada.');
   let sent=0,linked=0,unmatched=0;
   for(let i=0;i<album.tracks.length;i++){
    ctx.signal?.throwIfAborted();
    const track=album.tracks[i];
    await ctx.progress?.stage('💿 Processando faixa '+(i+1)+'/'+album.tracks.length);
    const heading=(i+1)+'/'+album.tracks.length+' • '+track.title+'\n'+track.artist;
    const result=await findAlbumVideo(track,ctx.signal);
    let dir;
    try{
     if(result.matched){
      const info=await inspect(result.url,ctx.signal);
      const candidate={id:info.id,title:info.title,channel:info.channel,uploader:info.uploader,duration:info.duration};
      if(matchingAlbumVideo([candidate],track)&&reusableAlbumRecording(info)){
       dir=await mkdtemp(join(tmpdir(),'vizzabot-album-'));
       const file=await download(result.url,'audio',dir,ctx.signal);
       await ctx.reply(heading+'\nFonte: '+result.url+'\nLicença: '+info.license);
       await ctx.sock.sendMessage(ctx.chat,{audio:file.buffer,mimetype:'audio/mpeg',fileName:(track.title.replace(/[\\/:*?"<>|]/g,'').slice(0,80)||'faixa')+'.mp3'});
       sent++;continue;
      }
     }
    }catch{ctx.signal?.throwIfAborted();/* Continue after a failed track. */}
    finally{if(dir)await rm(dir,{recursive:true,force:true}).catch(()=>{});}
    if(!result.matched)unmatched++;
    await ctx.reply(heading+'\n'+(result.matched?'Ouvir no YouTube: ':'Pesquisar no YouTube (correspondência não confirmada): ')+result.url);
    linked++;
   }
   await ctx.reply('✅ Consulta concluída.\nÁudios licenciados enviados: '+sent+'\nFaixas com links: '+linked+'\nSem correspondência confirmada: '+unmatched);
   ctx.progress?.success('✅ Álbum processado: '+(sent+linked)+'/'+album.tracks.length+' faixas!');
   if(album.expected>album.tracks.length)await ctx.reply('O catálogo retornou apenas parte das faixas. Consulte o álbum original para as demais.');
  }catch{ctx.progress?.failure();if(!ctx.signal?.aborted)await ctx.reply('Não consegui consultar as faixas agora. Confira o link e tente novamente.');}
  finally{albumRequests.delete(ctx.chat);}
 }
});

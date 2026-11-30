const TYPES={
 addon:{label:'Addons',edition:'bedrock',java:[],bedrock:['addons','scripts'],mcp:'addon'},
 mod:{label:'Mods',edition:'java',java:['mc-mods'],bedrock:[],modrinth:'mod'},
 textura:{label:'Texturas',edition:'all',java:['texture-packs'],bedrock:['texture-packs','textures'],modrinth:'resourcepack',mcp:'texture'},
 shader:{label:'Shaders',edition:'all',java:['shaders'],bedrock:['texture-packs','textures'],modrinth:'shader',mcp:'texture',keyword:'shader'},
 mapa:{label:'Mapas',edition:'all',java:['worlds'],bedrock:['maps'],mcp:'map'},
 skin:{label:'Skins',edition:'bedrock',java:[],bedrock:['skins'],mcp:'skin'},
 modpack:{label:'Modpacks',edition:'java',java:['modpacks'],bedrock:[],modrinth:'modpack'},
 datapack:{label:'Datapacks',edition:'java',java:['data-packs','datapacks'],bedrock:[],modrinth:'datapack'},
 pluginmc:{label:'Plugins',edition:'java',java:['bukkit-plugins'],bedrock:[],modrinth:'plugin'},
 scriptmc:{label:'Scripts',edition:'bedrock',java:[],bedrock:['scripts'],mcp:'script'},
 all:{label:'Projetos',edition:'all',java:[],bedrock:[]}
};
const MR_TYPES=new Set(['mod','resourcepack','shader','modpack','datapack','plugin']);
const CF_TYPES=new Set(['mc-mods','texture-packs','shaders','worlds','modpacks','data-packs','datapacks','bukkit-plugins','addons','scripts','maps','textures','skins']);
const MCP='https://mcpedl.com',CF='https://www.curseforge.com',MR='https://modrinth.com';
const USER_AGENT='Vizzahck/Vizzabot.v5 (Minecraft catalog search; https://github.com/Vizzahck/Vizzabot.v5)';
const clean=s=>String(s??'').replace(/<[^>]*>/g,' ').replace(/&(?:amp|lt|gt|quot|apos|nbsp|#39);/g,m=>({'&amp;':'&','&lt;':'<','&gt;':'>','&quot;':'"','&apos;':"'",'&#39;':"'",'&nbsp;':' '})[m]).replace(/\s+/g,' ').trim();
const norm=s=>clean(s).normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
const uniq=a=>[...new Set(a)];
const gameVersion=v=>/^(?:1\.\d{1,3}(?:\.\d{1,3})?|2[6-9]\.\d{1,3}(?:\.\d{1,3})?)(?:\s*(?:\(beta\)|beta|preview))?$/i.test(String(v));
const versionList=a=>uniq(a.map(x=>clean(x)).filter(gameVersion)).slice(0,10);
export function parseMinecraftQuery(args,kind='all'){
 const parts=args.join(' ').split('|').map(s=>s.trim());
 const q=parts.shift()||'';
 if(!q||q.length>100||/https?:\/\//i.test(q)||parts.length>2)return null;
 let edition=TYPES[kind]?.edition||'all',version='';
 for(const part of parts){
  const lower=part.toLowerCase();
  if(['java','bedrock','all','ambos'].includes(lower))edition=lower==='ambos'?'all':lower;
  else if(gameVersion(part)&&!version)version=part;
  else return null;
 }
 return {q,edition,version};
}
function matches(title,q){
 const a=norm(title),terms=norm(q).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
 return terms.length>0&&terms.every(t=>a.includes(t));
}
async function fetchText(url,signal,limit=5*1024*1024,extraHeaders={}){
 const timeout=AbortSignal.timeout(12000);
 const res=await fetch(url,{signal:signal?AbortSignal.any([signal,timeout]):timeout,redirect:'error',headers:{'User-Agent':USER_AGENT,Accept:'application/json,text/html;q=0.9',...extraHeaders}});
 if(!res.ok||!res.body)throw Error('HTTP '+res.status);
 if(Number(res.headers.get('content-length'))>limit){await res.body.cancel();throw Error('Resposta grande');}
 const reader=res.body.getReader(),chunks=[];let n=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;n+=value.byteLength;if(n>limit)throw Error('Resposta grande');chunks.push(Buffer.from(value));}}
 finally{await reader.cancel().catch(()=>{});}
 return Buffer.concat(chunks).toString('utf8');
}
function attr(tag,name){
 const m=tag.match(new RegExp('(?:^|\\s)'+name+'\\s*=\\s*(?:"([^"]*)"|\\x27([^\\x27]*)\\x27|([^\\s>]+))','i'));
 return m?clean(m[1]??m[2]??m[3]):'';
}
function meta(html,key){
 for(const m of html.matchAll(/<meta\b[^>]*>/gi)){
  if([attr(m[0],'property'),attr(m[0],'name')].includes(key))return attr(m[0],'content');
 }
 return '';
}
function headTitle(html){return clean(html.match(/<h1\b[^>]*>([\s\S]{1,1000}?)<\/h1>/i)?.[1]||'');}
function projectTitle(html){
 return (headTitle(html)||meta(html,'og:title')||clean(html.match(/<title[^>]*>([\s\S]{1,1000}?)<\/title>/i)?.[1])).replace(/\s*(?:\|\s*Minecraft PE.*|[-–]\s*Minecraft (?:Bedrock|Mods|Addons).*|[-–|]\s*(?:CurseForge|MCPEDL))$/i,'').trim();
}
export function projectLink(href,source){
 try{
  const u=new URL(href,source==='MCPEDL'?MCP:CF);
  if(u.protocol!=='https:'||u.username||u.password||u.port)return null;
  if(source==='MCPEDL'){
   if(!['mcpedl.com','www.mcpedl.com'].includes(u.hostname)||!/^\/[a-z0-9][a-z0-9-]{1,150}\/?$/i.test(u.pathname))return null;
   if(/^\/(?:search|login|register|mods|maps|textures|skins|scripts|category|about|contact|privacy-policy|terms|download|premium|vip|news|addons|faq)\/?$/i.test(u.pathname))return null;
   return MCP+u.pathname.replace(/\/$/,'')+'/';
  }
  if(!['curseforge.com','www.curseforge.com'].includes(u.hostname))return null;
  const m=u.pathname.match(/^\/(minecraft|minecraft-bedrock)\/([a-z-]+)\/([a-z0-9-]+)\/?$/i);
  if(!m||!CF_TYPES.has(m[2]))return null;
  return CF+'/'+m[1]+'/'+m[2]+'/'+m[3];
 }catch{return null;}
}
export function extractProjectLinks(html,source,q){
 const rows=new Map();
 for(const m of html.matchAll(/<a\b([^>]{0,2500})>([\s\S]{0,3000}?)<\/a>/gi)){
  const url=projectLink(attr(m[1],'href'),source);
  if(!url)continue;
  const text=clean(m[2])||attr(m[1],'title')||attr(m[1],'aria-label');
  const slug=url.split('/').filter(Boolean).at(-1).replace(/-/g,' ');
  if(!matches(text,q)&&!matches(slug,q))continue;
  if(!rows.has(url))rows.set(url,{url,title:text.slice(0,150)});
  if(rows.size>=12)break;
 }
 return [...rows.values()];
}
export function supportedVersions(html){
 // Only read explicit supported/game versions sections, not arbitrary numbers in descriptions.
 const arr=[];
 for(const m of html.matchAll(/<(?:h[2-6]|div|span|strong|p)\b[^>]*>\s*(?:Supported Minecraft Versions|Supported Game Versions|Game Versions|Supported Versions)\s*<\/(?:h[2-6]|div|span|strong|p)>/gi)){
  const tail=html.slice(m.index+m[0].length,m.index+m[0].length+6500);
  const section=tail.split(/<(?:h[1-6]|section)\b/i)[0].split(/(?:Show all downloads|Latest Files|Comments|Mod Loaders|Recent Files)/i)[0];
  for(const item of section.matchAll(/>([^<>]{1,35})</g))if(gameVersion(clean(item[1])))arr.push(clean(item[1]));
 }
 return versionList(arr);
}
function detailRow(html,url,source,kind){
 const title=projectTitle(html);
 if(!title||/just a moment|access denied|search results|not found|captcha/i.test(title))return null;
 const type=source==='CurseForge'?url.split('/')[4]:norm(meta(html,'og:title')+' '+meta(html,'description')+' '+clean(html.slice(0,12000)));
 if(source==='MCPEDL'&&kind!=='all'&&TYPES[kind].mcp){
  const tags={addon:/\b(addon|add-on|mods|add ons)\b/i,texture:/\b(texture|resource pack|shader|textures)\b/i,map:/\b(maps?|world)\b/i,skin:/\bskins?\b/i,script:/\bscripts?\b/i};
  if(!tags[TYPES[kind].mcp]?.test(type))return null;
 }
 const desc=meta(html,'og:description')||meta(html,'description');
 const latest=html.match(/(?:Latest Files|Latest release)[\s\S]{0,3000}?>([^<>]{1,150}\.(?:mcaddon|mcpack|mcworld|jar|zip))</i)?.[1];
 return {source,title:title.slice(0,150),edition:source==='MCPEDL'||url.includes('/minecraft-bedrock/')?'Bedrock':'Java',type:source==='CurseForge'?type:TYPES[kind].label,description:desc.slice(0,360),versions:supportedVersions(html),release:latest?clean(latest).slice(0,150):'',url};
}
function classAllowed(url,kind){
 if(kind==='all')return true;
 const type=url.split('/')[4];
 return [...TYPES[kind].java,...TYPES[kind].bedrock].includes(type);
}
function cfSearchUrl(edition,q,kind,version){
 const game=edition==='bedrock'?'minecraft-bedrock':'minecraft';
 const classes=TYPES[kind][edition]||[];
 const params=new URLSearchParams({search:q,page:'1',pageSize:'20',sortBy:'relevancy'});
 if(classes.length===1||kind==='addon')params.set('class',classes[0]);
 if(version)params.set('version',version);
 return CF+'/'+game+'/search?'+params;
}
async function publicSearch(source,query,kind,edition,signal){
 const search=source==='MCPEDL'?MCP+'/?'+new URLSearchParams({s:query.q+(TYPES[kind].keyword?' '+TYPES[kind].keyword:'')}):cfSearchUrl(edition,query.q,kind,query.version);
 let candidates=[],blocked=false;
 try{
  const html=await fetchText(search,signal);
  candidates=extractProjectLinks(html,source,query.q);
 }catch{signal?.throwIfAborted();blocked=true;}
 if(source==='MCPEDL'){
  const slug=norm(query.q).replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
  const exact=projectLink('/'+slug+'/',source);
  if(exact&&!candidates.some(x=>x.url===exact))candidates.unshift({url:exact,title:''});
 }else candidates=candidates.filter(x=>classAllowed(x.url,kind)&&x.url.includes(edition==='bedrock'?'/minecraft-bedrock/':'/minecraft/'));
 const rows=[];
 for(const candidate of candidates.slice(0,4)){
  signal?.throwIfAborted();
  try{
   const html=await fetchText(candidate.url,signal,4*1024*1024);
   const row=detailRow(html,candidate.url,source,kind);
   if(!row||!matches(row.title,query.q))continue;
   if(kind==='shader'&&!/shader|render|visual/i.test(row.title+' '+row.description+' '+row.type))continue;
   if(query.version&&!row.versions.includes(query.version))continue;
   rows.push(row);
  }catch{signal?.throwIfAborted();blocked=true;}
  if(rows.length>=3)break;
 }
 return {rows,search,limited:blocked||!rows.length};
}

let bedrockGameId;
async function cfJson(path,signal){
 const key=process.env.CURSEFORGE_API_KEY?.trim();
 if(!key)throw Error('API não configurada');
 return JSON.parse(await fetchText('https://api.curseforge.com/v1/'+path,signal,2*1024*1024,{'x-api-key':key,Accept:'application/json'}));
}
async function cfGameId(edition,signal){
 if(edition==='java')return 432;
 if(bedrockGameId)return bedrockGameId;
 const configured=Number(process.env.CURSEFORGE_BEDROCK_GAME_ID);
 if(Number.isSafeInteger(configured)&&configured>0)return configured;
 for(let index=0;index<200;index+=50){
  const page=await cfJson('games?'+new URLSearchParams({index:String(index),pageSize:'50'}),signal);
  const games=Array.isArray(page.data)?page.data:[];
  const game=games.find(x=>x.slug==='minecraft-bedrock'||norm(x.name)==='minecraft bedrock');
  if(Number.isSafeInteger(game?.id)&&game.id>0){bedrockGameId=game.id;return game.id;}
  if(games.length<50)break;
 }
 throw Error('Edição Bedrock não localizada na API');
}
async function curseforgeSearch(query,kind,edition,signal){
 if(process.env.CURSEFORGE_API_KEY?.trim()){
  try{
   const id=await cfGameId(edition,signal);
   const params=new URLSearchParams({gameId:String(id),searchFilter:query.q,pageSize:'30',sortField:'1',sortOrder:'desc'});
   if(query.version)params.set('gameVersion',query.version);
   const data=await cfJson('mods/search?'+params,signal);
   const rows=[];
   for(const item of Array.isArray(data.data)?data.data:[]){
    const url=projectLink(item.links?.websiteUrl,'CurseForge');
    if(!url||!url.includes(edition==='bedrock'?'/minecraft-bedrock/':'/minecraft/')||!classAllowed(url,kind))continue;
    const versions=versionList([...(item.latestFilesIndexes||[]).map(f=>f.gameVersion),...(item.latestFiles||[]).flatMap(f=>f.gameVersions||[])]);
    if(query.version&&!versions.includes(query.version))continue;
    const type=url.split('/')[4],title=clean(item.name).slice(0,150),description=clean(item.summary).slice(0,360);
    const file=(Array.isArray(item.latestFiles)?item.latestFiles:[]).filter(f=>!query.version||(f.gameVersions||[]).includes(query.version)).sort((a,b)=>String(b.fileDate||'').localeCompare(String(a.fileDate||'')))[0];
    if(kind==='shader'&&edition==='bedrock'&&!/shader|render|visual/i.test(title+' '+description))continue;
    if(!title)continue;
    rows.push({source:'CurseForge',title,edition:edition==='bedrock'?'Bedrock':'Java',type,description,versions,release:clean(file?.displayName||file?.fileName).slice(0,150),url});
    if(rows.length>=3)break;
   }
   if(rows.length)return {rows,search:cfSearchUrl(edition,query.q,kind,query.version),limited:false};
  }catch{signal?.throwIfAborted();}
 }
 return publicSearch('CurseForge',query,kind,edition,signal);
}

async function modrinthSearch(query,kind,signal){
 const facets=[];
 if(TYPES[kind].modrinth)facets.push(['project_type:'+TYPES[kind].modrinth]);
 else if(kind==='all')facets.push([...MR_TYPES].map(t=>'project_type:'+t));
 else return {rows:[],limited:false,search:''};
 if(query.version)facets.push(['versions:'+query.version]);
 const params=new URLSearchParams({query:query.q,limit:'5',facets:JSON.stringify(facets),index:'relevance'});
 const search=MR+'/discover?'+new URLSearchParams({q:query.q});
 try{
  const data=JSON.parse(await fetchText('https://api.modrinth.com/v2/search?'+params,signal,1024*1024));
  const rows=(Array.isArray(data.hits)?data.hits:[]).filter(x=>MR_TYPES.has(x.project_type)&&/^[a-z0-9_-]+$/i.test(x.slug||'')).slice(0,3).map(x=>({source:'Modrinth',title:clean(x.title).slice(0,150),edition:'Java',type:x.project_type,description:clean(x.description).slice(0,360),versions:versionList(Array.isArray(x.versions)?x.versions:[]),loaders:uniq((x.display_categories||[]).filter(v=>['fabric','forge','neoforge','quilt','paper','spigot','bukkit','iris','optifine'].includes(v))).join(', '),url:MR+'/'+x.project_type+'/'+x.slug}));
  return {rows,search,limited:!rows.length};
 }catch{signal?.throwIfAborted();return {rows:[],search,limited:true};}
}
const labels={addon:'Addon',mod:'Mod',resourcepack:'Textura',shader:'Shader',modpack:'Modpack',datapack:'Datapack',plugin:'Plugin','mc-mods':'Mod','texture-packs':'Textura',textures:'Textura',addons:'Addon',scripts:'Script',worlds:'Mapa',maps:'Mapa',skins:'Skin',shaders:'Shader','bukkit-plugins':'Plugin','data-packs':'Datapack',modpacks:'Modpack'};
export function formatMinecraftRow(row,index){
 return (index+1)+'. *'+row.title+'*\n🧱 Edição: '+row.edition+'\n📦 Tipo: '+(labels[row.type]||row.type)+'\n🎮 Versões do Minecraft: '+(row.versions.length?row.versions.join(', '):'Não confirmadas — confira na página')+(row.release?'\n📁 Arquivo recente: '+row.release:'')+(row.loaders?'\n⚙️ Loader: '+row.loaders:'')+'\n📝 '+(row.description||'Descrição não disponível; consulte o projeto.')+'\n🌐 '+row.source+'\n🔗 '+row.url;
}
const pending=new Set();
const definitions=[
 ['addon',['addons'],'addon','all'],
 ['mod',['mods','mcmod'],'mod','all'],
 ['textura',['texturas','resourcepack','texturepack'],'textura','all'],
 ['shader',['shaders'],'shader','all'],
 ['mapa',['mapasmc','mapamc'],'mapa','all'],
 ['skin',['skins','skinmc'],'skin','all'],
 ['modpack',['modpacks'],'modpack','all'],
 ['datapack',['datapacks'],'datapack','all'],
 ['pluginmc',[],'pluginmc','all'],
 ['scriptmc',[],'scriptmc','all'],
 ['mcpedl',[],'all','MCPEDL'],
 ['curseforge',['cfmc'],'all','CurseForge'],
 ['modrinth',[],'all','Modrinth'],
 ['buscarmc',['pesquisamc'],'all','all']
];
export const minecraftCommands=definitions.map(([name,aliases,kind,source])=>({
 name,aliases,category:'Minecraft',description:'Pesquisa '+TYPES[kind].label.toLowerCase()+(source==='all'?' em plataformas Minecraft':' no '+source),
 async execute(ctx){
  const query=parseMinecraftQuery(ctx.args,kind);
  if(!query)return ctx.reply('Uso: '+ctx.config.prefix+name+' Essentials | bedrock | 1.21.70\nEdição e versão são opcionais.');
  if(source==='MCPEDL'&&query.edition==='java'||source==='Modrinth'&&query.edition==='bedrock')return ctx.reply('Plataforma incompatível com a edição selecionada. MCPEDL: Bedrock; Modrinth: Java.');
  if(pending.has(ctx.chat)||pending.size>=3)return ctx.reply('Já existe uma pesquisa Minecraft em andamento. Tente novamente depois.');
  pending.add(ctx.chat);
  try{
   await ctx.progress?.stage('🧱 Buscando '+TYPES[kind].label.toLowerCase());
   const tasks=[];
   const bedrock=query.edition!=='java',java=query.edition!=='bedrock';
   if(bedrock&&(source==='all'||source==='MCPEDL')&&(kind==='all'||TYPES[kind].mcp))tasks.push(['MCPEDL',publicSearch('MCPEDL',query,kind,'bedrock',ctx.signal)]);
   if(bedrock&&(source==='all'||source==='CurseForge')&&(kind==='all'||TYPES[kind].bedrock.length))tasks.push(['CurseForge Bedrock',curseforgeSearch(query,kind,'bedrock',ctx.signal)]);
   if(java&&(source==='all'||source==='CurseForge')&&(kind==='all'||TYPES[kind].java.length))tasks.push(['CurseForge Java',curseforgeSearch(query,kind,'java',ctx.signal)]);
   if(java&&(source==='all'||source==='Modrinth')&&(kind==='all'||TYPES[kind].modrinth))tasks.push(['Modrinth',modrinthSearch(query,kind,ctx.signal)]);
   if(!tasks.length){ctx.progress?.failure('ℹ️ Categoria não disponível nessa edição.');return ctx.reply('Não há plataformas configuradas para essa categoria e edição. Use '+ctx.config.prefix+'buscarmc para uma pesquisa geral.');}
   const results=await Promise.allSettled(tasks.map(t=>t[1]));
   ctx.signal?.throwIfAborted();
   const groups=results.map((r,i)=>r.status==='fulfilled'?{name:tasks[i][0],...r.value}:{name:tasks[i][0],rows:[],limited:true,search:''});
   const rows=groups.flatMap(g=>g.rows).slice(0,12);
   await ctx.reply('🧱 *MINECRAFT — '+query.q+'*\nEdição: '+query.edition+(query.version?'\nVersão solicitada: '+query.version:'')+'\n'+rows.length+' projeto(s) localizado(s).');
   for(let i=0;i<rows.length;i+=3){
    ctx.signal?.throwIfAborted();
    await ctx.reply(rows.slice(i,i+3).map((row,j)=>formatMinecraftRow(row,i+j)).join('\n\n'));
   }
   const links=groups.filter(g=>g.limited&&g.search).map(g=>g.name+': '+g.search);
   if(links.length)await ctx.reply('🔎 Algumas plataformas não retornaram resultados verificáveis automaticamente. Busca direta nas páginas oficiais:\n\n'+links.join('\n\n'));
   if(!rows.length)ctx.progress?.failure('🔎 Nenhum projeto confirmado automaticamente.');
   else ctx.progress?.success('✅ '+rows.length+' projeto(s) encontrado(s)!');
   await ctx.reply('Confira a compatibilidade e baixe apenas na página original. Faça backup do mundo antes de instalar.');
  }catch{if(!ctx.signal?.aborted){ctx.progress?.failure();await ctx.reply('Não consegui consultar os catálogos agora.');}}
  finally{pending.delete(ctx.chat);}
 }
}));

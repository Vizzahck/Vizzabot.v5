// Two-player games. Sessions are in memory and expire after 15 minutes.
const sessions=new Map();
const TTL=15*60*1000;
const words=['ABACAXI','ELEFANTE','COMPUTADOR','GIRASSOL','BIBLIOTECA','ASTRONAUTA','CACHOEIRA','BORBOLETA','DINOSSAURO','TEMPESTADE'];
const norm=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase();
export function createGames({random=Math.random,now=Date.now}={}){
 const active=new Map();
 function current(chat){const game=active.get(chat);if(game&&now()-game.updated>TTL){active.delete(chat);return null;}return game||null;}
 const mention=ctx=>ctx.msg.message?.extendedTextMessage?.contextInfo?.mentionedJid?.[0]||ctx.msg.message?.ephemeralMessage?.message?.extendedTextMessage?.contextInfo?.mentionedJid?.[0];
 const tag=jid=>'@'+String(jid).split('@')[0].split(':')[0];
 async function invite(ctx,type){
  if(!ctx.chat.endsWith('@g.us'))return ctx.reply('🎮 Convites de dois jogadores são feitos em grupos. Marque o adversário.');
  const target=mention(ctx);
  if(!target)return ctx.reply('Uso: '+ctx.config.prefix+type+' @pessoa');
  if(target===ctx.sender)return ctx.reply('Você não pode se desafiar.');
  if(current(ctx.chat))return ctx.reply('Já existe uma partida ou convite neste grupo. Use !cancelarjogo ou aguarde 15 minutos.');
  const g={type,host:ctx.sender,guest:target,status:'invite',updated:now()};
  active.set(ctx.chat,g);
  await ctx.sock.sendMessage(ctx.chat,{text:'🎮 *DESAFIO DE '+(type==='ppt'?'PEDRA, PAPEL E TESOURA':'FORCA')+'*\n'+tag(ctx.sender)+' convidou '+tag(target)+'!\n'+tag(target)+', digite *!aceitarjogo* ou *!recusarjogo*.\n⏳ Convite expira em 15 minutos.',mentions:[ctx.sender,target]});
 }
 async function accept(ctx,yes){
  const g=current(ctx.chat);if(!g||g.status!=='invite')return ctx.reply('Nenhum convite pendente.');
  if(ctx.sender!==g.guest)return ctx.reply('Somente a pessoa convidada pode responder.');
  if(!yes){active.delete(ctx.chat);return ctx.reply('❌ Convite recusado.');}
  g.status='playing';g.updated=now();
  if(g.type==='ppt'){g.moves=new Map();return ctx.reply('✊✋✌️ *Partida iniciada!*\nCada jogador envia !jogar pedra, !jogar papel ou !jogar tesoura.\nAs escolhas ficam ocultas até ambos jogarem.');}
  g.word=words[Math.floor(random()*words.length)];g.guesses=new Set();g.errors=0;g.turn=g.host;
  return ctx.sock.sendMessage(ctx.chat,{text:'🔤 *FORCA COOPERATIVA*\n'+board(g)+'\n'+tag(g.turn)+' começa com !letra A. Alternem os turnos!\n6 erros permitidos.',mentions:[g.turn]});
 }
 function board(g){return [...g.word].map(c=>g.guesses.has(c)?c:'_').join(' ')+'\n❌ Erros: '+g.errors+'/6\n🔎 Letras: '+([...g.guesses].join(', ')||'nenhuma');}
 async function play(ctx,move){
  const g=current(ctx.chat);if(!g||g.status!=='playing'||g.type!=='ppt')return ctx.reply('Não há partida de pedra, papel e tesoura ativa.');
  if(ctx.sender!==g.host&&ctx.sender!==g.guest)return ctx.reply('Você não participa desta partida.');
  const choice=norm(move).toLowerCase();
  if(!['pedra','papel','tesoura'].includes(choice))return ctx.reply('Use !jogar pedra, !jogar papel ou !jogar tesoura.');
  if(g.moves.has(ctx.sender))return ctx.reply('Você já escolheu. Aguarde o adversário.');
  g.moves.set(ctx.sender,choice);g.updated=now();
  if(g.moves.size<2)return ctx.reply('🔐 Escolha registrada. Aguardando o outro jogador.');
  const a=g.moves.get(g.host),b=g.moves.get(g.guest);
  const win=a===b?'🤝 Empate!':((a==='pedra'&&b==='tesoura')||(a==='papel'&&b==='pedra')||(a==='tesoura'&&b==='papel'))?tag(g.host)+' venceu!':tag(g.guest)+' venceu!';
  active.delete(ctx.chat);
  return ctx.sock.sendMessage(ctx.chat,{text:'🏆 *RESULTADO*\n'+tag(g.host)+': '+a+'\n'+tag(g.guest)+': '+b+'\n'+win,mentions:[g.host,g.guest]});
 }
 function score(ctx,points){
  const db=ctx.store.db;
  db.exec('CREATE TABLE IF NOT EXISTS forca_scores (chat TEXT NOT NULL, player TEXT NOT NULL, points INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(chat,player))');
  db.prepare('INSERT INTO forca_scores(chat,player,points) VALUES (?,?,?) ON CONFLICT(chat,player) DO UPDATE SET points=points+excluded.points').run(ctx.chat,ctx.sender,points);
 }
 async function startForca(ctx){
  if(!ctx.chat.endsWith('@g.us'))return ctx.reply('A competição da forca acontece em grupos.');
  if(current(ctx.chat))return ctx.reply('Já existe uma partida neste grupo.');
  if(active.size>=1000){for(const id of active.keys())current(id);if(active.size>=1000)return ctx.reply('Limite de partidas atingido.');}
  const g={type:'forca',host:ctx.sender,status:'playing',updated:now(),word:words[Math.floor(random()*words.length)],guesses:new Set(),wrongWords:new Set(),errors:0};
  active.set(ctx.chat,g);
  return ctx.reply('🏆 *FORCA COMPETITIVA*\n'+board(g)+'\nTodos podem jogar! !letra A (+1 ponto) ou !palavra ABACAXI (+5 pontos se acertar).');
 }
 async function letter(ctx,value){
  const g=current(ctx.chat);if(!g||g.type!=='forca'||g.status!=='playing')return ctx.reply('Não há forca ativa.');
  const c=norm(value);if(!/^[A-Z]$/.test(c))return ctx.reply('Use !letra A.');
  if(g.guesses.has(c))return ctx.reply('Essa letra já foi escolhida.');
  const hit=g.word.includes(c);
  if(hit)score(ctx,1);
  g.guesses.add(c);if(!hit)g.errors++;g.updated=now();
  const won=[...g.word].every(ch=>g.guesses.has(ch)),lost=g.errors>=6;
  if(won||lost)active.delete(ctx.chat);
  return ctx.reply((hit?'✅ Acertou! +1 ponto.':'❌ Letra incorreta.')+'\n'+board(g)+(won?'\n🏆 Você completou a palavra!':lost?'\nRodada encerrada. Palavra: *'+g.word+'*':''));
 }
 async function guessWord(ctx,value){
  const g=current(ctx.chat);if(!g||g.type!=='forca'||g.status!=='playing')return ctx.reply('Não há forca ativa.');
  const word=norm(value).trim();if(!/^[A-Z]{2,40}$/.test(word))return ctx.reply('Use !palavra seguido do seu palpite.');
  if(g.wrongWords.has(word))return ctx.reply('Essa palavra já foi tentada.');
  if(word===g.word){score(ctx,5);active.delete(ctx.chat);return ctx.reply('🏆 Palavra correta: *'+g.word+'*! Você ganhou 5 pontos.');}
  g.wrongWords.add(word);g.errors++;g.updated=now();
  if(g.errors>=6){active.delete(ctx.chat);return ctx.reply('Rodada encerrada. Palavra: *'+g.word+'*');}
  return ctx.reply('❌ Palavra incorreta.\n'+board(g));
 }
 async function rankForca(ctx){
  if(!ctx.chat.endsWith('@g.us'))return ctx.reply('Ranking disponível no grupo.');
  const db=ctx.store.db;
  db.exec('CREATE TABLE IF NOT EXISTS forca_scores (chat TEXT NOT NULL, player TEXT NOT NULL, points INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(chat,player))');
  const rows=db.prepare('SELECT player,points FROM forca_scores WHERE chat=? ORDER BY points DESC,player LIMIT 10').all(ctx.chat);
  if(!rows.length)return ctx.reply('Ainda não há pontos neste grupo.');
  return ctx.sock.sendMessage(ctx.chat,{text:'🏆 *RANKING DA FORCA*\n'+rows.map((r,i)=>(i+1)+'. '+tag(r.player)+' — '+r.points+' pts').join('\n'),mentions:rows.map(r=>r.player)});
 }
 async function cancel(ctx){const g=current(ctx.chat);if(!g)return ctx.reply('Nenhuma partida ativa.');if(ctx.sender!==g.host&&ctx.sender!==g.guest&&!ctx.isOwner&&!ctx.isBotAdmin)return ctx.reply('Somente os jogadores ou responsáveis podem cancelar.');active.delete(ctx.chat);return ctx.reply('🛑 Partida cancelada.');}
 return {invite,accept,play,letter,cancel,current,startForca,guessWord,rankForca};
}
export const games=createGames();
export const gameCommands=[
 {name:'ppt',aliases:['pedrapapeltesoura','jokenpo'],category:'Jogos',description:'Desafia alguém para pedra, papel e tesoura',execute:ctx=>games.invite(ctx,'ppt')},
 {name:'forca',aliases:['jogodaforca'],category:'Jogos',description:'Inicia competição de forca no grupo',execute:ctx=>games.startForca(ctx)},
 {name:'aceitarjogo',aliases:['aceitardesafio'],category:'Jogos',description:'Aceita convite para jogar',execute:ctx=>games.accept(ctx,true)},
 {name:'recusarjogo',aliases:['recusardesafio'],category:'Jogos',description:'Recusa convite para jogar',execute:ctx=>games.accept(ctx,false)},
 {name:'jogar',aliases:['escolhappt'],category:'Jogos',description:'Escolhe pedra, papel ou tesoura',execute:ctx=>games.play(ctx,ctx.args[0])},
 {name:'letra',aliases:['chutarletra'],category:'Jogos',description:'Escolhe uma letra na forca',execute:ctx=>games.letter(ctx,ctx.args[0])},
 {name:'palavra',aliases:['chutarpalavra'],category:'Jogos',description:'Chuta a palavra completa da forca',execute:ctx=>games.guessWord(ctx,ctx.args.join(' '))},
 {name:'rankforca',aliases:['rankingforca'],category:'Jogos',description:'Ranking de pontos da forca',execute:ctx=>games.rankForca(ctx)},
 {name:'cancelarjogo',aliases:['sairjogo'],category:'Jogos',description:'Cancela a partida atual',execute:ctx=>games.cancel(ctx)}
];

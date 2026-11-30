import test from 'node:test';
import assert from 'node:assert/strict';
import { parseMinecraftQuery, projectLink, extractProjectLinks, supportedVersions, formatMinecraftRow, minecraftCommands } from '../src/commands/minecraft/search.js';
test('Minecraft search defaults to Bedrock for addons and accepts edition/version filters',()=>{
 assert.deepEqual(parseMinecraftQuery(['Essentials'],'addon'),{q:'Essentials',edition:'bedrock',version:''});
 assert.deepEqual(parseMinecraftQuery(['Better','Animations','|','java','|','1.21.1'],'all'),{q:'Better Animations',edition:'java',version:'1.21.1'});
 assert.equal(parseMinecraftQuery(['abc','|','not-a-version']),null);
});
test('Accepts only official project URLs, not external hosts or download redirects',()=>{
 assert.equal(projectLink('https://mcpedl.com/essentials/','MCPEDL'),'https://mcpedl.com/essentials/');
 assert.equal(projectLink('/minecraft-bedrock/addons/essentials','CurseForge'),'https://www.curseforge.com/minecraft-bedrock/addons/essentials');
 assert.equal(projectLink('https://mcpedl.com.fake.example/essentials/','MCPEDL'),null);
 assert.equal(projectLink('/minecraft/search?search=essentials','CurseForge'),null);
 assert.equal(projectLink('/minecraft-bedrock/addons/essentials/download/1','CurseForge'),null);
});
test('Extracts matching public project links without duplicates',()=>{
 const html='<a href="/essentials/">Essentials</a><a href="/essentials/">Essentials</a><a href="/other-addon/">Other Addon</a>';
 assert.equal(extractProjectLinks(html,'MCPEDL','Essentials').length,1);
});
test('Versions come from an explicit compatibility section',()=>{
 const html='<p>Release 3.4.0</p><h3>Supported Minecraft Versions</h3><ul><li>1.21.70</li><li>26.30</li><li>1.21.70</li></ul><h3>Comments</h3><p>1.20.1</p>';
 assert.deepEqual(supportedVersions(html),['1.21.70','26.30']);
 assert.deepEqual(supportedVersions('<p>Version 1.21.70</p>'),[]);
});
test('Missing versions are labeled unconfirmed and all commands use Minecraft category',()=>{
 const text=formatMinecraftRow({title:'Example',source:'MCPEDL',edition:'Bedrock',type:'addon',description:'Example',versions:[],url:'https://mcpedl.com/example/'},0);
 assert.match(text,/Não confirmadas/);
 assert.equal(minecraftCommands.length,14);
 assert.ok(minecraftCommands.every(c=>c.category==='Minecraft'));
});

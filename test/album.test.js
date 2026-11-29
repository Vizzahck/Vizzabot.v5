import test from 'node:test';
import assert from 'node:assert/strict';
import { parseAlbumLink, albumTracks, albumYouTubeQuery, matchingAlbumVideo, reusableAlbumRecording } from '../src/commands/downloads/media.js';
test('accepts the Apple Music album URL and iTunes legacy URL',()=>{
 assert.deepEqual(parseAlbumLink('https://music.apple.com/br/album/as-20/805420917?uo=4'),{country:'BR',id:'805420917'});
 assert.deepEqual(parseAlbumLink('https://itunes.apple.com/us/album/test/id123'),{country:'US',id:'123'});
});
test('rejects external hosts and non-album links',()=>{
 for(const url of ['https://music.apple.com.example.org/br/album/a/123','http://music.apple.com/br/album/a/123','https://music.apple.com/br/playlist/a/pl.abc','https://music.apple.com:8080/br/album/a/123'])assert.equal(parseAlbumLink(url),null);
});
test('filters by album ID, deduplicates tracks, sorts discs and tracks',()=>{
 const collectionId=123;
 const track=(trackId,discNumber,trackNumber)=>({wrapperType:'track',kind:'song',collectionId,trackId,discNumber,trackNumber,trackName:'Faixa '+trackId});
 const data={results:[{wrapperType:'collection',collectionId,collectionName:'Exemplo',artistName:'Artista',trackCount:3},track(3,2,1),track(2,1,2),track(1,1,1),track(2,1,2),{...track(4,1,1),collectionId:999}]};
 const result=albumTracks(data,'123','BR');
 assert.deepEqual(result.tracks.map(t=>t.title),['Faixa 1','Faixa 2','Faixa 3']);
 assert.equal(result.tracks[0].url,'https://music.apple.com/br/album/123?i=1');
});

test('searches YouTube by artist and title, rejecting unrelated results',()=>{
 const track={artist:'Artista Exemplo',title:'Canção',duration:180};
 assert.equal(albumYouTubeQuery(track),'Artista Exemplo Canção official audio');
 const correct={id:'abcdefghijk',title:'Canção (Official Audio)',channel:'Artista Exemplo - Topic',duration:180};
 const cover={...correct,id:'abcdefghijl',title:'Canção cover'};
 const long={...correct,id:'abcdefghijm',duration:300};
 assert.equal(matchingAlbumVideo([cover,long,correct],track),correct);
});
test('requires a clear reuse license for album audio',()=>{
 assert.equal(reusableAlbumRecording({license:'Creative Commons Attribution license (reuse allowed)',age_limit:0}),true);
 assert.equal(reusableAlbumRecording({license:'Standard YouTube License'}),false);
 assert.equal(reusableAlbumRecording({}),false);
 assert.equal(reusableAlbumRecording({license:'Creative Commons Attribution',age_limit:18}),false);
});

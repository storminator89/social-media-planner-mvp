import assert from 'node:assert/strict';
import test from 'node:test';
import {plannerSearchPage,searchPlanner} from '../../public/planner-search.js';
import {CHANNELS} from '../../public/model.js';

const post = (id, title, fields = {}) => ({
  id, title, status:'draft', text:'Redaktionsnotiz', tags:[], channels:['studio'], ...fields
});
const state = posts => ({posts, channels:[{id:'studio', name:'Facebook Studio'}]});

for (const {id,name} of CHANNELS) test(name+' shortcuts separate Queue, composition and account settings',()=>{
  const data={channels:CHANNELS,posts:[post('old',name+' verbinden')]};
  const search=query=>searchPlanner(data,query,{hosted:true});
  const [queue,draft,account]=search(name);
  assert.deepEqual([queue.kind,draft.kind,account.kind],['channel','channel-post','channel-account']);
  for(const item of [queue,draft,account])assert.equal(item.id,id);
  for(const phrase of [name+' verbinden','Mit '+name+' verbinden','Bei '+name+' anmelden','Konto '+name,name+' Konto öffnen']){
    assert.deepEqual(search(phrase)[0],account);
    assert.ok(searchPlanner(data,phrase).every(item=>item.kind!=='channel-account'));
  }
  for(const phrase of [name+' planen','Beitrag '+name,name+' schreiben',name+' Beitrag erstellen']){
    assert.deepEqual(search(phrase)[0],draft);
    assert.deepEqual(searchPlanner(data,phrase)[0],draft);
  }
  assert.ok(search('Meine Notiz '+name+' zum Planen').every(item=>!item.kind.startsWith('channel-')));
  assert.ok(searchPlanner(data,name,{available:false,hosted:true}).every(item=>!item.kind.startsWith('channel-')));
});

test('shortcuts resolve aliases and custom IDs without offering invalid channels for new posts',()=>{
  const data={posts:[],channels:[{id:'video',platform:'youtube',name:'Filmstudio'},...CHANNELS.filter(c=>c.id!=='youtube')]};
  for(const [alias,id] of [['Twitter','x'],['YT','video'],['YouTube Shorts','video'],['Tik Tok','tiktok'],['IG','instagram'],['FB','facebook']]){
    const [account]=searchPlanner(data,'  '+alias+'   Login ',{hosted:true});
    assert.equal(account.kind,'channel-account');
    assert.equal(account.id,id);
    assert.equal(searchPlanner(data,alias+' Beitrag')[0].id,id);
  }
  data.channels[0].enabled=false;
  assert.ok(!searchPlanner(data,'YT planen').some(item=>item.kind==='channel-post'));
  assert.ok(!searchPlanner(state([]),'Facebook Studio anmelden',{hosted:true}).some(item=>item.kind==='channel-account'));
});

test('quick search finds X and YouTube by name and common aliases and keeps custom queue IDs', () => {
  const data = {
    channels:[{id:'x',name:'X'},{id:'video',platform:'youtube',name:'YouTube'}],
    posts:[post('item','Twitter-Entwurf',{channels:['x']})]
  };
  for (const [phrase,id] of [['X','x'],[' TwItTeR ','x'],['YouTube','video'],['YT','video'],['YouTube Shorts','video']]) {
    const [result] = searchPlanner(data,phrase);
    assert.equal(result.kind,'channel',phrase);
    assert.equal(result.id,id,phrase);
    assert.ok(searchPlanner(data,phrase,{available:false}).every(item=>item.kind!=='channel'));
  }
});

test('TikTok opens the channel by name and the hosted draft upload by intent',()=>{
  const data={channels:[{id:'video',platform:'tiktok',name:'TikTok'}],posts:[]};
  for (const phrase of ['TiKToK','tik tok']) {
    const [result]=searchPlanner(data,phrase,{hosted:true});
    assert.equal(result.kind,'channel');
    assert.equal(result.id,'video');
  }
  for (const phrase of ['TikTok Upload','TikTok Postfach','Video hochladen','Tik Tok Entwurf']) {
    const [result]=searchPlanner(data,phrase,{hosted:true});
    assert.equal(result.kind,'page');
    assert.equal(plannerSearchPage(result.page),'/tiktok-upload.html');
    assert.equal(searchPlanner(data,phrase).some(item=>item.page==='tiktok'),false);
  }
});

test('exact titles stay visible when older contextual matches exceed the result limit', () => {
  const broad = Array.from({length:10},(_,i) => post('draft-'+i,'Redaktionsnotiz '+i,{text:'Stadtfest im Juni'}));
  const data = state([...broad, post('prefix','Stadtfest Doku'),post('exact','Stadtfest')]);
  const before = structuredClone(data);
  const results = searchPlanner(data,'Stadtfest');
  assert.deepEqual(results.filter(item => item.kind === 'post').map(item => item.id),[
    'exact','prefix','draft-0','draft-1','draft-2','draft-3','draft-4','draft-5'
  ]);
  assert.deepEqual(data,before);
});

test('title relevance recognizes German accents and normalized spaces without losing cross-field hits', () => {
  const results = searchPlanner(state([
    post('context','Redaktionsnotiz',{tags:['Aktion'],variantTexts:{studio:'Frühling'}}),
    post('reordered','Aktion für den Frühling'),post('phrase','Kampagne Frühling Aktion'),
    post('prefix','Frühling Aktion 2027'),post('exact','Frühling  Aktion')
  ]),' FRUHLING   AKTION ');
  assert.deepEqual(results.slice(0,5).map(item => item.id),['exact','prefix','phrase','reordered','context']);
});

test('exact post titles outrank command aliases while named views still open directly', () => {
  const data = state([post('title','Inhalte',{status:'idea'}),post('context','Übersicht fürs Team',{text:'Kalender'})]);
  const title = searchPlanner(data,'Inhalte');
  assert.equal(title[0].kind,'idea');
  assert.equal(title[0].id,'title');
  const view = searchPlanner(data,'Kalender');
  assert.equal(view[0].kind,'view');
  assert.equal(view[0].view,'calendar');
  assert.deepEqual(view.slice(-3).map(item => [item.kind,item.view,item.query]),[
    ['filter','backlog','Kalender'],['filter','queue','Kalender'],['filter','media','Kalender']
  ]);
  assert.ok(searchPlanner(data,'Inhalte',{available:false}).every(item => !Object.hasOwn(item,'id')));
});

test('quick search finds a saved channel-only video, a channel filter and hosted tools', () => {
  const data = state([post('clip','Making-of',{
    mediaItems:[],channelMediaItems:{studio:[{id:'trailer',url:'/api/planner/media/trailer',
      type:'video/mp4',name:'Trailer.mp4',alt:'Hinter den Kulissen'}]},
  })]);
  assert.deepEqual(searchPlanner(data,'Trailer')[0],{kind:'media',id:'trailer',title:'Trailer.mp4',detail:'Video'});
  assert.equal(searchPlanner(data,'Kulissen')[0].id,'trailer');
  assert.deepEqual(searchPlanner(data,'Facebook Studio')[0],{kind:'channel',id:'studio',title:'Facebook Studio',detail:'Kanal · Queue'});
  const comments = searchPlanner(data,'Kommentar',{hosted:true}).find(item=>item.kind==='page');
  assert.equal(plannerSearchPage(comments.page),'/comments.html');
  assert.equal(searchPlanner(data,'Kommentare').some(item=>item.page==='comments'),false);
  assert.equal(plannerSearchPage('//external.test'),null);
});

test('search offers direct publishing and account pages only on hosted installations', () => {
  const commands = {
    'Kanalstatus':'/post-groups.html',
    'LinkedIn veröffentlichen':'/social-publish.html?provider=linkedin',
    'Unternehmensseite':'/linkedin.html',
    'Mastodon veröffentlichen':'/mastodon-publish.html',
    'Mastodon einrichten':'/mastodon.html',
    'Pinterest veröffentlichen':'/pinterest-publish.html',
    'Reddit veröffentlichen':'/reddit-publish.html',
    'Threads veröffentlichen':'/social-publish.html?provider=threads'
  };
  for (const [phrase, href] of Object.entries(commands)) {
    const pages = hosted => searchPlanner(state([]),phrase,{hosted})
      .filter(item => item.kind === 'page').map(item => plannerSearchPage(item.page));
    assert.deepEqual(pages(true), [href]);
    assert.deepEqual(pages(false), []);
  }
});

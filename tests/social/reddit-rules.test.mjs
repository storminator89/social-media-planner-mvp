import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {redditName,redditPostError,validRedditCommunity,redditTitleOnlyAllowed} from '../../modules/data/reddit-rules.mjs';

const limits={flairRequired:true,titleMin:2,titleMax:300,body:'optional',titleRequired:[],titleForbidden:[],textForbidden:[]};
const community={name:'de',rules:[{title:'Regel 1',description:'Seid freundlich.'}],flairs:[{id:'abc',text:'Frage'}],nsfw:false,requirements:limits};
const post={community:'de',title:'Frage',text:'',flairId:'abc',spoiler:false,nsfw:false};
const validate=(changes,rules={},sub={})=>redditPostError({...post,...changes},{...community,requirements:{...limits,...rules},...sub});

test('editor and Worker apply identical community and post checks',async()=>{
  const read=path=>readFile(new URL('../../'+path+'/reddit-rules.mjs',import.meta.url),'utf8');
  assert.equal(await read('public/data-client'),await read('modules/data'));
  for (const value of ['de','r/de','/r/de',' R/de ']) assert.equal(redditName(value),'de');
  for (const value of [null,[],{},'/r/','a','_a','de+fr','de?after=abc','de/../other','de%2Fx','de\nx','a'.repeat(22)]) {
    assert.equal(redditName(value),null);
  }
  assert.equal(redditTitleOnlyAllowed([],' Titel '),true);
  assert.equal(redditTitleOnlyAllowed(['file'],'Titel'),false);
  assert.equal(redditTitleOnlyAllowed([],' '.repeat(5)),false);
  assert.equal(redditTitleOnlyAllowed([],'Titel\nZeile'),false);
});

test('community labels, duplicate flair IDs and unsupported body requirements fail closed',()=>{
  assert.equal(validRedditCommunity(community),true);
  for (const change of [{name:''},{nsfw:0},{rules:[{title:'\u202eRegel',description:''}]},{flairs:[]},
    {flairs:[...community.flairs,...community.flairs]},{requirements:{...limits,titleMin:301}},
    {requirements:{...limits,body:'markdown'}},{requirements:{...limits,textForbidden:[null]}}]) {
    assert.equal(validRedditCommunity({...community,...change}),false);
  }
  assert.equal(validate({community:'deutsch'}),'REDDIT_COMMUNITY_UNAVAILABLE');
  assert.equal(validate({community:'DE'}),null);
  assert.equal(validate({flairId:null}),'REDDIT_FLAIR_INVALID');
  assert.equal(validate({flairId:'hidden'},{flairRequired:false}),'REDDIT_FLAIR_INVALID');
  assert.equal(validate({flairId:null},{flairRequired:false}),null);
  assert.equal(validate({}, {},{nsfw:true}),'REDDIT_NSFW_REQUIRED');
  assert.equal(validate({nsfw:true,spoiler:true},{},{nsfw:true}),null);
  assert.equal(validate({spoiler:1}),'INVALID_REQUEST');
});

test('community filters treat terms literally, fold case and normalize Unicode',()=>{
  assert.equal(validate({title:'[FRAGE] Heute?'},{titleRequired:['[Frage]','[Hilfe]']}),null);
  assert.equal(validate({title:'Frage'},{titleRequired:['[Frage]']}),'REDDIT_TITLE_INVALID');
  assert.equal(validate({title:'Titel'},{titleForbidden:['.*']}),null);
  assert.equal(validate({title:'Café'},{titleForbidden:['CAFE\u0301']}),'REDDIT_TITLE_INVALID');
  assert.equal(validate({text:'Hier ist WERBUNG.'},{textForbidden:['Werbung']}),'REDDIT_TEXT_INVALID');
  assert.equal(validate({title:'😀'}),'REDDIT_TITLE_INVALID');
  assert.equal(validate({title:'🙂🙂'}),null);
  assert.equal(validate({title:'Text\u2069'}),'REDDIT_TITLE_INVALID');
  assert.equal(validate({text:'\t\n'},{body:'required'}),'REDDIT_TEXT_INVALID');
  assert.equal(validate({text:'Hallo'},{body:'forbidden'}),'REDDIT_TEXT_INVALID');
  assert.equal(validate({text:''},{body:'forbidden'}),null);
  assert.equal(validate({text:'a'.repeat(20001)}),'REDDIT_TEXT_INVALID');
  assert.equal(validate({text:'\udc00'}),'REDDIT_TEXT_INVALID');
});

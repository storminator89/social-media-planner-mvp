import {createQueueAccounts} from '../../public/queue-accounts.js';
import assert from 'node:assert/strict';
import {test} from 'node:test';
import vm from 'node:vm';
import {CHANNELS} from '../../public/model.js';
import {queueDeliveryRenderer,openQueuedX,queuedAccount,queuedRenewal,queuedLogin,queuedLoginReview,queuedReturnProvider} from '../../public/queue-delivery.js';
import {editorialHandoff,nativePublicationHandoff,openXComposer} from '../../public/editorial-handoff.js';
import {readSocialRoute} from '../../public/social-publish.js';
import {validSocialText} from '../../public/social-text.js';
import {createTaktStore} from '../../public/data-client/takt-adapter.mjs';

const photo = {id:'photo',url:'/api/planner/media/photo',name:'Morning.jpg',type:'image/jpeg',alt:'Ein heller Morgen'};
const channels = ['facebook','instagram','bluesky','mastodon','linkedin','tiktok','threads','pinterest','reddit'];
const plan = {
  revision:17,
  channels:CHANNELS,
  posts:[{id:'beitrag',title:'Morgen <Plan>',text:'Redaktioneller Mustertext',status:'scheduled',channels,
    variantTexts:{instagram:'Eigener Instagram-Text',pinterest:'Eigener Pin-Text'},mediaItems:[photo],
    channelMediaItems:{facebook:[photo],instagram:[photo],bluesky:[photo],mastodon:[],linkedin:[photo],tiktok:[],threads:[],pinterest:[photo],reddit:[]}}]
};
const timestamp = '2026-12-10T08:00:00.000Z';
const metaId = 'a'.repeat(64);
const bskyId = 'b'.repeat(43);
const instagram = {id:metaId,postId:'beitrag',channelId:'instagram',provider:'instagram',state:'published',sourceMatches:true,recordedAt:timestamp};

for (const provider of ['pinterest','reddit']) test(provider+' can renew and inspect the same saved variant without opening a stale submission',()=>{
  const grant={provider,connectionId:'34da1302-adf9-412e-8888-e965a4d288c1',revision:2};
  const journal={readyProviders:[],renewableProviders:[grant]};
  const getStoredMediaSize=()=>1000;
  const render=options=>queueDeliveryRenderer(plan,{hosted:true,channel:provider,journal,getStoredMediaSize,...options})(plan.posts[0]);
  const html=render();
  assert.match(html,/data-queue-renew="beitrag"/);
  assert.match(html,/Erneuern &amp; prüfen/);
  assert.match(html,/data-queue-manual/);
  assert.doesNotMatch(html,/publish\.html|34da1302/);
  assert.doesNotMatch(render({hosted:false}),/data-queue-renew/);
  const button={dataset:{queueRenew:'beitrag',queueDeliveryChannel:provider,revision:'17'}};
  assert.deepEqual(queuedRenewal(plan,journal,button,getStoredMediaSize),
    {grant,href:'/'+provider+'-publish.html#planner=beitrag&channel='+provider+'&revision=17'});
  assert.equal(queuedRenewal({...plan,revision:18},journal,button,getStoredMediaSize),null);
  assert.equal(queuedRenewal(plan,{...journal,readyProviders:[provider]},button,getStoredMediaSize),null);
  const receipt={...instagram,provider,channelId:provider,id:bskyId,state:'unconfirmed'};
  const locked={...journal,social:[receipt]};
  assert.doesNotMatch(render({journal:locked}),/data-queue-renew/);
  assert.equal(queuedRenewal(plan,locked,button,getStoredMediaSize),null);
  const changed=structuredClone(plan);
  changed.posts[0].channelMediaItems[provider]=provider==='reddit'?[photo]:[];
  assert.equal(queuedRenewal(changed,journal,button,getStoredMediaSize),null);
});

function intentFixture() {
  const opened=[];
  const ownerDocument={
    createElement(tag) {
      assert.equal(tag,'a');
      return {click(){opened.push(this);}};
    }
  };
  const post={id:'entwurf',channels:['x'],title:'Ankündigung',text:'Allgemein',status:'draft',mediaItems:[],
    variantTexts:{x:'Guten Morgen ☀️\n#Wetter & mehr?text="test"+100% https://example.net/?a=2&b=3'}};
  const state={...plan,posts:[post]};
  const button={dataset:{queueX:post.id,queueDeliveryChannel:'x',revision:String(state.revision)},ownerDocument};
  return {state,post,button,opened};
}

test('X only hands the saved channel text to the official web intent on click and keeps confirmation manual',()=>{
  const {post,state,button,opened}=intentFixture();
  for(const hosted of [false,true]){
    const html=queueDeliveryRenderer(state,{hosted})(post);
    assert.match(html,/data-queue-x="entwurf" data-revision="17"/);
    assert.match(html,/Text in X öffnen/);
    assert.match(html,/data-queue-handoff="entwurf"[^>]+data-queue-manual/);
    assert.match(html,/takt-icons\.svg#x-brand"/);
    assert.doesNotMatch(html,/takt-icons\.svg#x"|x\.com|Allgemein|Guten|Veröffentlicht|bestätigt/);
  }
  const [choice]=editorialHandoff(state,post.id);
  assert.equal(choice.external.url,'https://x.com/intent/tweet');
  assert.equal(nativePublicationHandoff(choice),null);
  assert.equal(opened.length,0);
  assert.equal(openQueuedX(state,button),true);
  assert.equal(opened.length,1);
  const [{href,target,rel,referrerPolicy}]=opened;
  const url=new URL(href);
  assert.equal(url.origin+url.pathname,'https://x.com/intent/tweet');
  assert.equal(url.hash,'');
  assert.deepEqual([...url.searchParams],[['text',post.variantTexts.x]]);
  assert.deepEqual({target,rel,referrerPolicy},{target:'_blank',rel:'noopener noreferrer',referrerPolicy:'no-referrer'});
  const journal={manual:[{postId:post.id,channelId:'x',confirmedAt:timestamp}]};
  const confirmed=queueDeliveryRenderer(state,{journal})(post);
  assert.match(confirmed,/Manuell bestätigt/);
  assert.doesNotMatch(confirmed,/data-queue-x|Text in X öffnen/);
});

test('stale or ineligible X buttons never open a draft or silently skip media',()=>{
  const {post,state,button,opened}=intentFixture();
  for(const change of [{revision:18},{channels:[{id:'x',platform:'threads',name:'Threads'}]},
    {channels:[{id:'x',platform:'x',name:'X',enabled:false}]}]){
    assert.equal(openQueuedX({...state,...change},button),false);
  }
  for(const change of [{cover:'forms'},{mediaItems:[photo]},{status:'archived'},{planningStatus:{kind:'review'}},
    {scheduleBinding:{schemaVersion:0}},...['','  ','🌿'.repeat(281),'\ud800','a\u0000b'].map(x=>({variantTexts:{x}}))]){
    const changed={...post,...change};
    assert.equal(openQueuedX({...state,posts:[changed]},button),false);
    assert.doesNotMatch(queueDeliveryRenderer(state)(changed),/data-queue-x/);
  }
  assert.equal(opened.length,0);
  const [photoChoice]=editorialHandoff({...state,posts:[{...post,mediaItems:[photo]}]},post.id);
  assert.deepEqual(photoChoice.files,[photo]);
  assert.equal(openXComposer(button.ownerDocument,photoChoice),true);
  assert.equal(new URL(opened[0].href).searchParams.get('text'),post.variantTexts.x);
  const [empty]=editorialHandoff({...state,posts:[{...post,variantTexts:{x:''}}]},post.id);
  assert.equal(openXComposer(button.ownerDocument,empty),true);
  assert.equal(opened[1].href,'https://x.com/intent/tweet');
  assert.equal(openXComposer(button.ownerDocument,{...empty,provider:'facebook'}),false);
  assert.equal(opened.length,2);
});

test('YouTube upload uses only a revision-bound reference and the matching stored video',()=>{
  const video={id:'video1',name:'Neuheiten.mp4',type:'video/mp4',url:'/api/planner/media/video1',alt:'Vorschau'};
  const post={id:'film',title:'🌿'.repeat(101),text:'Spannender Film',status:'draft',channels:['youtube'],mediaItems:[video]};
  const state={...plan,posts:[post]};
  const getStoredMediaSize=id=>id===video.id ? 8*1024*1024 : null;
  const [choice]=editorialHandoff(state,post.id,{youtubeEnabled:true,getStoredMediaSize});
  assert.deepEqual(choice.external,{url:'https://studio.youtube.com/',label:'YouTube Studio öffnen'});
  assert.equal(choice.title,'🌿'.repeat(100));
  assert.deepEqual(choice.files,[video]);
  assert.deepEqual(nativePublicationHandoff(choice),{label:'Upload prüfen',href:'#youtube-planner=film&channel=youtube&revision=17'});
  const render=(options={},value=post)=>queueDeliveryRenderer(state,{hosted:true,getStoredMediaSize,...options})(value);
  assert.match(render(),/href="#youtube-planner=film&amp;channel=youtube&amp;revision=17" data-youtube-planner/);
  assert.match(render(),/Upload prüfen/);
  assert.match(render(),/data-queue-manual/);
  assert.doesNotMatch(render(),/Neuheiten|Spannender Film|video1/);
  assert.match(render({},{...post,status:'scheduled',text:'',mediaItems:[{...video,type:'video/webm'}]}),/data-youtube-planner/);
  const manual={manual:[{postId:post.id,channelId:'youtube',confirmedAt:timestamp}]};
  assert.match(render({journal:manual}),/Manuell bestätigt/);
  for(const options of [{hosted:false},{youtubeEnabled:false},{journal:manual},{getStoredMediaSize:undefined},
    ...[0,8*1024*1024+1,1.1,'12',null].map(size=>({getStoredMediaSize:()=>size}))]){
    assert.doesNotMatch(render(options),/youtube-planner/);
    assert.match(render(options),/data-queue-handoff="film"/);
  }
  for(const patch of [{mediaItems:[]},{mediaItems:[photo]},{mediaItems:[{...video,name:''}]},{cover:'forms'},
    {mediaItems:[{name:'Video.webm',type:'video/webm',alt:'',dataUrl:'data:video/webm;base64,QUJD'}]}]){
    const html=render({},{...post,...patch});
    assert.doesNotMatch(html,/youtube-planner/);
    assert.match(html,/data-queue-handoff="film"/);
  }
});

test('one multi-channel post links each eligible platform directly and preserves manual entry points', () => {
  const post = plan.posts[0];
  const journal = {mastodon:[],manual:[],historyCoverage:{manual:true,mastodon:true}};
  const html = queueDeliveryRenderer(plan,{hosted:true,journal})(post);
  assert.match(html,/href="\/meta\.html#planner=beitrag&amp;channel=facebook&amp;revision=17"/);
  assert.match(html,/href="\/meta\.html#planner=beitrag&amp;channel=instagram&amp;revision=17"/);
  assert.match(html,/href="\/bluesky-publish\.html#planner=beitrag&amp;channel=bluesky&amp;revision=17"/);
  assert.match(html,/href="\/mastodon-publish\.html#planner=beitrag&amp;revision=17"/);
  for (const id of channels) assert.ok(html.includes(`data-queue-delivery-channel="${id}"`));
  assert.equal((html.match(/data-queue-handoff="beitrag"/g)??[]).length,channels.length);
  assert.doesNotMatch(html,/Redaktioneller Mustertext|Morgen <Plan>|data-action="publish"/);

  const local = queueDeliveryRenderer(plan,{channel:'instagram'})(post);
  assert.match(local,/data-queue-delivery-channel="instagram"[^>]*data-queue-handoff="beitrag"/);
  assert.doesNotMatch(local,/href="\/meta\.html|data-queue-delivery-channel="facebook"/);
  assert.equal(queueDeliveryRenderer(plan,{hosted:true})({...post,planningStatus:{kind:'review'}}),'');
  assert.equal(queueDeliveryRenderer(plan,{hosted:true})({...post,status:'archived'}),'');
});

test('hosted and manual paths use the same channel-specific saved copy and media', () => {
  const choices = editorialHandoff(plan,'beitrag',{metaEnabled:true,blueskyEnabled:true,mastodonEnabled:true});
  assert.equal(choices.length,channels.length);
  assert.ok(choices.every(choice=>choice.external?.url.startsWith('https://')));
  const instagramChoice = choices.find(choice=>choice.id==='instagram');
  assert.equal(instagramChoice.text,'Eigener Instagram-Text');
  assert.deepEqual(instagramChoice.files,[photo]);
  const mastodonChoice = choices.find(choice=>choice.id==='mastodon');
  assert.deepEqual(mastodonChoice.files,[]);
  assert.match(nativePublicationHandoff(mastodonChoice).href,/^\/mastodon-publish\.html#/);
  assert.equal(nativePublicationHandoff(choices.find(choice=>choice.id==='threads')),null);
});

test('actual channel receipts replace preparation without treating a different variant as published', () => {
  const journal = {
    manual:[{id:'manual',postId:'beitrag',channelId:'linkedin',confirmedAt:timestamp}],
    meta:[instagram],
    schedule:{jobs:[{...instagram,state:'scheduled',scheduledAt:timestamp}]},
    bluesky:[{id:bskyId,postId:'beitrag',channelId:'bluesky',state:'published',sourceMatches:false,recordedAt:timestamp}],
  };
  const html = queueDeliveryRenderer(plan,{hosted:true,journal})(plan.posts[0]);
  assert.match(html,new RegExp(`queue-delivery-published[^>]*data-queue-delivery-channel="instagram"[^>]*href="/meta.html#receipt=${metaId}"`));
  assert.match(html,/queue-delivery-published[^>]*data-queue-delivery-channel="linkedin"[^>]*Manuell bestätigt/);
  assert.match(html,/data-queue-delivery-channel="bluesky"[^>]*Frühere Fassung veröffentlicht[^>]*href="\/bluesky-publish\.html#planner=/);
  assert.doesNotMatch(html,/channel=instagram|Versand geplant/);
  const pending = {meta:[instagram,{...instagram,id:'c'.repeat(64),state:'unconfirmed',sourceMatches:false,recordedAt:timestamp}]};
  const attention = queueDeliveryRenderer(plan,{hosted:true,journal:pending,channel:'instagram'})(plan.posts[0]);
  assert.match(attention,/queue-delivery-unconfirmed[^>]+Ausgang offen[^>]+#receipt=/);
  assert.doesNotMatch(attention,/data-queue-handoff|data-queue-manual/);
});

test('edited variants after a closed rejection can be reviewed, unresolved attempts remain locked',()=>{
  for (const channel of ['instagram','facebook','bluesky']) {
    const source=channel==='bluesky'?'bluesky':'meta';
    const row={...instagram,channelId:channel,provider:channel,id:source==='meta'?metaId:bskyId};
    function render(state,sourceMatches) {
      const journal={[source]:[{...row,state,sourceMatches}]};
      return queueDeliveryRenderer(plan,{hosted:true,journal,channel})(plan.posts[0]);
    }
    const next=render('rejected',false);
    assert.match(next,/Frühere Fassung/);
    assert.match(next,/#planner=beitrag/);
    assert.doesNotMatch(next,/#receipt=/);
    for(const html of [render('rejected',true),render('unconfirmed',false),render('processing',false)]) {
      assert.match(html,/#receipt=/);
      assert.doesNotMatch(html,/#planner=|data-queue-manual/);
    }
  }
});

test('unbound receipts are never assigned to a matching platform by name', () => {
  const journal = {meta:[{...instagram,postId:null,channelId:null}]};
  const html = queueDeliveryRenderer(plan,{hosted:true,journal,channel:'instagram'})(plan.posts[0]);
  assert.doesNotMatch(html,/Veröffentlicht|#receipt=/);
  assert.match(html,/channel=instagram/);
});

test('connected text channels use only the saved variant and retain the manual handoff', () => {
  const post=plan.posts[0];
  const journal={readyProviders:['linkedin','threads']};
  const hosted=queueDeliveryRenderer(plan,{hosted:true,journal})(post);
  assert.match(hosted,/href="\/social-publish\.html\?provider=threads#planner=beitrag&amp;channel=threads&amp;revision=17"/);
  assert.match(hosted,/data-queue-manual aria-label="[^"]*Threads · Manuelle Übergabe"/);
  assert.match(hosted,/provider=linkedin#planner=beitrag/);
  assert.doesNotMatch(hosted,/Redaktioneller Mustertext/);
  const draft={...post,status:'draft',mediaItems:[],channelMediaItems:Object.fromEntries(channels.map(channel=>[channel,[]]))};
  const render=(options={},value=draft)=>queueDeliveryRenderer(plan,{hosted:true,journal,channel:'linkedin',...options})(value);
  assert.match(render(),/provider=linkedin#planner=beitrag&amp;channel=linkedin&amp;revision=17/);
  for (const options of [{hosted:false},{journal:undefined},{journal:{readyProviders:['threads']}}]){
    assert.doesNotMatch(render(options),/social-publish/);
    assert.match(render(options),/data-queue-handoff="beitrag"/);
  }
  for(const value of [{cover:'cover'},{variantTexts:{linkedin:'  '}},{variantTexts:{linkedin:'x'.repeat(3001)}},
    {variantTexts:{linkedin:'bad\0text'}},{id:'invalid&post'},{scheduleBinding:{schemaVersion:0}}]){
    assert.doesNotMatch(render({},{...draft,...value}),/social-publish/);
  }
  const over={...post,variantTexts:{threads:'🌿'.repeat(126)}};
  assert.doesNotMatch(queueDeliveryRenderer(plan,{hosted:true,journal,channel:'threads'})(over),/social-publish/);
  const [thread]=editorialHandoff(plan,'beitrag',{channelId:'threads',readyProviders:journal.readyProviders});
  assert.equal(nativePublicationHandoff(thread).label,'Threads-Versand prüfen');
  assert.equal(thread.external.url,'https://www.threads.com/intent/post');
});

test('open and confirmed social receipts override new actions, ended attempts allow fresh review',()=>{
  const readyProviders=['threads'];
  const row={provider:'threads',id:'y'.repeat(43),channelId:'threads',postId:'beitrag',sourceMatches:true,recordedAt:timestamp};
  const render=(state,extra={})=>queueDeliveryRenderer(plan,{hosted:true,channel:'threads',
    journal:{readyProviders,social:[{...row,state,...extra}]}})(plan.posts[0]);
  for(const state of ['scheduled','unconfirmed','published']){
    const html=render(state);
    assert.ok(html.includes('/social-publish.html?provider=threads#receipt='+row.id));
    assert.doesNotMatch(html,/planner=|data-queue-manual/);
    const [choice]=editorialHandoff(plan,'beitrag',{readyProviders,channelId:'threads',social:[{...row,state}]});
    assert.equal(nativePublicationHandoff(choice),null);
  }
  for(const state of ['blocked','rejected','cancelled','expired']){
    assert.match(render(state),/provider=threads#planner=/);
    assert.match(render(state),/data-queue-manual/);
  }
  assert.match(render('published',{sourceMatches:false}),/Frühere Fassung veröffentlicht[^>]+provider=threads#planner=/);
  assert.match(render('unconfirmed',{sourceMatches:false}),/Ausgang offen[^>]+provider=threads#receipt=/);
  assert.doesNotMatch(render('published',{postId:null,channelId:null,sourceMatches:null}),/#receipt=/);
});

test('Pinterest checks the saved variant, allows editable title and alt, and leaves manual tools available',async()=>{
  const readyProviders=['pinterest'],channel='pinterest';
  const pin={...photo,id:'pin',url:'/api/planner/media/pin',type:'image/png',alt:'',name:'Pin.png'};
  const post={...plan.posts[0],title:'🌿'.repeat(120),channelMediaItems:{...plan.posts[0].channelMediaItems,pinterest:[pin]}};
  const state={...plan,posts:[post]};
  const maxBytes=2*1024*1024;
  const stored=[{id:'photo',size:maxBytes+1},{id:'pin',size:maxBytes}];
  const store=createTaktStore({channels:CHANNELS,timezone:'UTC',client:{load:async()=>({schemaVersion:3,revision:0,channels:[],posts:[],media:stored})}});
  const {getStoredMediaSize}=store;
  assert.equal(getStoredMediaSize('pin'),null);
  await store.load();
  assert.equal(getStoredMediaSize('pin'),maxBytes);
  assert.equal(getStoredMediaSize('missing'),null);
  const render=(options={},value=post)=>queueDeliveryRenderer(state,{hosted:true,journal:{readyProviders},channel,getStoredMediaSize,...options})(value);
  const [choice]=editorialHandoff(state,post.id,{channelId:channel,readyProviders,getStoredMediaSize});
  assert.equal(choice.title,'🌿'.repeat(100));
  assert.equal(choice.text,'Eigener Pin-Text');
  assert.deepEqual(choice.files,[pin]);
  assert.deepEqual(nativePublicationHandoff(choice),{
    label:'Pinterest-Versand prüfen',href:'/pinterest-publish.html#planner=beitrag&channel=pinterest&revision=17'
  });
  assert.match(render(),/href="\/pinterest-publish\.html#planner=beitrag&amp;channel=pinterest&amp;revision=17"/);
  assert.match(render(),/data-queue-manual/);
  assert.doesNotMatch(render(),/Eigener Pin-Text|social-publish/);
  const draft={id:'pinpost',channels:['pinterest'],text:'',status:'draft',mediaItems:[{...pin,type:'image/jpeg',alt:'x'.repeat(501)}]};
  assert.match(render({},draft),/pinterest-publish/);
  assert.match(render({},{...draft,text:'🌿'.repeat(800)}),/pinterest-publish/);
  for(const options of [{hosted:false},{journal:undefined},{journal:{readyProviders:['threads']}},{getStoredMediaSize:undefined},
    ...[0,-1,1.5,maxBytes+1,null,'3'].map(size=>({getStoredMediaSize:()=>size}))]){
    assert.doesNotMatch(render(options),/pinterest-publish/);
    assert.match(render(options),/data-queue-handoff="beitrag"/);
  }
  for(const patch of [{mediaItems:[]},{mediaItems:[pin,photo]},{mediaItems:[{...pin,type:'image/webp'}]},
    {mediaItems:[{type:'image/png',name:'Pin.png',alt:'Halbmond',dataUrl:'data:image/png;base64,QUJD'}]},
    {text:'🌿'.repeat(801)},{text:'\u0000'},{text:'\ud800'},{cover:'nature'},{scheduleBinding:{schemaVersion:0}}]){
    const html=render({},{...draft,...patch});
    assert.doesNotMatch(html,/pinterest-publish/);
    assert.match(html,/data-queue-handoff="pinpost"/);
  }
});

test('Pinterest active and confirmed deliveries link to their receipt and suppress a second review',()=>{
  const readyProviders=['pinterest'],channel='pinterest',getStoredMediaSize=()=>12345;
  const row={provider:channel,channelId:channel,id:'p'.repeat(43),postId:'beitrag',sourceMatches:true,recordedAt:timestamp,boardName:'Ideen <Winter>'};
  const render=(attempt)=>queueDeliveryRenderer(plan,{hosted:true,channel,getStoredMediaSize,
    journal:{readyProviders,social:[attempt]}})(plan.posts[0]);
  for(const state of ['scheduled','unconfirmed','published']){
    const attempt={...row,state};
    const html=render(attempt);
    assert.ok(html.includes('/pinterest-publish.html#receipt='+row.id));
    assert.match(html,/Ideen &lt;Winter&gt;/);
    assert.doesNotMatch(html,/planner=|<Winter>|data-queue-manual/);
    const [choice]=editorialHandoff(plan,'beitrag',{readyProviders,channelId:channel,social:[attempt],getStoredMediaSize});
    assert.equal(nativePublicationHandoff(choice),null);
  }
  assert.match(render({...row,state:'unconfirmed',sourceMatches:false}),/pinterest-publish\.html#receipt=/);
  for(const state of ['published','cancelled','blocked','expired','rejected']){
    assert.match(render({...row,state,sourceMatches:false}),/pinterest-publish\.html#planner=/);
  }
});

test('Reddit sends only a saved reference to its dedicated review and keeps the manual submit flow',()=>{
  const readyProviders=['reddit'],channel='reddit';
  const post={...plan.posts[0],variantTexts:{reddit:'Eigene Fassung\t🌿\r\nZweite Zeile'}};
  const state={...plan,posts:[post]};
  const render=(options={},value=post)=>queueDeliveryRenderer(state,{hosted:true,journal:{readyProviders},channel,...options})(value);
  const [choice]=editorialHandoff(state,post.id,{channelId:channel,readyProviders});
  assert.equal(choice.title,post.title);
  assert.equal(choice.text,post.variantTexts.reddit);
  assert.equal(choice.external.url,'https://www.reddit.com/submit');
  assert.deepEqual(nativePublicationHandoff(choice),{
    label:'Reddit-Versand prüfen',href:'/reddit-publish.html#planner=beitrag&channel=reddit&revision=17'
  });
  assert.match(render(),/href="\/reddit-publish\.html#planner=beitrag&amp;channel=reddit&amp;revision=17"/);
  assert.match(render(),/data-queue-manual/);
  assert.doesNotMatch(render(),/Eigene Fassung|Redaktioneller Mustertext|social-publish/);
  assert.equal(validSocialText('reddit',post.text),false);
  assert.equal(readSocialRoute('?provider=reddit','#planner=beitrag&channel=reddit&revision=17'),null);
  const draft={id:'entwurf',channels:[channel],status:'draft',text:'',title:'Nur Titel',mediaItems:[]};
  assert.match(render({},draft),/reddit-publish\.html#planner=entwurf/);
  assert.match(render({},{...draft,title:'',text:'🌿'.repeat(10000)}),/reddit-publish/);
  for(const options of [{hosted:false},{journal:undefined},{journal:{readyProviders:[]}},{journal:{readyProviders:['threads']}}]){
    assert.doesNotMatch(render(options),/reddit-publish/);
    assert.match(render(options),/data-queue-handoff="beitrag"/);
  }
  for(const patch of [{mediaItems:[photo]},{title:' '},{text:'\0'},{text:'\ud800'},{text:'\u007f'},
    {text:'🌿'.repeat(10000)+'x'},{cover:'nature'},{scheduleBinding:{schemaVersion:0}},{id:'invalid&post'}]){
    const html=render({},{...draft,...patch});
    assert.doesNotMatch(html,/reddit-publish/);
    assert.match(html,/data-queue-handoff=/);
  }
  for(const patch of [{revision:-1},{revision:undefined},{channels:[{id:channel,enabled:false}]}]){
    const [manual]=editorialHandoff({...state,...patch},post.id,{channelId:channel,readyProviders});
    assert.equal(nativePublicationHandoff(manual),null);
    assert.equal(manual.external.url,'https://www.reddit.com/submit');
  }
  for(const status of ['archived','idea'])assert.equal(render({},{...draft,status}),'');
});

test('Reddit queue keeps the community visible, blocks duplicate reviews and allows deliberate retry',()=>{
  const readyProviders=['reddit'],channel='reddit';
  const row={provider:channel,channelId:channel,id:'r'.repeat(43),postId:'beitrag',sourceMatches:true,recordedAt:timestamp,community:'Design_Nord'};
  const render=attempt=>queueDeliveryRenderer(plan,{hosted:true,channel,journal:{readyProviders,social:[attempt]}})(plan.posts[0]);
  for(const state of ['unconfirmed','published']){
    const attempt={...row,state};
    const html=render(attempt);
    assert.ok(html.includes('/reddit-publish.html#receipt='+row.id));
    assert.match(html,/r\/Design_Nord<\/small>/);
    assert.doesNotMatch(html,/planner=|social-publish|data-queue-manual/);
    const [choice]=editorialHandoff(plan,'beitrag',{readyProviders,channelId:channel,social:[attempt]});
    assert.equal(nativePublicationHandoff(choice),null);
    assert.equal(choice.external.label,'Reddit öffnen');
  }
  assert.match(render({...row,state:'unconfirmed',sourceMatches:false}),/reddit-publish\.html#receipt=/);
  assert.match(render({...row,state:'published',sourceMatches:false}),/reddit-publish\.html#planner=/);
  const failed=render({...row,state:'rejected'});
  assert.match(failed,/reddit-publish\.html#planner=/);
  assert.match(failed,/Versand abgelehnt/);
  assert.match(failed,/r\/Design_Nord/);
  assert.match(failed,/data-queue-manual/);
});

const tiktokVideo={id:'video1',name:'Neuheiten.mp4',type:'video/mp4',url:'/api/planner/media/video1',alt:'Eine Wiese im Wind'};
const tiktokPost={id:'film',title:'Morgen',text:'Allgemein',variantTexts:{tiktok:'Kanaltext'},status:'draft',channels:['tiktok'],mediaItems:[tiktokVideo]};
const tiktokPlan={...plan,posts:[tiktokPost]};
const tiktokOptions={hosted:true,channel:'tiktok',getStoredMediaSize:id=>id==='video1'?8*1024*1024:null};
const tiktokJournal={readyProviders:['tiktok']};
const tiktokRecord={postId:'film',channelId:'tiktok',id:'u'.repeat(43),provider:'tiktok',state:'inbox',recordedAt:timestamp,
  targetLabel:'Studio <Sommer>',sourceMatches:true,scheduledAt:null,timezone:null,remoteUrl:null};
const tiktokRender=(journal=tiktokJournal,options={},post=tiktokPost)=>queueDeliveryRenderer(tiktokPlan,{...tiktokOptions,journal,...options})(post);
test('TikTok opens a video review only for a saved MP4 or WebM, never passing a media URL or caption in the link',()=>{
  const [choice]=editorialHandoff(tiktokPlan,'film',{...tiktokOptions,...tiktokJournal});
  assert.equal(choice.text,'Kanaltext');
  assert.deepEqual(choice.files,[tiktokVideo]);
  assert.deepEqual(choice.external,{url:'https://www.tiktok.com/tiktokstudio/upload',label:'TikTok Studio öffnen'});
  assert.deepEqual(nativePublicationHandoff(choice),{label:'TikTok-Upload prüfen',href:'/tiktok-upload.html#planner=film&channel=tiktok&revision=17'});
  const html=tiktokRender();
  assert.ok(html.includes('href="/tiktok-upload.html#planner=film&amp;channel=tiktok&amp;revision=17"'));
  assert.match(html,/Upload prüfen/);
  assert.match(html,/data-queue-manual/);
  assert.doesNotMatch(html,/Neuheiten|Allgemein|video1|Kanaltext|youtube-planner/);
  assert.equal(validSocialText('tiktok','Text'),false);
  assert.equal(readSocialRoute('?provider=tiktok','#planner=film&channel=tiktok&revision=17'),null);
  for (const tiktok of ['','☀'.repeat(2200),'🌿'.repeat(2200)]) {
    const post={...tiktokPost,status:'scheduled',variantTexts:{tiktok},mediaItems:[{...tiktokVideo,type:'video/webm'}]};
    assert.match(tiktokRender(tiktokJournal,{},post),/tiktok-upload\.html#planner/);
  }
  for(const journal of [null,{}, {readyProviders:['threads']},{...tiktokJournal,manual:[{postId:'film',channelId:'tiktok',confirmedAt:timestamp}]}]){
    assert.doesNotMatch(tiktokRender(journal),/tiktok-upload/);
    assert.match(tiktokRender(journal),/data-queue-handoff="film"/);
  }
  for(const options of [{hosted:false},{getStoredMediaSize:undefined},
    ...[0,8*1024*1024+1,1.1,'12',null].map(size=>({getStoredMediaSize:()=>size}))]){
    assert.doesNotMatch(tiktokRender(tiktokJournal,options),/tiktok-upload/);
    assert.match(tiktokRender(tiktokJournal,options),/data-queue-handoff="film"/);
  }
  for(const patch of [{mediaItems:[]},{mediaItems:[photo]},{mediaItems:[{...tiktokVideo,name:''}]},{cover:'forms'},
    {mediaItems:[{name:'Video.webm',type:'video/webm',alt:'Lokal',dataUrl:'data:video/webm;base64,QUJD'}]},
    {variantTexts:{tiktok:''},mediaItems:[{...tiktokVideo,alt:' '}]},{variantTexts:{tiktok:'a'.repeat(2201)}},{variantTexts:{tiktok:'a\0b'}}]){
    const fallback=tiktokRender(tiktokJournal,{},{...tiktokPost,...patch});
    assert.doesNotMatch(fallback,/tiktok-upload/);
    assert.match(fallback,/data-queue-handoff="film"/);
  }
});

test('TikTok processing and inbox remain distinct from publication and take precedence over a prior send and retry',()=>{
  for (const [state,label] of [['processing','In Verarbeitung'],['inbox','Im TikTok-Postfach'],['unconfirmed','Ausgang offen']]) {
    const current={...tiktokRecord,state,sourceMatches:false};
    const other={...tiktokRecord,id:bskyId,state:'published'};
    const journal={...tiktokJournal,social:[other,{...other,id:'j'.repeat(43),state:'cancelled'},current]};
    const html=tiktokRender(journal);
    assert.ok(html.includes('/tiktok-upload.html#receipt='+current.id));
    assert.ok(html.includes(label));
    assert.match(html,/Studio &lt;Sommer&gt;/);
    assert.doesNotMatch(html,/data-queue-manual|#planner|Veröffentlicht|<Sommer>|data-queue-renew/);
    const [choice]=editorialHandoff(tiktokPlan,'film',{...tiktokOptions,...journal});
    assert.equal(choice.external,undefined);
    assert.equal(choice.socialHref,undefined);
    assert.deepEqual(nativePublicationHandoff(choice),{label:'TikTok-Status prüfen',href:'/tiktok-upload.html#receipt='+current.id});
  }
  for (const state of ['rejected','cancelled']) {
    assert.match(tiktokRender({...tiktokJournal,social:[{...tiktokRecord,state}]}),/tiktok-upload\.html#planner/);
  }
  assert.match(tiktokRender({...tiktokJournal,social:[{...tiktokRecord,state:'published'}]}),/Veröffentlicht/);
  assert.match(tiktokRender({...tiktokJournal,social:[{...tiktokRecord,state:'published',sourceMatches:false}]}),/Frühere Fassung/);
});

test('an expired TikTok grant opens a fresh preview only without an active upload, otherwise the existing receipt',()=>{
  const grant={provider:'tiktok',connectionId:'34da1302-adf9-412e-8888-e965a4d288c1',revision:4};
  const journal={readyProviders:[],renewableProviders:[grant]};
  const button={dataset:{queueRenew:'film',queueDeliveryChannel:'tiktok',revision:'17'}};
  const renew=journal=>queuedRenewal(tiktokPlan,journal,button,tiktokOptions.getStoredMediaSize);
  assert.deepEqual(renew(journal),{grant,href:'/tiktok-upload.html#planner=film&channel=tiktok&revision=17'});
  assert.match(tiktokRender(journal),/Erneuern &amp; prüfen/);
  for (const state of ['processing','inbox']) {
    const active={...journal,social:[{...tiktokRecord,state,sourceMatches:false}]};
    assert.deepEqual(renew(active),{grant,href:'/tiktok-upload.html#receipt='+tiktokRecord.id});
    const html=tiktokRender(active);
    assert.match(html,/data-queue-renew="film"/);
    assert.match(html,/Erneuern &amp; prüfen/);
    assert.doesNotMatch(html,/#planner|data-queue-manual|34da1302/);
  }
  for (const state of ['unconfirmed','published']) {
    const done={...journal,social:[{...tiktokRecord,state}]};
    assert.equal(renew(done),null);
    assert.doesNotMatch(tiktokRender(done),/data-queue-renew/);
  }
  assert.equal(renew({...journal,readyProviders:['tiktok']}),null);
  button.dataset.revision='16';
  assert.equal(renew(journal),null);
});

test('one TikTok queue renewal reopens only the selected receipt and never redirects after leaving the planner',async()=>{
  const grant={provider:'tiktok',connectionId:'34da1302-adf9-412e-8888-e965a4d288c1',revision:4};
  for (const action of ['stay','hidden','pagehide','changed','different-provider','unconfirmed']) {
    const journal={phase:'ready',plannerState:tiktokPlan,readyProviders:[],renewableProviders:[grant],social:[tiktokRecord]};
    const label={textContent:'Im TikTok-Postfach · Erneuern & prüfen'};
    const button={dataset:{queueRenew:'film',queueDeliveryChannel:'tiktok',revision:'17'},isConnected:true,
      setAttribute(){},removeAttribute(){},querySelector:()=>label};
    const window=new EventTarget();
    const document=Object.assign(new EventTarget(),{hidden:false,querySelector:()=>null});
    const requests=[],opened=[];
    let confirm;
    const context=vm.createContext({window,document,journal,queuedRenewal,AbortController,state:tiktokPlan,store:tiktokOptions,
      config:{enableHostedProviderCallbacks:true},saving:false,view:'queue',queueMode:'plan',
      renewSocialPublisher:(provider,input,{signal})=>new Promise(resolve=>{requests.push({provider,...input,signal});confirm=resolve;}),
      notify(){},refreshJournal(){},location:{assign:path=>opened.push(path)}});
    const {renewQueueAccount}=createQueueAccounts({
      session:()=>context,store:context.store,hosted:true,browser:window,document,location:context.location,
      notify:context.notify, refresh:context.refreshJournal,renew:context.renewSocialPublisher
    });
    const pending=renewQueueAccount(button);
    await renewQueueAccount(button);
    assert.equal(requests.length,1);
    assert.equal(requests[0].provider,'tiktok');
    assert.equal(requests[0].connectionId,grant.connectionId);
    assert.equal(requests[0].revision,grant.revision);
    assert.equal(button.disabled,true);
    if (action==='hidden') {
      document.hidden=true;document.dispatchEvent(new Event('visibilitychange'));
      document.hidden=false;document.dispatchEvent(new Event('visibilitychange'));
    }
    if (action==='pagehide') window.dispatchEvent(new Event('pagehide'));
    if (action==='changed') context.journal={...journal,social:[]};
    confirm({publisher:action==='unconfirmed'?null:action==='different-provider'?'/reddit-publish.html':'/tiktok-upload.html'});
    await pending;
    assert.equal(button.disabled,false);
    assert.equal(label.textContent,'Im TikTok-Postfach · Erneuern & prüfen');
    assert.deepEqual(opened,action==='stay'?['/tiktok-upload.html#receipt='+tiktokRecord.id]:[]);
  }
});

function loginFixture(provider,route='start') {
  const mediaItems=['youtube','tiktok'].includes(provider)?[tiktokVideo]:['instagram','facebook','bluesky','pinterest'].includes(provider)?[photo]:[];
  const post={id:'beitrag',title:'Morgen',text:'Redaktioneller Mustertext',status:'draft',channels:[provider],mediaItems};
  const state={...plan,posts:[post]};
  const journal={loginRoutes:{[provider]:route},readyProviders:[]};
  const social=['linkedin','threads','tiktok','pinterest','reddit'].includes(provider);
  const linked={loginRoutes:{[provider]:'linked'},readyProviders:social?[provider]:[]};
  const button={dataset:{queueConnect:post.id,queueDeliveryChannel:provider,revision:'17',href:'https://example.invalid/',route:'wrong'}};
  const ref={postId:post.id,channelId:provider,provider,revision:17,href:'https://example.invalid/'};
  const getStoredMediaSize=()=>1024;
  const render=(options={})=>queueDeliveryRenderer(state,{hosted:true,channel:provider,journal,getStoredMediaSize,...options})(state.posts[0]);
  const select=(extra={})=>queuedLogin(state,{...journal,...extra},button,getStoredMediaSize);
  const review=(extra={})=>queuedLoginReview(state,{...linked,...extra},ref,getStoredMediaSize);
  return {state,post,journal,linked,ref,button,social,render,select,review,getStoredMediaSize};
}

test('a cancelled login can only take the user back to its unchanged post and enabled channel',()=>{
  for(const provider of ['youtube','linkedin','threads','tiktok','pinterest','reddit','bluesky']){
    const {state,ref,post}=loginFixture(provider);
    assert.equal(queuedReturnProvider(state,ref),provider);
    assert.equal(queuedReturnProvider(state,null),null);
    for(const delta of [{postId:'missing'},{channelId:'missing'},{revision:16},{revision:'17'},{provider:'other'}])
      assert.equal(queuedReturnProvider(state,{...ref,...delta}),null);
    for(const delta of [{channels:[]},{status:'archived'},{planningStatus:{kind:'review'}}])
      assert.equal(queuedReturnProvider({...state,posts:[{...post,...delta}]},ref),null);
    for(const delta of [{enabled:false},{platform:'other'}])
      assert.equal(queuedReturnProvider({...state,channels:[{id:provider,...delta}]},ref),null);
    assert.equal(queuedReturnProvider({...state,posts:[{...post,status:'scheduled'}]},ref),provider);
  }
});

test('known account blockers replace hosted login, renewal and review without losing manual handoff',()=>{
  for (const [provider,issue] of [['facebook','setup'],['instagram','storage'],['linkedin','profile'],['bluesky','setup'],
      ['threads','profile'],['tiktok','storage'],['pinterest','storage'],['reddit','setup'],['youtube','storage']]) {
    const {state,journal,linked,render,select,review,getStoredMediaSize}=loginFixture(provider);
    const expected={setup:'Konto einrichten',profile:'Nur Profil',storage:'Speicher fehlt'}[issue];
    const accountIssues={[provider]:issue};
    const button={dataset:{queueAccount:'beitrag',queueDeliveryChannel:provider,revision:'17',provider:'other'}};
    for (const scenario of [{},journal,linked,{renewableProviders:[{provider}]}]) {
      const info={...scenario,phase:'ready',plannerState:state,accountIssues};
      const html=render({journal:info});
      assert.match(html,/data-queue-account="beitrag" data-revision="17"/);
      assert.match(html,/data-queue-handoff="beitrag"[^>]+data-queue-manual/);
      assert.ok(html.includes('data-queue-delivery-channel="'+provider+'"') && html.includes(expected));
      assert.doesNotMatch(html,/<a |#planner|youtube-planner|data-queue-renew|data-queue-connect|Upload prüfen|Versand prüfen/);
      assert.equal(queuedAccount(state,info,button),provider);
      assert.doesNotMatch(render({hosted:false,journal:info}),/data-queue-account|Konto einrichten|Nur Profil|Speicher fehlt/);
      assert.equal(queuedRenewal(state,info,{dataset:{...button.dataset,queueRenew:'beitrag'}},getStoredMediaSize),null);
    }
    assert.equal(select({accountIssues}),null);
    assert.equal(review({accountIssues}),null);
  }
});

test('local account navigation rechecks the saved channel, planner and outstanding receipts',()=>{
  const {state,post,render}=loginFixture('instagram');
  const journal={phase:'ready',plannerState:state,accountIssues:{instagram:'storage'}};
  const button={dataset:{queueAccount:post.id,queueDeliveryChannel:'instagram',revision:'17'}};
  const target=(info=journal,patch={})=>queuedAccount(state,info,{dataset:{...button.dataset,...patch}});
  for(const patch of [{queueAccount:'unknown'},{queueDeliveryChannel:'threads'},{revision:'016'},{revision:17}])
    assert.equal(target(journal,patch),null);
  for (const patch of [{phase:'loading'},{plannerState:{...state}},{accountIssues:{}},
      ...[{},['setup'],'constructor','other'].map(ag=>({accountIssues:{instagram:ag}})),
      {manual:[{postId:post.id,channelId:'instagram',confirmedAt:timestamp}]},{meta:[instagram]},
      {meta:[{...instagram,state:'unconfirmed',sourceMatches:false}]}]) {
    const info={...journal,...patch};
    assert.equal(target(info),null);
    assert.doesNotMatch(render({journal:info}),/data-queue-account/);
  }
  const existing=render({journal:{...journal,meta:[instagram]}});
  assert.ok(existing.includes('#receipt='+metaId));
  assert.doesNotMatch(existing,/Speicher fehlt|data-queue-manual/);
  assert.equal(target({...journal,meta:[{...instagram,sourceMatches:false}]}),'instagram');
  for (const patch of [{status:'archived'},{planningStatus:{kind:'review'}},{channels:[]},{scheduleBinding:{schemaVersion:0}}]){
    state.posts=[{...post,...patch}];
    assert.equal(target(),null);
    assert.doesNotMatch(render({journal}),/data-queue-account/);
  }
  state.posts=[post];
  state.channels=[{id:'instagram',enabled:false}];
  assert.equal(target(),null);
  assert.doesNotMatch(render({journal}),/data-queue-account/);
  state.channels=[{id:'instagram',platform:'threads'}];
  assert.equal(target(),null);
  assert.equal(target({...journal,accountIssues:{threads:'profile'}}),'threads');
});

test('account issues stay local to the affected provider of a multi-channel draft',()=>{
  const journal={accountIssues:{instagram:'storage',linkedin:'setup'},loginRoutes:{threads:'start'},readyProviders:['reddit']};
  const html=queueDeliveryRenderer(plan,{hosted:true,journal})(plan.posts[0]);
  assert.equal((html.match(/data-queue-account=/g)??[]).length,2);
  assert.match(html,/data-queue-delivery-channel="instagram"[^>]+data-queue-account=/);
  assert.match(html,/data-queue-delivery-channel="threads"[^>]+data-queue-connect=/);
  assert.match(html,/data-queue-delivery-channel="facebook"[^>]+href="\/meta\.html#planner=/);
  assert.match(html,/href="\/reddit-publish\.html#planner=beitrag/);
});

for (const [provider,path,route='start'] of [
  ['instagram','/meta.html','instagram'],['instagram','/meta.html'],['facebook','/meta.html'],
  ['bluesky','/bluesky-publish.html'],['youtube',''],['linkedin','/social-publish.html?provider=linkedin'],
  ['threads','/social-publish.html?provider=threads'],['pinterest','/pinterest-publish.html'],
  ['reddit','/reddit-publish.html'],['tiktok','/tiktok-upload.html']
]) test(provider+' ('+route+') offers a hosted login and returns only to the same eligible review',()=>{
  const {state,journal,linked,ref,button,social,render,select,review,getStoredMediaSize}=loginFixture(provider,route);
  const href=path+'#'+(provider==='youtube'?'youtube-':'')+'planner=beitrag&channel='+provider+'&revision=17';
  const html=render();
  assert.match(html,/data-queue-connect="beitrag" data-revision="17"/);
  assert.match(html,/data-queue-handoff="beitrag"[^>]+data-queue-manual/);
  assert.ok(html.includes('data-queue-delivery-channel="'+provider+'"'));
  assert.ok(html.includes(provider!=='instagram'?'Verbinden &amp; prüfen':route==='instagram'?'Mit Instagram verbinden':'Über Facebook verbinden'));
  assert.doesNotMatch(html,/<a |#planner|youtube-planner|data-queue-renew|Redaktioneller Mustertext|Kanaltext|video1/);
  assert.deepEqual(select(),{provider,route,href});
  assert.equal(review(),href);
  assert.equal(review(journal),null);
  assert.equal(select(linked),null);
  assert.equal(select({readyProviders:[provider]}),null);
  if (social) assert.equal(review({readyProviders:[]}),null);
  if (provider==='youtube') {
    assert.doesNotMatch(render({youtubeEnabled:false}),/data-queue-connect/);
    assert.equal(review({historyCoverage:{manual:true}}),href);
  }
  for (const options of [{hosted:false},{journal:undefined},{journal:linked},{journal:{...journal,phase:'loading'}}]) {
    assert.doesNotMatch(render(options),/data-queue-connect/);
  }
  const manual=[{postId:ref.postId,channelId:provider,confirmedAt:timestamp}];
  for (const conflict of [{manual},{historyCoverage:{manual:false}},{historyPartial:true},{plannerState:{...state}},
      {phase:'loading'},{renewableProviders:[{provider}]}]) {
    assert.doesNotMatch(render({journal:{...journal,...conflict}}),/data-queue-connect/);
    assert.equal(select(conflict),null);
    assert.equal(review(conflict),null);
  }
  assert.equal(queuedLoginReview(state,linked,{...ref,provider:'other'},getStoredMediaSize),null);
  assert.equal(queuedLoginReview(state,linked,{...ref,revision:'17'},getStoredMediaSize),null);
  assert.equal(queuedLogin(state,journal,{dataset:{...button.dataset,revision:'16'}},getStoredMediaSize),null);
  state.revision++;
  assert.equal(select(),null);
  assert.equal(review(),null);
});

test('OAuth handoff rejects unsupported channels, stale or disabled variants and invalid login routes',()=>{
  for (const provider of ['mastodon','x']) {
    const {render,select,review}=loginFixture(provider);
    assert.doesNotMatch(render(),/data-queue-connect/);
    assert.equal(select(),null);
    assert.equal(review(),null);
  }
  for (const route of ['instagram','linked','https://example.invalid/',true,null]) {
    const {render,select}=loginFixture('facebook',route);
    assert.doesNotMatch(render(),/data-queue-connect/);
    assert.equal(select(),null);
  }
  for (const provider of ['instagram','bluesky','youtube','linkedin','tiktok','pinterest']) {
    const {state,post,journal,linked,ref,button,render,select,review}=loginFixture(provider);
    if (['pinterest','youtube','tiktok'].includes(provider)) {
      assert.equal(queuedLogin(state,journal,button,()=>null),null);
      assert.equal(queuedLoginReview(state,linked,ref,()=>null),null);
    }
    for (const patch of [{status:'archived'},{planningStatus:{kind:'review'}},{scheduleBinding:{schemaVersion:0}},
        {cover:'nature'},{channels:[]},{mediaItems:['bluesky','linkedin'].includes(provider)?[{...tiktokVideo,type:'video/webm'}]:[]}]){
      state.posts=[{...post,...patch}];
      assert.doesNotMatch(render(),/data-queue-connect/);
      assert.equal(select(),null);
      assert.equal(review(),null);
    }
    state.posts=[post];
    state.channels=CHANNELS.map(channel=>channel.id===provider?{...channel,enabled:false}:channel);
    assert.doesNotMatch(render(),/data-queue-connect/);
    assert.equal(select(),null);
    assert.equal(review(),null);
  }
});

test('login and return honor the selected channel’s history, including jobs and ambiguous deliveries',()=>{
  for (const [provider,source] of [['facebook','schedule'],['instagram','meta'],['bluesky','bluesky'],['tiktok','social']]) {
    const {render,select,review,journal}=loginFixture(provider);
    const historyCoverage={manual:true,meta:true,schedule:true,social:true,bluesky:true};
    assert.ok(select({historyCoverage,errors:['Unrelated endpoint']}));
    assert.equal(select({historyCoverage:{...historyCoverage,[source]:false}}),null);
    assert.equal(review({historyCoverage:{...historyCoverage,[source]:false}}),null);
    const row={...instagram,provider,channelId:provider};
    const records=record=>source==='schedule'?{schedule:{jobs:[record]},meta:[record]}:{[source]:[record]};
    for (const state of ['scheduled','processing','inbox','unconfirmed','published']) {
      const active=records({...row,state,sourceMatches:state==='published'});
      assert.doesNotMatch(render({journal:{...journal,...active}}),/data-queue-connect/);
      assert.equal(select(active),null);
      assert.equal(review(active),null);
    }
    assert.ok(select(records({...row,sourceMatches:false})));
    assert.ok(review(records({...row,channelId:'other'})));
  }
});

test('different actions on a shared post remain bound to each saved variant',()=>{
  const journal={loginRoutes:{threads:'start',instagram:'instagram',linkedin:'start',pinterest:'start'},
    readyProviders:['reddit'],renewableProviders:[{provider:'pinterest'}]};
  const getStoredMediaSize=()=>1000;
  const html=queueDeliveryRenderer(plan,{hosted:true,journal,getStoredMediaSize})(plan.posts[0]);
  assert.equal((html.match(/data-queue-connect=/g)??[]).length,3);
  assert.match(html,/data-queue-delivery-channel="threads"[^>]+data-queue-connect/);
  assert.match(html,/data-queue-delivery-channel="instagram"[^>]+data-queue-connect/);
  assert.match(html,/data-queue-delivery-channel="linkedin"[^>]+data-queue-connect/);
  assert.match(html,/data-queue-delivery-channel="pinterest"[^>]+data-queue-renew/);
  assert.match(html,/href="\/reddit-publish.html#planner=beitrag/);
  const reference={postId:'beitrag',revision:17,provider:'threads',channelId:'threads'};
  const linked={loginRoutes:{threads:'linked',reddit:'linked'},readyProviders:['threads','reddit']};
  assert.ok(queuedLoginReview(plan,linked,reference,getStoredMediaSize));
  assert.equal(queuedLoginReview(plan,linked,{...reference,channelId:'reddit'},getStoredMediaSize),null);
});

test('only an eligible saved Instagram variant can add Instagram to its current Facebook grant',()=>{
  const route={target:'instagram',connectionId:'df51333b-bd96-4bb5-b166-553701ac580d',revision:4,expiresAtMs:1796000060000};
  const journal={loginRoutes:{instagram:route,facebook:'linked'}};
  const render=options=>queueDeliveryRenderer(plan,{hosted:true,journal,channel:'instagram',...options})(plan.posts[0]);
  assert.match(render(),/Instagram hinzufügen/);
  assert.match(render(),/data-queue-connect="beitrag"/);
  assert.doesNotMatch(render({channel:'facebook'}),/Instagram hinzufügen|data-queue-connect/);
  const button={dataset:{queueConnect:'beitrag',queueDeliveryChannel:'instagram',revision:'17'}};
  assert.deepEqual(queuedLogin(plan,journal,button).route,route);
  for (const extra of [{meta:[instagram]},{historyCoverage:{manual:true,meta:true,schedule:false}},
    {loginRoutes:{instagram:{...route,revision:0}}},{loginRoutes:{instagram:{...route,target:'facebook'}}}]) {
    const changed={...journal,...extra};
    assert.doesNotMatch(render({journal:changed}),/Instagram hinzufügen|data-queue-connect/);
    assert.equal(queuedLogin(plan,changed,button),null);
  }
});

test('native Facebook limits apply before the login and still allow a longer manual draft',()=>{
  const channel='facebook';
  const review=queueDeliveryRenderer(plan,{hosted:true,channel,journal:{loginRoutes:{facebook:'start'}}});
  const render=text=>review({...plan.posts[0],text});
  assert.match(render('🌿'.repeat(5000)),/data-queue-connect/);
  for (const invalid of ['🌿'.repeat(5001),'nicht\x00unterstützt','x\ud800']) {
    assert.match(render(invalid),/data-queue-handoff/);
    assert.doesNotMatch(render(invalid),/data-queue-connect|\/meta\.html/);
  }
});

test('future calendar entries distinguish supported reviews from user-timed handoffs without asserting publication',()=>{
  const planned={...plan.posts[0],channels:[...channels,'x','youtube'],scheduledAt:'2040-02-02T10:00',
    scheduledInstant:'2040-02-02T09:00:00.000Z',timeZone:'Europe/Berlin',
    channelMediaItems:{...plan.posts[0].channelMediaItems,linkedin:[],x:[],youtube:[]}};
  const review=(channel,options={},post=planned)=>queueDeliveryRenderer(plan,{hosted:true,channel,
    journal:{readyProviders:['linkedin','pinterest','threads','reddit']},getStoredMediaSize:()=>1024,...options})(post);
  for(const id of ['facebook','instagram','pinterest','linkedin','threads']){
    const text=review(id);
    assert.doesNotMatch(text,/Kein Terminversand|Versand geplant/);
    assert.match(text,/Terminversand prüfen/);
    assert.match(review(id,{hosted:false}),/Kein Terminversand/);
  }
  for(const [id,media] of Object.entries({linkedin:[{...tiktokVideo,type:'video/webm'}],instagram:[],threads:[photo],pinterest:[],
    facebook:[photo,{...photo,id:'photo2',url:'/api/planner/media/photo2'}]})){
    const handoff=review(id,{}, {...planned,mediaItems:id==='facebook'?media:planned.mediaItems,channelMediaItems:{...planned.channelMediaItems,[id]:media}});
    assert.match(handoff,/Kein Terminversand/);
    assert.doesNotMatch(handoff,/Terminversand prüfen/);
  }
  for(const id of ['bluesky','mastodon','youtube','x','tiktok','reddit']){
    assert.match(review(id),/Kein Terminversand/);
    assert.doesNotMatch(review(id,{}, {...planned,status:'draft'}),/Kein Terminversand/);
    assert.doesNotMatch(review(id,{}, {...planned,planningStatus:{kind:'past'}}),/Kein Terminversand/);
  }
  const done=review('reddit',{journal:{manual:[{postId:planned.id,channelId:'reddit',confirmedAt:timestamp}]}});
  assert.match(done,/Manuell bestätigt/);
  assert.doesNotMatch(done,/Kein Terminversand/);
});

test('LinkedIn MP4 leads to the individual Page author review and never to a personal auto-send',()=>{
 const post={...tiktokPost,channels:['linkedin'],variantTexts:{}};
 const state={...plan,posts:[post]};
 const [choice]=editorialHandoff(state,post.id,{readyProviders:['linkedin'],getStoredMediaSize:()=>1024});
 assert.match(choice.socialHref,/^\/social-publish\.html\?provider=linkedin#planner=film&channel=linkedin/);
 assert.equal(editorialHandoff(state,post.id,{readyProviders:['linkedin'],getStoredMediaSize:()=>8388609})[0].socialHref,undefined);
});

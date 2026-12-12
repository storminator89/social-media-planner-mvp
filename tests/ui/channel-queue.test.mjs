import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {channelQueue,renderChannelQueue,QUEUE_STATUSES} from '../../public/channel-queue.js';
import {JOURNAL_FILTERS,renderQueueModes} from '../../public/publication-journal.js';
const app=readFileSync(new URL('../../public/app.js',import.meta.url),'utf8');
const html=readFileSync(new URL('../../public/index.html',import.meta.url),'utf8');
const now=new Date('2026-11-09T07:00:00.000Z');
const post=(id,extra={})=>({id,text:'Basis '+id,title:'Titel',tags:['Tipps'],variantTexts:{},channels:['instagram'],status:'scheduled',scheduledAt:'2027-03-01T13:00',scheduledInstant:'2027-03-01T12:00:00.000Z',scheduleBinding:null,timeZone:'Europe/Berlin',media:null,cover:null,createdAt:'2026-01-01T00:00:00.000Z',updatedAt:'2026-11-01T00:00:00.000Z',...extra});
const state=()=>({schemaVersion:2,revision:7,settings:{timezone:'Europe/Berlin'},channels:[{id:'instagram',name:'Instagram',postingSchedule:null},{id:'linkedin',name:'LinkedIn',postingSchedule:null}],posts:[post('later'),post('past',{scheduledAt:'2026-01-02T13:00',scheduledInstant:'2026-01-02T12:00:00.000Z'}),post('review',{scheduledAt:'2026-12-05T13:00',scheduledInstant:'2026-12-05T12:00:00.000Z',scheduleBinding:{bad:'not a valid binding'}}),post('draft',{status:'draft',scheduledAt:null,scheduledInstant:null,channels:['instagram','linkedin'],media:{id:'media1',url:'/api/planner/media/media1',alt:'Original alt',name:'original.png',type:'image/png'},variantTexts:{linkedin:'Individueller Kanaltext'}})]});
const freeze=value=>{if(value&&typeof value==='object'){Object.freeze(value);Object.values(value).forEach(freeze);}return value;};
const renderAgenda=rows=>rows.map(p=>`[${p.id}]`).join('');
test('community search covers drafts and appointments with the current destination, channel and label only',()=>{
 const s=state();
 s.channels.push({id:'reddit',name:'Reddit'});
 s.posts=[post('a',{channels:['reddit','instagram']}),post('b',{channels:['reddit'],status:'draft',scheduledAt:null,scheduledInstant:null}),
   post('c',{channels:['reddit']}),post('removed',{channels:['instagram']})];
 const receipt={provider:'reddit',postId:'a',channelId:'reddit',state:'published',sourceMatches:true,community:'Design_Nord'};
 const journal={plannerState:s,social:[receipt,{...receipt,state:'rejected',community:'Old_Target'},
   {...receipt,postId:'b',state:'unconfirmed'},{...receipt,postId:'removed'},{...receipt,postId:null,channelId:null}]};
 const options={now,query:' R/desIGN_Nord ',tag:'Tipps',journal};
 const before=structuredClone(s);
 assert.deepEqual(channelQueue(s,options).counts,{draft:1,planned:1,review:0,past:0,all:1});
 assert.equal(channelQueue(s,{...options,status:'draft'}).rows[0].id,'b');
 assert.match(renderChannelQueue(s,{...options,channel:'reddit',renderAgenda}),/\[a\]/);
 for(const patch of [{channel:'instagram'},{tag:'other'},{query:'old_target'},{journal:null},{journal:{...journal,plannerState:before}}]){
   const result=channelQueue(s,{...options,...patch});
   assert.deepEqual(result.rows,[]);
   assert.equal(result.counts.draft,0);
 }
 assert.deepEqual(s,before);
});
test('all appointments excludes drafts and counts upcoming, review, past and drafts separately without mutation',()=>{const s=freeze(state()),before=structuredClone(s),m=channelQueue(s,{now,status:'all'});assert.deepEqual(m.rows.map(p=>p.id),['past','review','later']);assert.deepEqual(m.counts,{planned:1,review:1,draft:1,past:1,all:3});assert.equal(m.draftCount,1);assert.deepEqual(s,before);});
test('default shows only upcoming and exact now is past, never published',()=>{const s=state();s.posts.push(post('at-now',{scheduledAt:'2026-11-09T08:00',scheduledInstant:now.toISOString()}));assert.deepEqual(channelQueue(s,{now}).rows.map(p=>p.id),['later']);assert.deepEqual(channelQueue(s,{now,status:'past'}).rows.map(p=>p.id),['past','at-now']);for(const row of channelQueue(s,{now,status:'all'}).rows)assert.ok(['planned','review','past'].includes(row.planningStatus.kind));});
test('one multi-channel planning record appears once in all and once in each target, with content intact',()=>{const s=state(),p=s.posts.at(-1);Object.assign(p,{status:'scheduled',scheduledAt:'2027-04-01T13:00',scheduledInstant:'2027-04-01T11:00:00.000Z'});const before=structuredClone(p);for(const channel of ['all','instagram','linkedin']){const rows=channelQueue(s,{now,channel,query:'Individueller',tag:'Tipps'}).rows;assert.equal(rows.length,1);assert.equal(rows[0].id,p.id);assert.deepEqual(rows[0].media,p.media);assert.deepEqual(rows[0].variantTexts,p.variantTexts);assert.deepEqual(rows[0].channels,p.channels);}assert.deepEqual(p,before);});
test('cross-zone and DST-fold order uses exact UTC including milliseconds',()=>{const s=state();s.posts=[post('late',{scheduledAt:'2026-10-25T02:15',scheduledInstant:'2026-10-25T01:15:00.123Z'}),post('early',{scheduledAt:'2026-10-25T02:45',scheduledInstant:'2026-10-25T00:45:00.987Z'})];const before=structuredClone(s),rows=channelQueue(s,{now,status:'all'}).rows;assert.deepEqual(rows.map(p=>p.id),['early','late']);assert.equal(rows[0].calendarTime.instant,'2026-10-25T00:45:00.987Z');assert.deepEqual(s,before);});
test('query and label filter both appointment and draft counts and keep the draft manager count',()=>{const s=state();assert.equal(channelQueue(s,{now,query:'later',tag:'Tipps'}).rows.length,1);const m=channelQueue(s,{now,query:'not here',tag:'No label'});assert.equal(m.rows.length,0);assert.equal(m.draftCount,1);assert.deepEqual(m.counts,{planned:0,review:0,draft:0,past:0,all:0});});
test('unknown queue status fails closed',()=>{for(const status of ['published','__proto__','',null])assert.throws(()=>channelQueue(state(),{status}),/Ungültiger Queue-Filter/);});
test('empty and disabled channel do not manufacture a connection or posting slots',()=>{const s=state();s.channels.push({id:'mastodon',name:'Mastodon',enabled:false,postingSchedule:null});const before=structuredClone(s),m=channelQueue(s,{now,channel:'mastodon'});assert.equal(m.rows.length,0);assert.equal(m.draftCount,0);assert.deepEqual(s,before);});
test('render is a pure read: no fetch, timers, storage, writes or media operations',t=>{for(const name of ['fetch','setTimeout','setInterval'])t.mock.method(globalThis,name,()=>assert.fail('Unexpected '+name));const s=freeze(state());const out=renderChannelQueue(s,{now,renderAgenda});assert.doesNotMatch(out,/class="queue-boundary"/);assert.doesNotMatch(out,/data-action="(?:publish|save|upload)|Veröffentlicht|Gesendet/);});
test('unavailable state never claims an empty queue or confirmed count and does not inspect state',()=>{const out=renderChannelQueue(null,{available:false,renderAgenda:()=>assert.fail()});assert.match(out,/Planung nicht verfügbar/);assert.doesNotMatch(out,/queue-status|queue-drafts|0 Beiträge|Noch keine/);});
test('render escapes channel metadata and uses the visible timezone',()=>{const s=state();s.channels[0].name='<img onerror="bad">';const out=renderChannelQueue(s,{now,channel:'instagram',renderAgenda});assert.match(out,/&lt;img onerror=&quot;bad&quot;&gt;/);assert.doesNotMatch(out,/<img/);assert.match(out,/Europe\/Berlin/);});
test('one toolbar contains the view switch and native status selector with accurate counts',()=>{for(const [status,expected,count] of [['planned','[later]',1],['past','[past]',1],['review','[review]',1],['draft','data-post-id="draft"',1],['all','[past][review][later]',3]]){const out=renderChannelQueue(state(),{now,status,renderAgenda,modeControls:renderQueueModes('plan')});assert.ok(out.includes(expected));assert.match(out,/<header class="queue-toolbar channel-queue-controls">[\s\S]*?data-queue-mode="plan"[\s\S]*?id="queue-status" aria-label="Planungsstatus"/);assert.doesNotMatch(out,/<h2|type="radio"/);assert.ok(out.includes(`<option value="${status}" selected>${QUEUE_STATUSES[status]} · ${count}</option>`));assert.equal((out.match(/<option /g)||[]).length,5);assert.equal((out.match(/ selected>/g)||[]).length,1);}});
test('empty filtered Queue surfaces one direct reset while matching Queue keeps it in Actions',()=>{
 const clean=renderChannelQueue(state(),{now,renderAgenda});assert.doesNotMatch(clean,/data-action="queue-clear"/);
 const filtered=renderChannelQueue(state(),{now,query:'not here',renderAgenda});
 const disclosure=filtered.match(/<details[^>]+data-ui-actions="queue"[^>]*>[\s\S]+?<\/details>/)[0];
 assert.match(disclosure,/data-action="queue-drafts"/);assert.doesNotMatch(disclosure,/data-action="queue-clear"/);
 assert.equal((filtered.match(/ · 0<\/option>/g)||[]).length,5);assert.match(filtered,/class="sr-only" role="status">0 Beiträge/);
 assert.match(filtered,/class="queue-empty"><svg[^>]*aria-hidden="true"[^>]*><use href="\.\/takt-icons\.svg#calendar"[\s\S]*?Keine passenden Beiträge.<\/p><button[^>]+class="button primary" data-action="queue-clear"/);
 assert.equal((filtered.match(/data-action="queue-clear"/g)||[]).length,1);
 const matched=renderChannelQueue(state(),{now,query:'later',renderAgenda});
 assert.match(matched,/<details[^>]+data-ui-actions="queue"[^>]*>[\s\S]*?<button[^>]+class="button subtle" data-action="queue-clear"/);
 assert.doesNotMatch(matched,/class="queue-empty"/);
});

test('draft queue applies channel, search and label to unique drafts and orders by last edit',()=>{
 const s=state();
 const draft={status:'draft',scheduledAt:null,scheduledInstant:null};
 s.posts.push(post('without-channel',{...draft,channels:[],updatedAt:'2026-11-05T00:00:00.000Z'}),
  post('more-recent',{...draft,channels:['linkedin'],updatedAt:'2026-11-08T00:00:00.000Z'}),post('idea',{status:'idea'}),post('archive',{status:'archived'}));
 const before=structuredClone(freeze(s));
 assert.deepEqual(channelQueue(s,{now,status:'draft'}).rows.map(p=>p.id),['more-recent','without-channel','draft']);
 const selected=channelQueue(s,{now,status:'draft',channel:'linkedin',query:'individueller',tag:'Tipps'});
 assert.deepEqual(selected.rows.map(p=>p.id),['draft']);
 assert.deepEqual(selected.counts,{planned:0,review:0,draft:1,past:0,all:0});
 assert.equal(channelQueue(s,{now,status:'draft',channel:'linkedin',query:'individueller',tag:'another'}).counts.draft,0);
 assert.equal(channelQueue(s,{now,status:'draft',channel:'mastodon',query:'individueller',tag:'Tipps'}).counts.draft,0);
 assert.deepEqual(s,before);
});

test('draft rows render edit and date controls, safe media previews, labels and no scheduled actions',()=>{
 const s=state(),draft=s.posts.at(-1);
 draft.title='<Entwurf>';
 draft.mediaItems=[{id:'safe',url:'/api/planner/media/safe',type:'image/png'}];
 draft.channelMediaItems={linkedin:[{id:'bad',url:'https://external.example/bad',type:'image/png'}]};
 const options={now,status:'draft',renderAgenda:()=>assert.fail('Drafts use their own rows')};
 const out=renderChannelQueue(s,options);
 assert.match(out,/class="queue-post-title" data-post-id="draft" aria-label="&lt;Entwurf&gt; bearbeiten"><span>&lt;Entwurf&gt;<\/span><svg[^>]*aria-hidden="true"[^>]*><use href="\.\/takt-icons\.svg#edit"><\/use><\/svg><\/button>/);
 assert.doesNotMatch(out,/>Bearbeiten<\/button>/);
 assert.match(out,/class="button primary queue-draft-plan" data-queue-plan-draft="draft"[^>]+><svg[^>]*aria-hidden="true"[^>]*><use href="\.\/takt-icons\.svg#calendar"><\/use><\/svg>Termin wählen<\/button>/);
 assert.match(out,/&lt;Entwurf&gt;/);
 assert.doesNotMatch(out,/<Entwurf>/);
 assert.match(out,/Instagram · LinkedIn/);
 assert.match(out,/aria-label="Labels"><li>Tipps/);
 assert.match(out,/src="\/api\/planner\/media\/safe"/);
 assert.match(out,/data-action="queue-drafts"><svg[^>]*><use href="\.\/takt-icons\.svg#file"><\/use><\/svg>Entwürfe verwalten/);
 assert.doesNotMatch(out,/data-queue-day|data-queue-priority|data-action="(?:queue-swap|queue-reflow|queue-times|return-drafts)"/);
 const linkedin=renderChannelQueue(s,{...options,channel:'linkedin',query:'Individueller'});
 assert.match(linkedin,/Individueller Kanaltext/);
 assert.doesNotMatch(linkedin,/<img|external\.example/);
 const noMatches=renderChannelQueue(s,{...options,tag:'another'});
 assert.match(noMatches,/Keine passenden Entwürfe/);
 assert.doesNotMatch(noMatches,/data-queue-plan-draft/);
});
test('Queue is directly reachable on desktop and mobile without a duplicate global view tab',()=>{assert.match(html,/data-view="queue" class="nav-item"/);assert.doesNotMatch(html,/data-view="queue" class="view-tab"/);const mobile=html.match(/<nav class="mobile-nav"[^>]*>(.*?)<\/nav>/s)[1];assert.match(mobile,/data-view="queue"/);assert.equal((app.match(/Object.hasOwn\(plannerViews,location.hash.slice\(1\)\)/g)||[]).length,2);assert.match(app,/let queueStatus='planned'/);});
test('queue render branch never applies calendar date-window/status, hides its toolbar, preserves loaded gate',()=>{const body=app.slice(app.indexOf("if(view==='queue'){"),app.indexOf("  $('#page-title').textContent=view==='ideas'?"));const fields=new Map(),$=key=>{if(!fields.has(key))fields.set(key,{dataset:{},setAttribute(){}});return fields.get(key);};const s=state(),before=structuredClone(s),c=vm.createContext({planningRenderedAt:String(now.getTime()),expandedActions:new Set(),view:'queue',state:s,channel:'all',query:'',postTag:'',queueStatus:'all',queueMode:'plan',calendarStatus:'past',plannerLoaded:true,journal:{plannerState:s},currentQueueDeliveryRenderer:()=>()=>'',renderAgenda,renderQueueModes,$,renderChannelQueue:(s,options)=>renderChannelQueue(s,{...options,now}),periodPosts:()=>assert.fail('date window called')});vm.runInContext('(function(){'+body+'})()',c);assert.equal($('#calendar-toolbar').hidden,true);assert.equal($('#post-filter-summary').hidden,true);assert.match($('#content').innerHTML,/\[later\]/);assert.equal(c.calendarStatus,'past');assert.deepEqual(s,before);});
test('channel sidebar labels planning targets, not fabricated connected accounts',()=>{const line=app.split('\n').find(line=>line.includes("$('#sidebar-channels').innerHTML="));assert.match(line,/state.channels.map/);assert.match(line,/\$\{esc\(c.name\)\}/);assert.match(html,/id="planning-goals-title"[^>]*aria-label="[^"]*Planungsziele[^"]*"/);assert.match(html,/id="sidebar-channels"[^>]+aria-labelledby="planning-goals-title"/);assert.doesNotMatch(line,/channel-indicator|c.handle|verbunden/);});
test('queue action handlers only open existing surfaces or clear local filters',async()=>{const handlers=new Map(),c=vm.createContext({document:{addEventListener:(name,fn)=>handlers.set(name,fn)},channel:'instagram',query:'old',postTag:'old',calendarStatus:'past',queueStatus:'review',$:()=>({value:'old',focus(){}}),goView:view=>c.opened=view,postingTimesUI:{open:id=>c.times=id},render:()=>{}});const line=app.split('\n').find(l=>l.startsWith("document.addEventListener('click',async"));vm.runInContext(line,c);const click=handlers.get('click');const e=action=>({target:{closest:()=>({dataset:{action}})}});await click(e('queue-drafts'));assert.equal(c.opened,'drafts');assert.equal(c.channel,'instagram');assert.equal(c.query,'');assert.equal(c.postTag,'');assert.equal(c.calendarStatus,'past');await click(e('queue-times'));assert.equal(c.times,'instagram');c.channel='all';await click(e('queue-times'));assert.equal(c.times,null);c.query='q';await click(e('queue-clear'));assert.equal(c.query,'');assert.equal(c.queueStatus,'review');assert.equal(c.calendarStatus,'past');});
test('native status selectors reject unknown values, preserve calendar state and restore focus',()=>{
 const handlers=new Map(),focused=[];
 const c=vm.createContext({document:{addEventListener:(name,fn)=>handlers.set(name,fn)},$:key=>({addEventListener(){},focus:()=>focused.push(key)}),
  saveIdea(){},askDiscardIdea(){},QUEUE_STATUSES,JOURNAL_FILTERS,queueStatus:'planned',journalFilter:'all',calendarStatus:'past',view:'queue',queueMode:'plan',render(){},renderJournalChange(){}});
 vm.runInContext(app.split('\n').find(line=>line.startsWith("$('#idea-form').addEventListener")),c);
 const change=(name,value)=>handlers.get('change')({target:{name,id:name,tagName:'SELECT',value}});
 change('queue-status','review');change('queue-status','published');change('other','past');
 assert.equal(c.queueStatus,'review');assert.equal(c.calendarStatus,'past');assert.deepEqual(focused,['#queue-status']);
 change('journal-filter','waiting');assert.equal(c.journalFilter,'all');
 c.queueMode='journal';change('journal-filter','waiting');change('journal-filter','other');
 assert.equal(c.journalFilter,'waiting');assert.deepEqual(focused,['#queue-status','#journal-filter']);
});

test('paused suggestions have one compact channel-only status without changing fixed times or counts',()=>{
 const s=state();s.channels[0].postingSchedule={paused:true};const before=structuredClone(s);
 const base=channelQueue(s,{now,channel:'instagram',status:'all'});
 for(const status of Object.keys(QUEUE_STATUSES)){
  const out=renderChannelQueue(s,{now,channel:'instagram',status,query:'not found',renderAgenda});
  assert.equal((out.match(/Vorschläge pausiert/g)||[]).length,1);
  assert.match(out,/class="queue-paused" role="status"/);
  assert.doesNotMatch(out,/Versand pausiert|Queue pausiert|Veröffentlichung pausiert/);
 }
 for(const channel of ['all','linkedin','missing'])assert.doesNotMatch(renderChannelQueue(s,{now,channel,renderAgenda}),/queue-paused/);
 s.channels[0].postingSchedule.paused=false;
 assert.doesNotMatch(renderChannelQueue(s,{now,channel:'instagram',renderAgenda}),/queue-paused/);
 assert.deepEqual(channelQueue(s,{now,channel:'instagram',status:'all'}),base);
 s.channels[0].postingSchedule.paused=true;assert.deepEqual(s,before);
});

test('TikTok queue search matches the saved filename, current account and active inbox on the right channel',()=>{
  const s=state();
  s.channels.push({id:'tiktok',name:'TikTok'});
  const mediaItems=[{id:'clip',url:'/api/planner/media/clip',name:'Zitronenbaum.mp4',type:'video/mp4',alt:'Obst'}];
  s.posts=[post('a',{channels:['tiktok','instagram'],mediaItems}),post('b',{channels:['tiktok'],status:'draft',scheduledAt:null,scheduledInstant:null})];
  const receipt={provider:'tiktok',postId:'a',channelId:'tiktok',state:'inbox',sourceMatches:true,targetLabel:'Atelier <Sommer>'};
  const journal={plannerState:s,social:[receipt,{...receipt,state:'rejected',targetLabel:'Vergangenheit'}]};
  const options={now,tag:'Tipps',channel:'tiktok',journal};
  for (const query of ['postfach','TiKTok-Postfach','Atelier','Zitronenbaum.mp4']) {
    assert.deepEqual(channelQueue(s,{...options,query}).rows.map(row=>row.id),['a']);
  }
  for(const patch of [{channel:'instagram'},{tag:'other'},{query:'Vergangenheit'},{journal:null},{journal:{...journal,plannerState:structuredClone(s)}}]){
    const result=channelQueue(s,{...options,query:'Atelier',...patch});
    assert.deepEqual(result.rows,[]);
  }
});

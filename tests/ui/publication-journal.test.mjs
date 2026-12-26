import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {journalRows,loadSocialHistory,readSocialHistory,readBlueskyHistory,readMetaHistory,readMetaSchedule,renderPublicationJournal,renderQueueModes} from '../../public/publication-journal.js';

const past = '2026-07-07T10:00:00.000Z';
const future = '2026-07-09T10:00:00.000Z';
const now = Date.parse('2026-07-08T10:00:00.000Z');
const plan = {
  settings:{timezone:'UTC'},
  channels:[{id:'facebook',name:'Facebook'},{id:'instagram',name:'Instagram'},{id:'mastodon',name:'Mastodon'}],
  posts:[{id:'a',title:'Kampagne',text:'Allgemein',variantTexts:{facebook:'Urlaub',instagram:'Sommerbild'},
    tags:['Sommer'],status:'scheduled',scheduledAt:'2026-07-07T10:00',scheduledInstant:past,timeZone:'UTC',channels:['facebook','instagram','mastodon']},
  {id:'b',title:'Kommend',text:'Plan',tags:[],status:'scheduled',scheduledAt:'2026-07-09T10:00',scheduledInstant:future,timeZone:'UTC',channels:['facebook']}]
};
const manual = {id:'receipt-a',postId:'a',variantId:'a-facebook',channelId:'facebook',confirmedAt:past,url:'https://example.com/post'};
const meta = {id:'a'.repeat(64),state:'processing',provider:'instagram',postId:'a',variantId:'a-instagram',channelId:'instagram',
  recordedAt:past,targetLabel:'@studio',remoteId:null,sourceMatches:true};

test('X and YouTube keep manual receipts and separate due handoffs with matching channel icons',()=>{
  const channels=[{id:'x',name:'X'},{id:'video',platform:'youtube',name:'Unser Kanal'}];
  const state={...plan,channels,posts:[{...plan.posts[0],channels:['x','video']}]};
  const options={phase:'ready',now,historyCoverage:{manual:true}};
  const due=renderPublicationJournal(state,options);
  assert.match(due,/takt-icons\.svg#x-brand"/);
  assert.match(due,/takt-icons\.svg#youtube"/);
  assert.doesNotMatch(due,/takt-icons\.svg#x"|x\.com|youtube\.com|Manuell bestätigt/);
  assert.match(due,/data-journal-channel="x"/);
  assert.match(due,/data-journal-channel="video"/);
  const receipt={...manual,channelId:'x',url:'https://x.com/studio/status/123'};
  const {counts}=journalRows(state,{...options,manual:[receipt]});
  assert.equal(counts.waiting,1);
  assert.equal(counts.published,1);
  const confirmed=renderPublicationJournal(state,{...options,manual:[receipt]});
  assert.match(confirmed,/Manuell bestätigt/);
  assert.match(confirmed,/href="https:\/\/x\.com\/studio\/status\/123" target="_blank" rel="noopener noreferrer"/);
});

test('Bluesky receipts show the original and restore a due handoff when the saved variant changes', () => {
  const state={...plan,channels:[{id:'bluesky',name:'Bluesky'}],posts:[{...plan.posts[0],channels:['bluesky']}]};
  const remoteUrl=`https://bsky.app/profile/did:plc:${'a'.repeat(24)}/post/${'b'.repeat(13)}`;
  const receipt={id:'a'.repeat(43),provider:'bluesky',state:'published',postId:'a',channelId:'bluesky',recordedAt:past,
    targetLabel:'@studio.bsky.social',remoteUrl,sourceMatches:true};
  const {receipts:bluesky}=readBlueskyHistory({receipts:[receipt],hasMore:false});
  assert.equal(journalRows(state,{bluesky,now}).counts.waiting,0);
  assert.match(renderPublicationJournal(state,{phase:'ready',bluesky,now}),new RegExp(remoteUrl.replaceAll('.','\\.')));
  const updated=[{...receipt,sourceMatches:false}];
  assert.equal(journalRows(state,{bluesky:updated,now}).counts.waiting,1);
  assert.match(renderPublicationJournal(state,{phase:'ready',bluesky:updated,now}),/Frühere Fassung veröffentlicht/);
  assert.throws(()=>readBlueskyHistory({receipts:[{...receipt,remoteUrl:'https://example.test/'}],hasMore:false}));
});
const published = {...meta,state:'published',remoteId:'987654'};
const job = {id:meta.id,state:'scheduled',provider:'instagram',postId:'a',variantId:'a-instagram',channelId:'instagram',
  scheduled:true,scheduledAt:past,timezone:'Europe/Berlin',recordedAt:past,targetLabel:'@studio'};
const schedule = (jobs,options = {}) => ({enabled:true,runnerReady:true,hasMore:false,jobs,...options});

test('due work is per channel and skips future and already tracked channels', () => {
  const {visible,counts} = journalRows(plan,{manual:[manual],meta:[meta],now});
  assert.deepEqual(counts,{all:3,scheduled:0,waiting:1,processing:1,published:1,attention:0});
  assert.deepEqual(visible.filter(row=>row.state==='waiting').map(row=>row.channelId),['mastodon']);
  assert.deepEqual(journalRows(plan,{manual:[manual],meta:[meta],now,dueAvailable:false}).counts,{all:2,scheduled:0,waiting:0,processing:1,published:1,attention:0});
});

test('confirmed historical revisions leave a new due handoff, unfinished attempts stay open for review', () => {
  const previous = {...published,sourceMatches:false};
  assert.equal(journalRows(plan,{meta:[previous],now,channel:'instagram'}).counts.waiting,1);
  assert.equal(journalRows(plan,{meta:[{...previous,state:'unconfirmed'}],now,channel:'instagram'}).counts.waiting,0);
  const state={...plan,channels:[{id:'bluesky',name:'Bluesky'}],posts:[{...plan.posts[0],channels:['bluesky']}]};
  const bluesky = [{id:'b'.repeat(43),provider:'bluesky',postId:'a',channelId:'bluesky',state:'unconfirmed',sourceMatches:false,recordedAt:past}];
  assert.equal(journalRows(state,{bluesky,now}).counts.waiting,0);
});

test('channel, whole term search and label filters act on the matching channel content', () => {
  const values = {manual:[manual],meta:[meta],now};
  assert.deepEqual(journalRows(plan,{...values,query:'Sommer Urlaub',tag:'Sommer'}).visible.map(row=>row.source),['manual']);
  assert.equal(journalRows(plan,{...values,channel:'mastodon',query:'Sommerbild'}).counts.all,0);
  assert.equal(journalRows(plan,{...values,channel:'instagram',query:'Sommerbild'}).counts.processing,1);
});

test('history accepts standalone and linked receipts without treating a preparation as publication', () => {
  const standalone={...published,id:'b'.repeat(64),postId:null,variantId:null,channelId:null,recordedAt:null,sourceMatches:null};
  const data = {receipts:[meta,standalone],hasMore:false};
  assert.deepEqual(readMetaHistory(data),data);
  for (const row of [{...meta,state:'review'},{...meta,state:'published'},{...meta,remoteId:'9'},
    {...meta,variantId:null},{...standalone,sourceMatches:false},{...published,provider:'facebook'}, {...meta,recordedAt:'2026-02-31T10:00:00.000Z'}]) {
    assert.throws(()=>readMetaHistory({receipts:[row],hasMore:false}));
  }
  assert.throws(()=>readMetaHistory({receipts:[meta,meta],hasMore:false}));
});

test('journal reveals original, historical version and pending outcome with safe links', () => {
  const result=renderPublicationJournal(plan,{phase:'ready',now,manual:[manual],meta:[{...published,sourceMatches:false},
    {...meta,id:'b'.repeat(64),state:'unconfirmed',postId:null,channelId:null,variantId:null,sourceMatches:null,targetLabel:'<b>Kanal</b>'}]});
  assert.match(result,/Frühere Fassung veröffentlicht/);
  assert.match(result,/Manuell bestätigt/);
  assert.match(result,/Ausgang offen/);
  assert.match(result,/Prüfe den Beitrag auf der Plattform, bevor du erneut sendest/);
  assert.doesNotMatch(result,/Versandtermine, fällige Übergaben|>Versandverlauf<\/h2>/);
  assert.match(result,/<h2><button type="button" class="queue-post-title" data-post-id="a" aria-label="Kampagne bearbeiten"><span>Kampagne<\/span>/);
  assert.match(result,/<h2>&lt;b&gt;Kanal&lt;\/b&gt;<\/h2>/);
  assert.match(result,/class="button primary" data-journal-handoff="a" data-journal-channel="mastodon"><svg[^>]*aria-hidden="true"[^>]*><use href="\.\/takt-icons\.svg#send"><\/use><\/svg>Übergabe öffnen/);
  assert.match(result,/href="https:\/\/example\.com\/post"/);
  assert.match(result,/\/meta\.html#receipt=[a-f0-9]{64}/);
  assert.doesNotMatch(result,/<b>Kanal<\/b>/);
  assert.doesNotMatch(renderPublicationJournal(plan,{phase:'ready',now,manual:[{...manual,url:'javascript:alert(1)'}]}),/javascript:/);
});

test('all journal entries prioritize open work while keeping other receipts in their recorded order', () => {
  const recent = new Date(now - 1000).toISOString();
  const confirmed = {...manual,confirmedAt:recent};
  const flagged = {...meta,state:'unconfirmed'};
  const result = renderPublicationJournal(plan,{phase:'ready',now,manual:[confirmed],meta:[flagged]});
  assert.ok(result.includes('journal-state-waiting') && result.includes('journal-state-unconfirmed') && result.includes('journal-state-published'));
  assert.ok(result.indexOf('journal-state-waiting') < result.indexOf('journal-state-unconfirmed'));
  assert.ok(result.indexOf('journal-state-unconfirmed') < result.indexOf('journal-state-published'));
  const filtered = renderPublicationJournal(plan,{phase:'ready',now,filter:'published',manual:[manual,{...confirmed,id:'receipt-b',postId:'b'}]});
  assert.ok(filtered.indexOf('data-post-id="b"') < filtered.indexOf('data-post-id="a"'));
  assert.doesNotMatch(filtered,/journal-state-waiting|journal-state-unconfirmed/);
});

test('archived and removed journal posts stay readable without an edit control', () => {
  const archived = {...plan,posts:[{...plan.posts[0],status:'archived'}]};
  const result = renderPublicationJournal(archived,{phase:'ready',now,manual:[manual,{...manual,id:'receipt-b',postId:'missing'}]});
  assert.match(result,/<h2>Kampagne<\/h2>/);
  assert.match(result,/<h2>Entfernter Planungsbeitrag<\/h2>/);
  assert.doesNotMatch(result,/data-post-id|data-journal-handoff/);
});

test('one unavailable feed may still refer to multiple publications or uploads', () => {
  for (const feed of ['Manuelle Veröffentlichungen','YouTube-Uploads']) {
    const result=renderPublicationJournal(plan,{phase:'ready',now,errors:[feed]});
    assert.ok(result.includes(feed+' konnten nicht geladen werden.'));
    assert.doesNotMatch(result,/journal-empty|Übergabe offen/);
  }
});

test('partial failures do not produce false overdue work and keep healthy receipts visible', () => {
  const result=renderPublicationJournal(plan,{phase:'ready',now,manual:[manual],errors:['Meta-Verlauf']});
  assert.match(result,/Meta-Verlauf konnte nicht geladen werden/);
  assert.match(result,/Manuell bestätigt/);
  assert.doesNotMatch(result,/Übergabe offen/);
  const clipped=renderPublicationJournal(plan,{phase:'ready',now,meta:[meta],historyPartial:true,filter:'waiting'});
  assert.match(clipped,/Verlauf gekürzt. Fällige Übergaben sind ausgeblendet/);
  assert.match(clipped,/<option value="waiting" selected>Zur Übergabe<\/option>/);
  assert.doesNotMatch(clipped,/journal-empty|Übergabe offen/);
  assert.match(renderQueueModes('journal'),/data-queue-mode="journal" aria-pressed="true"/);
});

test('partial provider history leaves independent due channels available without false waiting entries', () => {
  const state={...plan,channels:[...plan.channels,{id:'bluesky',name:'Bluesky'}],
    posts:[{...plan.posts[0],channels:[...plan.posts[0].channels,'bluesky']}]};
  const historyCoverage={manual:true,meta:false,schedule:true,bluesky:true,mastodon:true};
  const {visible}=journalRows(state,{now,manual:[manual],historyCoverage});
  assert.deepEqual(visible.filter(row=>row.state==='waiting').map(row=>row.channelId).sort(),['bluesky','mastodon']);
  const output=renderPublicationJournal(state,{phase:'ready',now,manual:[manual],historyCoverage,errors:['Meta-Verlauf'],filter:'waiting'});
  assert.match(output,/Meta-Verlauf konnte nicht geladen werden/);
  assert.match(output,/data-journal-channel="bluesky"/);
  assert.doesNotMatch(output,/data-journal-channel="instagram"/);
  const missingManual={...historyCoverage,manual:false,meta:true};
  assert.equal(journalRows(state,{now,historyCoverage:missingManual}).counts.waiting,0);
  const clippedMeta={...historyCoverage,meta:true,schedule:false};
  assert.equal(journalRows(state,{now,historyCoverage:clippedMeta,channel:'mastodon',schedule:schedule([],{hasMore:true})}).counts.waiting,1);
});

test('refresh keeps confirmed rows in view without stale actions or counts', () => {
  const result=renderPublicationJournal(plan,{
    phase:'loading',now,manual:[manual],meta:[meta],schedule:schedule([job]),modeControls:renderQueueModes('journal')
  });
  assert.match(result,/aria-busy="true"/);
  assert.match(result,/Wird aktualisiert/);
  assert.match(result,/journal-state-published/);
  assert.match(result,/data-journal-refresh[^>]*aria-disabled="true"/);
  assert.doesNotMatch(result,/journal-state-(?:scheduled|waiting|processing)|data-post-id|data-journal-handoff|>Original<| · \d+<\/option>/);
});

test('only the current Journal refresh can replace receipts and errors', async () => {
  const app=readFileSync(new URL('../../public/app.js',import.meta.url),'utf8');
  const source=app.slice(app.indexOf('async function refreshJournal('),app.indexOf('\nfunction openEditorialHandoff('));
  const requests=[];
  const ctx=vm.createContext({
    state:plan,journalRequest:0,journal:{phase:'ready',plannerState:plan,manual:[manual],errors:[]},
    config:{enableHostedProviderCallbacks:false},manualPublications:{list:()=>new Promise((resolve,reject)=>requests.push({resolve,reject}))},
    renderJournalChange(){}
  });
  vm.runInContext(source,ctx);

  const first=ctx.refreshJournal({keepKnown:true});
  assert.equal(ctx.journal.phase,'loading');
  assert.equal(ctx.journal.manual[0],manual);
  ctx.state={...plan};
  const latest=ctx.refreshJournal({keepKnown:true});
  assert.equal(ctx.journal.plannerState,ctx.state);
  assert.equal(ctx.journal.manual,undefined);
  requests[1].resolve([{...manual,id:'newer'}]);
  await latest;
  assert.equal(ctx.journal.manual[0].id,'newer');
  requests[0].resolve([manual]);
  await first;
  assert.equal(ctx.journal.manual[0].id,'newer');

  const failed=ctx.refreshJournal({keepKnown:true});
  assert.equal(ctx.journal.manual[0].id,'newer');
  requests[2].reject(Error('timeout'));
  await failed;
  assert.equal(ctx.journal.phase,'ready');
  assert.equal(ctx.journal.manual.length,0);
  assert.equal(ctx.journal.errors[0],'Manuelle Veröffentlichungen');
});

test('reads strictly linked scheduled Meta jobs, checks dates and time zones, and reserves published state for a receipt', () => {
  const {jobs:[parsed]} = readMetaSchedule(schedule([job]));
  assert.equal(parsed.id,job.id);
  assert.equal(parsed.scheduled,true);
  assert.equal(parsed.scheduledAt,past);
  for (const invalid of [
    {...job,scheduled:false}, {...job,state:'review'}, {...job,state:'published'}, {...job,remoteId:'538'},
    {...job,scheduledAt:'2026-02-31T10:00:00.000Z'}, {...job,timezone:'+02:00'}, {...job,timezone:'bad/zone'},
    {...job,channelId:null}, {...job,recordedAt:'tomorrow'}, {...job,reason:'<img>'}, {...job,warning:'lowercase'}
  ]) assert.throws(() => readMetaSchedule(schedule([invalid])));
  assert.throws(() => readMetaSchedule(schedule([job,job])));
  assert.throws(() => readMetaSchedule(schedule([job],{runnerReady:'true'})));
  const completed = readMetaSchedule(schedule([{...job,state:'published',remoteId:published.remoteId,warning:'CAPTION_NOT_ATTACHED'}]));
  assert.equal(completed.jobs[0].remoteId,published.remoteId);
});

test('actual scheduled jobs suppress duplicate due handoffs and completed history with the same receipt ID', () => {
  const pending = journalRows(plan,{schedule:schedule([job]),now});
  assert.equal(pending.counts.scheduled,1);
  assert.equal(pending.counts.published,0);
  assert.deepEqual(pending.visible.filter(row=>row.state==='waiting').map(row=>row.channelId).sort(),['facebook','mastodon']);
  const processing = journalRows(plan,{schedule:schedule([{...job,state:'processing'}]),meta:[meta],now});
  assert.equal(processing.counts.processing,1);
  assert.equal(processing.visible.filter(row=>row.id===job.id).length,1);
  const verified = journalRows(plan,{schedule:schedule([job]),meta:[published],now});
  assert.equal(verified.counts.scheduled,0);
  assert.equal(verified.counts.published,1);
  assert.equal(verified.visible.find(row=>row.id===job.id).source,'schedule');
  assert.equal(journalRows(plan,{schedule:schedule([job]),channel:'instagram',query:'Sommerbild',tag:'Sommer',now}).counts.scheduled,1);
});

test('cancelled, expired, and blocked job states leave room for a due manual handoff where no result exists', () => {
  for (const state of ['cancelled','expired','blocked']) {
    const journal = journalRows(plan,{schedule:schedule([{...job,state}]),channel:'instagram',now});
    assert.equal(journal.counts.waiting,1);
    assert.equal(journal.counts.published,0);
    assert.equal(journal.counts.attention,state==='cancelled'?0:1);
  }
  const blocked = renderPublicationJournal(plan,{phase:'ready',now,channel:'instagram',schedule:schedule([{...job,state:'blocked',reason:'META_SCHEDULE_SOURCE_CHANGED'}])});
  assert.match(blocked,/Versand blockiert/);
  assert.match(blocked,/Beitrag oder Termin geändert/);
  assert.match(blocked,/Übergabe öffnen/);
  assert.doesNotMatch(blocked,/journal-state-published/);
});

test('scheduled filter displays exact target, selected time, safe receipt link and runner status', () => {
  const second = {...job,id:'b'.repeat(64),scheduledAt:future,targetLabel:'<b>Geschütztes Ziel</b>',recordedAt:future};
  const result = renderPublicationJournal(plan,{phase:'ready',filter:'scheduled',now,schedule:schedule([second,job],{runnerReady:false}),modeControls:renderQueueModes('journal')});
  assert.match(result,/<header class="queue-toolbar journal-controls">[\s\S]*?data-queue-mode="journal"[\s\S]*?id="journal-filter" data-journal-filter="scheduled" aria-label="Versandstatus"/);
  assert.match(result,/<option value="scheduled" selected>Geplant · 2<\/option>/);
  assert.match(result,/data-journal-refresh aria-label="Versandverlauf aktualisieren"/);
  assert.match(result,new RegExp(`datetime="${past}">[^<]*12:00 · Europe/Berlin`));
  assert.ok(result.indexOf(`datetime="${past}"`) < result.indexOf(`datetime="${future}"`));
  assert.match(result,/Fällig, Ausführung ausstehend/);
  assert.match(result,/Keine aktuelle Rückmeldung vom Meta-Zeitdienst/);
  assert.match(result,/\/meta\.html#receipt=[a-f0-9]{64}[^>]*><svg[^>]*><use href="\.\/takt-icons\.svg#calendar"><\/use><\/svg>Versandtermin<\/a>/);
  assert.match(result,/&lt;b&gt;Geschütztes Ziel&lt;\/b&gt;/);
  assert.doesNotMatch(result,/<b>Geschütztes Ziel/);
  const unavailable = renderPublicationJournal(plan,{phase:'ready',now,filter:'waiting',schedule:schedule([job],{hasMore:true})});
  assert.match(unavailable,/Fällige Übergaben sind ausgeblendet/);
  assert.doesNotMatch(unavailable,/journal-empty|Übergabe offen/);
  const disabled = renderPublicationJournal(plan,{phase:'ready',now,schedule:schedule([job],{enabled:false,runnerReady:false})});
  assert.match(disabled,/Zeitgesteuerter Meta-Versand deaktiviert/);
});

const linkedin={id:'q'.repeat(43),provider:'linkedin',postId:'a',channelId:'linkedin',state:'published',sourceMatches:true,
  recordedAt:past,scheduledAt:null,timezone:null,targetLabel:'Studio <Sommer>',remoteUrl:'https://www.linkedin.com/feed/update/urn:li:ugcPost:98452/'};
const threads={...linkedin,id:'t'.repeat(43),provider:'threads',channelId:'threads',targetLabel:'@studio',remoteUrl:null};
const socialPlan={...plan,channels:[{id:'threads',name:'Threads'},{id:'linkedin',name:'LinkedIn'},{id:'mastodon',name:'Mastodon'}],
  posts:[{...plan.posts[0],channels:['threads','linkedin','mastodon']}]};

test('only an unambiguous renewable publisher can offer the queue a refresh',()=>{
  const row={provider:'reddit',connectionId:'34da1302-adf9-412e-8888-e965a4d288c1',revision:2};
  const data={readyProviders:[],receipts:[],hasMore:false,renewableProviders:[row]};
  assert.deepEqual(readSocialHistory({...data,renewableProviders:[{...row,redirect:'https://example.test/'}]}),data);
  for (const renewableProviders of [null,{},[row,row],[null],[{...row,provider:'threads'}],[{...row,revision:-1}],[{...row,connectionId:'id'}]]) {
    assert.throws(()=>readSocialHistory({...data,renewableProviders}));
  }
  assert.throws(()=>readSocialHistory({...data,readyProviders:['reddit']}));
});

test('social history uses only the signed-in endpoint and strictly validates provider, slot and original URL',async t=>{
  const data={readyProviders:['threads','linkedin'],receipts:[linkedin,threads],hasMore:false};
  const fetch=t.mock.method(globalThis,'fetch',async()=>Response.json(data));
  assert.deepEqual(await loadSocialHistory(),data);
  const [path,options]=fetch.mock.calls[0].arguments;
  assert.equal(path,'/api/providers/social/publishing/history');
  assert.equal(options.credentials,'same-origin');
  assert.equal(options.redirect,'error');
  assert.equal(options.cache,'no-store');
  assert.equal(options.headers['X-Planner-Request'],'1');
  for(const readyProviders of [null,['linkedin','linkedin'],['unknown'],'threads'])assert.throws(()=>readSocialHistory({...data,readyProviders}));
  assert.throws(()=>readSocialHistory({...data,receipts:[linkedin,linkedin]}));
  for (const patch of [
    {id:'abc'},{state:'review'},{state:'scheduled'},{provider:'unknown'},{provider:'threads'},{state:'unconfirmed'},
    {scheduledAt:past},{timezone:'UTC'},{timezone:'+01:00',scheduledAt:past},{recordedAt:'2026-02-31T12:00:00.000Z'},
    {sourceMatches:null},{channelId:null},{targetLabel:' '},{postId:null},{remoteUrl:'javascript:alert(1)'},
    {remoteUrl:linkedin.remoteUrl+'?code=secret'},{remoteUrl:linkedin.remoteUrl.replace('linkedin.com','linkedin.com.example')}
  ])assert.throws(()=>readSocialHistory({...data,receipts:[{...linkedin,...patch}]}));
  const historical={...threads,postId:null,channelId:null,sourceMatches:null};
  assert.deepEqual(readSocialHistory({...data,readyProviders:[],receipts:[historical]}).receipts,[historical]);
  fetch.mock.mockImplementation(async()=>Response.json(data,{status:503}));
  await assert.rejects(loadSocialHistory());
});

test('LinkedIn originals and Threads slots retain receipt links when the account disconnects',()=>{
  const scheduled={...threads,state:'scheduled',scheduledAt:future,timezone:'Europe/Berlin'};
  const {receipts:social}=readSocialHistory({readyProviders:[],receipts:[scheduled,linkedin],hasMore:false});
  assert.deepEqual(journalRows(socialPlan,{social,now}).counts,{all:3,scheduled:1,processing:0,waiting:1,published:1,attention:0});
  const html=renderPublicationJournal(socialPlan,{phase:'ready',social,now});
  assert.ok(html.includes('href="'+linkedin.remoteUrl+'" target="_blank" rel="noopener noreferrer"'));
  for(const row of social)assert.ok(html.includes('/social-publish.html?provider='+row.provider+'#receipt='+row.id));
  assert.match(html,/Studio &lt;Sommer&gt;/);
  assert.doesNotMatch(html,/Meta-Beleg|<Sommer>|data-journal-channel="(?:linkedin|threads)"/);
  const upcoming=renderPublicationJournal(socialPlan,{phase:'ready',social,now,filter:'scheduled'});
  assert.match(upcoming,/Versandtermin/);
  assert.match(upcoming,/12:00 · Europe\/Berlin/);
  assert.doesNotMatch(upcoming,/provider=linkedin|>Original</);
  const stale=[{...threads,state:'unconfirmed',sourceMatches:false},{...linkedin,sourceMatches:false}];
  const rows=journalRows(socialPlan,{social:stale,now});
  assert.equal(rows.counts.attention,1);
  assert.deepEqual(rows.visible.filter(row=>row.state==='waiting').map(row=>row.channelId).sort(),['linkedin','mastodon']);
  const cancelled=journalRows(socialPlan,{social:[{...scheduled,state:'cancelled'}],now,channel:'threads'});
  assert.equal(cancelled.counts.waiting,1);
});

test('Pinterest history keeps the board searchable and links only to a validated Pin and its own receipt',()=>{
  const pin={...linkedin,id:'p'.repeat(43),provider:'pinterest',channelId:'pinterest',boardName:'Design <Nord> & Ideen',
    targetLabel:'@studio',remoteUrl:'https://www.pinterest.com/pin/9812345678901234567/'};
  const state={...plan,channels:[{id:'pinterest',name:'Pinterest'}],posts:[{...plan.posts[0],channels:['pinterest']}]};
  const data={readyProviders:['linkedin','pinterest','threads'],receipts:[linkedin,pin,threads],hasMore:false};
  const {receipts:social}=readSocialHistory(data);
  assert.deepEqual(social,data.receipts);
  const html=renderPublicationJournal(state,{phase:'ready',social,now,query:'ideen design'});
  assert.ok(html.includes('href="/pinterest-publish.html#receipt='+pin.id+'"'));
  assert.ok(html.includes('href="'+pin.remoteUrl+'" target="_blank" rel="noopener noreferrer"'));
  assert.match(html,/@studio<\/span>\s+<span>Design &lt;Nord&gt; &amp; Ideen<\/span>/);
  assert.doesNotMatch(html,/<Nord>|social-publish|data-journal-channel/);
  assert.equal(journalRows(state,{social:[],now,historyCoverage:{manual:true,social:false}}).counts.waiting,0);
  assert.equal(journalRows(state,{social:[],now,historyCoverage:{manual:true,social:true}}).counts.waiting,1);
  const slot={...pin,state:'scheduled',remoteUrl:null,scheduledAt:future,timezone:'Europe/Berlin',boardName:'🌿'.repeat(200)};
  const scheduled=readSocialHistory({...data,readyProviders:[],receipts:[slot]});
  assert.deepEqual(scheduled.receipts,[slot]);
  const pending=renderPublicationJournal(state,{phase:'ready',social:scheduled.receipts,now});
  assert.match(pending,/Versandtermin/);
  assert.doesNotMatch(pending,/Original|data-journal-channel/);
  for(const patch of [
    ...[null,undefined,123,' ',' ungekürzt','Brett\nA','A\u202eB','\ud800','🌿'.repeat(201)].map(boardName=>({boardName})),
    ...[linkedin.remoteUrl,pin.remoteUrl+'?code=x',pin.remoteUrl.replace('www.',''),pin.remoteUrl.replace('com/','com.example/'),
      pin.remoteUrl.replace(/\d+/,'001'),pin.remoteUrl.replace(/\d+/,'1'.repeat(33))].map(remoteUrl=>({remoteUrl})),
    {id:'x'.repeat(44)},{state:'unconfirmed'}
  ])assert.throws(()=>readSocialHistory({...data,receipts:[{...pin,...patch}]}));
});

test('Reddit history validates community and immediate outcomes and links only to canonical receipts and originals',()=>{
  const row={...linkedin,id:'r'.repeat(43),provider:'reddit',channelId:'reddit',targetLabel:'u/studio',
    community:'Design_Nord',remoteUrl:'https://www.reddit.com/comments/a13k9t/'};
  const state={...plan,channels:[{id:'reddit',name:'Reddit'}],posts:[{...plan.posts[0],channels:['reddit']}]};
  const data={readyProviders:['linkedin','pinterest','threads','reddit'],receipts:[linkedin,row,threads],hasMore:false};
  const {receipts:social}=readSocialHistory(data);
  assert.deepEqual(social,data.receipts);
  const html=renderPublicationJournal(state,{phase:'ready',social,now,query:'r/design_nord studio'});
  assert.ok(html.includes('href="/reddit-publish.html#receipt='+row.id+'"'));
  assert.ok(html.includes('href="'+row.remoteUrl+'" target="_blank" rel="noopener noreferrer"'));
  assert.match(html,/<span>r\/Design_Nord<\/span>/);
  assert.doesNotMatch(html,/social-publish|data-journal-channel|Versandtermin/);
  assert.equal(journalRows(state,{social,now,query:'design_nord',channel:'reddit'}).counts.published,1);
  assert.equal(journalRows(state,{social:[],now,historyCoverage:{manual:true,social:false}}).counts.waiting,0);
  assert.equal(journalRows(state,{social:[],now,historyCoverage:{manual:true,social:true}}).counts.waiting,1);
  const history=patch=>readSocialHistory({...data,readyProviders:[],receipts:[{...row,...patch}]});
  for(const name of ['aa','9x','A'+'_'.repeat(20)])assert.equal(history({community:name}).receipts[0].community,name);
  for(const stateCode of ['unconfirmed','rejected']){
    const {receipts}=history({state:stateCode,remoteUrl:null});
    const attention=renderPublicationJournal(state,{phase:'ready',social:receipts,now,filter:'attention'});
    assert.match(attention,/r\/Design_Nord/);
    assert.doesNotMatch(attention,/Original|Versandtermin/);
  }
  const direct={postId:null,channelId:null,sourceMatches:null};
  assert.deepEqual(history(direct).receipts,[{...row,...direct}]);
  assert.equal(history({sourceMatches:false}).receipts[0].sourceMatches,false);
  for(const patch of [
    ...[null,undefined,'','a','_ab','r/design',' design','bad-name','a'.repeat(22),'<abc>','a\nb',{}].map(community=>({community})),
    ...['blocked','scheduled','cancelled','expired','processing'].map(state=>({state,remoteUrl:null})),
    {state:'unconfirmed'},{state:'rejected'},{scheduledAt:past,timezone:'UTC'},{timezone:'UTC'},{scheduledAt:undefined},
    ...[null,undefined,linkedin.remoteUrl,row.remoteUrl+'?code=secret',row.remoteUrl+'#x',row.remoteUrl.slice(0,-1),
      row.remoteUrl.replace('reddit.com','reddit.com.invalid'),row.remoteUrl.replace('a13k9t','A13k9t'),
      row.remoteUrl.replace('a13k9t','a'.repeat(21))].map(remoteUrl=>({remoteUrl}))
  ])assert.throws(()=>history(patch));
});

test('social history failures remove stale readiness and suppress false due notices only for the affected providers',async()=>{
  const app=readFileSync(new URL('../../public/app.js',import.meta.url),'utf8');
  const source=app.slice(app.indexOf('async function refreshJournal('),app.indexOf('\nfunction openEditorialHandoff('));
  const journal={phase:'ready',plannerState:socialPlan,readyProviders:['linkedin'],social:[linkedin]};
  const ctx=vm.createContext({state:socialPlan,journalRequest:0,journal,renderJournalChange(){},loadQueueRoutes(){},
    config:{enableHostedProviderCallbacks:true},manualPublications:{list:async()=>[]},
    loadMetaSchedule:async()=>schedule([]),loadBlueskyHistory:async()=>({receipts:[]}),loadMetaHistory:async()=>({receipts:[]}),
    loadMastodonHistory:async()=>({receipts:[],hasMore:false}),
    loadYouTubeHistory:async()=>({receipts:[],hasMore:false}),loadSocialHistory:async()=>{throw Error('offline');}});
  vm.runInContext(source,ctx);
  await ctx.refreshJournal({keepKnown:true});
  assert.equal(ctx.journal.readyProviders.length,0);
  assert.equal(ctx.journal.historyCoverage.social,false);
  const html=renderPublicationJournal(socialPlan,{...ctx.journal,now,filter:'waiting'});
  assert.match(html,/Verlauf für LinkedIn, Threads, Pinterest, Reddit und TikTok konnte nicht geladen werden/);
  assert.match(html,/data-journal-channel="mastodon"/);
  assert.doesNotMatch(html,/data-journal-channel="(?:linkedin|threads)"/);
  ctx.loadSocialHistory=async()=>({readyProviders:['threads'],receipts:[linkedin],hasMore:true});
  await ctx.refreshJournal();
  assert.equal(ctx.journal.readyProviders[0],'threads');
  assert.equal(ctx.journal.historyCoverage.social,false);
  assert.equal(ctx.journal.historyPartial,true);
  assert.equal(ctx.journal.social[0],linkedin);
  ctx.loadSocialHistory=async()=>({readyProviders:[],receipts:[],hasMore:false});
  await ctx.refreshJournal();
  assert.equal(ctx.journal.historyCoverage.social,true);
  assert.equal(journalRows(socialPlan,{...ctx.journal,now}).counts.waiting,3);
});

test('TikTok validates only upload receipts and renewable connections, never a remote URL, schedule or another channel state',()=>{
  const row={...linkedin,id:'v'.repeat(43),provider:'tiktok',channelId:'tiktok',state:'inbox',targetLabel:'Atelier 🎬',remoteUrl:null};
  const data={readyProviders:['linkedin','pinterest','threads','reddit','tiktok'],receipts:[row],hasMore:false};
  const read=patch=>readSocialHistory({...data,receipts:[{...row,...patch}]}).receipts[0];
  for (const state of ['processing','inbox','published','rejected','unconfirmed','cancelled']) {
    assert.deepEqual(read({state}),{...row,state});
  }
  const direct={postId:null,channelId:null,sourceMatches:null};
  assert.deepEqual(read(direct),{...row,...direct});
  assert.deepEqual(read({text:'hidden',canCancel:true,canCheck:true,publishId:'never exposed'}),row);
  for (const patch of [
    ...['review','pending','sending','expired','scheduled','blocked'].map(state=>({state})),
    ...[undefined,'',' Atelier','Atelier ','\ud800','\u202eabc','🎬'.repeat(121)].map(targetLabel=>({targetLabel})),
    {remoteUrl:'https://www.tiktok.com/video/123'},{state:'published',remoteUrl:linkedin.remoteUrl},
    {state:'processing',provider:'linkedin'},{state:'inbox',provider:'threads'},{state:'cancelled',provider:'threads'},
    {scheduledAt:past,timezone:'UTC'},{timezone:'UTC'},{scheduledAt:undefined},{sourceMatches:null},
    {postId:null},{channelId:null},{recordedAt:'not a date'},{id:'u'.repeat(44)},
  ]) assert.throws(()=>read(patch));
  const renewableProviders=['pinterest','reddit','tiktok'].map(provider=>({provider,connectionId:'34da1302-adf9-412e-8888-e965a4d288c1',revision:4}));
  assert.deepEqual(readSocialHistory({...data,readyProviders:[],renewableProviders}).renewableProviders,renewableProviders);
  assert.throws(()=>readSocialHistory({...data,renewableProviders}));
});

test('TikTok inbox is a pending handoff with one receipt and no duplicate waiting row or publication claim',()=>{
  const clip={name:'Zitronenbaum.mp4',type:'video/mp4'};
  const row={...linkedin,id:'v'.repeat(43),provider:'tiktok',channelId:'tiktok',state:'inbox',targetLabel:'Atelier <Sommer>',remoteUrl:null};
  const state={...plan,channels:[{id:'tiktok',name:'TikTok'}],posts:[{...plan.posts[0],channels:['tiktok'],mediaItems:[clip]}]};
  const options={phase:'ready',social:[row],now};
  const {visible,counts}=journalRows(state,options);
  assert.deepEqual(counts,{all:1,scheduled:0,waiting:1,processing:0,published:0,attention:0});
  assert.equal(visible[0].state,'inbox');
  const html=renderPublicationJournal(state,{...options,query:'postfach atelier zitronenbaum',filter:'waiting'});
  assert.match(html,/Im TikTok-Postfach/);
  assert.match(html,/Upload-Status/);
  assert.ok(html.includes('href="/tiktok-upload.html#receipt='+row.id+'"'));
  assert.equal(html.split('Atelier &lt;Sommer&gt;').length,2);
  assert.doesNotMatch(html,/journal-state-published|journal-state-waiting|data-journal-handoff|>Original<|tiktok\.com|<Sommer>|#planner=/);
  assert.doesNotMatch(renderPublicationJournal(state,{...options,filter:'published'}),/journal-state-inbox/);
  for (const [status,filter] of [['processing','processing'],['unconfirmed','attention'],['rejected','attention'],['published','published']]){
    const social=[{...row,state:status}];
    const record=journalRows(state,{...options,social});
    assert.equal(record.counts.waiting,0);
    assert.equal(record.counts[filter],1);
    assert.equal(record.counts.published,Number(status==='published'));
  }
  assert.equal(journalRows(state,{...options,social:[{...row,state:'published',sourceMatches:false}]}).counts.waiting,1);
  assert.equal(journalRows(state,{...options,social:[{...row,state:'processing',sourceMatches:false}]}).counts.waiting,0);
  assert.equal(journalRows(state,{...options,social:[],historyCoverage:{manual:true,social:false}}).counts.waiting,0);
  assert.equal(journalRows(state,{...options,social:[],historyCoverage:{manual:true,social:true}}).counts.waiting,1);
});

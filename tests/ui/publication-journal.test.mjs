import {test} from 'node:test';
import assert from 'node:assert/strict';
import {journalRows,readMetaHistory,readMetaSchedule,renderPublicationJournal,renderQueueModes} from '../../public/publication-journal.js';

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
  assert.match(result,/<h2>Kampagne<\/h2>/);
  assert.match(result,/class="button primary" data-journal-handoff="a" data-journal-channel="mastodon"><svg[^>]*aria-hidden="true"[^>]*><use href="\.\/takt-icons\.svg#send"><\/use><\/svg>Übergabe öffnen/);
  assert.match(result,/href="https:\/\/example\.com\/post"/);
  assert.match(result,/\/meta\.html#receipt=[a-f0-9]{64}/);
  assert.doesNotMatch(result,/<b>Kanal<\/b>/);
  assert.doesNotMatch(renderPublicationJournal(plan,{phase:'ready',now,manual:[{...manual,url:'javascript:alert(1)'}]}),/javascript:/);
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

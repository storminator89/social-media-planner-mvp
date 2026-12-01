import {test} from 'node:test';
import assert from 'node:assert/strict';
import {journalRows,readMetaHistory,renderPublicationJournal,renderQueueModes} from '../../public/publication-journal.js';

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

test('due work is per channel and skips future and already tracked channels', () => {
  const {visible,counts} = journalRows(plan,{manual:[manual],meta:[meta],now});
  assert.deepEqual(counts,{all:3,waiting:1,processing:1,published:1,attention:0});
  assert.deepEqual(visible.filter(row=>row.state==='waiting').map(row=>row.channelId),['mastodon']);
  assert.deepEqual(journalRows(plan,{manual:[manual],meta:[meta],now,dueAvailable:false}).counts,{all:2,waiting:0,processing:1,published:1,attention:0});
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
  assert.match(result,/data-journal-handoff="a" data-journal-channel="mastodon"/);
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
  assert.match(clipped,/letzten 200 Meta-Versuche/);
  assert.doesNotMatch(clipped,/Keine passenden|Übergabe offen/);
  assert.match(renderQueueModes('journal'),/data-queue-mode="journal" aria-pressed="true"/);
});

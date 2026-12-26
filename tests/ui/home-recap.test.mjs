import test from 'node:test';
import assert from 'node:assert/strict';
import {publicationWeek,renderPublicationWeek,reusePublication} from '../../public/home-recap.js';
import {CHANNELS} from '../../public/model.js';

const image=id=>({id,url:'/api/planner/media/'+id,alt:'<Bild> "Foto"',name:id+'.png',type:'image/png'});
const now=Date.parse('2027-01-03T22:30:00.000Z');
function fixture(){
  const post={id:'a',status:'scheduled',title:'Projekt',tags:['Team'],channels:['x','facebook'],
    text:'Basis',variantTexts:{facebook:'Hallo <West>!\nZweite Zeile'},mediaItems:[image('x')],
    channelMediaItems:{x:[image('x')],facebook:[image('z'),image('y')]},scheduledAt:'2027-01-03T21:40',scheduleBinding:{}};
  const plan={posts:[post],settings:{timezone:'Europe/Berlin'},channels:CHANNELS};
  const receipt={id:'a'.repeat(64),state:'published',sourceMatches:true,postId:'a',channelId:'facebook',
    provider:'facebook',recordedAt:'2027-01-03T22:29:00.000Z',targetLabel:'Atelier <West>'};
  const journal={phase:'ready',plannerState:plan,meta:[receipt]};
  return {plan,receipt,post,journal,read:()=>publicationWeek(plan,journal,now)};
}

test('seven local calendar days include local midnight across New Year, not future or pending deliveries',()=>{
  const {journal,receipt,read}=fixture();
  journal.meta.push(...['unconfirmed','scheduled','uploaded','processing','rejected','cancelled'].map((state,i)=>({...receipt,state,id:String(i).repeat(64)})));
  journal.manual=['2026-12-27T22:59:59.999Z','2026-12-27T23:00:00.000Z','2027-01-03T22:31:00.000Z']
    .map(confirmedAt=>({confirmedAt,channelId:'x',postId:'a'}));
  journal.schedule={jobs:[{...receipt,state:'processing'}]};
  const week=read();
  assert.equal(week.items.length,2);
  assert.deepEqual(week.days.map(d=>d.count),[1,0,0,0,0,0,1]);
  assert.equal(week.items[1].day,'2026-12-28');
  assert.equal(week.items[0].time,'23:29');
  const html=renderPublicationWeek(week,'2026-12-28');
  assert.match(html,/Manuell bestätigt/);
  assert.doesNotMatch(html,/Atelier|data-reuse-publication/);
  assert.equal(reusePublication(week.plan,week,week.items[1]),null);
});

test('same-day transitions, active service filters and deleted posts keep an honest history',()=>{
  const {plan,journal,receipt}=fixture();
  journal.meta=[{...receipt,recordedAt:'2026-03-28T22:59:59.000Z'},{...receipt,id:'b'.repeat(64),recordedAt:'2026-03-28T23:00:00.000Z'}];
  plan.posts=[];
  const week=publicationWeek(plan,journal,Date.parse('2026-04-04T21:59:59.000Z'));
  assert.equal(week.items.length,1);
  assert.equal(week.items[0].time,'00:00');
  assert.equal(week.items[0].preview,null);
  assert.equal(publicationWeek(plan,{...journal,phase:'loading'},now),null);
  assert.equal(publicationWeek({...plan},journal,now),null);
  assert.equal(publicationWeek(plan,journal,now),null);
});

test('matched channel preview and editable copy preserve only that variant, including empty captions and ordered images',()=>{
  const {plan,post,read}=fixture();
  const original=structuredClone(plan);
  const week=read();
  const html=renderPublicationWeek(week);
  assert.match(html,/Hallo &lt;West&gt;!/);
  assert.match(html,/Atelier &lt;West&gt;/);
  assert.match(html,/alt="&lt;Bild&gt; &quot;Foto&quot;"/);
  assert.match(html,/href="\/meta\.html#receipt=a{64}"/);
  assert.doesNotMatch(html,/<West>|\/media\/x|Basis/);
  const next=reusePublication(plan,week,week.items[0]);
  assert.deepEqual(next,{channels:['facebook'],timeZone:'Europe/Berlin',seed:{text:post.variantTexts.facebook},
    reuse:{title:'Projekt',tags:['Team'],mediaItems:[image('z'),image('y')]}});
  next.reuse.mediaItems.reverse();
  next.reuse.tags.push('Neu');
  assert.deepEqual(plan,original);
  post.variantTexts.facebook='';
  assert.equal(reusePublication(plan,week,week.items[0]),null);
  const fresh=read();
  assert.equal(reusePublication(plan,fresh,fresh.items[0]).seed.text,'');
  assert.doesNotMatch(renderPublicationWeek(fresh),/Basis/);
});

test('earlier copy, malformed media, mismatched provider, stale plan and unsafe manual link cannot start a copy',()=>{
  const {plan,post,journal,receipt,read}=fixture();
  const week=read();
  assert.equal(reusePublication({...plan},week,week.items[0]),null);
  assert.equal(reusePublication(plan,week,{...week.items[0]}),null);
  receipt.sourceMatches=false;
  journal.manual=[{confirmedAt:receipt.recordedAt,postId:'a',channelId:'x',url:'javascript:bad()'}];
  const html=renderPublicationWeek(read());
  assert.match(html,/Frühere Fassung/);
  assert.doesNotMatch(html,/Hallo|Zweite Zeile|javascript:|data-reuse-publication/);
  receipt.sourceMatches=true;
  receipt.provider='instagram';
  assert.doesNotMatch(renderPublicationWeek(read()),/data-reuse-publication/);
  receipt.provider='facebook';
  post.channelMediaItems.facebook[0].url='https://invalid.example/bad';
  assert.doesNotMatch(renderPublicationWeek(read()),/data-reuse-publication|invalid.example/);
});

test('channel videos are available on demand, while the initial list stays compact',()=>{
  const {post,journal,receipt,read}=fixture();
  post.channelMediaItems.facebook=[{...image('clip'),type:'video/mp4',name:'clip.mp4'}];
  journal.meta=Array.from({length:5},(_,i)=>({...receipt,id:String(i).repeat(64)}));
  const html=renderPublicationWeek(read());
  assert.equal(html.match(/<video controls playsinline preload="none"/g)?.length,3);
  assert.match(html,/Alle 5 anzeigen/);
  assert.equal(renderPublicationWeek(read(),'',true).match(/<summary/g)?.length,5);
});

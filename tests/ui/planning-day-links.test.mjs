import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {renderHomeOverview} from '../../public/home-overview.js';
import {queueCalendarDay,renderChannelQueue} from '../../public/channel-queue.js';
import {dateKey,addDays,startOfWeek,zonedNow} from '../../public/model.js';

const app=readFileSync(new URL('../../public/app.js',import.meta.url),'utf8');
const state=posts=>({posts,channels:[{id:'mastodon',name:'Mastodon'}],settings:{timezone:'Europe/Berlin'}});
const now=new Date('2026-12-31T23:15:00Z');
function load(name,context) {
  const start=app.indexOf(`function ${name}(`),end=app.indexOf('\nfunction ',start+1);
  assert.ok(start>=0&&end>start);
  vm.runInContext(app.slice(start,end),context);
}

test('Home opens seven planner days across the year boundary and counts real local dates',()=>{
  const post=(id,instant)=>({id,text:id,status:'scheduled',scheduledAt:instant.slice(0,16),scheduledInstant:instant,timeZone:'UTC',channels:['mastodon'],tags:[]});
  const data=state([post('old','2026-12-31T23:10:00Z'),post('next','2027-01-02T23:45:00Z')]);
  const before=structuredClone(data),output=renderHomeOverview(data,now);
  assert.deepEqual([...output.matchAll(/data-open-day="([^"]+)"/g)].map(m=>m[1]),[1,2,3,4,5,6,7].map(d=>'2027-01-0'+d));
  assert.match(output,/data-open-day="2027-01-01" aria-current="date"/);
  assert.match(output,/data-open-day="2027-01-03" aria-label="[^"]*1 Termin öffnen"/);
  assert.match(output,/data-home-date="2027-01-03"/);
  assert.equal((output.match(/<i><\/i>/g)||[]).length,1);
  assert.deepEqual(data,before);
});

test('Month grid includes every leap day once on mobile and no creation actions in the past',()=>{
  const ctx=vm.createContext({dateKey,addDays,startOfWeek,days:['Mo','Di','Mi','Do','Fr','Sa','So'],
    anchor:new Date(2028,1,1),currentZone:()=> 'Europe/Berlin',zonedNow:()=>zonedNow('Europe/Berlin',new Date('2028-02-20T12:00Z')),
    dateLabel:dateKey,icon:String,periodPosts:posts=>posts,renderActivity:()=>'',renderAgenda:()=>''});
  load('renderMonth',ctx);
  const html=ctx.renderMonth([{status:'activity',calendarTime:{local:'2028-02-29T11:00'}}]);
  const mobile=html.slice(html.indexOf('class="month-touch-grid"'));
  assert.equal((mobile.match(/data-open-day=/g)||[]).length,29);
  assert.match(mobile,/data-open-day="2028-02-29" aria-label="[^"]*1 Eintrag"/);
  assert.match(mobile,/data-open-day="2028-02-20"[^>]+aria-current="date"/);
  assert.doesNotMatch(html,/data-new-date="2028-02-19"/);
  assert.match(html,/data-new-date="2028-02-20"/);
});

test('Day links retain filters in Calendar, not hidden ones from Home, and refuse invalid dates',()=>{
  const search={value:'Test'};
  let focused=0;
  const ctx=vm.createContext({view:'calendar',range:'month',channel:'mastodon',postTag:'A',calendarStatus:'planned',
    query:'Test',anchor:null,queueCalendarDay,render(){},goView(view){ctx.view=view;},document:{querySelector:()=>null},
    $:id=>({'#content':{contains:()=>true},'#period-title':{focus:()=>focused++},'#search':search})[id]});
  load('openPlannerDay',ctx);
  const open=openDay=>ctx.openPlannerDay({dataset:{openDay}});
  open('2027-02-29');
  assert.equal(ctx.anchor,null);
  open('2027-03-01');
  assert.equal(ctx.range,'day');
  assert.equal(dateKey(ctx.anchor),'2027-03-01');
  assert.deepEqual([ctx.channel,ctx.query,ctx.postTag,ctx.calendarStatus],['mastodon','Test','A','planned']);
  ctx.view='list';ctx.range='month';open('2027-03-02');
  assert.equal(ctx.view,'calendar');
  assert.equal(ctx.range,'day');
  assert.equal(dateKey(ctx.anchor),'2027-03-02');
  assert.deepEqual([ctx.channel,ctx.query,ctx.postTag,ctx.calendarStatus],['mastodon','Test','A','planned']);
  ctx.view='home';open('2027-04-04');
  assert.equal(ctx.view,'calendar');
  assert.deepEqual([ctx.channel,ctx.query,ctx.postTag,ctx.calendarStatus,search.value],['all','','','all','']);
  assert.equal(focused,3);
});

test('List day heading links to the visible day, outside the individual post buttons',()=>{
  const ctx=vm.createContext({view:'list',dateLabel:dateKey,esc:String,icon:()=>'',renderActivity:()=>'<button>Eintrag</button>'});
  load('renderAgenda',ctx);
  const posts=['07:00','12:00'].map(time=>({status:'activity',calendarTime:{local:'2027-03-12T'+time}}));
  const html=ctx.renderAgenda(posts);
  assert.equal((html.match(/data-open-day=/g)||[]).length,1);
  assert.match(html,/data-open-day="2027-03-12" aria-label="2027-03-12 im Kalender öffnen"/);
  assert.match(html,/<\/button><span>2 Beiträge<\/span><\/h3><button>Eintrag<\/button>/);
  assert.doesNotMatch(html,/data-reschedule-post|data-queue-day/);
});

test('Archive distinguishes an empty collection from an empty search',()=>{
  const ctx=vm.createContext({view:'archive',esc:String,icon:String});
  load('emptyState',ctx);
  assert.match(ctx.emptyState('Archiv leer',null),/data-view="backlog"/);
  const search=ctx.emptyState('Keine passenden Beiträge','clear-filters','Filter zurücksetzen');
  assert.match(search,/data-action="clear-filters"/);
  assert.doesNotMatch(search,/data-view="backlog"/);
});

test('The empty Queue offers posting times once, preserving draft and filter-specific actions',()=>{
  const clean=renderChannelQueue(state([]),{now});
  assert.equal((clean.match(/data-action="queue-times"/g)||[]).length,1);
  assert.match(clean,/class="queue-empty"[\s\S]*data-action="queue-times"/);
  assert.doesNotMatch(renderChannelQueue(state([]),{now,status:'draft'}),/data-action="queue-times"/);
  assert.match(renderChannelQueue(state([]),{now,query:'Berlin'}),/class="queue-empty"[\s\S]*data-action="queue-clear"/);
});

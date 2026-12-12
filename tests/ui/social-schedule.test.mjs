import test from 'node:test';
import assert from 'node:assert/strict';
import {createSocialSchedule} from '../../public/social-schedule.js';
import {scheduleIssueMessage} from '../../public/schedule-feedback.js';
import {readPinResult} from '../../public/pinterest-publish.js';
import {readSocialResult} from '../../public/social-publish.js';

const id='c'.repeat(43),scheduledAt='2026-12-24T11:30:00.000Z',timezone='Europe/Berlin';
const now=Date.parse(scheduledAt)-61000;
const review={id,scheduledAt,timezone,canSchedule:true,state:'review',targetLabel:'Atelier',expiresAtMs:now+300000};
const pin={boardId:'1234',boardName:'Januar',title:'Winter',alt:'Schnee',description:'Advent!',
  link:null,mediaId:'photo',type:'image/jpeg'};
const issues=['disabled','offline','too_soon','too_late','access_expires','unavailable'];

for(const provider of ['threads','linkedin','pinterest']){
  test(provider+' only accepts known scheduling issues in a saved, unavailable review',()=>{
    const read=data=>provider==='pinterest'?readPinResult(data,id,now):readSocialResult(data,provider,id,now);
    const data={...review,provider,canSchedule:false,...(provider==='pinterest'?{pin}:{text:'Advent!'})};
    assert.deepEqual(read(data),data);
    for(const scheduleIssue of issues)assert.deepEqual(read({...data,scheduleIssue}),{...data,scheduleIssue});
    for(const scheduleIssue of [undefined,null,'','constructor','other',{},true]){
      assert.throws(()=>read({...data,scheduleIssue}));
    }
    const blocked={...data,scheduleIssue:'offline'};
    assert.throws(()=>read({...blocked,canSchedule:true}));
    assert.throws(()=>read({...blocked,scheduledAt:null,timezone:null}));
    const receipt={provider,id,state:'scheduled',scheduledAt,timezone,targetLabel:data.targetLabel,remoteUrl:null,
      postId:'post',channelId:provider,recordedAt:scheduledAt,boardName:pin.boardName};
    assert.equal(read(receipt).state,'scheduled');
    assert.throws(()=>read({...receipt,scheduleIssue:'offline'}));
  });
}

function controls(t,postId='winter-2'){
  const elements=new Map(),time={cloneNode(){return {...this};}},doc={};
  function get(id){
    if(!elements.has(id)){
      const classes=new Set();
      elements.set(id,{
        id,hidden:true,children:[],ownerDocument:doc,classList:{contains:key=>classes.has(key),toggle:(key,flag)=>flag?classes.add(key):classes.delete(key)},
        focus(){doc.activeElement=this;},addEventListener(key,fn){this[key]=fn;},querySelector:selector=>selector==='time'?time:null,
        removeAttribute(key){delete this[key];},cloneNode(){return {...this};},append(child){this.children.push(child);}
      });
    }
    return elements.get(id);
  }
  const schedule=createSocialSchedule(get,postId);
  t.after(schedule.clear);
  return {get,time,focused:()=>doc.activeElement?.id,schedule,show(data){
    schedule.review(data);
    schedule.setDisabled(false);
  }};
}

test('a saved slot always shows its timestamp and zone and highlights the exact Queue link when blocked',t=>{
  const {show,get,time,schedule}=controls(t);
  for(const scheduleIssue of [...issues,undefined]){
    show({...review,canSchedule:false,scheduleIssue});
    assert.equal(time.dateTime,scheduledAt);
    assert.match(time.textContent,/12:30.*Europe\/Berlin/);
    assert.equal(get('slot').hidden,false);
    assert.equal(get('unavailable').textContent,scheduleIssueMessage(scheduleIssue??'unavailable'));
    assert.equal(get('unavailable').hidden,false);
    assert.equal(get('schedule-queue').hidden,false);
    assert.equal(get('schedule-queue').href,'/#queue?post=winter-2');
    assert.ok(get('schedule').disabled&&get('schedule').hidden);
    assert.ok(!get('publish').classList.contains('primary'));
    assert.equal(schedule.approve('schedule'),false);
  }
  schedule.clear();
  assert.ok(get('schedule-queue').hidden&&!get('queue').hidden);
  assert.equal(schedule.approve('publish',true),false);
  const reopened=controls(t,null);
  reopened.show({...review,canSchedule:false});
  assert.ok(reopened.get('schedule-queue').hidden&&!reopened.get('queue').hidden);
});

test('the last full minute stays eligible, then the open preview refuses scheduling, even after an image loads',t=>{
  t.mock.timers.enable({apis:['Date','setTimeout'],now});
  const {show,get,schedule,focused}=controls(t);
  show(review);
  assert.ok(get('unavailable').hidden&&!get('schedule').hidden&&!get('schedule').disabled);
  t.mock.timers.tick(1000);
  assert.equal(schedule.approve('schedule'),true);
  get('schedule').focus();
  t.mock.timers.tick(1);
  assert.equal(get('unavailable').textContent,scheduleIssueMessage('too_soon'));
  assert.ok(!get('schedule-queue').hidden&&get('schedule').hidden&&get('schedule').disabled);
  assert.equal(focused(),'schedule-queue');
  schedule.setDisabled(true);
  schedule.setDisabled(false);
  assert.ok(get('schedule').disabled&&!get('publish').disabled);
  assert.equal(schedule.approve('schedule'),false);
  show({...review,scheduledAt:null,timezone:null,canSchedule:false});
  assert.ok(get('slot').hidden&&get('schedule').hidden&&get('unavailable').hidden&&get('schedule-queue').hidden);
  assert.ok(get('publish').classList.contains('primary'));
  assert.equal(schedule.approve('publish'),true);
});

test('a definitive server refusal keeps the reviewed time and a Queue link without authorizing another write',t=>{
  t.mock.timers.enable({apis:['Date','setTimeout'],now});
  const {show,get,schedule}=controls(t);
  show(review);
  assert.equal(schedule.approve('schedule'),true);
  schedule.clear();
  schedule.refused();
  const [stamp,link]=get('error').children;
  assert.equal(stamp.dateTime,scheduledAt);
  assert.match(stamp.textContent,/Europe\/Berlin/);
  assert.equal(link.href,'/#queue?post=winter-2');
  assert.ok(!link.hidden&&!link.id);
  assert.equal(schedule.approve('schedule'),false);
  assert.equal(schedule.approve('publish',true),false);
});

test('a delayed clock tick cannot bypass the click guard or change a subsequent preview',t=>{
  t.mock.timers.enable({apis:['Date','setTimeout'],now});
  const {show,get,schedule}=controls(t);
  show(review);
  t.mock.timers.setTime(now+1001);
  assert.equal(get('schedule').disabled,false);
  assert.equal(schedule.approve('schedule'),false);
  assert.equal(get('unavailable').textContent,scheduleIssueMessage('too_soon'));
  show({...review,canSchedule:false,scheduleIssue:'offline'});
  t.mock.timers.tick(100000);
  assert.equal(get('unavailable').textContent,scheduleIssueMessage('offline'));
});

test('publishing a planned post immediately needs separate, current consent and Back cancels it',t=>{
  t.mock.timers.enable({apis:['Date','setTimeout'],now});
  const {show,get,schedule,focused}=controls(t);
  for(const canSchedule of [true,false]){
    show({...review,canSchedule});
    assert.equal(schedule.approve('publish',true),false);
    assert.equal(schedule.approve('publish'),false);
    assert.ok(!get('publish-confirmation').hidden&&get('review-actions').hidden);
    assert.equal(focused(),'publish-back');
    assert.equal(schedule.approve('schedule'),false);
    get('publish-back').click();
    assert.equal(focused(),'publish');
    assert.equal(schedule.approve('publish',true),false);
    assert.equal(schedule.approve('publish'),false);
    assert.equal(schedule.approve('publish',true),true);
    schedule.setDisabled(true);
    assert.equal(schedule.approve('publish',true),false);
    schedule.clear();
    assert.equal(schedule.approve('publish',true),false);
  }
});

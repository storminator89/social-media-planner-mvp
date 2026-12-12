import test from 'node:test';
import assert from 'node:assert/strict';
import {scheduleIssueMessage,scheduleTooSoon,watchScheduleDeadline} from '../../public/schedule-feedback.js';

const start=Date.parse('2027-01-21T11:00:00.000Z');
const iso=value=>new Date(value).toISOString();
function clock(){
  let time=start,calls=0;
  const timers=new Map();
  const options={now:()=>time,setTimer:(fn,delay)=>{timers.set(fn,delay);return fn;},clearTimer:fn=>timers.delete(fn)};
  return {
    timers,
    watch:value=>watchScheduleDeadline(value,()=>calls++,options),
    get calls(){return calls;},
    advance:ms=>{
      time+=ms;
      for(const fn of [...timers.keys()]){timers.delete(fn);fn();}
    }
  };
}

test('schedule hints recognize only public reason codes and never reflect the upstream message',()=>{
  assert.equal(scheduleIssueMessage(undefined),'');
  const reasons={too_soon:/Minute/,too_late:/30 Tage/,access_expires:/Konto/,disabled:/deaktiviert/,
    offline:/Zeitdienst/,unavailable:/Beitrag/};
  for(const [code,expected] of Object.entries(reasons))assert.match(scheduleIssueMessage(code),expected);
  for(const invalid of ['toString','__proto__','',null,false,{},['disabled'],'<script>','server text']){
    assert.throws(()=>scheduleIssueMessage(invalid),/Ungültige Terminangabe/);
  }
});

test('one minute is inclusive and an early timer rechecks the deadline',()=>{
  const due=iso(start+60000);
  assert.equal(scheduleTooSoon(due,start),false);
  assert.equal(scheduleTooSoon(due,start+1),true);
  const c=clock();
  const stop=c.watch(due);
  assert.deepEqual([...c.timers.values()],[1]);
  c.advance(-100);
  assert.deepEqual([...c.timers.values()],[101]);
  assert.equal(c.calls,0);
  c.advance(101);
  c.advance(101);
  stop();
  assert.equal(c.calls,1);
  assert.equal(c.timers.size,0);
});

test('a late callback or sleeping tab cannot enable an expired deadline or alter a newer review',()=>{
  const c=clock(),stop=c.watch(iso(start+60001));
  const [delayed]=c.timers.keys();
  stop();stop();
  assert.equal(c.timers.size,0);
  c.watch(iso(start+120000));
  c.advance(30000);
  delayed();
  assert.equal(c.calls,0);
  assert.equal(c.timers.size,1);
  c.advance(86400000);
  delayed();
  assert.equal(c.calls,1);
});

test('full 30 day window avoids browser timer overflow',()=>{
  const c=clock(),month=30*24*60*60*1000;
  c.watch(iso(start+month));
  assert.deepEqual([...c.timers.values()],[2147483647]);
  c.advance(2147483647);
  assert.deepEqual([...c.timers.values()],[month-60000-2147483647+1]);
  c.advance(month-60000-2147483647+1);
  assert.equal(c.calls,1);
});

test('invalid or already elapsed times never leave an enabled confirmation',()=>{
  for(const value of [null,undefined,1234,{},'2027-01-21T11:30','invalid',iso(start+59999)]){
    assert.equal(scheduleTooSoon(value,start),true);
    const c=clock();
    c.watch(value)();
    assert.equal(c.calls,1);
    assert.equal(c.timers.size,0);
  }
});

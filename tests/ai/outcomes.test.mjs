import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {weeklyFixture,zone,origin} from './weekly-fixture.mjs';
import {trackedURL} from '../../modules/ai/outcomes.mjs';
import {createAutomationHandler} from '../../modules/automation/http.mjs';
import {dailyCsv,insertAttribution,readDaily,totals} from '../../public/outcome-stats.js';
import {measures} from '../../public/campaign-core.js';

const clock=()=>Date.parse('2026-12-10T12:00Z');
const hash=t=>createHash('sha256').update(t).digest('hex');
const network='facebook';
const body={action:'create',post:'p1',channel:network,campaign:'Neue Kurse',url:'https://atelier.de/lernen?lang=de#start'};
const row={day:'2026-12-09',visits:250,leads:5,signups:8,sales:1};
const base={schemaVersion:3,revision:0,settings:{timezone:zone},channels:[{id:network,platform:network,name:'Facebook',postingSchedule:null}],
  posts:[{id:'p1',stage:'draft',title:'Kurs',body:'Neuer Kurs',tags:[],timezone:zone,scheduleBinding:null,
    variants:[{id:'v1',channelId:network,body:'Neuer Kurs',inheritsBody:true}]}]};
async function prepare(t){
  const app=await weeklyFixture({clock});
  t.after(app.close);
  await app.repo.save('alice',base);
  const post=async(input,status=200,who='alice',headers={})=>{
    const res=await app.send(input,who,headers,'results');
    const data=await res.json();
    assert.equal(res.status,status,JSON.stringify(data).slice(0,160));
    return data;
  };
  return {...app,post};
}
test('only owner can tie a measurement code to an existing post and network, updates are encrypted and atomic',async t=>{
  const {post,env,calls}=await prepare(t);
  const {version}=await post();
  const request={...body,version};
  await post(request,403,'alice',{Origin:'https://other.example'});
  await post({...request,post:'other'},400);
  await post({...request,channel:'x'},400);
  const data=await post(request);
  await post(request,409);
  const {code,url}=data.links[0];
  assert.match(code,/^tk_[a-f0-9]{20}$/);
  assert.equal(new URL(url).searchParams.get('utm_content'),code);
  const other=await post(undefined,200,'bob');
  assert.deepEqual(other.links,[]);
  const values={...row,code};
  const upload={action:'import',version:data.version,rows:[values]};
  await post({...upload,version:other.version},400,'bob');
  for(const change of [{code:'unknown'},{day:'2026-02-31'},{day:'2017-01-01'},{leads:'1'},{sales:-1},{visits:0.1},{user:'person'}])
    await post({...upload,rows:[values,{...values,...change}]},400);
  await post({...upload,rows:Array(251).fill(values)},400);
  await post({...upload,rows:[values,values]},400);
  const next=await post(upload);
  assert.equal(next.days.length,1);
  assert.doesNotMatch(JSON.stringify(env.DB.sql.prepare('SELECT * FROM ai_editorial_records').all()),/Neue Kurse|atelier|utm_source/);
  const empty=await post({version:next.version,action:'remove',code});
  assert.deepEqual([empty.links,empty.days],[[],[]]);
  assert.equal(calls.length,0);
});
test('dedicated write-only API token replaces totals, never offers access to planner or exposure to visitors',async t=>{
  const {post,env}=await prepare(t);
  const token='c'.repeat(64),writer='e'.repeat(64);
  Object.assign(env,{TAKT_AUTOMATION_SITE_ORIGIN:origin,TAKT_AUTOMATION_OWNER_ID:'alice',TAKT_AUTOMATION_TOKEN_SHA256:hash(token)});
  const api=createAutomationHandler({clock});
  const data=await post({...body,version:(await post()).version});
  const code=data.links[0].code;
  const input={rows:[{...row,code}]};
  const send=async(token,content=input,path='results',method='POST',type='application/json')=>api.fetch(new Request('https://api.example/api/v1/'+path,
    {method,headers:{Authorization:'Bearer '+token,'Content-Type':type},body:method==='GET'?undefined:JSON.stringify(content)}),env);
  assert.equal((await send(token)).status,503);
  env.TAKT_RESULTS_TOKEN_SHA256=hash(token).toUpperCase();
  assert.equal((await send(token)).status,503);
  env.TAKT_RESULTS_TOKEN_SHA256=hash(writer);
  assert.equal((await send(token)).status,401);
  assert.equal((await send(writer,{},'channels','GET')).status,401);
  assert.equal((await send(writer,{},'posts')).status,401);
  assert.equal((await send(writer,{},'results','GET')).status,405);
  assert.equal((await send(writer,{...input,owner:'user'})).status,400);
  assert.equal((await send(writer,input,'results','POST','text/plain')).status,415);
  assert.deepEqual(await (await send(writer)).json(),{accepted:1});
  assert.deepEqual(await (await send(writer)).json(),{accepted:1});
  assert.deepEqual((await post()).days,input.rows);
  await send(writer,{rows:[{...row,code,leads:9}]});
  assert.deepEqual((await post()).days,[{...row,code,leads:9}]);
  env.TAKT_AUTOMATION_OWNER_ID='bob';
  assert.equal((await send(writer)).status,400);
  assert.deepEqual((await post()).days,[{...row,code,leads:9}]);
});
test('direct URL preserves non-campaign parameters and its fragment, rejects credentials, and avoids partial replacements',()=>{
  const url=trackedURL('https://atelier.de/lernen?lang=de&UTM_Source=old#start',network,'Frühling 26','tk_abc');
  assert.equal(url,'https://atelier.de/lernen?lang=de&utm_source=facebook&utm_medium=social&utm_campaign=fruhling-26&utm_content=tk_abc#start');
  for(const v of ['https://atelier.de/?token=key','https://person@atelier.de/','http://atelier.de','mailto:user@atelier.de','javascript:alert(1)'])
    assert.equal(trackedURL(v,network,'','xx'),null);
  const before='Lernen '+body.url;
  assert.equal(insertAttribution(before,{url}),'Lernen '+url);
  assert.equal(insertAttribution(url,{url}),url);
  assert.equal(insertAttribution(before+'jetzt',{url}),before+'jetzt\n\n'+url);
});
test('CSV round trips and counts refer only to matching dates, campaigns and networks with explicit zeroes',()=>{
  const rows=[{...row,code:'tk_a'},{...row,code:'tk_b',day:'2026-12-08',leads:0}];
  const csv=dailyCsv(rows);
  assert.deepEqual(readDaily(csv),rows);
  assert.deepEqual(readDaily(csv.replaceAll(',',';')),rows);
  for(const invalid of ['','name,email','day,day,day,day',csv.replace('250','=1+1'),csv.replace('250','-2')])
    assert.throws(()=>readDaily(invalid));
  const data={days:rows,links:[{code:'tk_a',post:'p1',channel:'x'},{code:'tk_b',post:'p2',channel:'facebook'}]};
  assert.equal(totals(data).visits,500);
  assert.equal(totals(data,{channel:'x'}).leads,5);
  assert.equal(totals(data,{from:'2026-12-09'}).visits,250);
  assert.equal(totals(data,{postIds:['p1'],to:'2026-12-08'}).entries,0);
  const campaign={metric:'leads',target:5,count:4,entries:[{id:'p2'}]};
  assert.equal(measures(campaign,[],clock(),data).count,0);
  assert.equal(measures(campaign,[],clock()).count,4);
});

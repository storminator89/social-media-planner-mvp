import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {origin,settings,weeklyFixture} from './weekly-fixture.mjs';
import {readFeed} from '../../modules/ai/feeds.mjs';

const release='https://github.com/acme/loom',feed='https://www.atelier.de/nachrichten.xml';
const config={goal:'Mehr Anfragen',audience:'Designbüros',topics:'Druck, Papier',auto:true,brandId:null,
  sources:[{kind:'release',url:release},{kind:'industry',url:feed}]};
const response=text=>new Response(text,{headers:{'Content-Type':'application/rss+xml; charset=utf-8'}});
const rss='<rss><channel><item><title>Papier &amp; Druck</title><link>https://atelier.de/neues?utm=abc</link><description><![CDATA[<b>Lernen</b><script>hidden</script>]]></description></item></channel></rss>';
async function setup(t,read){
  let now=Date.parse('2026-12-13T21:40:00Z'),requests=[];
  const app=await weeklyFixture({clock:()=>now,publicTransport:async req=>{
    assert.equal(req.credentials,'omit');
    assert.equal(req.redirect,'manual');
    assert.equal(req.headers.has('Authorization'),false);
    assert.equal(req.headers.has('Cookie'),false);
    requests.push(req.url);
    if(read)return read(req);
    return req.url===feed?response(rss):Response.json({tag_name:'v2.0',body:'Neuer Export',draft:false,prerelease:false});
  }});
  t.after(app.close);
  const post=async(data,code=200,who='alice',path='radar')=>{
    const res=await app.send(data,who,{},path);
    const value=await res.json();
    assert.equal(res.status,code,JSON.stringify(value.error));
    return value;
  };
  const save=async(cfg=config)=>post({action:'save',version:(await post()).version,config:cfg});
  const refresh=async state=>post({action:'refresh',version:state.version});
  const weekly=async(data,code)=>post(data,code,'alice','weekly');
  return {...app,post,weekly,save,refresh,requests,advance:(days=1)=>now+=days*86400000};
}

test('RSS and Atom yield plain articles without executing, fetching or expanding markup',()=>{
  const [{title,url,body}]=readFeed(rss,feed).pages;
  assert.equal(title,'Papier & Druck');
  assert.equal(url,'https://atelier.de/neues');
  assert.equal(body,'Lernen');
  const xml='<feed><entry><title>Tipp</title><link rel="self" href="https://else.de"/><link href="/tipps" rel="alternate"/><updated>2026-12-12T10:00:00Z</updated><summary>Test</summary></entry></feed>';
  assert.deepEqual(readFeed(xml,feed).pages,[{title:'Tipp',url:'https://www.atelier.de/tipps',date:Date.parse('2026-12-12T10:00Z'),body:'Test'}]);
  for(const sample of ['<!DOCTYPE feed>'+xml,'<!ENTITY foo>'+xml,rss.replace('https://atelier.de','javascript:'),'<feed/>'])
    assert.throws(()=>readFeed(sample,feed));
  assert.deepEqual(readFileSync('public/workflows/editorial-angles.mjs'),readFileSync('modules/workflows/editorial-angles.mjs'));
});

test('radar isolates encrypted settings, authenticates writes and revalidates every public source',async t=>{
  const {post,save,requests,env,send}=await setup(t);
  const {version}=await post();
  const action={action:'save',version,config};
  assert.equal((await send(action,'alice',{Origin:'https://other.example'},'radar')).status,403);
  assert.equal((await send(action,'alice',{'X-Planner-Request':''},'radar')).status,403);
  for(const url of ['http://atelier.de','https://127.0.0.1/','https://abc:secret@atelier.de',origin,'https://atelier.de/?token=foo'])
    await post({...action,config:{...config,sources:[{url,kind:'own'}]}},400);
  for(const extra of [{auto:'true'},{goal:42},{publish:true},{sources:[config.sources[0],config.sources[0]]}])
    await post({...action,config:{...config,...extra}},400);
  await post({action:'constructor',version},400);
  const result=await save();
  assert.equal(result.due,true);
  assert.equal(result.config.sources[0].url,release+'/releases/latest');
  assert.equal((await post(undefined,200,'bob')).config,null);
  await post(action,409);
  assert.equal(requests.length,0);
  assert.doesNotMatch(JSON.stringify(env.DB.sql.prepare('SELECT * FROM ai_editorial_records').all()),/Designbüros|acme|Mehr Anfragen/);
});

test('fresh news ranked, muted and deduplicated across refreshes, with no paid or social actions',async t=>{
  const {post,save,refresh,advance,calls,requests,load}=await setup(t);
  const result=await refresh(await save());
  assert.deepEqual(requests,['https://api.github.com/repos/acme/loom/releases/latest',feed]);
  assert.equal(result.due,false);
  assert.equal(result.items.length,2);
  assert.deepEqual(result.items[0].matches,['Druck','Papier']);
  assert.match(result.items[1].body,/v2.0/);
  await post({action:'refresh',version:result.version},429);
  const id=result.items[0].id;
  await post({action:'hide',id,version:result.version});
  advance();
  const pending=await post();
  assert.equal(pending.due,true);
  const again=await refresh(pending);
  assert.equal(again.items.length,2);
  assert.equal(again.items[0].hidden,true);
  const restored=await post({action:'restore',id,version:again.version});
  assert.equal(restored.items[0].hidden,false);
  const reduced=await save({...config,sources:config.sources.slice(1)});
  assert.equal(reduced.items.length,1);
  assert.equal((await post({action:'clear',version:reduced.version})).config,null);
  assert.equal((await load()).posts.length,0);
  assert.equal(calls.length,0);
});

test('a late source response cannot resurrect a deleted source, other failures are independent',async t=>{
  const arrived=Promise.withResolvers(),releaseRequest=Promise.withResolvers();
  let hold=false;
  const {save,refresh,post,send,advance}=await setup(t,async req=>{
    if(req.url!==feed)throw Error('offline');
    if(hold){arrived.resolve();await releaseRequest.promise}
    return response(rss);
  });
  const result=await refresh(await save());
  assert.deepEqual(result.checks.map(c=>c.ok),[false,true]);
  assert.equal(result.items.length,1);
  advance();hold=true;
  const request=send({action:'refresh',version:result.version},'alice',{},'radar');
  await arrived.promise;
  const busy=await post();
  assert.equal(busy.running,true);
  await post({action:'refresh',version:busy.version},409);
  await post({action:'clear',version:busy.version});
  releaseRequest.resolve();
  assert.equal((await request).status,409);
  assert.deepEqual((await post()).items,[]);
});

test('autopilot assigns recent evidence once, avoids stale scope, never schedules without review',async t=>{
  const {save,refresh,post,weekly,calls,load,advance}=await setup(t);
  const result=await refresh(await save());
  const permit=async(state,code=200)=>weekly({action:'enable',version:(await weekly()).version,
    settings:{...settings,radar:state.edition}},code);
  await permit({...result,edition:crypto.randomUUID()},409);
  const enabled=await permit(result);
  assert.equal(calls.length,0);
  const prepared=await weekly({action:'prepare',version:enabled.version});
  assert.equal(prepared.status,'ready');
  assert.equal(prepared.rows[0].evidence.url,'https://atelier.de/neues');
  assert.equal(prepared.rows[1].evidence.url,release+'/releases/latest');
  assert.equal(calls.length,1);
  const input=JSON.parse(JSON.parse(calls[0].input).source);
  assert.equal(input.strategy.audience,'Designbüros');
  assert.match(input.strategy.assignments[1].material.excerpt,/Neuer Export/);
  assert.doesNotMatch(calls[0].input,/utm=|<script>|api.github.com/);
  assert.equal((await load()).posts.length,0);
  const done=await weekly({action:'dismiss',version:prepared.version});
  advance(7);
  const more=await weekly({action:'prepare',version:done.version});
  assert.ok(more.rows.every(r=>!r.evidence.url));
  assert.equal(calls.length,2);
  await weekly({action:'dismiss',version:more.version});
  advance(7);
  await save({...config,audience:'Andere Marke'});
  await weekly({action:'prepare',version:(await weekly()).version},409);
  assert.equal(calls.length,2);
  assert.equal((await post()).items.length,2);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {publicSource,fetchSource} from '../../modules/ai/web-source.mjs';

const origin='https://planner.acme.org';
test('knowledge imports derive an anonymous destination only from the displayed public link',async()=>{
  const link='https://docs.acme.org/handbook';
  const page=await fetchSource({link,target:'https://other.acme.org/',repo:'ignored'},origin,async request=>{
    assert.equal(request.url,link);
    assert.equal(request.credentials,'omit');
    assert.equal(request.redirect,'manual');
    assert.equal(request.referrerPolicy,'no-referrer');
    assert.equal(request.headers.has('cookie'),false);
    assert.equal(request.headers.has('authorization'),false);
    return new Response('Handbuch');
  });
  assert.equal(page.url,link);
  assert.equal(page.body,'Handbuch');
});

test('invalid sources and the app itself are not sent to the public transport',async()=>{
  let calls=0;
  for(const link of [origin,'https://www.planner.acme.org/info','https:docs.acme.org','https://server.localdomain','https://office.corp','https://host.home.arpa']){
    await assert.rejects(fetchSource({link},origin,async()=>{calls++;return new Response('ignored')}));
  }
  assert.equal(calls,0);
});

test('knowledge imports follow only a bounded chain on the same host',async()=>{
  const source=publicSource('https://docs.acme.org/info');
  for(const [location,count] of [['https://other.acme.org/info',1],['/about',3]]){
    let calls=0;
    await assert.rejects(fetchSource(source,origin,async()=>{
      calls++;
      return new Response(null,{status:302,headers:{location}});
    }));
    assert.equal(calls,count);
  }
  let calls=0;
  const page=await fetchSource(source,origin,async()=>++calls===1?
    new Response(null,{status:301,headers:{location:'/about'}}):new Response('Über uns'));
  assert.equal(page.url,'https://docs.acme.org/about');
});

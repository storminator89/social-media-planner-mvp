import test from 'node:test';
import assert from 'node:assert/strict';
import {marketReport,matchingTopics} from '../../modules/ai/market-radar.mjs';
import {weeklyFixture} from './weekly-fixture.mjs';

const day=86400000,now=Date.parse('2026-12-13T21:40:00Z');
const sources=[{kind:'competitor',url:'https://druckerei.de/feed'},{kind:'industry',url:'https://presse.de/rss'},
  {kind:'own',url:'https://atelier.de/'},{kind:'release',url:'https://github.com/acme/loom/releases/latest'}];
const config={topics:'KI, C++, ki',goal:'Druck',audience:'',auto:false,brandId:null,sources};
const checks=sources.map(({url})=>({source:url,ok:true,at:now}));
function entry(index,id,title,age=0,extra={}){
  const {kind,url}=sources[index];
  return {id,title,source:url,kind,url:new URL('/'+id,url).href,body:'',found:now,date:now-day*age,...extra};
}
function report(items,overrides={}){
  return marketReport({config,items,checks,...overrides},now);
}

test('market windows count URLs once, keeping undated pages out of weekly comparisons',()=>{
  const rows=[entry(0,'first','KI und KI'),entry(0,'again','KI',1,{url:'https://druckerei.de/first'}),
    entry(1,'second','Kino mit KI',2,{date:null}),entry(1,'last','KI',7),entry(1,'old','KI',14),
    entry(0,'future','KI',-1),entry(0,'undated','KI',0,{date:null,found:now-8*day}),
    entry(0,'hidden','KI',0,{hidden:true}),entry(0,'returned','KI',0,{restored:true}),
    entry(2,'mine','Kino',29),entry(2,'archive','KI',30),entry(3,'tag','KI')];
  const result=report(rows);
  assert.deepEqual(result.recent,['first','second']);
  assert.deepEqual(result.topics,[{label:'KI',discovered:false,stories:['first','second'],dated:1,hosts:2,
    competitors:1,previous:['last'],own:[],gap:true}]);
  assert.equal(report(rows.filter(r=>r.kind!=='own')).topics[0].gap,false);
  assert.equal(report([...rows,entry(2,'own','KI')]).topics[0].gap,false);
  const partial=report(rows,{checks:checks.slice(0,1)});
  assert.equal(partial.topics[0].gap,false);
  assert.deepEqual(partial.recent,['first']);
  assert.deepEqual(matchingTopics({title:'Kino, Kissen, C++',body:'Open   Source.'},['KI','C++','Open Source','offen']),['C++','Open Source']);
});

test('discovery requires two distinct article hosts and works without configured topics',()=>{
  const sample=[entry(1,'a','Buchkunst lernen'),entry(0,'b','Buchkunst im Atelier',0,{url:'https://www.presse.de/b'})];
  assert.deepEqual(report(sample).topics,[]);
  const result=report([...sample,entry(0,'c','BUCHKUNST heute')],{config:{...config,topics:''}});
  assert.equal(result.topics[0].discovered,true);
  assert.equal(result.topics[0].hosts,2);
  assert.equal(result.topics[0].label,'Buchkunst');
});

test('market follows saved radar scope, failed checks, hidden stories and removal without AI calls',async t=>{
  let time=now,down=false;
  const app=await weeklyFixture({clock:()=>time,publicTransport:async request=>{
    if(down)return new Response('error',{status:503});
    return new Response('<rss><channel><item><title>KI im Druck</title><link>/neu</link></item><item><title>KI morgen</title><link>/morgen</link><pubDate>2026-12-20T21:40:00Z</pubDate></item></channel></rss>',{headers:{'Content-Type':'application/rss+xml'}});
  }});
  t.after(app.close);
  const read=async (input,owner='alice')=>{
    const response=await app.send(input,owner,{},'radar');
    assert.equal(response.status,200);return response.json();
  };
  let state=await read();
  async function change(action,fields={}){
    state=await read({action,version:state.version,...fields});
  }
  await change('save',{config:{...config,sources:[sources[0]]}});
  await change('refresh');
  assert.equal(state.market.recent.length,1);
  assert.equal((await read(undefined,'bob')).market,undefined);
  const id=state.market.recent[0];
  await change('hide',{id});
  assert.deepEqual(state.market.topics,[]);
  await change('restore',{id});
  assert.deepEqual(state.market.recent,[id]);
  time+=day;down=true;
  await change('refresh');
  assert.equal(state.market.ready,0);
  assert.deepEqual(state.market.recent,[]);
  await change('save',{config:{...config,sources:[]}});
  assert.equal(state.market,undefined);
  assert.deepEqual(state.items,[]);
  assert.equal(app.calls.length,0);
});

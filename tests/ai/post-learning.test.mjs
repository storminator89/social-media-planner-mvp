import assert from 'node:assert/strict';
import test from 'node:test';
import {postPatterns} from '../../modules/meta/post-patterns.mjs';
import {learningFixture,day} from './learning-fixture.mjs';
import {settings} from './weekly-fixture.mjs';

test('patterns require repeat wins, mature texts and reported values for the chosen metric',()=>{
  const values=[0,0,0,50,100,null,300];
  const rows=values.map((_,i)=>({post_text:i<3?'Hallo':'Hallo?'}));
  const posts=values.map((comments,i)=>({date:new Date(i===4?1:0).toISOString(),metrics:{reactions:2,comments}}));
  rows[6].post_text='';
  const run=()=>postPatterns('instagram',posts,rows,day);
  assert.equal(run().shares,undefined);
  assert.equal(run().interactions.count,4);
  assert.equal(run().comments.recent,1);
  assert.equal(run().comments.leader.index,3);
  assert.equal(run().comments.patterns.length,0);
  assert.equal(run().reactions.leader,null);
  posts[5].metrics.comments=0;
  assert.equal(run().comments.patterns.length,0);
  posts[5].metrics.comments=50;
  assert.equal(run().comments.leader.tied,2);
  assert.deepEqual(run().comments.patterns,[{trait:'question',preferred:true,with:{count:2,median:50},without:{count:3,median:0}}]);
  rows.forEach((row,i)=>{if(row.post_text)row.post_text=i<3?'Hallo?':'Hallo'});
  assert.equal(run().comments.patterns[0].preferred,false);
});

const rule={action:'enable',provider:'facebook',goal:'comments',targetId:'123',days:30};
const draft={kind:'caption',prompt:'Kurs',channels:['facebook']};
async function setup(t){
  const f=await learningFixture();
  t.after(f.close);
  const read=async(...args)=>{
    const res=await f.request(...args),data=await res.json();
    assert.equal(res.status,200,JSON.stringify(data.error));
    return data;
  };
  const propose=async(input=draft,h)=>{
    await read(input,'generate',h);
    return f.prompts.at(-1).reference?.performance;
  };
  return {...f,read,propose,version:(await read()).version};
}

test('encrypted account-bound signals are opt-in, private and separate from style examples',async t=>{
  const {read,propose,reads,other,brand,env,version,connection,request}=await setup(t);
  assert.equal(await propose(),undefined);
  assert.equal((await request({...rule,version,targetId:'999'})).status,409);
  assert.equal((await request({...rule,version,signal:{score:1}})).status,400);
  assert.equal((await request({...rule,version,provider:'instagram',goal:'shares'})).status,400);
  assert.equal((await request(undefined,undefined,{'X-Takt-Brand':brand,'oai-authenticated-user-id':'bob'})).status,409);
  assert.equal((await request({...rule,version},undefined,{'X-Takt-Brand':brand,Origin:'https://other.example'})).status,403);
  assert.equal(reads.length,0);
  const on=await read({...rule,version});
  assert.equal(on.rules.facebook.count,5);
  assert.doesNotMatch(env.DB.sql.prepare('SELECT sealed FROM ai_post_learning').get().sealed,/comments|question|facebook/);
  const receipt=await read(draft,'generate');
  assert.deepEqual(receipt.evidence,[{provider:'facebook',goal:'comments',count:5}]);
  const {facebook}=await propose();
  assert.equal(facebook.median,12);
  assert.equal(facebook.best.score,20);
  assert.equal(facebook.patterns[0].with.median,16);
  assert.doesNotMatch(JSON.stringify(facebook),/Atelier|123|Farben|targetId|https|druck/i);
  assert.equal(await propose(draft,{'X-Takt-Brand':other}),undefined);
  assert.equal(await propose(draft,{'X-Takt-Knowledge':'off'}),undefined);
  assert.equal(await propose({...draft,kind:'reply'}),undefined);
  assert.equal(await propose({...draft,channels:['instagram']}),undefined);
  connection.pageId='999';
  assert.equal(await propose(),undefined);
  assert.equal(reads.length,5);
  assert.ok(reads.every(method=>method==='GET'));
  assert.equal((await request({action:'remove',provider:'facebook',version})).status,409);
  assert.deepEqual((await read({action:'remove',provider:'facebook',version:on.version})).rules,{});
  assert.equal(env.DB.sql.prepare('SELECT sealed FROM ai_post_learning').get().sealed,null);
});

test('refresh on eligible requests only, no stale signal for unavailable or sparse data',async t=>{
  const {read,propose,reads,comments,advance,version}=await setup(t);
  const on=await read({...rule,version});
  comments[3]=37;
  assert.equal((await propose()).facebook.best.score,20);
  advance();
  await propose({...draft,channels:['linkedin']});
  assert.equal(reads.length,5);
  assert.equal((await propose()).facebook.best.score,37);
  assert.equal(reads.length,10);
  assert.notEqual((await read()).version,on.version);
  advance();
  comments.fill(null,0,3);
  assert.equal(await propose(),undefined);
  assert.equal((await read()).rules.facebook.count,2);
  const ig=await read({...rule,version:(await read()).version,provider:'instagram',goal:'reactions',targetId:'456'});
  assert.equal(ig.rules.instagram.count,5);
  assert.equal(await propose({...draft,channels:['instagram']}),undefined);
});

test('weekly planning uses only enabled channels for its selected brand',async t=>{
  const {read,brand,version,prompts}=await setup(t);
  await read({...rule,version});
  const state=await read(undefined,'weekly');
  const on=await read({action:'enable',version:state.version,settings:{...settings,brandId:brand}},'weekly');
  await read({action:'prepare',version:on.version},'weekly');
  assert.equal(prompts[0].reference.performance.facebook.goal,'comments');
  assert.equal(prompts.length,1);
});

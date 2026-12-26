import test from 'node:test';
import assert from 'node:assert/strict';
import {channelFixture,respond,now} from './channel-fixture.mjs';
import {channels} from '../../modules/performance/accounts.mjs';
import {metricOrder,metricLabels} from '../../public/report-channels.js';
import {evidenceLabel} from '../../public/ai-brands.js';
import {socialAuthorizationURL,validTikTokScopes} from '../../modules/oauth/social-providers.mjs';
import {origin} from './weekly-fixture.mjs';

for(const provider of channels)test(provider+' reads provider counts and scopes encrypted evidence to the selected account',async t=>{
  const f=await channelFixture();
  t.after(f.close);
  const response=await f.read(provider,{'X-Takt-X-Read':'1'});
  const data=await response.json();
  assert.equal(response.status,200,JSON.stringify(data.error));
  assert.equal(data.posts.length,4);
  const goal=provider==='pinterest'?'saves':'comments';
  assert.equal(data.learning[goal].median,5);
  assert.equal(data.learning[goal].patterns[0].trait,'question');
  assert.deepEqual(Object.keys(data.posts[0].metrics).sort(),metricOrder(provider).sort());
  assert.ok(Object.keys(data.learning).every(k=>metricLabels(provider)[k]));
  assert.doesNotMatch(JSON.stringify(data),/fixture-secret|bad\.example|<p>/);
  if(provider==='linkedin')assert.equal(data.posts[0].metrics.reactions,7);
  for(const call of f.calls){
    assert.equal(call.method,provider==='tiktok'?'POST':'GET');
    assert.equal(call.redirect,'manual');
    assert.equal(call.headers.has('Authorization'),!['bluesky','mastodon'].includes(provider));
    if(provider==='tiktok')assert.equal(new URL(call.url).pathname,'/v2/video/list/');
  }
  const {version}=await (await f.api()).json();
  const rule={action:'enable',provider,goal,days:30,version,targetId:data.targetId};
  assert.equal((await f.api({...rule,targetId:'a'.repeat(64)})).status,409);
  assert.equal((await f.api(rule)).status,200);
  const caption=()=>f.api({kind:'caption',prompt:'Kurs',channels:[provider]},'generate');
  const draft=await (await caption()).json();
  assert.doesNotMatch(evidenceLabel(draft.evidence),/undefined/);
  const input=f.inputs.at(-1);
  assert.equal(input.reference.performance[provider].best.score,9);
  assert.doesNotMatch(JSON.stringify(input),/werkstatt|Farbe|Atelier|https:|targetId|fixture|Papier/i);
  const before=f.calls.length;
  f.advance();
  await caption();
  assert.ok(f.calls.length>before);
  f.setAccount(null);
  assert.equal((await (await caption()).json()).evidence,undefined);
});

test('wrong site, account, query and unconfirmed X costs never reach a provider',async t=>{
  const f=await channelFixture();
  t.after(f.close);
  assert.equal((await f.read('x')).status,403);
  assert.equal((await f.read('unknown')).status,400);
  assert.equal((await f.read('mastodon',{Origin:'https://different.example'})).status,403);
  assert.equal((await f.read('tiktok',{'oai-authenticated-user-id':'bob'})).status,409);
  assert.equal(f.calls.length,0);
  f.options.transport=async req=>{
    f.setAccount('777');
    return respond(req,[]);
  };
  assert.equal((await f.read('mastodon')).status,409);
});

test('private, foreign and missing data do not become false engagement',async t=>{
  const f=await channelFixture();
  t.after(f.close);
  const post={created_at:new Date(now-300000000).toISOString(),id:'8',content:'Hallo',account:{id:'42'},visibility:'public',favourites_count:0};
  f.options.transport=async req=>respond(req,[post,{...post,id:'9',visibility:'private'},{...post,id:'7',account:{id:'90'}}]);
  const data=await (await f.read('mastodon')).json();
  assert.equal(data.posts.length,1);
  assert.equal(data.learning.comments.count,0);
  assert.equal(data.learning.reactions.median,0);
  f.options.transport=async req=>respond(req,{data:[{id:'56',author_id:'99',created_at:post.created_at}]});
  assert.equal((await (await f.read('x',{'X-Takt-X-Read':'1'})).json()).posts.length,0);
});

test('TikTok can request analytics without upload rights and rejects a partial grant',()=>{
  const base={provider:'tiktok',clientId:'app',redirectUri:origin+'/api/providers/tiktok/oauth/callback',state:'a'.repeat(43)};
  const scopes=flags=>new URL(socialAuthorizationURL({...base,...flags})).searchParams.get('scope');
  assert.equal(scopes({}),'user.info.basic');
  assert.equal(scopes({insights:true}),'user.info.basic,video.list');
  assert.equal(scopes({insights:true,tiktokUpload:true}),'user.info.basic,video.upload,video.list');
  assert.ok(validTikTokScopes('video.list,user.info.basic',false,true));
  assert.ok(!validTikTokScopes('user.info.basic',false,true));
  assert.ok(!validTikTokScopes('video.upload,user.info.basic',true,true));
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {handleCommunityInbox} from '../../modules/social/community-inbox.mjs';
import {channelFixture,respond,now} from '../ai/channel-fixture.mjs';
import {origin} from '../ai/weekly-fixture.mjs';
import {sortedPosts,workKey,completed,setCompleted} from '../../public/inbox-work.js';
import {inboxRoot} from '../../public/comment-alerts.js';

const root=origin+'/api/providers/community/comments?provider=';
const headers={'oai-authenticated-user-id':'alice','X-Planner-Request':'1',Origin:origin};
const date=new Date(now-300000).toISOString();
const did='did:plc:'+'b'.repeat(24);
async function setup(t,provider){
  const f=await channelFixture();
  t.after(f.close);
  const calls=[];
  const fromFixture=f.options.transport;
  const env={...f.env,TAKT_THREADS_COMMENTS_ENABLED:'true'};
  const transport=async req=>{
    calls.push(req);
    const u=new URL(req.url);
    if(u.pathname.endsWith('/commentThreads')){
      assert.equal(u.searchParams.get('allThreadsRelatedToChannelId'),'42');
      return respond(req,{items:['42','99'].map((channelId,i)=>({snippet:{channelId,videoId:'12345678100',
        topLevelComment:{id:'comment'+i,snippet:{videoId:'12345678100',textDisplay:i?'foreign':'Frage',publishedAt:date}}}}))});
    }
    if(u.pathname.endsWith('/replies'))return respond(req,{data:[{id:'333',text:'Frage',timestamp:date,username:'Ada'}],paging:{next:'hidden'}});
    if(u.pathname.endsWith('/context')){
      return respond(req,{descendants:['public','private'].map((visibility,i)=>({id:'123',in_reply_to_id:u.pathname.split('/')[4],
        account:{acct:'Ada'},visibility,created_at:date,content:i?'foreign':'<p>Frage</p>'}))});
    }
    if(u.pathname.endsWith('getPostThread')){
      const uri=u.searchParams.get('uri');
      return respond(req,{thread:{post:{uri,embed:'x'.repeat(70000)},replies:[uri,'foreign'].map((parent,i)=>({post:{uri:'at://'+did+'/app.bsky.feed.post/'+'b'.repeat(13),
        author:{did,handle:'Ada'},record:{createdAt:date,text:i?'foreign':'Frage',reply:{parent:{uri:parent}}}}}))}});
    }
    return fromFixture(req);
  };
  const options={...f.options,transport};
  return {calls,env,options,f,read:(h=headers,suffix='',method='GET')=>handleCommunityInbox(
    new Request(root+provider+suffix,{method,headers:h}),env,options)};
}
for(const provider of ['youtube','bluesky','mastodon','threads']){
  test(provider+' reads only own public discussions using the bound account and no publish operation',async t=>{
    const {calls,read,f}=await setup(t,provider);
    assert.equal(inboxRoot(provider),'/api/providers/community/comments');
    assert.equal((await read(headers,'&post=other')).status,400);
    assert.equal((await read({...headers,Origin:'https://other.example'})).status,403);
    assert.equal((await read(headers,'','POST')).status,405);
    assert.equal((await read({...headers,'oai-authenticated-user-id':'bob'})).status,409);
    assert.equal(calls.length,0);
    const response=await read();
    assert.equal(response.status,200);
    const data=await response.json();
    assert.equal(data.canPublish,false);
    assert.equal(data.posts.length,provider==='youtube'?1:4);
    for(const post of data.posts){
      assert.equal(post.comments.length,1);
      assert.equal(post.comments[0].text,'Frage');
      assert.equal(post.comments[0].time,date);
    }
    assert.doesNotMatch(JSON.stringify(data),/foreign|fixture|Bearer|hidden/);
    for(const req of calls){
      assert.equal(req.method,'GET');
      assert.equal(req.redirect,'manual');
      assert.equal(req.headers.has('Authorization'),['threads','youtube'].includes(provider));
    }
    f.setAccount(null);
    assert.equal((await read()).status,409);
  });
}
test('Threads reads require explicit configuration and account revocation invalidates in-flight results',async t=>{
  const {env,calls,read,options,f}=await setup(t,'threads');
  env.TAKT_THREADS_COMMENTS_ENABLED='false';
  assert.equal((await read()).status,409);
  assert.equal(calls.length,0);
  env.TAKT_THREADS_COMMENTS_ENABLED='true';
  const base=options.transport;
  options.transport=req=>{f.setAccount(null);return base(req)};
  assert.equal((await read()).status,409);
});
test('resolution marks survive reload, do not mix providers and store no comment or person',async t=>{
  const store=new Map(),old=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{setItem:(k,v)=>store.set(k,v),getItem:k=>store.get(k)}});
  t.after(()=>{if(old)Object.defineProperty(globalThis,'localStorage',old);else delete globalThis.localStorage});
  const first=await workKey('facebook','post','private');
  assert.ok(setCompleted(first,true));
  assert.ok(completed().has(first));
  assert.ok(!completed().has(await workKey('instagram','post','private')));
  assert.ok(!completed().has(await workKey('facebook','other','private')));
  assert.doesNotMatch([...store.values()].join(),/private|facebook|post/);
  setCompleted(first,false);
  assert.equal(completed().size,0);
});
test('combined inbox groups by latest activity and handles unavailable posts',()=>{
  const reports=[{provider:'facebook',posts:[{comments:[{time:null},{time:date}]},{comments:null}]},
    {provider:'youtube',posts:[{comments:[{time:new Date(now).toISOString()}]}]}];
  const rows=sortedPosts(reports);
  assert.deepEqual(rows.map(r=>r.report.provider),['youtube','facebook']);
  assert.equal(rows[1].comments[0].time,date);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {channelFixture,respond,now} from '../ai/channel-fixture.mjs';
import {origin} from '../ai/weekly-fixture.mjs';
import {handleCommunityInbox} from '../../modules/social/community-inbox.mjs';

const root=origin+'/api/providers/community/comments';
const headers={'oai-authenticated-user-id':'alice','X-Planner-Request':'1',Origin:origin,'Content-Type':'application/json'};
const did='did:plc:'+'a'.repeat(24),other='did:plc:'+'b'.repeat(24);
const parent='at://'+other+'/app.bsky.feed.post/'+'b'.repeat(13);
const cid='b'+'x'.repeat(40);
const time=new Date(now-300000).toISOString();
const text='Danke, das hilft!';
async function fixture(t,provider){
  const f=await channelFixture();
  t.after(f.close);
  const env={...f.env,TAKT_THREADS_COMMENTS_ENABLED:'true',TAKT_X_REPLIES_ENABLED:'true',TAKT_REDDIT_PUBLISHING_ENABLED:'true',
    TAKT_BLUESKY_ENABLED:'true',TAKT_BLUESKY_SITE_ORIGIN:origin,TAKT_BLUESKY_OWNER_ID:'alice',TAKT_BLUESKY_DID:did,
    TAKT_BLUESKY_PDS_ORIGIN:'https://test.us.host.bsky.network',TAKT_BLUESKY_HANDLE:'demo.bsky.social',TAKT_BLUESKY_APP_PASSWORD:'aaaa-bbbb-cccc-dddd'};
  const state={writes:[],canReply:true,message:'Frage',version:1};
  const item={id:'123',text:'Frage',timestamp:time,username:'Ada'};
  const reddit={author_fullname:'t2_42',subreddit_type:'public',num_comments:1,id:'100',name:'t3_100',title:'Atelier'};
  const transport=async req=>{
    const url=new URL(req.url);
    const res=data=>respond(req,data);
    const path=url.pathname;
    if(path.endsWith('/verify_credentials'))return res({id:'42'});
    if(path.endsWith('/com.atproto.server.createSession'))return res({did,handle:env.TAKT_BLUESKY_HANDLE,accessJwt:'a.b.c'});
    if(req.method==='POST'){
      const body=req.headers.get('Content-Type').includes('json')?await req.json():Object.fromEntries(new URLSearchParams(await req.text()));
      state.writes.push({path,body,redirect:req.redirect});
      if(state.throw)throw Error('response lost');
      if(state.reject){
        const r=Response.json({error:'denied'},{status:403});
        Object.defineProperty(r,'url',{value:req.url});return r;
      }
      switch(provider){
        case 'threads':return res({id:'555'});
        case 'youtube':return res({id:'res',snippet:{authorChannelId:{value:'42'},parentId:'abc'}});
        case 'mastodon':return res({id:'333',account:{id:'42'},in_reply_to_id:'123',visibility:'public'});
        case 'bluesky':return res({uri:'at://'+did+'/app.bsky.feed.post/'+body.rkey,cid});
        case 'x':return res({data:{id:'555'}});
        case 'reddit':return res({json:{errors:[],data:{things:[{kind:'t1',data:{author_fullname:'t2_42',parent_id:'t1_abc',name:'t1_reply'}}]}}});
      }
    }
    if(path.endsWith('/commentThreads'))return res({items:[{snippet:{channelId:'42',videoId:'12345678100',canReply:!state.locked,
      topLevelComment:{id:'abc',snippet:{videoId:'12345678100',textDisplay:state.message,publishedAt:time}}}}]});
    if(path.endsWith('/replies'))return res({data:[item]});
    if(path.endsWith('/context'))return res({descendants:[{id:'123',in_reply_to_id:path.split('/')[4],account:{acct:'Ada'},
      visibility:'public',created_at:time,content:'Hallo'}]});
    if(path.endsWith('getPostThread')){
      const uri=url.searchParams.get('uri');
      return res({thread:{post:{uri,cid},replies:[{post:{uri:parent,cid,author:{did:other,handle:'ada'},record:{
        createdAt:time,text:'Hallo',reply:{parent:{uri},root:{uri}}}}}]}});
    }
    if(path.endsWith('/mentions'))return res({data:[{id:'555',text:'Frage',author_id:'22',in_reply_to_user_id:'42',
      referenced_tweets:[{type:'replied_to',id:'100'}],created_at:time}],includes:{tweets:[{id:'100',author_id:'42',text:'Post'}],
        users:[{id:'22',username:'ada',protected:false}]}});
    if(path.endsWith('/me'))return res({id:'42',name:'atelier'});
    if(path.endsWith('/submitted'))return res({data:{children:[{kind:'t3',data:reddit}]}});
    if(path.startsWith('/comments/'))return res([{data:{children:[{data:reddit}]}},{data:{children:[{kind:'t1',data:{
      name:'t1_abc',parent_id:'t3_100',link_id:'t3_100',author:'Ada',body:'Frage',created_utc:now/1000}}]}}]);
    return f.options.transport(req);
  };
  const options={...f.options,transport,loadPerformanceAccount:async(...args)=>{
    const a=await f.options.loadPerformanceAccount(...args);
    return a&&{...a,canReply:state.canReply,version:[state.version],headers:()=>({Authorization:'Bearer fixture-token'})};
  }};
  const call=req=>handleCommunityInbox(req,env,options);
  const read=async()=>await (await call(new Request(root+'?provider='+provider,{headers}))).json();
  const report=await read();
  assert.equal(report.canPublish,true);
  const post=report.posts[0],c=post.comments[0];
  assert.ok(c.canReply&&c.replyTag);
  assert.equal(c.reference,undefined);
  const payload={provider,postId:post.id,commentId:c.id,text,replyTag:c.replyTag};
  const send=(change={},extra={})=>call(new Request(root+'/reply',{method:'POST',headers:{...headers,...extra},body:JSON.stringify({...payload,...change})}));
  return {state,send,read,payload,db:env.DB.sql};
}
for(const provider of ['youtube','threads','mastodon','bluesky','reddit','x']){
  test(provider+' rechecks a visible comment, publishes to its exact parent and deduplicates',async t=>{
    const {state,send,payload,db}=await fixture(t,provider);
    assert.equal((await send({}, {Origin:'https://other.example'})).status,403);
    assert.equal((await send({text:' '})).status,400);
    assert.equal((await send({account:'other'})).status,400);
    assert.equal((await send({commentId:'missing'})).status,409);
    state.version++;
    assert.equal((await send()).status,409);
    state.version--;
    state.canReply=false;
    assert.equal((await send()).status,403);
    state.canReply=true;
    assert.equal(state.writes.length,0);
    assert.deepEqual(await (await send()).json(),{state:'published'});
    assert.deepEqual(await (await send()).json(),{state:'published'});
    assert.equal(state.writes.length,1);
    const [{body,path,redirect}]=state.writes;
    assert.equal(redirect,'manual');
    assert.match(JSON.stringify(body),/Danke, das hilft/);
    const paths={threads:'/v1.0/42/threads',youtube:'/youtube/v3/comments',bluesky:'/xrpc/com.atproto.repo.createRecord',
      mastodon:'/api/v1/statuses',x:'/2/tweets',reddit:'/api/comment'};
    assert.equal(path,paths[provider]);
    const id=body.reply_to_id??body.snippet?.parentId??body.record?.reply.parent.uri??body.in_reply_to_id??body.reply?.in_reply_to_tweet_id??body.thing_id;
    assert.equal(id,payload.commentId);
    if(provider==='bluesky')assert.deepEqual(body.record.reply.root,{uri:'at://'+did+'/app.bsky.feed.post/'+payload.postId,cid});
    assert.doesNotMatch(JSON.stringify(db.prepare('SELECT * FROM community_replies').all()),/fixture|Danke|Frage/);
  });
}
test('edited and locked comments, explicit refusal and lost response are distinct',async t=>{
  const {send,read,state}=await fixture(t,'youtube');
  state.message='edited';
  assert.equal((await send()).status,409);
  state.message='Frage';state.locked=true;
  assert.equal((await read()).posts[0].comments[0].canReply,false);
  assert.equal((await send()).status,409);
  state.locked=false;
  state.reject=true;
  assert.equal((await send()).status,422);
  state.reject=false;state.throw=true;
  const results=await Promise.all([send(),send()]);
  for(const result of results)assert.equal((await result.json()).state,'unconfirmed');
  assert.equal(state.writes.length,2);
});

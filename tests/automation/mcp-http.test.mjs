import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {LocalDatabase,LocalBucket} from '../../server/storage.mjs';
import {createSitesHandler} from '../../worker/handler.mjs';
import {createAutomationHandler} from '../../modules/automation/http.mjs';
import {PlannerRepository} from '../../modules/data/repository.mjs';

const origin='https://planner.example';
const token='74'.repeat(32);
const mp4={filename:'test.mp4',mimeType:'video/mp4',alt:'Hochkantclip',base64:Buffer.from('00000018667479706d703432000000006d703432','hex').toString('base64')};
const post={channels:['facebook','linkedin'],text:'Titel',channelTexts:{linkedin:'Abweichender Text'}};
async function setup(t){
  const dir=await mkdtemp(join(tmpdir(),'takt-http-'));
  const env={DB:new LocalDatabase(dir),BUCKET:new LocalBucket(join(dir,'media')),TAKT_AUTOMATION_OWNER_ID:'alice',
    TAKT_AUTOMATION_SITE_ORIGIN:origin,TAKT_AUTOMATION_TOKEN_SHA256:createHash('sha256').update(token).digest('hex')};
  t.after(async()=>{env.DB.close();await rm(dir,{recursive:true,force:true});});
  const site=createSitesHandler();
  const api=createAutomationHandler();
  const request=(payload,owner='alice',headers={},handler=site)=>handler.fetch(new Request(origin+'/mcp',{method:'POST',
    headers:{'content-type':'application/json',...(owner?{'oai-authenticated-user-id':owner}:{}),...headers},
    body:JSON.stringify({jsonrpc:'2.0',...payload})}),env);
  async function call(name,args={},owner){
    const res=await request({id:9,method:'tools/call',params:{name,arguments:args}},owner);
    assert.equal(res.status,200);
    return (await res.json()).result;
  }
  return {request,call,api,state:()=>new PlannerRepository(env.DB).load('alice')};
}
test('MCP discovery, dispatch identity and separate bearer authentication',async t=>{
  const {request,api,state}=await setup(t);
  const list={id:1,method:'tools/list'};
  assert.equal((await request(list,null)).status,401);
  assert.equal((await request(list,'alice',{Origin:'https://other.example'})).status,403);
  assert.equal((await request(list,'alice',{},api)).status,401);
  const response=await request(list,null,{Authorization:'Bearer '+token},api);
  assert.equal((await response.json()).result.tools.length,7);
  assert.ok((await (await request({method:'server/discover',id:0})).json()).result.supportedVersions.includes('2026-07-28'));
  assert.equal((await (await request({id:1,method:'initialize',params:{protocolVersion:'2025-06-18'}})).json()).result.protocolVersion,'2025-06-18');
  assert.equal((await request({method:'tools/call',params:{name:'create_post',arguments:post}})).status,202);
  assert.equal((await state()).posts.length,0);
});
test('MCP media, Shorts, variants, retries and calendar planning are scoped to one workspace',async t=>{
  const {call,state}=await setup(t);
  const result=async(...args)=>{const r=await call(...args);assert.ok(!r.isError,r.content[0].text);return r.structuredContent;};
  assert.equal((await result('list_channels')).channels.length,11);
  const video=await result('upload_media',mp4);
  assert.equal((await result('list_media',{query:'.MP4'})).media[0].id,video.id);
  assert.equal((await result('list_media',{},'bob')).media.length,0);
  const short={channels:['youtube','tiktok'],caption:'Hallo',title:'Kurzer Film',videoId:video.id};
  assert.ok((await call('deliver_short',short,'bob')).isError);
  const draft=await result('deliver_short',short);
  assert.equal(draft.stage,'draft');
  assert.equal((await result('deliver_short',short)).id,draft.id);
  assert.equal((await result('get_post_status',{id:draft.id})).sourceMatches,true);
  assert.ok((await call('get_post_status',{id:draft.id},'bob')).isError);
  const plan=await result('create_post',{...post,scheduledAt:'2040-04-04T15:00:00+02:00',timezone:'Europe/Berlin',
    channelMediaIds:{linkedin:[video.id]}});
  assert.equal(plan.scheduledAt,'2040-04-04T13:00:00.000Z');
  const saved=(await state()).posts.find(p=>p.id===plan.id);
  assert.equal(saved.stage,'planned');
  assert.deepEqual(saved.variants.find(v=>v.channelId==='facebook').mediaIds,[]);
  assert.equal(saved.variants.find(v=>v.channelId==='linkedin').body,'Abweichender Text');
});
test('batch reports individual failures and disallows publishing or identity injection',async t=>{
  const {call,state}=await setup(t);
  const posts=[post,{...post,mode:'publish'},{...post,owner:'bob'},post];
  const r=await call('import_posts',{posts});
  assert.ok(r.isError);
  assert.equal(r.structuredContent.failed,2);
  assert.equal(r.structuredContent.results[3].replayed,true);
  assert.equal((await state()).posts.length,1);
  assert.ok((await call('upload_media',{...mp4,base64:'AAAA'})).isError);
  assert.ok((await call('create_post',{...post,channelMediaIds:{x:[]}})).isError);
});

import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createHash} from 'node:crypto';
import {once} from 'node:events';
import {mkdtemp,mkdir,rm,symlink,truncate,writeFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Readable} from 'node:stream';
import test from 'node:test';
import {fileURLToPath} from 'node:url';
import {createAutomationHandler} from '../../modules/automation/http.mjs';
import {PlannerRepository} from '../../modules/data/repository.mjs';
import {LocalBucket,LocalDatabase} from '../../server/storage.mjs';
import {createStudioDelivery} from '../../scripts/studio-delivery.mjs';

const origin = 'http://127.0.0.1:8080';
const token = '31'.repeat(32);
const owner = 'studio-test';
const filename = 'Titel mit Ü.mp4';
const alt = 'Ein bewegter Titel';
const bytes = Buffer.from('00000018667479706d703432000000006d703432','hex');
const caption = 'Text für den Studio-Entwurf';
const payload = {
  caption,title:'Studio',tags:['Short'],
  channels:['facebook','instagram'],channelTexts:{instagram:'Eigener Text'},
  assets:[{path:filename,alt}],
};

async function setup(t) {
  const root = await mkdtemp(join(tmpdir(),'takt-studio-mcp-'));
  const project = join(root,'project');
  const stateDir = join(root,'receipts');
  await mkdir(project);
  await writeFile(join(project,filename),bytes);
  const DB = new LocalDatabase(root);
  t.after(async ()=>{
    DB.close();
    await rm(root,{force:true,recursive:true});
  });
  const env = {
    DB,BUCKET:new LocalBucket(join(root,'media')),TAKT_AUTOMATION_OWNER_ID:owner,
    TAKT_AUTOMATION_TOKEN_SHA256:createHash('sha256').update(token).digest('hex'),
    TAKT_AUTOMATION_SITE_ORIGIN:origin,
  };
  const cliEnv = {TAKT_API_URL:origin,TAKT_API_TOKEN:token,TAKT_STUDIO_ROOT:project};
  const handler = createAutomationHandler({allowLoopbackHttp:true});
  const calls = [];
  function fetchImpl(url,options) {
    const request = new Request(url,options);
    calls.push({path:new URL(url).pathname,method:request.method,key:request.headers.get('Idempotency-Key')});
    return handler.fetch(request,env);
  }
  const bridge = () => createStudioDelivery(cliEnv,{stateDir,fetchImpl});
  return {root,project,DB,bridge,calls,cliEnv,handler,env};
}

test('external delivery persists a real draft with the exact channel texts and reuses the upload',async t=>{
  const {bridge,calls,DB} = await setup(t);
  const delivery = await bridge();
  const channels = await delivery.listChannels();
  assert.ok(channels.channels.some(channel=>channel.id === 'facebook'));
  const first = await delivery.deliverShort(payload);
  const renewedProcess = await bridge();
  const second = await renewedProcess.deliverShort({...payload,tags:[' Short ']});
  assert.deepEqual(second,first);
  assert.equal(first.mode,'draft');
  assert.equal(first.state,'draft');
  assert.deepEqual(first.publications,[]);
  assert.deepEqual(await renewedProcess.getPostStatus(first.id),first);
  assert.equal(calls.filter(call=>call.path === '/api/v1/media').length,1);
  const postKeys = calls.filter(call=>call.path === '/api/v1/posts').map(call=>call.key);
  assert.equal(postKeys[0],postKeys[1]);
  const {posts,media} = await new PlannerRepository(DB).load(owner);
  assert.equal(posts.length,1);
  assert.equal(media.length,1);
  assert.equal(media[0].filename,filename);
  assert.equal(media[0].altText,alt);
  assert.equal(posts[0].scheduledAt,null);
  assert.equal(posts[0].stage,'draft');
  for(const variant of posts[0].variants) {
    assert.deepEqual(variant.mediaIds,[media[0].id]);
    assert.equal(variant.body,variant.channelId === 'instagram' ? 'Eigener Text' : caption);
  }
});

test('a replaced file stops delivery before uploading',async t=>{
  const fixture = await setup(t);
  const changed = Buffer.concat([bytes,Buffer.from([1])]);
  const fetchImpl = async (url,options)=>{
    if(url.endsWith('/channels')) await writeFile(join(fixture.project,filename),changed);
    return fixture.handler.fetch(new Request(url,options),fixture.env);
  };
  const bridge = await createStudioDelivery(fixture.cliEnv,{stateDir:join(fixture.root,'receipts'),fetchImpl});
  await assert.rejects(bridge.deliverShort(payload),/vor dem Upload geändert/);
  assert.deepEqual((await new PlannerRepository(fixture.DB).load(owner)).posts,[]);
});

test('simultaneous deliveries agree on the media receipt and create one draft',async t=>{
  const {bridge,DB,calls} = await setup(t);
  const first = await bridge();
  const second = await bridge();
  const drafts = await Promise.all([first.deliverShort(payload),second.deliverShort(payload)]);
  assert.equal(drafts[0].id,drafts[1].id);
  const {posts} = await new PlannerRepository(DB).load(owner);
  assert.equal(posts.length,1);
  assert.equal(new Set(calls.filter(call=>call.path === '/api/v1/posts').map(call=>call.key)).size,1);
});

test('project boundaries, media size and type, and draft-only arguments are checked before writes',async t=>{
  const {root,project,bridge,calls} = await setup(t);
  const delivery = await bridge();
  await writeFile(join(root,'outside.mp4'),bytes);
  await symlink(join(root,'outside.mp4'),join(project,'symlink.mp4'));
  await writeFile(join(project,'broken.mp4'),'not a video');
  await writeFile(join(project,'large.mp4'),bytes);
  await truncate(join(project,'large.mp4'),20*1024*1024+1);
  for(const [path,error] of [
    ['../outside.mp4',/Studio-Ordner/],['symlink.mp4',/Studio-Ordner/],
    ['broken.mp4',/Dateityp/],['large.mp4',/zu groß/],
  ]) {
    await assert.rejects(delivery.deliverShort({...payload,assets:[{path,alt}]}),error);
  }
  await assert.rejects(delivery.deliverShort({...payload,mode:'publish'}),/Kanal-IDs/);
  assert.deepEqual(calls,[]);
});

test('MCP executable uses newline-delimited JSON-RPC and drives the real API over loopback',async t=>{
  const {root,project,handler,env} = await setup(t);
  const server = createServer(async (req,res)=>{
    const body = req.method === 'POST' ? Readable.toWeb(req) : null;
    const request = new Request(origin+req.url,{body,duplex:'half',headers:req.headers,method:req.method});
    const result = await handler.fetch(request,env);
    res.writeHead(result.status,Object.fromEntries(result.headers));
    res.end(Buffer.from(await result.arrayBuffer()));
  });
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>server.close());
  const child = spawn(process.execPath,[fileURLToPath(new URL('../../scripts/studio-mcp.mjs',import.meta.url))],{
    // The CLI stores media receipts under the user's home. A reused loopback
    // port must not import a receipt from an unrelated temporary database.
    env:{...process.env,HOME:root,USERPROFILE:root,TAKT_STUDIO_ROOT:project,
      TAKT_API_URL:`http://127.0.0.1:${server.address().port}`,TAKT_API_TOKEN:token},
    stdio:['pipe','pipe','pipe'],
  });
  t.after(()=>child.kill());
  const messages = [
    {id:1,method:'initialize',params:{protocolVersion:'2025-11-25',capabilities:{},clientInfo:{name:'test',version:'1'}}},
    {method:'notifications/initialized'},
    {id:2,method:'tools/list'},
    {id:3,method:'tools/call',params:{name:'list_channels',arguments:{}}},
    {id:4,method:'tools/call',params:{name:'deliver_short',arguments:{...payload,assets:[]}}},
    {id:5,method:'tools/call',params:{name:'publish',arguments:{}}},
    {id:6,method:'tools/call',params:{name:'upload_media',arguments:payload.assets[0]}},
    {id:7,method:'tools/call',params:{name:'list_media',arguments:{}}},
    {id:8,method:'tools/call',params:{name:'create_post',arguments:{channels:['x'],text:'Geplant',scheduledAt:'2040-01-01T10:00:00Z'}}},
    {id:9,method:'tools/call',params:{name:'import_posts',arguments:{posts:[{channels:['facebook'],text:'Sammelimport'}]}}},
  ];
  const completed = once(child,'close');
  let stdout = '', stderr = '';
  child.stdout.on('data',chunk=>{stdout+=chunk;});
  child.stderr.on('data',chunk=>{stderr+=chunk;});
  child.stdin.end(messages.map(message=>JSON.stringify({jsonrpc:'2.0',...message})).join('\n')+'\n');
  const [code] = await completed;
  assert.equal(code,0,stderr);
  assert.equal(stderr,'');
  assert.ok(!stdout.includes(token));
  const output = stdout.trim().split('\n').map(line=>JSON.parse(line));
  assert.deepEqual(output.map(message=>message.id),[1,2,3,4,5,6,7,8,9]);
  assert.equal(output[0].result.protocolVersion,'2025-11-25');
  assert.deepEqual(output[1].result.tools.map(tool=>tool.name),['list_channels','deliver_short','get_post_status','list_media','create_post','import_posts','upload_media']);
  assert.ok(output[2].result.structuredContent.channels.some(channel=>channel.id === 'facebook'));
  assert.equal(output[3].result.structuredContent.state,'draft');
  assert.equal(output[4].error.code,-32602);
  assert.equal(output[6].result.structuredContent.media.length,1);
  assert.equal(output[5].result.structuredContent.id,output[6].result.structuredContent.media[0].id);
  assert.equal(output[7].result.structuredContent.stage,'planned');
  assert.equal(output[8].result.structuredContent.results[0].stage,'draft');
});

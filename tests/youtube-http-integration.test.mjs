import {landingAssets,checkCallbackLandings} from './worker/oauth-landing-support.mjs';
import {readQueueVideoLogins,startQueueVideoLogin} from '../public/queue-login-video.js';
import {readFileSync} from 'node:fs';
import {normalizeYouTubeReadiness} from '../public/youtube-connection.js';import {normalizeYouTubeUpload,normalizeYouTubeMedia,normalizeYouTubeObservation} from '../public/youtube-upload-data.js';
import test from 'node:test';import assert from 'node:assert/strict';import {randomBytes} from 'node:crypto';
import {D1TestAdapter,R2TestAdapter} from './data/support.mjs';import {createSitesHandler} from '../worker/handler.mjs';import {handleYouTube} from '../modules/youtube/http-router.mjs';
import {createProviderFixture,fixtureResponse} from './youtube-oauth/youtube-provider-fixture.mjs';
const BASE='https://planner.example',ROOT='/api/providers/youtube',READY=ROOT+'/oauth/readiness',START=ROOT+'/oauth/start',CALLBACK=ROOT+'/oauth/callback',CHANNEL='UC1234567890123456789012',VIDEO='a1B2c3D4e5F',SESSION='https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&upload_id=fixture-session';
const config=()=>({siteId:'fixture-site',siteOrigin:BASE,clientId:'123456789012-fixture.apps.googleusercontent.com',redirectUri:BASE+CALLBACK,accountType:'channel',expectedChannelId:CHANNEL,appConfigVersion:'v1',reviewedSiteIdentity:true,reviewedGoogleWebContract:true,approvedTargetChannel:true,reviewedCloudUploadContract:true});
function request(path,{owner='alice',method='GET',body,headers={}}={}){return new Request(BASE+path,{method,headers:{...(owner?{'oai-authenticated-user-id':owner}:{}),...(method==='POST'?{Origin:BASE,'X-Planner-Request':'1','Content-Type':'application/json'}:{}),...headers},...(body===undefined?{}:{body:body instanceof Uint8Array?body:JSON.stringify(body)})});}
function emptyResponse(url,status,headers={}){const r=new Response(null,{status,headers});Object.defineProperty(r,'url',{value:url});return r;}
const hostedMigrations=JSON.parse(readFileSync(new URL('../drizzle/meta/_journal.json',import.meta.url),'utf8')).entries;
function applyHostedMigrations(DB){
  // The adapter already installs the shared first migration.
  for(const {tag} of hostedMigrations.slice(1))DB.sql.exec(readFileSync(new URL('../drizzle/'+tag+'.sql',import.meta.url),'utf8'));
}
async function setup(t){const DB=new D1TestAdapter({through:1}),BUCKET=new R2TestAdapter();t.after(()=>DB.sql.close());applyHostedMigrations(DB);let time=1794000000000;const clock=()=>time,provider=await createProviderFixture({clock}),uploadCalls=[],uploadReplies=[];const transport=async req=>{if(req.url.startsWith('https://www.googleapis.com/upload/')||req.url.startsWith('https://www.googleapis.com/youtube/v3/videos?')){uploadCalls.push(req.clone());const value=uploadReplies.shift();if(typeof value==='function')return value(req);if(value instanceof Error)throw value;assert.ok(value instanceof Response,'Unexpected upload transport');if(!value.url)Object.defineProperty(value,'url',{value:req.url});return value;}return provider.transport(req);};const env={DB,BUCKET,TAKT_YOUTUBE_ENABLED:'true',TAKT_YOUTUBE_PRIVATE_UPLOAD_ENABLED:'true',TAKT_YOUTUBE_CONFIGURATION:JSON.stringify(config()),TAKT_YOUTUBE_CLIENT_SECRET:provider.clientSecret,TAKT_TOKEN_KEYRING_JSON:JSON.stringify({activeKeyId:'fixture',keys:{fixture:randomBytes(32).toString('base64')}})};const handler=createSitesHandler({assets:landingAssets,oauthTransport:transport,clock});checkCallbackLandings(handler,'youtube',()=>provider.requests.length);return{DB,BUCKET,provider,env,handler,transport,clock,setTime:v=>time=v,uploadCalls,uploadReplies};}
async function begin(c,owner='alice',connection){const r=await c.handler.fetch(request(START,{owner,method:'POST',body:{accountType:'channel',...(connection?{connectionId:connection.id,expectedRevision:connection.revision}:{})}}),c.env);assert.equal(r.status,200);const result=await r.json(),url=new URL(result.authorizationUrl),attempt={state:url.searchParams.get('state'),nonce:url.searchParams.get('nonce'),codeChallenge:url.searchParams.get('code_challenge'),expiresAtMs:result.expiresAtMs};return{...attempt,url,cookie:r.headers.get('Set-Cookie').split(';')[0]};}
async function callback(c,a,{owner='alice',cookie=a.cookie,code='fixture-code',extra=''}={}){c.provider.setAttempt(a,code);return c.handler.fetch(request(CALLBACK+'?state='+a.state+'&code='+code+'&iss=https%3A%2F%2Faccounts.google.com'+extra,{owner,headers:{Cookie:cookie,'Sec-Fetch-Site':'cross-site'}}),c.env);}
const outcome=r=>new URL(r.headers.get('Location')).searchParams.get('youtube');
async function readiness(c,owner='alice'){const r=await c.handler.fetch(request(READY,{owner}),c.env);assert.equal(r.status,200);const value=await r.json();normalizeYouTubeReadiness(value);return value;}
async function linked(c){const a=await begin(c);assert.equal(outcome(await callback(c,a)),'linked');return readiness(c);}

test('YouTube queue can distinguish upload configuration from a verified upload grant',async t=>{
 const c=await setup(t);
 const starts=[];
 const options={siteOrigin:BASE,now:c.clock,fetcher:async(path,{method,body})=>{
  assert.equal(path,method==='POST'?START:READY);
  const result=await c.handler.fetch(request(path,{method,body:body&&JSON.parse(body)}),c.env);
  if (method==='POST') starts.push(result.headers.get('Set-Cookie').split(';')[0]);
  return result;
 }};
 const choices=()=>readQueueVideoLogins(options,['youtube']);
 const initial=await readiness(c);
 assert.equal(initial.stage,'ready');
 assert.equal(initial.capabilities.mediaIngest,false);
 assert.equal(initial.capabilities.privateUpload,false);
 assert.equal(initial.capabilities.publishing,false);
 assert.deepEqual(await choices(),{youtube:'start'});
 delete c.env.BUCKET;
 assert.deepEqual(await choices(),{});
 c.env.BUCKET=c.BUCKET;
 c.env.TAKT_YOUTUBE_PRIVATE_UPLOAD_ENABLED='false';
 assert.deepEqual(await choices(),{});
 await assert.rejects(startQueueVideoLogin('youtube',options));
 c.env.TAKT_YOUTUBE_PRIVATE_UPLOAD_ENABLED='true';
 assert.equal(starts.length,0);
 const params=new URL(await startQueueVideoLogin('youtube',options)).searchParams;
 assert.equal(starts.length,1);
 assert.equal(c.provider.requests.length,0);
 const result=await callback(c,{cookie:starts[0],state:params.get('state'),nonce:params.get('nonce'),codeChallenge:params.get('code_challenge')});
 assert.equal(outcome(result),'linked');
 const verified=await readiness(c);
 assert.equal(verified.capabilities.privateUpload,true);
 assert.equal(verified.capabilities.publishing,false);
 assert.deepEqual(await choices(),{youtube:'linked'});
 c.setTime(c.clock()+3600001);
 assert.deepEqual(await choices(),{youtube:'start'});
 assert.equal((await readiness(c)).capabilities.privateUpload,false);
 assert.equal(starts.length,1);
 assert.equal(c.uploadCalls.length,0);
});
function videoBytes(size=1048577){const b=new Uint8Array(size);b.set([0,0,0,16,102,116,121,112,105,115,111,109]);return b;}
async function media(c,size=1048577){const r=await c.handler.fetch(request(ROOT+'/media',{method:'POST',body:videoBytes(size),headers:{'Content-Type':'video/mp4','X-Planner-File-Name':'Test.mp4'}}),c.env);assert.equal(r.status,201);const value=(await r.json()).media;normalizeYouTubeMedia(value);return value;}
const metadata=()=>({title:'Mein privates Video',description:'Nur privat',tags:['test'],categoryId:'22',privacyStatus:'private',madeForKids:false,containsSyntheticMedia:false});
async function prepare(c,m){const r=await c.handler.fetch(request(ROOT+'/uploads/prepare',{method:'POST',body:{mediaId:m.mediaId,metadata:metadata()}}),c.env);assert.equal(r.status,201);const value=(await r.json()).upload;normalizeYouTubeUpload(value);return value;}
async function step(c,u,action,body={}){const r=await c.handler.fetch(request(ROOT+'/uploads/'+u.operationId+'/'+action,{method:'POST',body}),c.env);const value=r.status===200?await r.json():{error:await r.json()};if(value.upload)normalizeYouTubeUpload(value.upload);if(value.observation)normalizeYouTubeObservation(value.observation);return{response:r,...value};}
async function start(c,u){return step(c,u,'start',{expectedRevision:u.revision,fingerprint:u.fingerprint,intent:'upload_private',privacyStatus:'private',communityGuidelines:'youtube-guidelines-v1'});}
async function started(c){await linked(c);const m=await media(c),u=await prepare(c,m);c.uploadReplies.push(emptyResponse('https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet%2Cstatus%2CprocessingDetails&notifySubscribers=false',200,{Location:SESSION}));const result=await start(c,u);assert.equal(result.response.status,200);assert.equal(result.upload.state,'session_ready');return{m,u:result.upload};}

test('generated runtime default off: no OAuth/media/upload mutations and no injected network fallback',async t=>{const DB=new D1TestAdapter();t.after(()=>DB.sql.close());const worker=(await import('../dist/server/index.js')).default;const r=await worker.fetch(request(READY),{DB});assert.equal(r.status,200);const dto=await r.json();assert.equal(dto.stage,'not_configured');assert.ok(Object.values(dto.capabilities).every(x=>x===false));assert.equal(dto.uploadPolicy.maxBytes,8388608);for(const path of [START,ROOT+'/media',ROOT+'/uploads/prepare'])assert.equal((await worker.fetch(request(path,{method:'POST',body:{}}),{DB})).status,503);for(const table of ['planner_youtube_oauth_states','planner_youtube_credentials','planner_youtube_media','planner_youtube_uploads'])assert.equal(DB.sql.prepare('SELECT COUNT(*) n FROM '+table).get().n,0);});
test('complete Google PKCE/OIDC/channel HTTP path encrypts credentials; authorization alone uploads nothing',async t=>{const c=await setup(t),a=await begin(c);assert.equal(a.url.origin,'https://accounts.google.com');assert.equal(a.url.searchParams.get('access_type'),'online');assert.equal(c.provider.requests.length,0);const r=await callback(c,a);assert.equal(outcome(r),'linked');assert.match(r.headers.get('Set-Cookie'),/Max-Age=0/);const dto=await readiness(c);assert.equal(dto.stage,'linked');assert.equal(dto.connection.channelId,CHANNEL);assert.equal(dto.capabilities.privateUpload,true);assert.equal(dto.capabilities.publishing,false);assert.equal(c.provider.requests.length,4);assert.equal(c.uploadCalls.length,0);assert.equal(c.DB.sql.prepare('SELECT COUNT(*) n FROM planner_youtube_uploads').get().n,0);const raw=JSON.stringify(c.DB.sql.prepare('SELECT * FROM planner_youtube_credentials').all());for(const secret of [c.provider.accessToken,c.provider.clientSecret,a.state,a.nonce])assert.equal(raw.includes(secret),false);assert.equal(JSON.stringify(dto).includes(c.provider.subject),false);});
test('cross-owner/missing-session/cookie-mix callbacks cannot consume legitimate attempt',async t=>{const c=await setup(t),a=await begin(c),b=await begin(c);for(const opts of [{owner:'bob'},{owner:null},{cookie:b.cookie},{cookie:a.cookie+'; '+a.cookie}])assert.equal(outcome(await callback(c,a,opts)),'failed');assert.equal(c.provider.requests.length,0);assert.equal(outcome(await callback(c,a)),'linked');assert.equal(c.provider.requests.length,4);});
test('same-owner mismatched nonce cannot install token under another ticket',async t=>{const c=await setup(t),a=await begin(c),b=await begin(c);c.provider.options.claims.nonce=b.nonce;assert.equal(outcome(await callback(c,a)),'failed');assert.equal(c.DB.sql.prepare("SELECT COUNT(*) n FROM planner_youtube_credentials WHERE lifecycle='active'").get().n,0);delete c.provider.options.claims.nonce;assert.equal(outcome(await callback(c,b)),'linked');});
test('explicit CSRF/channel/scopes boundaries reject browser-supplied credentials and targets',async t=>{const c=await setup(t);for(const opts of [{headers:{Origin:'https://evil.example'}},{headers:{'X-Planner-Request':'0'}},{body:{accountType:'channel',accessToken:'injected'}},{body:{accountType:'personal'}}]){const r=await c.handler.fetch(request(START,{method:'POST',body:{accountType:'channel'},...opts}),c.env);assert.ok([400,403].includes(r.status));}assert.equal(c.provider.requests.length,0);assert.equal(c.DB.sql.prepare('SELECT COUNT(*) n FROM planner_youtube_oauth_states').get().n,0);});
test('upload is separately disabled despite valid connection; no private upload without explicit runtime gate',async t=>{const c=await setup(t);c.env.TAKT_YOUTUBE_PRIVATE_UPLOAD_ENABLED='false';const dto=await linked(c);assert.equal(dto.capabilities.privateUpload,false);assert.equal(dto.capabilities.mediaIngest,false);assert.equal((await c.handler.fetch(request(ROOT+'/media',{method:'POST',body:videoBytes(),headers:{'Content-Type':'video/mp4'}}),c.env)).status,409);assert.equal(c.BUCKET.data.size,0);assert.equal(c.uploadCalls.length,0);});
test('Site media and prepared plan make no Google writes; exact content confirmation is required',async t=>{const c=await setup(t);await linked(c);const m=await media(c),u=await prepare(c,m);assert.equal(u.state,'prepared');assert.equal(u.approval,'pending');assert.equal(c.uploadCalls.length,0);for(const body of [{expectedRevision:u.revision,fingerprint:'a'.repeat(64),intent:'upload_private',privacyStatus:'private',communityGuidelines:'youtube-guidelines-v1'},{expectedRevision:u.revision,fingerprint:u.fingerprint,intent:'publish',privacyStatus:'private',communityGuidelines:'youtube-guidelines-v1'}])assert.equal((await step(c,u,'start',body)).response.status,409);assert.equal((await step(c,u,'chunk')).upload.state,'prepared');assert.equal(c.uploadCalls.length,0);assert.equal(JSON.stringify(m).includes('objectKey'),false);});
test('HTTP private upload persists encrypted session, confirms ranges and distinguishes processing observation',async t=>{const c=await setup(t),{u}=await started(c);const raw=JSON.stringify(c.DB.sql.prepare('SELECT * FROM planner_youtube_uploads').get());assert.equal(raw.includes('fixture-session'),false);c.uploadReplies.push(emptyResponse(SESSION,308,{Range:'bytes=0-1048575'}));let r=await step(c,u,'chunk');assert.equal(r.upload.uploadedBytes,1048576);c.uploadReplies.push(fixtureResponse(SESSION,{id:VIDEO,snippet:{channelId:CHANNEL},status:{privacyStatus:'private'}},{status:201}));r=await step(c,r.upload,'chunk');assert.equal(r.upload.state,'upload_accepted');assert.equal(r.upload.nextAction,'inspect_video');const stored=JSON.stringify(r.upload);assert.equal(stored.includes('fixture-session'),false);assert.equal(stored.includes('objectKey'),false);c.uploadReplies.push(req=>fixtureResponse(req.url,{items:[{id:VIDEO,snippet:{channelId:CHANNEL},status:{privacyStatus:'private',uploadStatus:'processed'}}]}));const seen=await step(c,r.upload,'inspect');assert.equal(seen.observation.state,'private_ready');assert.equal(seen.observation.uploadStatus,'processed');assert.equal(seen.upload.state,'upload_accepted');assert.equal(c.uploadCalls[1].headers.get('Content-Range'),'bytes 0-1048575/1048577');assert.equal(c.uploadCalls[2].headers.get('Content-Range'),'bytes 1048576-1048576/1048577');assert.equal(JSON.parse(await c.uploadCalls[0].text()).status.privacyStatus,'private');});
test('unknown upload requires same-session probe; no automatic new start or chunk resend',async t=>{const c=await setup(t),{u}=await started(c);c.uploadReplies.push(Error('private provider failure'));const r=await step(c,u,'chunk');assert.equal(r.upload.state,'unknown');const before=c.uploadCalls.length;assert.equal((await step(c,r.upload,'chunk')).upload.state,'unknown');assert.equal(c.uploadCalls.length,before);assert.equal((await start(c,r.upload)).response.status,409);c.uploadReplies.push(emptyResponse(SESSION,308,{Range:'bytes=0-1048575'}));const p=await step(c,r.upload,'probe');assert.equal(p.upload.state,'session_ready');assert.equal(c.uploadCalls.at(-1).headers.get('Content-Range'),'bytes */1048577');});
test('unknown start without session has only manual reconciliation and no second POST',async t=>{const c=await setup(t);await linked(c);const u=await prepare(c,await media(c));c.uploadReplies.push(Error('lost'));const result=await start(c,u);assert.equal(result.upload.state,'unknown');assert.equal(result.upload.nextAction,'manual_reconciliation_no_reupload');assert.equal((await start(c,result.upload)).response.status,409);assert.equal((await step(c,result.upload,'probe')).upload.state,'unknown');assert.equal(c.uploadCalls.length,1);});
test('tampered R2 bytes are never transmitted; owner cannot access other operation or media',async t=>{const c=await setup(t),{u,m}=await started(c);const key=c.DB.sql.prepare('SELECT object_key FROM planner_youtube_media').get().object_key;c.BUCKET.data.get(key).value[15]=99;await step(c,u,'chunk');assert.equal(c.uploadCalls.length,1);const r=await c.handler.fetch(request(ROOT+'/uploads/'+u.operationId,{owner:'bob'}),c.env);assert.ok([404,409].includes(r.status));assert.equal(JSON.stringify(await r.json()).includes(m.sha256),false);});
test('token expiry stops new bytes while own history remains readable',async t=>{const c=await setup(t),{u}=await started(c);c.setTime(c.clock()+3600001);const dto=await readiness(c);assert.equal(dto.stage,'expired');assert.equal(dto.capabilities.privateUpload,false);assert.equal((await step(c,u,'chunk')).response.status,409);const history=await c.handler.fetch(request(ROOT+'/uploads'),c.env);assert.equal(history.status,200);assert.equal((await history.json()).uploads[0].operationId,u.operationId);assert.equal(c.uploadCalls.length,1);});
test('disconnect fences late media result but cannot undo request already transmitted',async t=>{const c=await setup(t),{u}=await started(c),meta=await readiness(c);c.uploadReplies.push(async req=>{assert.equal((await c.handler.fetch(request(ROOT+'/disconnect',{method:'POST',body:{connectionId:meta.connection.id,expectedRevision:meta.connection.revision}}),c.env)).status,204);return emptyResponse(req.url,308,{Range:'bytes=0-1048575'});});const result=await step(c,u,'chunk');assert.notEqual(result.upload.state,'session_ready');const dto=await readiness(c);assert.equal(dto.stage,'disconnected');assert.equal(dto.connection.channelId,CHANNEL);assert.equal(dto.capabilities.initiation,true);assert.equal(dto.uploadPolicy.reconnect,true);assert.equal((await step(c,result.upload,'chunk')).response.status,409);const history=await c.handler.fetch(request(ROOT+'/uploads'),c.env);assert.equal(history.status,200);assert.equal((await history.json()).uploads.length,1);});
test('late R2 read after whole step deadline cannot make a provider write',async t=>{const c=await setup(t),{u}=await started(c);const get=c.BUCKET.get.bind(c.BUCKET);let release;c.BUCKET.get=key=>new Promise(resolve=>{release=async()=>resolve(await get(key));});const pending=handleYouTube(request(ROOT+'/uploads/'+u.operationId+'/chunk',{method:'POST',body:{}}),c.env,{transport:c.transport,clock:c.clock,requestTimeoutMs:1000,uploadStepMs:20});const response=await pending;assert.equal(response.status,200);if(release)await release();await new Promise(r=>setTimeout(r,30));assert.equal(c.uploadCalls.length,1);});

async function disconnect(c){const meta=await readiness(c);const r=await c.handler.fetch(request(ROOT+'/disconnect',{method:'POST',body:{connectionId:meta.connection.id,expectedRevision:meta.connection.revision}}),c.env);assert.equal(r.status,204);}
async function readUpload(c,id){const r=await c.handler.fetch(request(ROOT+'/uploads/'+id),c.env);assert.equal(r.status,200);const value=(await r.json()).upload;normalizeYouTubeUpload(value);return value;}
test('nullable R2 acknowledgment preserves pending quota and never claims ready',async t=>{const c=await setup(t);await linked(c);c.BUCKET.put=async()=>null;const r=await c.handler.fetch(request(ROOT+'/media',{method:'POST',body:videoBytes(16),headers:{'Content-Type':'video/mp4'}}),c.env);assert.equal(r.status,503);assert.equal((await r.json()).error.code,'MEDIA_PUT_UNCONFIRMED');assert.equal(c.DB.sql.prepare('SELECT state FROM planner_youtube_media').get().state,'pending');assert.equal(c.BUCKET.data.size,0);assert.deepEqual((await(await c.handler.fetch(request(ROOT+'/media'),c.env)).json()).media,[]);});
for(const invalidation of ['disconnect','expiry'])test('slow media request cannot begin R2 write after '+invalidation,async t=>{const c=await setup(t);await linked(c);let entered,release;const seen=new Promise(r=>entered=r),hold=new Promise(r=>release=r);const body=new ReadableStream({async pull(controller){entered();await hold;controller.enqueue(videoBytes(16));controller.close();}},{highWaterMark:0});const req=new Request(BASE+ROOT+'/media',{method:'POST',headers:{'oai-authenticated-user-id':'alice',Origin:BASE,'X-Planner-Request':'1','Content-Type':'video/mp4'},body,duplex:'half'});const pending=c.handler.fetch(req,c.env);await seen;if(invalidation==='disconnect')await disconnect(c);else c.setTime(c.clock()+3600001);release();const r=await pending;assert.equal(r.status,409);assert.equal(c.BUCKET.data.size,0);assert.equal(c.DB.sql.prepare('SELECT COUNT(*) n FROM planner_youtube_media').get().n,0);});
test('disconnect during confirmed R2 write leaves pending record, not a usable upload source',async t=>{const c=await setup(t);await linked(c);const put=c.BUCKET.put.bind(c.BUCKET);c.BUCKET.put=async(...args)=>{const result=await put(...args);await disconnect(c);return result;};const r=await c.handler.fetch(request(ROOT+'/media',{method:'POST',body:videoBytes(16),headers:{'Content-Type':'video/mp4'}}),c.env);assert.equal(r.status,409);assert.equal(c.BUCKET.data.size,1);assert.equal(c.DB.sql.prepare('SELECT state FROM planner_youtube_media').get().state,'pending');});
test('content intent cannot be recreated after unknown start or cancel, even with another media ID',async t=>{const c=await setup(t);await linked(c);const m=await media(c,16),u=await prepare(c,m);c.uploadReplies.push(Error('unknown'));const result=await start(c,u);const repeated=await c.handler.fetch(request(ROOT+'/media',{method:'POST',body:videoBytes(16),headers:{'Content-Type':'video/mp4','X-Planner-File-Name':'Another.mp4'}}),c.env);assert.equal(repeated.status,409);const other=m;const duplicate=()=>c.handler.fetch(request(ROOT+'/uploads/prepare',{method:'POST',body:{mediaId:other.mediaId,metadata:metadata()}}),c.env);assert.equal((await duplicate()).status,409);assert.equal((await step(c,result.upload,'cancel',{expectedRevision:result.upload.revision})).response.status,200);assert.equal((await duplicate()).status,409);assert.equal(c.DB.sql.prepare('SELECT COUNT(*) n FROM planner_youtube_uploads').get().n,1);assert.equal(c.uploadCalls.length,1);});
test('404 probe stores manual reconciliation across reload/cancel and never probes the missing session again',async t=>{const c=await setup(t),{u}=await started(c);c.uploadReplies.push(fixtureResponse(SESSION,{error:{message:'raw provider text'}},{status:404}));const result=await step(c,u,'probe');assert.equal(result.upload.outcomeCode,'SESSION_NOT_FOUND_OR_EXPIRED');assert.equal(result.upload.nextAction,'manual_reconciliation_no_reupload');const fresh=await readUpload(c,u.operationId);assert.equal(fresh.outcomeCode,result.upload.outcomeCode);assert.equal(JSON.stringify(fresh).includes('raw provider text'),false);const count=c.uploadCalls.length;await step(c,fresh,'probe');assert.equal(c.uploadCalls.length,count);const cancelled=await step(c,fresh,'cancel',{expectedRevision:fresh.revision});assert.equal(cancelled.upload.outcomeCode,fresh.outcomeCode);assert.equal(cancelled.upload.nextAction,'manual_reconciliation_no_reupload');});
test('unexpected final visibility retains video identity and durable explicit warning',async t=>{const c=await setup(t);await linked(c);let u=await prepare(c,await media(c,16));c.uploadReplies.push(emptyResponse('https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet%2Cstatus%2CprocessingDetails&notifySubscribers=false',200,{Location:SESSION}));u=(await start(c,u)).upload;c.uploadReplies.push(fixtureResponse(SESSION,{id:VIDEO,snippet:{channelId:CHANNEL},status:{privacyStatus:'public'}},{status:201}));const result=await step(c,u,'chunk');assert.equal(result.upload.videoId,VIDEO);assert.equal(result.upload.outcomeCode,'UNEXPECTED_PROVIDER_VISIBILITY');assert.equal(result.upload.nextAction,'manual_reconciliation_no_reupload');assert.deepEqual(await readUpload(c,u.operationId),result.upload);});
for(const action of ['start','chunk','probe'])for(const tokenRead of [1,2])test(`cancel during ${action} token read ${tokenRead} prevents the not-yet-sent provider write`,async t=>{const c=await setup(t);let u;if(action==='start'){await linked(c);u=await prepare(c,await media(c,16));}else({u}=await started(c));const prepareStatement=c.DB.prepare.bind(c.DB);let hits=0,cancelled=false;c.DB.prepare=sql=>{const stmt=prepareStatement(sql);if(sql.startsWith('SELECT * FROM planner_youtube_credentials')&&sql.includes('connection_id=?')){const first=stmt.first.bind(stmt);stmt.first=async()=>{const row=c.DB.sql.prepare('SELECT state,revision FROM planner_youtube_uploads WHERE operation_id=?').get(u.operationId);if(!cancelled&&row?.state==='in_flight'&&++hits===tokenRead){cancelled=true;const r=await step(c,u,'cancel',{expectedRevision:row.revision});assert.equal(r.response.status,200);assert.equal(r.upload.state,'cancelled');}return first();};}return stmt;};const before=c.uploadCalls.length;const result=action==='start'?await start(c,u):await step(c,u,action);assert.equal(cancelled,true);assert.equal(result.response.status,200);assert.equal(result.upload.state,'cancelled');assert.equal(c.uploadCalls.length,before);});
async function accepted(c){await linked(c);let u=await prepare(c,await media(c,16));c.uploadReplies.push(emptyResponse('https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet%2Cstatus%2CprocessingDetails&notifySubscribers=false',200,{Location:SESSION}));u=(await start(c,u)).upload;c.uploadReplies.push(fixtureResponse(SESSION,{id:VIDEO,snippet:{channelId:CHANNEL},status:{privacyStatus:'private'}},{status:201}));return(await step(c,u,'chunk')).upload;}
test('inspection visibility alarm persists, successful readback cannot erase it',async t=>{const c=await setup(t),u=await accepted(c);c.uploadReplies.push(req=>fixtureResponse(req.url,{items:[{id:VIDEO,snippet:{channelId:CHANNEL},status:{privacyStatus:'public'}}]}));const result=await step(c,u,'inspect');assert.equal(result.observation.code,'UNEXPECTED_PROVIDER_VISIBILITY');assert.equal(result.upload.outcomeCode,'UNEXPECTED_PROVIDER_VISIBILITY');assert.equal(result.upload.nextAction,'manual_reconciliation_no_reupload');assert.equal(result.upload.state,'upload_accepted');assert.deepEqual(await readUpload(c,u.operationId),result.upload);c.uploadReplies.push(req=>fixtureResponse(req.url,{items:[{id:VIDEO,snippet:{channelId:CHANNEL},status:{privacyStatus:'private',uploadStatus:'processed'}}]}));const later=await step(c,result.upload,'inspect');assert.equal(later.observation.state,'private_ready');assert.equal(later.upload.outcomeCode,'UNEXPECTED_PROVIDER_VISIBILITY');});
test('late inspect warning cannot overwrite a newer cancellation',async t=>{const c=await setup(t),u=await accepted(c);c.uploadReplies.push(async req=>{const cancel=await step(c,u,'cancel',{expectedRevision:u.revision});assert.equal(cancel.response.status,200);return fixtureResponse(req.url,{items:[{id:VIDEO,snippet:{channelId:CHANNEL},status:{privacyStatus:'public'}}]});});const result=await step(c,u,'inspect');assert.equal(result.response.status,409);const final=await readUpload(c,u.operationId);assert.equal(final.state,'cancelled');assert.equal(final.outcomeCode,null);});
test('unknown R2 response cannot create another object after fresh HTTP context or renamed file',async t=>{const c=await setup(t);await linked(c);const put=c.BUCKET.put.bind(c.BUCKET);let calls=0;c.BUCKET.put=async(...args)=>{calls++;await put(...args);throw Error('lost receipt');};const ingest=name=>c.handler.fetch(request(ROOT+'/media',{method:'POST',body:videoBytes(16),headers:{'Content-Type':'video/mp4','X-Planner-File-Name':name}}),c.env);assert.equal((await ingest('First.mp4')).status,503);assert.deepEqual((await(await c.handler.fetch(request(ROOT+'/media'),c.env)).json()).media,[]);assert.equal((await ingest('Renamed.mp4')).status,409);assert.equal(calls,1);assert.equal(c.BUCKET.data.size,1);assert.equal(c.DB.sql.prepare('SELECT COUNT(*) n FROM planner_youtube_media').get().n,1);});
test('begin quota is explicit and an uncertain state write is not called invalid configuration',async t=>{const c=await setup(t);for(let i=0;i<5;i++)await begin(c);const limit=await c.handler.fetch(request(START,{method:'POST',body:{accountType:'channel'}}),c.env);assert.equal(limit.status,429);assert.equal((await limit.json()).error.code,'STATE_LIMIT_REACHED');const d=await setup(t);d.DB.batch=async()=>{throw Error('private database detail');};const unknown=await d.handler.fetch(request(START,{method:'POST',body:{accountType:'channel'}}),d.env);assert.equal(unknown.status,503);const data=await unknown.json();assert.equal(data.error.code,'STATE_BEGIN_OUTCOME_UNKNOWN');assert.equal(JSON.stringify(data).includes('private database detail'),false);assert.equal(unknown.headers.get('Set-Cookie'),null);assert.equal(d.provider.requests.length,0);});

test('missing or false guidelines and unsupported visibility cause zero provider writes',async t=>{const c=await setup(t);await linked(c);const u=await prepare(c,await media(c)),base={expectedRevision:u.revision,fingerprint:u.fingerprint,intent:'upload_private',privacyStatus:'private',communityGuidelines:'youtube-guidelines-v1'};for(const patch of [{communityGuidelines:undefined},{communityGuidelines:false},{communityGuidelines:true},{privacyStatus:'public'},{privacyStatus:'unlisted'},{privacyStatus:''}]){const result=await step(c,u,'start',{...base,...patch});assert.ok([400,409].includes(result.response.status));assert.equal(c.uploadCalls.length,0);}assert.equal(c.env.DB.sql.prepare('SELECT state FROM planner_youtube_uploads').get().state,'prepared');});

for(const privacyStatus of ['private','public','unlisted'])test('HTTP '+privacyStatus+' requires matching plan, intent and policy acknowledgment',async t=>{
 const c=await setup(t);c.env.TAKT_YOUTUBE_PUBLIC_UPLOAD_ENABLED='true';await linked(c);assert.equal((await readiness(c)).capabilities.publishing,true);
 const m=await media(c,16),res=await c.handler.fetch(request(ROOT+'/uploads/prepare',{method:'POST',body:{mediaId:m.mediaId,metadata:{...metadata(),privacyStatus}}}),c.env);assert.equal(res.status,201);let u=(await res.json()).upload;
 const approval={expectedRevision:u.revision,fingerprint:u.fingerprint,intent:'upload_'+privacyStatus,privacyStatus,communityGuidelines:'youtube-guidelines-v1'};
 for(const patch of [{privacyStatus:privacyStatus==='private'?'public':'private'},{intent:'publish'},{communityGuidelines:''},{fingerprint:'0'.repeat(64)},{expectedRevision:99}])assert.equal((await step(c,u,'start',{...approval,...patch})).response.status,409);
 assert.equal(c.uploadCalls.length,0);
 if(privacyStatus!=='private'){delete c.env.TAKT_YOUTUBE_PUBLIC_UPLOAD_ENABLED;assert.equal((await step(c,u,'start',approval)).response.status,409);assert.equal(c.uploadCalls.length,0);c.env.TAKT_YOUTUBE_PUBLIC_UPLOAD_ENABLED='true';}
 c.uploadReplies.push(emptyResponse('https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet%2Cstatus%2CprocessingDetails&notifySubscribers=false',200,{Location:SESSION}));u=(await step(c,u,'start',approval)).upload;assert.equal(u.state,'session_ready');
 assert.equal(JSON.parse(await c.uploadCalls[0].text()).status.privacyStatus,privacyStatus);
 c.uploadReplies.push(fixtureResponse(SESSION,{id:VIDEO,snippet:{channelId:CHANNEL},status:{privacyStatus}},{status:201}));u=(await step(c,u,'chunk')).upload;assert.equal(u.state,'upload_accepted');
 c.uploadReplies.push(req=>fixtureResponse(req.url,{items:[{id:VIDEO,snippet:{channelId:CHANNEL},status:{privacyStatus,uploadStatus:'processed'}}]}));const seen=await step(c,u,'inspect');assert.equal(seen.observation.state,privacyStatus==='private'?'private_ready':'video_ready');assert.equal(seen.observation.privacyStatus,privacyStatus);
 const writes=c.uploadCalls.length;assert.equal((await step(c,u,'start',approval)).response.status,409);assert.equal(c.uploadCalls.length,writes);
});
test('HTTP plan preparation never supplies an implicit visibility',async t=>{const c=await setup(t);await linked(c);const m=await media(c,16);for(const privacyStatus of [undefined,'',null,'friends']){const md={...metadata(),privacyStatus};const r=await c.handler.fetch(request(ROOT+'/uploads/prepare',{method:'POST',body:{mediaId:m.mediaId,metadata:md}}),c.env);assert.equal(r.status,400);}assert.equal(c.uploadCalls.length,0);});

test('YouTube consent denial follows actual303 cancelled result without provider calls',async t=>{
 const c=await setup(t),a=await begin(c);
 const result=await c.handler.fetch(request(CALLBACK+'?state='+a.state+'&error=access_denied&iss=https%3A%2F%2Faccounts.google.com',{headers:{Cookie:a.cookie,'Sec-Fetch-Site':'cross-site'}}),c.env);
 assert.equal(outcome(result),'cancelled');assert.equal(c.provider.requests.length,0);assert.equal((await readiness(c)).stage,'ready');
});

test('YouTube reauthorization binds the exact disconnected revision and retires previous upload approvals',async t=>{
  const c=await setup(t);
  const old=await linked(c),{id,revision}=old.connection;
  const m=await media(c),previous=await prepare(c,m);
  const rawStart=body=>c.handler.fetch(request(START,{method:'POST',body:{accountType:'channel',...body}}),c.env);
  assert.equal((await rawStart({connectionId:id,expectedRevision:revision})).status,409);
  assert.equal((await c.handler.fetch(request(ROOT+'/disconnect',{method:'POST',body:{connectionId:id,expectedRevision:revision}}),c.env)).status,204);
  const disconnected=await readiness(c);
  assert.equal(disconnected.stage,'disconnected');
  assert.equal(disconnected.uploadPolicy.reconnect,true);
  for(const body of [{},{connectionId:id,expectedRevision:revision},{connectionId:'wrong',expectedRevision:disconnected.connection.revision}]){
    assert.equal((await rawStart(body)).status,409);
  }
  const attempt=await begin(c,'alice',disconnected.connection);
  assert.equal(outcome(await callback(c,attempt,{owner:'bob'})),'failed');
  assert.equal(outcome(await callback(c,attempt)),'linked');
  const current=await readiness(c);
  assert.equal(current.connection.revision,revision+2);
  assert.equal(current.connection.id,id);
  assert.equal(current.connection.channelId,CHANNEL);
  assert.equal(outcome(await callback(c,attempt)),'failed');
  assert.equal((await start(c,previous)).response.status,409);
  const replacement=await prepare(c,m);
  assert.equal(replacement.state,'prepared');
  assert.notEqual(replacement.operationId,previous.operationId);
  assert.equal(c.uploadCalls.length,0);
});

test('YouTube expired grant can be reauthorized once and competing callbacks cannot supersede it',async t=>{
  const c=await setup(t);
  const initial=await linked(c);
  c.setTime(initial.connection.expiresAtMs);
  const expired=await readiness(c);
  assert.equal(expired.stage,'expired');
  assert.equal(expired.capabilities.initiation,true);
  assert.equal(expired.capabilities.privateUpload,false);
  const first=await begin(c,'alice',expired.connection);
  const second=await begin(c,'alice',expired.connection);
  assert.notEqual(first.nonce,second.nonce);
  assert.equal(outcome(await callback(c,first)),'linked');
  const before=c.provider.requests.length;
  assert.notEqual(outcome(await callback(c,second)),'linked');
  assert.equal(c.provider.requests.length,before);
  const linkedAgain=await readiness(c);
  assert.equal(linkedAgain.connection.revision,expired.connection.revision+1);
  assert.ok(linkedAgain.connection.expiresAtMs>expired.connection.expiresAtMs);
  assert.equal(c.uploadCalls.length,0);
});

test('YouTube reauthorization rejects a changed channel and a disconnect during reauthorization',async t=>{
  const c=await setup(t);
  const initial=await linked(c);
  c.setTime(initial.connection.expiresAtMs);
  const {connection}=await readiness(c);
  const wrong=await begin(c,'alice',connection);
  c.provider.options.channels={items:[{id:'UC'+'B'.repeat(22)}]};
  assert.notEqual(outcome(await callback(c,wrong)),'linked');
  assert.equal((await readiness(c)).stage,'expired');
  c.provider.options.channels={items:[{id:CHANNEL}]};
  const next=await begin(c,'alice',connection);
  const body={connectionId:connection.id,expectedRevision:connection.revision};
  assert.equal((await c.handler.fetch(request(ROOT+'/disconnect',{method:'POST',body}),c.env)).status,204);
  assert.notEqual(outcome(await callback(c,next)),'linked');
  assert.equal((await readiness(c)).stage,'disconnected');
  assert.equal(c.uploadCalls.length,0);
});

test('reauthorization never resumes or duplicates a previous YouTube session, even after cancellation',async t=>{
  const c=await setup(t),{u,m}=await started(c),before=await readiness(c);
  c.setTime(before.connection.expiresAtMs);
  const expired=await readiness(c);
  assert.equal(outcome(await callback(c,await begin(c,'alice',expired.connection))),'linked');
  const count=c.uploadCalls.length;
  await step(c,u,'chunk');
  const duplicate=()=>c.handler.fetch(request(ROOT+'/uploads/prepare',{method:'POST',body:{mediaId:m.mediaId,metadata:metadata()}}),c.env);
  assert.equal((await duplicate()).status,409);
  const cancelled=await step(c,u,'cancel',{expectedRevision:u.revision});
  assert.equal(cancelled.upload.state,'cancelled');
  assert.equal((await duplicate()).status,409);
  assert.equal(c.uploadCalls.length,count);
});

test('cancelled unknown YouTube initiation stays blocked after reconnect without a saved session',async t=>{
  const c=await setup(t);
  await linked(c);
  const m=await media(c,16),u=await prepare(c,m);
  c.uploadReplies.push(Error('unknown'));
  const {upload}=await start(c,u);
  assert.equal(upload.state,'unknown');
  assert.equal((await step(c,upload,'cancel',{expectedRevision:upload.revision})).response.status,200);
  await disconnect(c);
  const {connection}=await readiness(c);
  assert.equal(outcome(await callback(c,await begin(c,'alice',connection))),'linked');
  const duplicate=await c.handler.fetch(request(ROOT+'/uploads/prepare',{method:'POST',body:{mediaId:m.mediaId,metadata:metadata()}}),c.env);
  assert.equal(duplicate.status,409);
  assert.equal(c.uploadCalls.length,1);
});

test('older Worker options permit Google login and 308 upload progress without following redirects',async t=>{
 const NativeRequest=globalThis.Request;
 t.after(()=>{globalThis.Request=NativeRequest;});
 globalThis.Request=class extends NativeRequest {
  constructor(url,init={}) {
   if(init.redirect==='error'||'cache' in init)throw new TypeError('Unsupported Request options');
   super(url,init);
  }
 };
 const c=await setup(t),{u}=await started(c);
 c.uploadReplies.push(emptyResponse(SESSION,308,{Range:'bytes=0-1048575'}));
 const result=await step(c,u,'chunk');
 assert.equal(result.upload.uploadedBytes,1048576);
 assert.equal(c.uploadCalls.length,2);
 assert.ok(c.provider.requests.length>0);
 for(const request of [...c.provider.requests,...c.uploadCalls]){
   assert.equal(request.redirect,'manual');
   assert.match(request.headers.get('Cache-Control'),/no-store/);
 }
});

const SELECTED_CHANNEL='UC'+'aB9-'.repeat(5)+'_A';
function googleSelectionConfig(){
  const {expectedChannelId,approvedTargetChannel,...common}=config();
  return {...common,channelSelection:'google',approvedChannelSelection:true};
}
async function googleSelectionSetup(t){
  const c=await setup(t);
  c.env.TAKT_YOUTUBE_CONFIGURATION=JSON.stringify(googleSelectionConfig());
  c.provider.options.channels={items:[{id:SELECTED_CHANNEL}],pageInfo:{totalResults:1,resultsPerPage:5}};
  return c;
}
function assertPinned(dto,channelId,stage='linked'){
  assert.equal(dto.stage,stage);
  assert.equal(dto.expectedChannelId,channelId);
  assert.equal(dto.connection.channelId,channelId);
  assert.equal(dto.targetConfirmed,true);
  assert.equal(Object.hasOwn(dto,'channelSelection'),false);
  assert.equal(dto.capabilities.privateUpload,stage==='linked');
  assert.equal(dto.capabilities.publishing,false);
}

test('YouTube reports a missing media binding without blocking Google selection, disconnect or reauthorization',async t=>{
  const c=await googleSelectionSetup(t);
  delete c.env.BUCKET;
  const initial=await readiness(c);
  assert.equal(initial.stage,'ready');
  assert.equal(initial.channelSelection,'google');
  assert.equal(initial.mediaUnavailable,true);
  assert.ok(initial.blockerCodes.includes('PRIVATE_UPLOAD_DISABLED'));
  const connected=await linked(c);
  assert.equal(connected.connection.channelId,SELECTED_CHANNEL);
  assert.equal(connected.mediaUnavailable,true);
  assert.equal(connected.capabilities.privateUpload,false);
  assert.equal(connected.canDisconnect,true);
  await disconnect(c);
  const inactive=await readiness(c);
  assert.equal(inactive.stage,'disconnected');
  assert.equal(inactive.mediaUnavailable,true);
  assert.equal(outcome(await callback(c,await begin(c,'alice',inactive.connection))),'linked');
  c.env.TAKT_YOUTUBE_PRIVATE_UPLOAD_ENABLED='false';
  const profile=await readiness(c);
  assert.equal(Object.hasOwn(profile,'mediaUnavailable'),false);
  assert.ok(profile.blockerCodes.includes('PRIVATE_UPLOAD_DISABLED'));
  assert.equal(c.uploadCalls.length,0);
});

test('Google selection needs explicit runtime approval and never accepts a channel supplied by the browser',async t=>{
  const c=await setup(t);
  const fixed=await readiness(c);
  const startWith=extra=>c.handler.fetch(request(START,{method:'POST',body:{accountType:'channel',...extra}}),c.env);
  for(const settings of [
    {...config(),expectedChannelId:undefined},
    {...googleSelectionConfig(),approvedChannelSelection:false},
    {...googleSelectionConfig(),channelSelection:'auto'},
    {...googleSelectionConfig(),expectedChannelId:CHANNEL,approvedTargetChannel:true}
  ]){
    c.env.TAKT_YOUTUBE_CONFIGURATION=JSON.stringify(settings);
    const closed=await readiness(c);
    assert.equal(closed.stage,'not_configured');
    assert.equal(Object.hasOwn(closed,'channelSelection'),false);
    assert.equal((await startWith({})).status,503);
  }
  c.env.TAKT_YOUTUBE_CONFIGURATION=JSON.stringify(googleSelectionConfig());
  assert.deepEqual(await readiness(c),{...fixed,targetConfirmed:false,expectedChannelId:null,channelSelection:'google'});
  for(const extra of [{expectedChannelId:CHANNEL},{channelId:CHANNEL},{channelSelection:'google'}]){
    assert.equal((await startWith(extra)).status,400);
  }
  assert.equal(c.provider.requests.length,0);
  assert.equal(c.uploadCalls.length,0);
});

test('Google selection persists the verified channel and allows a separately confirmed private upload on it',async t=>{
  const c=await googleSelectionSetup(t),dto=await linked(c);
  assertPinned(dto,SELECTED_CHANNEL);
  const stored=c.DB.sql.prepare('SELECT * FROM planner_youtube_credentials WHERE owner_id=?').get('alice');
  assert.equal(stored.expected_channel_id,SELECTED_CHANNEL);
  assert.equal(stored.channel_id,SELECTED_CHANNEL);
  assert.equal(stored.lifecycle,'active');
  assert.equal(JSON.stringify(stored).includes(c.provider.accessToken),false);
  assert.equal(JSON.stringify(dto).includes(c.provider.subject),false);
  const restarted=createSitesHandler({assets:landingAssets,oauthTransport:c.transport,clock:c.clock});
  const fresh={...c,handler:restarted};
  assert.deepEqual(await readiness(fresh),dto);
  const u=await prepare(fresh,await media(fresh,16));
  assert.equal(u.operation.channelId,SELECTED_CHANNEL);
  assert.equal(c.uploadCalls.length,0);
  c.uploadReplies.push(req=>emptyResponse(req.url,200,{Location:SESSION}));
  const session=await start(fresh,u);
  assert.equal(session.response.status,200);
  assert.equal(session.upload.state,'session_ready');
  c.uploadReplies.push(fixtureResponse(SESSION,{id:VIDEO,snippet:{channelId:SELECTED_CHANNEL},status:{privacyStatus:'private'}},{status:201}));
  const accepted=await step(fresh,session.upload,'chunk');
  assert.equal(accepted.upload.state,'upload_accepted');
  assert.equal(accepted.upload.operation.channelId,SELECTED_CHANNEL);
  assert.deepEqual(c.uploadCalls.map(req=>req.method),['POST','PUT']);
  assert.equal((await c.uploadCalls[0].json()).status.privacyStatus,'private');
});

test('Google selection rejects missing, ambiguous, malformed and partial channel lists without installing a pin',async t=>{
  const c=await googleSelectionSetup(t),initial=await readiness(c);
  for(const channels of [
    {items:[]},
    {items:[{id:CHANNEL},{id:SELECTED_CHANNEL}]},
    {items:[{id:'not-a-channel'}]},
    {items:[{id:CHANNEL}],nextPageToken:'more'},
    {items:[{id:CHANNEL}],pageInfo:{totalResults:2,resultsPerPage:1}}
  ]){
    c.provider.options.channels=channels;
    const before=c.provider.requests.length,attempt=await begin(c);
    assert.equal(outcome(await callback(c,attempt)),'failed');
    assert.equal(c.provider.requests.length,before+4);
    assert.deepEqual(await readiness(c),initial);
    c.setTime(attempt.expiresAtMs); // Respect the per-owner limit on unexpired OAuth states.
  }
  c.provider.options.channels={items:[{id:SELECTED_CHANNEL}]};
  assertPinned(await linked(c),SELECTED_CHANNEL);
  assert.equal(c.uploadCalls.length,0);
});

for(const transition of ['disconnect','expiry'])test('Google selection preserves the original channel through '+transition+' and reauthorization',async t=>{
  const c=await googleSelectionSetup(t),initial=await linked(c);
  const prepared=await prepare(c,await media(c,16));
  if(transition==='disconnect')await disconnect(c);
  else c.setTime(initial.connection.expiresAtMs);
  const inactive=await readiness(c);
  assertPinned(inactive,SELECTED_CHANNEL,transition==='disconnect'?'disconnected':'expired');
  c.provider.options.channels={items:[{id:CHANNEL}]};
  assert.equal(outcome(await callback(c,await begin(c,'alice',inactive.connection))),'failed');
  assert.deepEqual(await readiness(c),inactive);
  c.provider.options.channels={items:[{id:SELECTED_CHANNEL}]};
  assert.equal(outcome(await callback(c,await begin(c,'alice',inactive.connection))),'linked');
  const current=await readiness(c);
  assertPinned(current,SELECTED_CHANNEL);
  assert.equal(current.connection.id,initial.connection.id);
  assert.equal(current.connection.revision,inactive.connection.revision+1);
  assert.equal((await start(c,prepared)).response.status,409);
  assert.equal(c.uploadCalls.length,0);
});

test('Google selection isolates each owner and rejects later callbacks from competing first logins',async t=>{
  const c=await googleSelectionSetup(t),initial=await readiness(c);
  const alice=await begin(c),late=await begin(c),bob=await begin(c,'bob');
  assert.equal(outcome(await callback(c,alice,{owner:'bob'})),'failed');
  assert.equal(c.provider.requests.length,0);
  assert.equal(outcome(await callback(c,alice)),'linked');
  const first=await readiness(c);
  assertPinned(first,SELECTED_CHANNEL);
  assert.deepEqual(await readiness(c,'bob'),initial);
  const prepared=await prepare(c,await media(c,16));
  c.provider.options.channels={items:[{id:CHANNEL}]};
  const calls=c.provider.requests.length;
  assert.equal(outcome(await callback(c,late)),'failed');
  assert.equal(c.provider.requests.length,calls);
  assert.equal(outcome(await callback(c,bob,{owner:'bob'})),'linked');
  const second=await readiness(c,'bob');
  assertPinned(second,CHANNEL);
  assert.notEqual(first.connection.id,second.connection.id);
  assert.deepEqual(await readiness(c),first);
  for(const key of ['media','uploads']){
    const r=await c.handler.fetch(request(ROOT+'/'+key,{owner:'bob'}),c.env);
    assert.equal(r.status,200);
    assert.deepEqual((await r.json())[key],[]);
  }
  const other=await c.handler.fetch(request(ROOT+'/uploads/'+prepared.operationId,{owner:'bob'}),c.env);
  assert.equal(other.status,404);
  assert.equal(c.uploadCalls.length,0);
});

test('Google selection cannot transfer a pending callback or an installed grant to changed runtime settings',async t=>{
  const c=await googleSelectionSetup(t),selection=c.env.TAKT_YOUTUBE_CONFIGURATION;
  const pending=await begin(c);
  c.env.TAKT_YOUTUBE_CONFIGURATION=JSON.stringify({...config(),expectedChannelId:SELECTED_CHANNEL});
  assert.equal(outcome(await callback(c,pending)),'failed');
  assert.equal(c.provider.requests.length,0);
  c.env.TAKT_YOUTUBE_CONFIGURATION=selection;
  assert.equal((await readiness(c)).channelSelection,'google');
  const verified=await linked(c),prepared=await prepare(c,await media(c,16));
  const calls=c.provider.requests.length;
  for(const settings of [config(),{...googleSelectionConfig(),clientId:'555555555555-new.apps.googleusercontent.com'}]){
    c.env.TAKT_YOUTUBE_CONFIGURATION=JSON.stringify(settings);
    const result=await c.handler.fetch(request(READY),c.env);
    assert.equal(result.status,503);
    assert.equal((await result.text()).includes(SELECTED_CHANNEL),false);
    assert.equal((await start(c,prepared)).response.status,503);
  }
  assert.equal(c.provider.requests.length,calls);
  assert.equal(c.uploadCalls.length,0);
  c.env.TAKT_YOUTUBE_CONFIGURATION=selection;
  assert.deepEqual(await readiness(c),verified);
});

test('turning on Google selection preserves the previously pinned channel and its encrypted grant',async t=>{
  const c=await setup(t);
  const fixed=await linked(c);
  assertPinned(fixed,CHANNEL);
  const calls=c.provider.requests.length;
  c.env.TAKT_YOUTUBE_CONFIGURATION=JSON.stringify(googleSelectionConfig());
  assert.deepEqual(await readiness(c),fixed);
  assert.equal(c.provider.requests.length,calls);
  await disconnect(c);
  const inactive=await readiness(c);
  assertPinned(inactive,CHANNEL,'disconnected');
  c.provider.options.channels={items:[{id:SELECTED_CHANNEL}]};
  const attempt=await begin(c,'alice',inactive.connection);
  assert.equal(outcome(await callback(c,attempt)),'failed');
  assert.deepEqual(await readiness(c),inactive);
  c.env.TAKT_YOUTUBE_CONFIGURATION=JSON.stringify(config());
  assert.deepEqual(await readiness(c),inactive);
});

const RECEIPTS=ROOT+'/planner/receipts';
const clip=readFileSync(new URL('./video-still/fixtures/source-av.mp4',import.meta.url));
const clipHeaders={'Content-Type':'video/mp4','X-Planner-File-Name':'Studio.mp4'};

async function ingestClip(c,body=clip,owner='alice'){
  const r=await c.handler.fetch(request(ROOT+'/media',{owner,method:'POST',headers:clipHeaders,body}),c.env);
  assert.equal(r.status,201);
  return (await r.json()).media;
}

async function plannerSetup(t){
  const c=await setup(t);
  await linked(c);
  const added=await c.handler.fetch(request('/api/planner/media',{method:'POST',headers:clipHeaders,body:clip}),c.env);
  assert.equal(added.status,201);
  const item=await added.json();
  const privateVideo=await c.handler.fetch(request(item.url),c.env);
  assert.equal(privateVideo.status,200);
  assert.equal((await c.handler.fetch(request(item.url,{owner:'bob'}),c.env)).status,404);
  c.video=await ingestClip(c,new Uint8Array(await privateVideo.arrayBuffer()));
  const timezone='Europe/Berlin',channelId='studio-youtube';
  const post=id=>({id,createdAt:new Date(c.clock()).toISOString(),title:metadata().title,body:'Shared caption',
    stage:'draft',scheduleBinding:null,timezone,
    variants:[{id:id+'-variant',channelId,body:metadata().description,inheritsBody:false,
      status:'draft',format:'post',timezone,mediaIds:[item.id]}]});
  c.plan={schemaVersion:3,revision:0,settings:{timezone},
    channels:[{id:channelId,platform:'youtube',name:'YouTube',postingSchedule:null}],
    posts:[post('studio'),post('twin')]};
  c.save=async()=>{
    const r=await c.handler.fetch(request('/api/planner/state',{method:'PUT',body:c.plan,
      headers:{Origin:BASE,'X-Planner-Request':'1','Content-Type':'application/json'}}),c.env);
    assert.equal(r.status,200);
    c.plan.revision=(await r.json()).revision;
  };
  await c.save();
  c.source={postId:'studio',channelId,revision:c.plan.revision};
  return c;
}

function prepareFromPlanner(c,{source=c.source,mediaId=c.video.mediaId,owner='alice',privacyStatus='private'}={}){
  return c.handler.fetch(request(ROOT+'/uploads/prepare',{owner,method:'POST',
    body:{source,mediaId,metadata:{...metadata(),privacyStatus}}}),c.env);
}

async function plannerUpload(c,privacyStatus='private'){
  const r=await prepareFromPlanner(c,{privacyStatus});
  assert.equal(r.status,201);
  const {upload}=await r.json();
  normalizeYouTubeUpload(upload);
  assert.equal(upload.state,'prepared');
  return upload;
}

async function expectReceipts(c,receipts=[],owner='alice'){
  const calls=c.provider.requests.length+c.uploadCalls.length;
  const r=await c.handler.fetch(request(RECEIPTS,{owner}),c.env);
  assert.equal(r.status,200);
  assert.match(r.headers.get('Cache-Control'),/no-store/);
  assert.deepEqual(await r.json(),{schemaVersion:1,receipts,hasMore:false});
  assert.equal(c.provider.requests.length+c.uploadCalls.length,calls);
}

function receipt(c,u,state,sourceMatches=true){
  assert.match(u.operationId,/^[A-Za-z0-9_-]{43}$/);
  return {id:u.operationId,provider:'youtube',postId:c.source.postId,channelId:c.source.channelId,
    privacyStatus:u.operation.metadata.status.privacyStatus,state,sourceMatches,recordedAt:new Date(c.clock()).toISOString()};
}

test('YouTube requires both get and put before ingest, preparation, approval or resume, while receipts stay readable',async t=>{
  const c=await plannerSetup(t);
  c.env.TAKT_YOUTUBE_PUBLIC_UPLOAD_ENABLED='true';
  const active=await readiness(c);
  assert.equal(active.capabilities.publishing,true);
  assert.equal(Object.hasOwn(active,'mediaUnavailable'),false);
  const u=await plannerUpload(c);
  let io=0;
  const unexpected=()=>{io++;throw Error('Storage must not be used');};
  const unavailable=[{}, {get:unexpected}, {put:unexpected}, {put:unexpected,get:true}, {get:unexpected,put:'put'}];
  for(const bucket of unavailable){
    c.env.BUCKET=bucket;
    const status=await readiness(c);
    assert.equal(status.mediaUnavailable,true);
    assert.deepEqual(status.connection,active.connection);
    assert.ok(status.blockerCodes.includes('PRIVATE_UPLOAD_DISABLED'));
    for(const key of ['mediaIngest','privateUpload','publishing'])assert.equal(status.capabilities[key],false);
    const ingest=await c.handler.fetch(request(ROOT+'/media',{method:'POST',headers:clipHeaders,body:videoBytes(16)}),c.env);
    for(const r of [ingest,await prepareFromPlanner(c)]){
      assert.equal(r.status,409);
      assert.equal((await r.json()).error.code,'PRIVATE_UPLOAD_DISABLED');
    }
    const blocked=await start(c,u);
    assert.equal(blocked.response.status,409);
    assert.equal(blocked.error.error.code,'PRIVATE_UPLOAD_DISABLED');
    assert.deepEqual(await readUpload(c,u.operationId),u);
  }
  assert.equal(c.uploadCalls.length,0);
  assert.equal(c.DB.sql.prepare('SELECT count(*) n FROM planner_youtube_media').get().n,1);
  c.env.BUCKET=c.BUCKET;
  assert.deepEqual(await readiness(c),active);
  c.uploadReplies.push(req=>emptyResponse(req.url,200,{Location:SESSION}));
  const {upload}=await start(c,u);
  assert.equal(upload.state,'session_ready');
  for(const bucket of unavailable){
    c.env.BUCKET=bucket;
    assert.equal((await step(c,upload,'chunk')).response.status,409);
    await expectReceipts(c,[receipt(c,u,'processing')]);
    assert.deepEqual(await readUpload(c,u.operationId),upload);
  }
  assert.equal(io,0);
  assert.equal(c.uploadCalls.length,1);
});

for(const visibility of ['private','unlisted','public'])test('YouTube planner receipts identify only the attempted '+visibility+' upload and never claim publication',async t=>{
  const c=await plannerSetup(t);
  if(visibility!=='private')c.env.TAKT_YOUTUBE_PUBLIC_UPLOAD_ENABLED='true';
  await expectReceipts(c);
  const u=await plannerUpload(c,visibility);
  await expectReceipts(c);
  c.uploadReplies.push(req=>emptyResponse(req.url,200,{Location:SESSION}));
  const session=await step(c,u,'start',{expectedRevision:u.revision,fingerprint:u.fingerprint,
    intent:'upload_'+visibility,privacyStatus:visibility,communityGuidelines:'youtube-guidelines-v1'});
  assert.equal(session.upload.state,'session_ready');
  await expectReceipts(c,[receipt(c,u,'processing')]);
  c.uploadReplies.push(fixtureResponse(SESSION,{id:VIDEO,snippet:{channelId:CHANNEL},status:{privacyStatus:visibility}},{status:201}));
  assert.equal((await step(c,session.upload,'chunk')).upload.state,'upload_accepted');
  const uploaded=receipt(c,u,'uploaded');
  await expectReceipts(c,[uploaded]);
  // The twin has identical bytes, title and description. A duplicate request must not relabel the first attempt.
  const twin=await prepareFromPlanner(c,{privacyStatus:visibility,source:{...c.source,postId:'twin'}});
  assert.equal(twin.status,409);
  await expectReceipts(c,[uploaded]);
  c.plan.posts[1].title='Only the twin changed';
  await c.save();
  await expectReceipts(c,[uploaded]);
  c.plan.posts[0].variants[0].body='Edited after upload';
  await c.save();
  await expectReceipts(c,[{...uploaded,sourceMatches:false}]);
  assert.deepEqual(c.uploadCalls.map(req=>req.method),['POST','PUT']);
});

test('YouTube planner receipts require an authentic current owner source and identical private video bytes',async t=>{
  const c=await plannerSetup(t);
  for(const source of [null,{...c.source,owner:'alice'},{...c.source,revision:'1'},{...c.source,channelId:'../youtube'}]){
    assert.equal((await prepareFromPlanner(c,{source})).status,400);
  }
  for(const source of [{...c.source,postId:'missing'},{...c.source,channelId:'missing'}]){
    assert.equal((await prepareFromPlanner(c,{source})).status,409);
  }
  const different=Buffer.from(clip);
  different[different.length-1]^=1;
  const other=await ingestClip(c,different);
  assert.notEqual(other.sha256,c.video.sha256);
  assert.equal((await prepareFromPlanner(c,{mediaId:other.mediaId})).status,409);
  c.plan.posts[1].title='New revision';
  await c.save();
  assert.equal((await prepareFromPlanner(c)).status,409);
  assert.equal(c.DB.sql.prepare('SELECT count(*) n FROM planner_youtube_uploads').get().n,0);
  await expectReceipts(c);
  assert.equal(c.uploadCalls.length,0);
});

test('YouTube planner receipts isolate signed-in owners even when both grants and video bytes match',async t=>{
  const c=await plannerSetup(t),u=await plannerUpload(c);
  c.uploadReplies.push(Error('lost'));
  assert.equal((await start(c,u)).upload.state,'unknown');
  const pending=receipt(c,u,'unconfirmed');
  await expectReceipts(c,[pending]);
  assert.equal((await c.handler.fetch(request(RECEIPTS,{owner:null}),c.env)).status,401);
  assert.equal(outcome(await callback(c,await begin(c,'bob'),{owner:'bob'})),'linked');
  const bob=await ingestClip(c,clip,'bob');
  assert.equal(bob.sha256,c.video.sha256);
  const denied=await prepareFromPlanner(c,{owner:'bob',mediaId:bob.mediaId});
  assert.equal(denied.status,409);
  const message=await denied.text();
  for(const value of [u.operationId,c.video.mediaId,c.video.sha256,metadata().title,c.provider.accessToken]){
    assert.equal(message.includes(value),false);
  }
  await expectReceipts(c,[],'bob');
  await expectReceipts(c,[pending]);
  const unknown=await readUpload(c,u.operationId);
  assert.equal((await step(c,unknown,'cancel',{expectedRevision:unknown.revision})).upload.state,'cancelled');
  await expectReceipts(c,[pending]);
  assert.equal(c.uploadCalls.length,1);
});

test('YouTube planner receipts omit clean cancellations and standalone operations even with the same planner video',async t=>{
  const c=await plannerSetup(t),u=await plannerUpload(c);
  assert.equal((await step(c,u,'cancel',{expectedRevision:u.revision})).upload.state,'cancelled');
  await expectReceipts(c);
  const r=await c.handler.fetch(request(ROOT+'/uploads/prepare',{method:'POST',
    body:{mediaId:c.video.mediaId,metadata:{...metadata(),tags:['standalone']}}}),c.env);
  assert.equal(r.status,201);
  const {upload}=await r.json();
  c.uploadReplies.push(req=>emptyResponse(req.url,200,{Location:SESSION}));
  const session=await start(c,upload);
  c.uploadReplies.push(fixtureResponse(SESSION,{id:VIDEO,snippet:{channelId:CHANNEL},status:{privacyStatus:'private'}},{status:201}));
  assert.equal((await step(c,session.upload,'chunk')).upload.state,'upload_accepted');
  await expectReceipts(c);
});

test('YouTube planner receipts report a denied upload without exposing provider diagnostics',async t=>{
  const c=await plannerSetup(t),u=await plannerUpload(c);
  c.uploadReplies.push(req=>emptyResponse(req.url,200,{Location:SESSION}));
  const session=await start(c,u);
  c.uploadReplies.push(fixtureResponse(SESSION,{error:{message:'private Google diagnostics'}},{status:403}));
  assert.equal((await step(c,session.upload,'chunk')).upload.state,'blocked');
  await expectReceipts(c,[receipt(c,u,'blocked')]);
});

test('YouTube planner receipts reject a simultaneous edit during private source verification',async t=>{
  const c=await plannerSetup(t),get=c.BUCKET.get.bind(c.BUCKET);
  let edited=false;
  c.BUCKET.get=async(key,options)=>{
    const object=await get(key,options);
    if(!edited&&key.startsWith('planner-media/')){
      edited=true;
      c.plan.posts[0].title='Changed concurrently';
      await c.save();
    }
    return object;
  };
  const result=await prepareFromPlanner(c);
  assert.equal(edited,true);
  assert.equal(result.status,409);
  assert.equal(c.DB.sql.prepare('SELECT count(*) n FROM planner_youtube_uploads').get().n,0);
  await expectReceipts(c);
  assert.equal(c.uploadCalls.length,0);
});

test('YouTube planner receipts never start a prepared video after an edit to its source',async t=>{
  const c=await plannerSetup(t),u=await plannerUpload(c);
  c.plan.posts[0].variants[0].body='Changed before confirmation';
  await c.save();
  assert.equal((await start(c,u)).response.status,409);
  await expectReceipts(c);
  assert.equal(c.uploadCalls.length,0);
});

test('YouTube planner receipts remain empty when disabled and never expose an old receipt from another configuration',async t=>{
  const c=await plannerSetup(t),u=await plannerUpload(c);
  c.uploadReplies.push(Error('lost'));
  assert.equal((await start(c,u)).upload.state,'unknown');
  const pending=receipt(c,u,'unconfirmed');
  await expectReceipts(c,[pending]);
  c.env.TAKT_YOUTUBE_ENABLED='false';
  await expectReceipts(c);
  c.env.TAKT_YOUTUBE_ENABLED='true';
  c.env.TAKT_YOUTUBE_CONFIGURATION=JSON.stringify({...config(),siteId:'alternate'});
  await expectReceipts(c);
  c.env.TAKT_YOUTUBE_CONFIGURATION=JSON.stringify(config());
  await expectReceipts(c,[pending]);
});

test('YouTube receipts keep account warnings and remain readable after disconnect without contacting Google',async t=>{
  const c=await plannerSetup(t),u=await plannerUpload(c);
  c.uploadReplies.push(req=>emptyResponse(req.url,200,{Location:SESSION}));
  const session=await start(c,u);
  c.uploadReplies.push(fixtureResponse(SESSION,{id:VIDEO,snippet:{channelId:CHANNEL},status:{privacyStatus:'private'}},{status:201}));
  const accepted=(await step(c,session.upload,'chunk')).upload;
  await expectReceipts(c,[receipt(c,u,'uploaded')]);
  c.uploadReplies.push(req=>fixtureResponse(req.url,{items:[
    {id:VIDEO,snippet:{channelId:CHANNEL},status:{privacyStatus:'public',uploadStatus:'processed'}}
  ]}));
  const result=await step(c,accepted,'inspect');
  assert.equal(result.upload.outcomeCode,'UNEXPECTED_PROVIDER_VISIBILITY');
  const warning=receipt(c,u,'unconfirmed');
  await expectReceipts(c,[warning]);
  await disconnect(c);
  await expectReceipts(c,[warning]);
  assert.equal((await readUpload(c,u.operationId)).outcomeCode,'UNEXPECTED_PROVIDER_VISIBILITY');
  assert.deepEqual(c.uploadCalls.map(req=>req.method),['POST','PUT','GET']);
});

test('video statistics use the pinned channel with readonly access and suppress private videos',async t=>{
  const c=await setup(t);
  await linked(c);
  const publishedAt=new Date(c.clock()-172800000).toISOString(),calls=[];
  const handler=createSitesHandler({clock:c.clock,oauthTransport:async req=>{
    calls.push(req);
    const url=new URL(req.url);
    const body=url.pathname.endsWith('/channels')?{items:[{id:CHANNEL,contentDetails:{relatedPlaylists:{uploads:'UUuploads'}}}]}:
      url.pathname.endsWith('/playlistItems')?{items:['a','b'].map(key=>({contentDetails:{videoId:key.repeat(11),videoPublishedAt:publishedAt}}))}:
      {items:url.searchParams.get('id').split(',').map(id=>({id,snippet:{title:'Update',channelId:CHANNEL,publishedAt},
        statistics:{commentCount:'2',viewCount:'130'},status:{privacyStatus:id.startsWith('b')?'private':'public'}}))};
    const res=Response.json(body);
    Object.defineProperty(res,'url',{value:req.url});
    return res;
  }});
  const read=()=>handler.fetch(request('/api/providers/performance?provider=youtube&days=30',{headers:{'X-Planner-Request':'1'}}),c.env);
  const report=await (await read()).json();
  assert.equal(report.posts?.length,1,JSON.stringify(report.error));
  assert.equal(report.posts[0].metrics.views,130);
  assert.equal(report.posts[0].metrics.reactions,null);
  assert.ok(calls.every(req=>req.method==='GET'&&req.headers.has('Authorization')));
  c.setTime(c.clock()+3600001);
  assert.equal((await read()).status,409);
});

test('YouTube replies require a new verified force-ssl scope, unrelated grants stay read-only',async t=>{
 const {activeAccount}=await import('../modules/performance/accounts.mjs');
 const {REPLY_SCOPE}=await import('../modules/oauth/youtube-contract.mjs');
 for(const mode of ['existing','missing','approved']){
   const c=await setup(t);
   if(mode!=='existing')c.env.TAKT_YOUTUBE_REPLIES_ENABLED='true';
   const scopes=(await readiness(c)).requiredScopes;
   assert.equal(scopes.includes(REPLY_SCOPE),mode!=='existing');
   const a=await begin(c);
   assert.equal(a.url.searchParams.get('scope'),scopes.join(' '));
   if(mode==='approved')c.provider.options.token={scope:scopes.join(' ')};
   const result=outcome(await callback(c,a));
   if(mode==='missing'){assert.notEqual(result,'linked');continue}
   assert.equal(result,'linked');
   c.env.TAKT_YOUTUBE_REPLIES_ENABLED='true';
   const scope={owner:'alice',siteOrigin:BASE,provider:'youtube',clock:c.clock};
   assert.equal((await activeAccount(c.env,scope)).canReply,mode==='approved');
   c.env.TAKT_YOUTUBE_REPLIES_ENABLED='false';
   assert.equal((await activeAccount(c.env,scope)).canReply,false);
 }
});

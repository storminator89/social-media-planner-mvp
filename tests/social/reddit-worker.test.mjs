import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {PlannerRepository} from '../../modules/data/repository.mjs';
import {D1TestAdapter} from '../data/support.mjs';
import {fixtureResponse} from '../oauth/linkedin-provider-fixture.mjs';
import {landingHeaders} from '../worker/oauth-landing-support.mjs';

const origin='https://planner.example';
const oauth='/api/providers/reddit/oauth/';
const publishing='/api/providers/reddit/publishing/';
const history='/api/providers/social/publishing/history';
const clientId='91827364',secret='fixture-reddit-client-secret',code='fixture-reddit-code';
const userAgent='web:takt.test:v1.0 (by /u/tester)';
const token='fixture-reddit-access-token',refresh='fixture-reddit-refresh-token';
const key=Buffer.alloc(32,29).toString('base64');
const basic='Basic '+btoa(clientId+':'+secret);
const now=Date.UTC(2026,11,12,10),due=now+600000,timezone='Europe/Berlin';
const community='Garten',title='Im Garten',text='Frühling im Garten 🌱\nSäen & ernten.';
const flairId='12345678-ab12-cd34-ef56-1234567890ab',flairText='Blumen';
const fields={community,title,flairId,nsfw:false,spoiler:false};
const payload={api_type:'json',kind:'self',sr:community,title,text,flair_id:flairId,nsfw:'false',spoiler:'false',sendreplies:'true'};
const remoteUrl='https://www.reddit.com/comments/xyz123/';
const confirm=id=>({id,confirm:true});
const journal=JSON.parse(readFileSync(new URL('../../drizzle/meta/_journal.json',import.meta.url),'utf8'));

// Intercept every request from the generated workers before either bundle is loaded.
async function harness(t,{outcome='published'}={}){
  const DB=new D1TestAdapter();
  t.after(()=>DB.sql.close());
  for(const {tag} of journal.entries.slice(8)){
    DB.sql.exec(readFileSync(new URL('../../drizzle/'+tag+'.sql',import.meta.url),'utf8'));
  }
  const env={DB,TAKT_SITE_ID:'test-site',TAKT_SITE_ORIGIN:origin,
    TAKT_REDDIT_CLIENT_ID:clientId,TAKT_REDDIT_CLIENT_SECRET:secret,TAKT_REDDIT_USER_AGENT:userAgent,
    TAKT_SOCIAL_KEYRING_JSON:JSON.stringify({activeKeyId:'k1',keys:{k1:key}}),
    TAKT_REDDIT_PUBLISHING_ENABLED:'true',TAKT_SOCIAL_SCHEDULING_ENABLED:'true'};
  const profile={id:'abc123',name:'studio',is_suspended:false};
  const about={subreddit_type:'public',submission_type:'any',over18:false,user_is_banned:false,quarantine:false};
  const rules=[{kind:'all',short_name:'Titel',description:'Bitte sachlich bleiben.'}];
  const requirements={is_flair_required:true,title_text_min_length:1,title_text_max_length:300,
    body_restriction_policy:'none',title_required_strings:[],title_blacklisted_strings:[],body_blacklisted_strings:[]};
  const flairs=[{id:flairId,text:flairText,mod_only:false,text_editable:false,type:'LINK_FLAIR'}];
  const errors=[],writes=[],lost=new DOMException('Reply lost '+token,'TimeoutError');
  t.after(()=>assert.deepEqual(errors,[]));
  const writing=()=>env.TAKT_REDDIT_PUBLISHING_ENABLED==='true';
  let time=now,access=token,onRulesRead,renewals=0,rateLimited=false;
  async function transport(request){
    const url=new URL(request.url);
    const reply=(data,status)=>fixtureResponse(request.url,data,{status});
    assert.ok(['error','manual'].includes(request.redirect));
    assert.equal(request.headers.get('Cookie'),null);
    assert.equal(request.headers.get('oai-authenticated-user-id'),null);
    assert.equal(request.headers.get('User-Agent'),userAgent);
    if(request.method==='POST')assert.match(request.headers.get('Content-Type'),/^application\/x-www-form-urlencoded\b/);
    if(request.url==='https://www.reddit.com/api/v1/access_token'){
      assert.equal(request.method,'POST');
      assert.equal(request.headers.get('Authorization'),basic);
      const form=Object.fromEntries(new URLSearchParams(await request.text()));
      const renewing=form.grant_type==='refresh_token';
      if(renewing){
        assert.ok(writing());
        assert.deepEqual(form,{grant_type:'refresh_token',refresh_token:refresh});
        access=token+'-'+(++renewals);
      }else{
        assert.deepEqual(form,{grant_type:'authorization_code',code,redirect_uri:origin+oauth+'callback'});
        access=token;
      }
      return reply({access_token:access,token_type:'bearer',expires_in:3600,
        scope:writing()?'read flair identity submit':'identity',...(writing()&&!renewing?{refresh_token:refresh}:{})});
    }
    assert.equal(url.origin,'https://oauth.reddit.com');
    assert.equal(request.headers.get('Authorization'),'Bearer '+access);
    if(request.method==='GET'&&url.pathname+url.search==='/api/v1/me')return reply(profile);
    if(request.method==='POST'&&url.pathname+url.search==='/api/submit'){
      const form=new URLSearchParams(await request.text());
      writes.push(Object.fromEntries(form));
      assert.equal(form.size,Object.keys(writes.at(-1)).length);
      if(outcome==='timeout')throw lost;
      if(outcome==='rejected')return reply({json:{errors:[['SUBMIT_VALIDATION','Invalid '+token,'title']]}});
      if(outcome==='incomplete')return reply({json:{errors:[],data:{}}});
      return reply({json:{errors:[],data:{id:'xyz123',name:'t3_xyz123'}}});
    }
    assert.equal(request.method,'GET');
    assert.equal(url.search,'?raw_json=1');
    const path=url.pathname.toLowerCase();
    const name=path.includes('/pflanzen/')?'Pflanzen':community;
    const sub='/r/'+name.toLowerCase();
    switch(path){
      case sub+'/about':return reply({kind:'t5',data:{...about,display_name:name}});
      case sub+'/about/rules':{
        if(rateLimited)return reply({error:429,message:'Try later '+token},429);
        const result=reply({rules});
        if(onRulesRead){
          const fn=onRulesRead;
          onRulesRead=null;
          await fn();
        }
        return result;
      }
      case '/api/v1/'+name.toLowerCase()+'/post_requirements':return reply(requirements);
      case sub+'/api/link_flair_v2':return reply(flairs);
      default:assert.fail('Unexpected Reddit request '+request.method+' '+url.pathname);
    }
  }
  t.mock.method(Date,'now',()=>time);
  const network=t.mock.method(globalThis,'fetch',async request=>{
    try{return await transport(request);}
    catch(error){if(error!==lost)errors.push(error.message);throw error;}
  });
  const {default:worker}=await import('../../dist/server/index.js?test='+encodeURIComponent(t.name));
  const {default:scheduler}=await import('../../dist/scheduler/index.js');
  async function tick(timestamp){
    time=timestamp;
    await worker.scheduled({scheduledTime:time},env);
    await scheduler.scheduled({scheduledTime:time},env);
  }
  async function call(path,body,{owner='alice',headers={},site=origin}={}){
    const route=path.startsWith('/')?path:publishing+path;
    const response=await worker.fetch(new Request(site+route,{
      method:body===undefined?'GET':'POST',
      headers:{...(owner?{'oai-authenticated-user-id':owner}:{}),
        ...(body===undefined?{}:{Origin:site,'Content-Type':'application/json','X-Planner-Request':'1'}),...headers},
      body:body===undefined?undefined:JSON.stringify(body)
    }),env);
    const raw=await response.text();
    const serialized=raw+JSON.stringify([...response.headers]);
    for(const sensitive of [secret,code,key,basic,token,refresh]){
      assert.ok(!serialized.includes(sensitive),'Credential leak at '+route.split('?')[0]);
    }
    const data=response.headers.get('Content-Type')?.includes('application/json')?JSON.parse(raw):raw;
    return {status:response.status,headers:response.headers,data};
  }
  async function read(...args){
    const {status,data}=await call(...args);
    assert.equal(status,200,JSON.stringify(data).slice(0,200));
    return data;
  }
  async function account(){
    const result=await read('/api/providers/social/readiness');
    return result.providers.find(item=>item.provider==='reddit');
  }
  async function link(){
    const start=await call(oauth+'start',{});
    assert.equal(start.status,200);
    const url=new URL(start.data.authorizationUrl);
    assert.equal(url.origin+url.pathname,'https://www.reddit.com/api/v1/authorize');
    assert.equal(url.searchParams.get('client_id'),clientId);
    assert.equal(url.searchParams.get('response_type'),'code');
    assert.equal(url.searchParams.get('scope'),writing()?'identity read submit flair':'identity');
    assert.equal(url.searchParams.get('duration'),writing()?'permanent':'temporary');
    assert.equal(url.searchParams.get('redirect_uri'),origin+oauth+'callback');
    const cookie=start.headers.get('Set-Cookie').split(';')[0];
    const callback=await call(oauth+'callback?state='+url.searchParams.get('state')+'&code='+code,undefined,
      {headers:{...landingHeaders,Cookie:cookie}});
    assert.equal(callback.status,303);
    assert.equal(callback.headers.get('Location'),origin+'/?reddit=linked#connections');
    return (await account()).connection;
  }
  async function update(action,{id,revision}){
    const result=await call(oauth+action,{connectionId:id,revision});
    assert.equal(result.status,204);
  }
  const repository=new PlannerRepository(DB,{hasBucket:true});
  async function plan({revision=0,body=text,platform='reddit',mediaIds=[]}={}){
    const postId='launch',channelId='channel-1',scheduledAt=new Date(due).toISOString();
    const saved=await repository.save('alice',{schemaVersion:3,revision,settings:{timezone},
      channels:[{id:channelId,platform,name:'Studio',postingSchedule:null}],
      posts:[{id:postId,title,body:'Basistext',stage:'planned',scheduleBinding:null,timezone,scheduledAt,
        variants:[{id:'variant-1',channelId,body,inheritsBody:false,format:'post',status:'planned',scheduledAt,timezone,mediaIds}]}]});
    return {channelId,postId,revision:saved.revision};
  }
  async function draft(name=community){
    const {policyId}=await read('community',{community:name});
    return {...fields,community:name,text,policyId};
  }
  return {env,network,profile,rules,requirements,about,flairs,writes,repository,
    call,read,account,link,update,plan,draft,tick,onNextRulesRead:fn=>onRulesRead=fn,
    status:id=>read('status?id='+id),setTime:value=>time=value,limitRules:()=>rateLimited=true};
}

test('Reddit profile consent never enables publishing and permanent consent renews without returning secrets',async t=>{
  const h=await harness(t);
  const {env}=h;
  assert.equal((await h.read('readiness')).ready,false);
  env.TAKT_REDDIT_USER_AGENT='default';
  assert.equal((await h.account()).stage,'not_configured');
  assert.ok((await h.call(oauth+'start',{})).status>=400);
  env.TAKT_REDDIT_USER_AGENT=userAgent;
  env.TAKT_REDDIT_PUBLISHING_ENABLED='false';
  assert.equal((await h.link()).label,'u/studio');
  assert.equal((await h.read('readiness')).ready,false);
  env.TAKT_REDDIT_PUBLISHING_ENABLED='true';
  const calls=h.network.mock.callCount();
  assert.equal((await h.account()).connection,null);
  assert.equal((await h.call('community',{community})).data.error.code,'SOCIAL_DISABLED');
  assert.deepEqual((await h.read(history)).readyProviders,[]);
  assert.equal(h.network.mock.callCount(),calls);
  let grant=await h.link();
  assert.equal((await h.account()).publishingEnabled,true);
  assert.deepEqual(await h.read('readiness'),{ready:true,targetLabel:'u/studio'});
  assert.deepEqual((await h.read(history)).readyProviders,['reddit']);
  // A refresh response can omit refresh_token. The previous token must still work next time.
  for(let i=0;i<2;i++){
    const row=env.DB.sql.prepare("SELECT * FROM planner_social_credentials WHERE provider='reddit'").get();
    assert.ok(row.refresh_envelope&&row.access_envelope);
    for(const credential of [token,refresh])assert.ok(!JSON.stringify(row).includes(credential));
    h.setTime(grant.expiresAtMs);
    assert.equal((await h.read('readiness')).ready,false);
    const expired=await h.account();
    assert.equal(expired.stage,'expired');
    assert.equal(expired.connection.canRefresh,true);
    const calls=h.network.mock.callCount();
    const journal=await h.read(history);
    assert.deepEqual(journal.readyProviders,[]);
    assert.deepEqual(journal.renewableProviders,[{provider:'reddit',connectionId:grant.id,revision:grant.revision}]);
    assert.equal(h.network.mock.callCount(),calls);
    await h.update('refresh',grant);
    assert.equal((await h.read(history)).renewableProviders,undefined);
    const renewed=(await h.account()).connection;
    assert.equal(renewed.id,grant.id);
    assert.equal(renewed.revision,grant.revision+1);
    assert.ok(renewed.expiresAtMs>grant.expiresAtMs);
    grant=renewed;
  }
  assert.equal((await h.read('community',{community})).community.name,community);
  assert.deepEqual(h.writes,[]);
});

test('Reddit preview binds the displayed community, rules and flair to one explicit submission and receipt',async t=>{
  const h=await harness(t);
  const grant=await h.link();
  const policy=await h.read('community',{community:'garten'});
  assert.match(policy.policyId,/^[0-9a-f]{64}$/);
  assert.deepEqual(policy.community,{name:community,nsfw:false,
    rules:[{title:'Titel',description:h.rules[0].description}],flairs:[{id:flairId,text:flairText}],
    requirements:{flairRequired:true,titleMin:1,titleMax:300,body:'optional',titleRequired:[],titleForbidden:[],textForbidden:[]}});
  const review=await h.read('preview',{...fields,text,policyId:policy.policyId});
  assert.match(review.id,/^[A-Za-z0-9_-]{43}$/);
  assert.equal(review.provider,'reddit');
  assert.equal(review.policyId,policy.policyId);
  assert.equal(review.state,'review');
  assert.equal(review.targetLabel,'u/studio');
  assert.ok(review.expiresAtMs>now);
  assert.deepEqual(review.post,{...fields,text,flairText});
  assert.deepEqual(await h.status(review.id),review);
  assert.deepEqual((await h.read(history)).receipts,[]);
  assert.deepEqual(h.writes,[]);
  const receipt=await h.read('publish',confirm(review.id));
  assert.deepEqual(receipt,{id:review.id,provider:'reddit',state:'published',community,targetLabel:'u/studio',
    postId:null,channelId:null,recordedAt:new Date(now).toISOString(),scheduledAt:null,timezone:null,remoteUrl});
  const stored=h.env.DB.sql.prepare('SELECT * FROM reddit_publications WHERE id=?').get(review.id);
  assert.equal(stored.post_title,'');
  assert.equal(stored.post_text,'');
  assert.equal(stored.flair_id,null);
  assert.equal(stored.flair_text,null);
  assert.ok(!JSON.stringify(stored).includes(h.rules[0].description));
  const calls=h.network.mock.callCount();
  assert.deepEqual(await h.read('publish',confirm(review.id)),receipt);
  await h.update('disconnect',grant);
  assert.deepEqual(await h.status(review.id),receipt);
  assert.deepEqual((await h.read(history)).receipts,[{...receipt,sourceMatches:null}]);
  assert.equal(h.network.mock.callCount(),calls);
  assert.deepEqual(h.writes,[payload]);
});

test('Reddit rejects malformed input before community lookup and applies live posting requirements',async t=>{
  const h=await harness(t);
  await h.link();
  const direct=await h.draft();
  const calls=h.network.mock.callCount();
  for(const name of ['','_garden','r/Garten','garden/about','garden?sort=new','a'.repeat(22),null]){
    assert.equal((await h.call('community',{community:name})).status,400);
  }
  for(const change of [{title:''},{title:' Geändert'},{title:'Zeile\nzwei'},{title:'x'.repeat(301)},
      {text:'x'.repeat(20001)},{text:'\0'},{text:'\udc00'},{nsfw:1},{spoiler:'true'},
      {flairId:'wrong/id'},{policyId:'bad'},{extra:'parameter'}]){
    assert.equal((await h.call('preview',{...direct,...change})).status,400);
  }
  assert.equal(h.network.mock.callCount(),calls);
  const full={...direct,title:'🌱'.repeat(150),text:'🌱'.repeat(10000)};
  const reviewAtLimit=await h.read('preview',full);
  assert.equal(reviewAtLimit.post.title,full.title);
  assert.equal(reviewAtLimit.post.text,full.text);
  for(const flairId of [null,'unknown']){
    assert.equal((await h.call('preview',{...direct,flairId})).data.error.code,'REDDIT_FLAIR_INVALID');
  }
  h.about.subreddit_type='private';
  assert.equal((await h.call('community',{community})).data.error.code,'REDDIT_COMMUNITY_UNAVAILABLE');
  h.about.subreddit_type='public';
  h.about.over18=true;
  h.requirements.is_flair_required=false;
  h.requirements.title_required_strings=['Garten'];
  h.requirements.body_blacklisted_strings=['Werbung'];
  const restricted=await h.draft();
  assert.equal((await h.call('preview',restricted)).data.error.code,'REDDIT_NSFW_REQUIRED');
  const valid={...restricted,nsfw:true,spoiler:true,flairId:null};
  assert.equal((await h.call('preview',{...valid,title:'Blumen'})).data.error.code,'REDDIT_TITLE_INVALID');
  assert.equal((await h.call('preview',{...valid,text:'werbung'})).data.error.code,'REDDIT_TEXT_INVALID');
  const review=await h.read('preview',valid);
  assert.equal(review.post.flairText,null);
  assert.deepEqual(h.writes,[]);
  assert.equal((await h.read('publish',confirm(review.id))).state,'published');
  const {flair_id,...withoutFlair}=payload;
  assert.deepEqual(h.writes,[{...withoutFlair,nsfw:'true',spoiler:'true'}]);
});

test('Reddit rules must match on preview and send, even for the same flair ID',async t=>{
  const h=await harness(t);
  await h.link();
  const direct=await h.draft();
  const review=await h.read('preview',direct);
  h.rules[0].description='Neue Regel';
  assert.equal((await h.call('preview',direct)).data.error.code,'REDDIT_POLICY_CHANGED');
  assert.equal((await h.call('publish',confirm(review.id))).data.error.code,'REDDIT_POLICY_CHANGED');
  const updated=await h.draft();
  assert.notEqual(updated.policyId,direct.policyId);
  const second=await h.read('preview',updated);
  h.flairs[0].text='Anderes Thema';
  assert.equal((await h.call('publish',confirm(second.id))).data.error.code,'REDDIT_POLICY_CHANGED');
  assert.deepEqual((await h.read(history)).receipts,[]);
  assert.deepEqual(h.writes,[]);
});

test('A rate limit during the final rules lookup stops all subsequent Reddit requests',async t=>{
  const h=await harness(t);
  await h.link();
  const review=await h.read('preview',await h.draft());
  h.limitRules();
  const calls=h.network.mock.callCount();
  const response=await h.call('publish',confirm(review.id));
  assert.equal(response.status,429);
  assert.equal(response.data.error.code,'REDDIT_RATE_LIMIT');
  assert.equal(h.network.mock.callCount()-calls,2);
  assert.deepEqual(await h.status(review.id),review);
  assert.deepEqual((await h.read(history)).receipts,[]);
  assert.deepEqual(h.writes,[]);
});

test('Reddit approval rejects foreign sites, other users, changed fields and expired reviews',async t=>{
  const h=await harness(t);
  await h.link();
  const source=await h.plan();
  const {policyId}=await h.draft();
  const review=await h.read('preview',{...fields,policyId,source});
  const {id}=review,body=confirm(id);
  const calls=h.network.mock.callCount();
  for(const [options,status] of [[{owner:null},401],[{headers:{Origin:'https://other.example'}},403],
    [{headers:{'X-Planner-Request':'0'}},403],[{headers:{'Content-Type':'text/plain'}},415]]){
    assert.equal((await h.call('publish',body,options)).status,status);
  }
  for(const invalid of [{id},{id,confirm:false},{...body,owner:'alice'},{...body,community:'Pflanzen'},{...body,title:'Changed'}]){
    assert.equal((await h.call('publish',invalid)).status,400);
  }
  for(const options of [{owner:'bob'},{site:'https://other.example'}]){
    for(const [route,input] of [['community',{community}],['source',{source}],['status?id='+id],['publish',body]]){
      assert.ok((await h.call(route,input,options)).status>=400,route);
    }
  }
  const site=h.env.TAKT_SITE_ID;
  h.env.TAKT_SITE_ID='other-site';
  assert.equal((await h.call('status?id='+id)).status,404);
  assert.ok((await h.call('publish',body)).status>=400);
  h.env.TAKT_SITE_ID=site;
  h.setTime(review.expiresAtMs);
  assert.equal((await h.call('publish',body)).data.error.code,'SOCIAL_REVIEW_EXPIRED');
  assert.equal(h.network.mock.callCount(),calls);
  assert.deepEqual(h.writes,[]);
});

test('Reddit source uses the saved text variant and tracks later changes in history',async t=>{
  const h=await harness(t);
  await h.link();
  const {policyId}=await h.draft();
  await h.repository.addMedia('alice',{id:'asset',key:'alice/asset',filename:'garden.png',mimeType:'image/png',size:68,altText:'Blüte'});
  let revision=0;
  for(const change of [{platform:'threads'},{mediaIds:['asset']}]){
    const source=await h.plan({revision,...change});
    revision=source.revision;
    assert.equal((await h.call('source',{source})).data.error.code,'SOCIAL_SOURCE_CHANGED');
    assert.equal((await h.call('preview',{source,...fields,policyId})).data.error.code,'SOCIAL_SOURCE_CHANGED');
  }
  const source=await h.plan({revision});
  assert.deepEqual(await h.read('source',{source}),{title,text});
  const input={source,...fields,policyId,title:'Frage zum Garten'};
  assert.equal((await h.call('preview',{...input,text:'Überschrieben'})).status,400);
  const review=await h.read('preview',input);
  assert.deepEqual(review.post,{...fields,title:input.title,text,flairText});
  const receipt=await h.read('publish',confirm(review.id));
  assert.equal(receipt.state,'published');
  assert.equal(receipt.postId,source.postId);
  assert.equal(receipt.channelId,source.channelId);
  assert.deepEqual((await h.read(history)).receipts,[{...receipt,sourceMatches:true}]);
  assert.deepEqual((await h.read(history,undefined,{owner:'bob'})).receipts,[]);
  await h.plan({revision:source.revision,body:'Neuere Fassung'});
  assert.equal((await h.read(history)).receipts[0].sourceMatches,false);
  assert.equal((await h.call('source',{source})).data.error.code,'SOCIAL_SOURCE_CHANGED');
  assert.equal((await h.call('preview',input)).data.error.code,'SOCIAL_SOURCE_CHANGED');
  assert.deepEqual(h.writes,[{...payload,title:input.title}]);
});

test('A scheduled planner variant cannot trigger a Reddit submission from either generated cron handler',async t=>{
  const h=await harness(t);
  await h.link();
  await h.tick(now);
  const {policyId}=await h.draft();
  const review=await h.read('preview',{...fields,policyId,source:await h.plan()});
  assert.ok(!review.canSchedule);
  const calls=h.network.mock.callCount();
  assert.ok((await h.call('schedule',confirm(review.id))).status>=400);
  await h.tick(due);
  assert.equal(h.network.mock.callCount(),calls);
  assert.deepEqual((await h.read(history)).receipts,[]);
  assert.deepEqual(h.writes,[]);
});

for(const change of ['channel','manual publication','account']){
  test('Reddit stops a submission when the '+change+' changes during the last rules lookup',async t=>{
    const h=await harness(t);
    const grant=await h.link();
    const source=await h.plan();
    const direct=await h.draft();
    const review=await h.read('preview',{...fields,policyId:direct.policyId,source});
    let changed=false;
    h.onNextRulesRead(async()=>{
      if(change==='channel'){
        await h.plan({revision:source.revision,platform:'threads'});
      }else if(change==='manual publication'){
        const result=await h.call('/api/planner/publications/manual',{
          postId:source.postId,channelId:source.channelId,expectedPlannerRevision:source.revision,url:null});
        assert.equal(result.status,201);
      }else{
        await h.update('disconnect',grant);
        h.profile.id='xyz321';
        h.profile.name='other_studio';
        const replacement=await h.link();
        assert.notEqual(replacement.id,grant.id);
      }
      changed=true;
    });
    const result=await h.call('publish',confirm(review.id));
    assert.equal(changed,true);
    assert.equal(result.status,409);
    assert.deepEqual((await h.read(history)).receipts,[]);
    assert.deepEqual(h.writes,[]);
    if(change==='account'){
      assert.equal((await h.read('readiness')).targetLabel,'u/other_studio');
      assert.equal((await h.call('status?id='+review.id)).status,409);
      assert.equal((await h.call('preview',direct)).data.error.code,'REDDIT_POLICY_CHANGED');
      const fresh=await h.read('preview',await h.draft());
      const receipt=await h.read('publish',confirm(fresh.id));
      assert.equal(receipt.targetLabel,'u/other_studio');
      assert.equal(receipt.state,'published');
      assert.deepEqual(h.writes,[payload]);
    }
  });
}

for(const outcome of ['rejected','timeout','incomplete']){
  test('Reddit does not retry after '+(outcome==='rejected'?'HTTP 200 with json.errors':outcome==='timeout'?'timeout':'a missing post ID'),async t=>{
    const h=await harness(t,{outcome});
    await h.link();
    const direct=await h.draft();
    const {id}=await h.read('preview',direct);
    const receipt=await h.read('publish',confirm(id));
    assert.equal(receipt.state,outcome==='rejected'?'rejected':'unconfirmed');
    assert.equal(receipt.remoteUrl,null);
    const calls=h.network.mock.callCount();
    assert.deepEqual(await h.status(id),receipt);
    assert.deepEqual(await h.read('publish',confirm(id)),receipt);
    await h.tick(due);
    assert.equal(h.network.mock.callCount(),calls);
    if(receipt.state==='unconfirmed'){
      const retry=await h.read('preview',direct);
      assert.equal((await h.call('publish',confirm(retry.id))).data.error.code,'SOCIAL_DUPLICATE');
    }
    assert.deepEqual((await h.read(history)).receipts,[{...receipt,sourceMatches:null}]);
    assert.deepEqual(h.writes,[payload]);
  });
}

test('Concurrent Reddit confirmations have one winner and also block normalized duplicates in other communities',async t=>{
  const h=await harness(t);
  await h.link();
  const direct=await h.draft();
  const [a,b]=await Promise.all([h.read('preview',direct),h.read('preview',direct)]);
  const other=await h.read('preview',{...await h.draft('Pflanzen'),title:'IM   GARTEN',text:text.replaceAll('\n',' ')});
  const results=await Promise.all([a,b].map(({id})=>h.call('publish',confirm(id))));
  assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);
  assert.equal(results.find(r=>r.status===200).data.state,'published');
  assert.equal(results.find(r=>r.status===409).data.error.code,'SOCIAL_DUPLICATE');
  assert.equal((await h.call('publish',confirm(other.id))).data.error.code,'SOCIAL_DUPLICATE');
  assert.equal((await h.read(history)).receipts.length,1);
  assert.deepEqual(h.writes,[payload]);
});

test('Interruption after Reddit accepts the post leaves a single durable, unconfirmed receipt',async t=>{
  const h=await harness(t);
  await h.link();
  const {id}=await h.read('preview',await h.draft());
  const {sql}=h.env.DB;
  sql.exec("CREATE TRIGGER lose_reddit_receipt BEFORE UPDATE ON reddit_publications "+
    "WHEN OLD.state='sending' AND NEW.state='published' BEGIN SELECT RAISE(ABORT,'Lost receipt'); END");
  const failed=await h.call('publish',confirm(id));
  assert.equal(failed.status,503);
  sql.exec('DROP TRIGGER lose_reddit_receipt');
  const receipt=await h.status(id);
  assert.equal(receipt.state,'unconfirmed');
  assert.equal(receipt.remoteUrl,null);
  assert.deepEqual(await h.read('publish',confirm(id)),receipt);
  const retry=await h.read('preview',await h.draft('Pflanzen'));
  assert.equal((await h.call('publish',confirm(retry.id))).data.error.code,'SOCIAL_DUPLICATE');
  await h.tick(due);
  assert.deepEqual((await h.read(history)).receipts,[{...receipt,sourceMatches:null}]);
  assert.deepEqual(h.writes,[payload]);
});

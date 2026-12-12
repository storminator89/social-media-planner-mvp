import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {D1TestAdapter} from '../data/support.mjs';
import {fixtureResponse} from '../oauth/linkedin-provider-fixture.mjs';
import {handleSocialOAuth} from '../../modules/oauth/social-http.mjs';
import {createDeadline,createHTTP} from '../../modules/oauth/x/http.mjs';
import {redditTarget} from '../../modules/social/reddit.mjs';

const origin='https://planner.example',api='https://oauth.reddit.com',oauth='/api/providers/reddit/oauth/';
const ua='web:takt.studio:v1.0 (by /u/test)',token='fixture-reddit-token',secret='fixture-reddit-secret';
const about=api+'/r/Garten/about?raw_json=1',rules=api+'/r/Garten/about/rules?raw_json=1';
const requirements=api+'/api/v1/Garten/post_requirements?raw_json=1',flairs=api+'/r/Garten/api/link_flair_v2?raw_json=1';
const submit=api+'/api/submit',flairId='12345678-ab12-cd34-ef56-1234567890ab';
const sub={display_name:'Garten',subreddit_type:'public',submission_type:'any',over18:false,user_is_banned:false,quarantine:false};
const flair={id:flairId,text:'Blumen 🌷',mod_only:false,type:'LINK_FLAIR',flair_type:'richtext',text_editable:false};
const policy={is_flair_required:true,title_text_min_length:3,title_text_max_length:120,body_restriction_policy:'required',
  title_required_strings:['Balkon','Beet'],title_blacklisted_strings:['Kaufen'],body_blacklisted_strings:['Werbung']};
const post={community:'Garten',title:'Balkon & Beet?',text:'Heute + morgen.\n**Blüten 🌼**',flairId,nsfw:false,spoiler:true};
const approved={post,beforeSend:async()=>true};
const success={json:{errors:[],data:{id:'xyz123',name:'t3_xyz123',url:'https://example.invalid/'+token}}};
const unavailable={message:'REDDIT_COMMUNITY_UNAVAILABLE'},blocked={message:'REDDIT_SEND_BLOCKED'};
const clean=value=>assert.doesNotMatch(JSON.stringify(value),/fixture-reddit|Authorization|Bearer |Cookie/);

async function setup(t) {
  const DB=new D1TestAdapter();
  t.after(()=>DB.sql.close());
  DB.sql.exec(readFileSync(new URL('../../drizzle/0025_social_oauth.sql',import.meta.url),'utf8'));
  const env={DB,TAKT_SITE_ID:'test-site',TAKT_SITE_ORIGIN:origin,TAKT_REDDIT_CLIENT_ID:'studio',TAKT_REDDIT_CLIENT_SECRET:secret,
    TAKT_REDDIT_USER_AGENT:ua,TAKT_REDDIT_PUBLISHING_ENABLED:'true',
    TAKT_SOCIAL_KEYRING_JSON:JSON.stringify({activeKeyId:'k1',keys:{k1:Buffer.alloc(32,32).toString('base64')}})};
  let time=1796000000000;
  const clock=()=>time;
  const calls=[];
  const replies={
    [about]:{kind:'t5',data:{...sub,private_field:token}},
    [rules]:{rules:[{kind:'all',short_name:'Freundlich',description:'Bitte & danke',description_html:token},
      {kind:'link',short_name:'Nur Pflanzen'},{kind:'comment',short_name:'Kommentare'}]},
    [requirements]:policy,
    [flairs]:[flair,{...flair,id:'mod',mod_only:true},{...flair,id:'user',type:'USER_FLAIR'},
      {...flair,id:'restricted',mod_only:undefined},{...flair,id:'empty',text:' '},{...flair,id:'bad',text:'\u202e'}],
    [submit]:success
  };
  const transport=async request=>{
    const url=request.url;
    if (url==='https://www.reddit.com/api/v1/access_token') {
      return fixtureResponse(url,{access_token:token,refresh_token:'fixture-reddit-refresh',token_type:'bearer',
        scope:'identity read submit flair',expires_in:3600});
    }
    if (url===api+'/api/v1/me') return fixtureResponse(url,{id:'abc123',name:'studio',is_suspended:false});
    calls.push(request);
    if (!Object.hasOwn(replies,url)) throw Error('Unexpected request');
    const reply=replies[url];
    return typeof reply==='function'?reply(url):fixtureResponse(url,reply);
  };
  const route=(path,body,headers={})=>handleSocialOAuth(new Request(origin+oauth+path,{
    method:body?'POST':'GET',body:body?JSON.stringify(body):undefined,headers:{'oai-authenticated-user-id':'alice',
      ...(body&&{Origin:origin,'Content-Type':'application/json','X-Planner-Request':'1'}),...headers}
  }),env,{transport,clock});
  const auth=await route('start',{});
  assert.equal(auth.status,200);
  const state=new URL((await auth.json()).authorizationUrl).searchParams.get('state');
  const Cookie=auth.headers.get('Set-Cookie').split(';')[0];
  const callback=await route('callback?state='+state+'&code=example',null,{Cookie});
  assert.equal(new URL(callback.headers.get('Location')).searchParams.get('reddit'),'linked');
  const target=(options={})=>redditTarget(env,{owner:'alice',siteOrigin:origin,transport,clock,...options});
  const service=await target();
  assert.ok(service);
  return {env,service,target,replies,calls,route,advance:ms=>time+=ms};
}

test('Reddit uses only the approved community, public fields, link flairs and single text submission',async t=>{
  const {service,calls}=await setup(t);
  clean(service);
  assert.equal(service.subject,'abc123');
  assert.equal(service.label,'u/studio');
  const dto=await service.community('Garten');
  assert.deepEqual(dto,{name:'Garten',nsfw:false,
    rules:[{title:'Freundlich',description:'Bitte & danke'},{title:'Nur Pflanzen',description:''}],
    flairs:[{id:flairId,text:'Blumen 🌷'}],requirements:{flairRequired:true,titleMin:3,titleMax:120,body:'required',
      titleRequired:['Balkon','Beet'],titleForbidden:['Kaufen'],textForbidden:['Werbung']}});
  clean(dto);
  assert.deepEqual(calls.map(r=>r.url),[about,rules,requirements,flairs]);
  let claims=0;
  const result=await service.send({post,beforeSend:async()=>{claims++;return calls.length===4;}});
  assert.equal(claims,1);
  assert.deepEqual(result,{state:'published',remoteId:'xyz123'});
  assert.equal(calls.length,5);
  for (const request of calls) {
    assert.equal(request.method,request.url===submit?'POST':'GET');
    assert.equal(request.redirect,'error');
    assert.equal(request.credentials,'omit');
    assert.equal(request.headers.get('Cookie'),null);
    assert.equal(request.headers.get('Authorization'),'Bearer '+token);
    assert.equal(request.headers.get('User-Agent'),ua);
    assert.equal(request.headers.get('Cache-Control'),'no-store');
    assert.equal(request.headers.get('Accept'),'application/json');
  }
  const sent=calls.at(-1);
  assert.equal(sent.url,submit);
  assert.equal(sent.headers.get('Content-Type'),'application/x-www-form-urlencoded');
  const params=new URLSearchParams(await sent.text());
  assert.equal(params.size,9);
  assert.deepEqual(Object.fromEntries(params),{api_type:'json',kind:'self',sr:'Garten',title:post.title,text:post.text,
    flair_id:flairId,nsfw:'false',spoiler:'true',sendreplies:'true'});
});

test('Reddit title-only submission, optional flair, canonical name and mandatory NSFW',async t=>{
  const {service,replies,calls}=await setup(t);
  replies[about]={kind:'t5',data:{...sub,submission_type:'self',over18:true,can_assign_link_flair:false}};
  replies[requirements]={is_flair_required:false,body_restriction_policy:'notAllowed',title_text_min_length:0,title_text_max_length:null};
  const policy=await service.community('Garten');
  assert.deepEqual(policy.flairs,[]);
  assert.deepEqual(policy.requirements,{flairRequired:false,titleMin:1,titleMax:300,body:'forbidden',
    titleRequired:[],titleForbidden:[],textForbidden:[]});
  const short={community:'garten',title:'Frage',text:'',flairId:null,nsfw:true,spoiler:false};
  await assert.rejects(service.send({...approved,post:{...short,nsfw:false}}),blocked);
  await service.community('Garten');
  assert.deepEqual(await service.send({...approved,post:short}),{state:'published',remoteId:'xyz123'});
  const form=Object.fromEntries(new URLSearchParams(await calls.at(-1).text()));
  assert.deepEqual(form,{api_type:'json',kind:'self',sr:'Garten',title:'Frage',text:'',nsfw:'true',spoiler:'false',sendreplies:'true'});
});

test('Reddit cannot target other origins, malformed names, private, banned or link-only communities',async t=>{
  const {service,replies,calls}=await setup(t);
  for (const name of ['',null,'r/Garten','/r/Garten',' Garten','a','_bad','Garten?bad','Garten/../x','x'.repeat(22)]) {
    await assert.rejects(service.community(name),unavailable);
  }
  assert.equal(calls.length,0);
  for (const patch of [{display_name:'Fremd'},{subreddit_type:'private'},{subreddit_type:'restricted'},{submission_type:'link'},
      {user_is_banned:true},{quarantine:true},{can_submit:false},{over18:undefined}]) {
    replies[about]={kind:'t5',data:{...sub,...patch}};
    await assert.rejects(service.community('Garten'),unavailable);
  }
  for (const invalid of [()=>fixtureResponse('https://elsewhere.invalid',{kind:'t5',data:sub}),
    url=>fixtureResponse(url,{kind:'t5',data:sub},{redirected:true}),url=>fixtureResponse(url,{error:403,message:secret},{status:403}),
    url=>fixtureResponse(url,'{"kind":"t5","kind":"t5"}',{raw:true}),()=>{throw Error(secret);}] ) {
    replies[about]=invalid;
    await assert.rejects(service.community('Garten'),unavailable);
  }
  assert.ok(calls.every(request=>request.url===about));
});

test('Reddit never drops unknown obligations, duplicated flair IDs, mandatory flairs or leaked credentials',async t=>{
  const {service,replies}=await setup(t);
  for (const [url,invalid] of [[rules,{rules:[{short_name:token}]}],[rules,{rules:[{kind:'unknown',short_name:'A'}]}],
    [requirements,{}],[requirements,{...policy,body_regexes:['(a+)+']}],[requirements,{...policy,title_regexes:['.*']}],
    [requirements,{...policy,body_required_strings:['tag']}],[requirements,{...policy,title_text_min_length:130}],
    [requirements,{...policy,body_text_max_length:500}],[requirements,{...policy,body_restriction_policy:'unknown'}],
    [flairs,[]],[flairs,[{...flair,mod_only:true}]],[flairs,[flair,flair]],[flairs,{flair:[flair]}],
    [flairs,[{...flair,text:token}]],[flairs,[{...flair,text:secret}]],[flairs,[{...flair,flair_type:'USER_FLAIR'}]],
    [flairs,url=>fixtureResponse(url,'[{"id":"a","mod_only":true,"mod_only":false,"text":"x"}]',{raw:true})]]) {
    const original=replies[url];
    replies[url]=invalid;
    await assert.rejects(service.community('Garten'),unavailable);
    replies[url]=original;
  }
});

test('Reddit checks protected policy copy, current grant, expiration and an explicit send claim before submitting',async t=>{
  const {service,target,env,calls,advance}=await setup(t);
  for (const options of [{owner:'bob'},{owner:' alice'},{siteOrigin:'https://elsewhere.example'},{transport:null}]) {
    assert.equal(await target(options),null);
  }
  let claims=0;
  const beforeSend=async()=>{claims++;return true;};
  for (const changes of [{title:'Kaufen Balkon'},{text:'Werbung'},{text:''},{flairId:null},{flairId:'mod'},{nsfw:1},
    {community:'Fremd'},{media:['not allowed']}]) {
    const dto=await service.community('Garten');
    dto.flairs.push({id:'mod',text:'Admin'});
    await assert.rejects(service.send({beforeSend,post:{...post,...changes}}),blocked);
  }
  assert.equal(claims,0);
  for (const beforeSend of [null,async()=>1,async()=>false,async()=>{throw Error(secret);},
    async()=>{env.TAKT_REDDIT_PUBLISHING_ENABLED='false';return true;}]) {
    await assert.rejects(service.send({post,beforeSend}),blocked);
  }
  env.TAKT_REDDIT_PUBLISHING_ENABLED='true';
  await service.community('Garten');
  advance(3600000);
  await assert.rejects(service.send({post,beforeSend}),blocked);
  assert.equal(claims,0);
  assert.ok(calls.every(r=>r.method==='GET'));
});

test('Reddit refuses a disconnected grant even when the community has already been checked',async t=>{
  const {service,route,calls}=await setup(t);
  await service.community('Garten');
  const {connectionId,revision}=service;
  assert.equal((await route('disconnect',{connectionId,revision})).status,204);
  await assert.rejects(service.send(approved),blocked);
  assert.equal(calls.length,4);
});

test('Reddit stops reading a public community after the grant is revoked in flight',async t=>{
  const {service,route,replies,calls}=await setup(t);
  const {connectionId,revision}=service;
  replies[about]=async url=>{
    await route('disconnect',{connectionId,revision});
    return fixtureResponse(url,{kind:'t5',data:sub});
  };
  await assert.rejects(service.community('Garten'),unavailable);
  assert.deepEqual(calls.map(request=>request.url),[about]);
});

test('Reddit rate limits end a sequence without retries, including non-JSON 429 responses',async t=>{
  const {service,calls,replies,advance}=await setup(t);
  for (const reply of [url=>fixtureResponse(url,'Busy',{status:429,headers:{'Retry-After':'12','content-type':'text/plain'}}),
    url=>fixtureResponse(url,{kind:'t5',data:sub},{headers:{'X-Ratelimit-Remaining':'0.0','X-Ratelimit-Reset':'12'}})]) {
    const start=calls.length;
    replies[about]=reply;
    await assert.rejects(service.community('Garten'),{message:'REDDIT_RATE_LIMIT'});
    advance(11999);
    await assert.rejects(service.community('Garten'),{message:'REDDIT_RATE_LIMIT'});
    assert.equal(calls.length,start+1);
    advance(1);
  }
});

test('Reddit distinguishes explicit refusals from lost or contradictory submission receipts without retries',async t=>{
  const {service,replies,calls}=await setup(t);
  const failure={json:{errors:[['SUBMIT_VALIDATION',secret,'title']]}};
  for (const [reply,state] of [
    [failure,'rejected'],[url=>fixtureResponse(url,{error:403,message:secret},{status:403}),'rejected'],
    [url=>fixtureResponse(url,{error:500,message:secret},{status:500})],[{...success,error:403}],
    [{...success,id:'other'}],[{...failure,success:true}],
    [{json:{data:{id:'xyz'}}}],[{json:{errors:[],data:{id:'abc',name:'t3_other'}}}],
    [{json:{errors:[],data:{id:'ABC'}}}],[{json:{errors:[],data:{id:'a'.repeat(21)}}}],
    [{json:{errors:[['FAIL',secret,null]],data:{id:'xyz'}}}],[{json:{errors:['FAIL']}}],
    [url=>fixtureResponse(url,'{"json":{"errors":[],"data":{"id":"a","id":"b"}}}',{raw:true})],
    [url=>fixtureResponse(url,{...success,extra:'a'.repeat(65536)})],
    [url=>fixtureResponse(url,success,{redirected:true})],[()=>fixtureResponse('https://elsewhere.example',success)],
    [()=>{throw Error(token);}]
  ]) {
    replies[submit]=reply;
    const count=calls.length;
    const result=await service.send(approved);
    assert.deepEqual(result,{state:state??'unconfirmed'});
    assert.equal(calls.length,count+5);
    assert.equal(calls.at(-1).url,submit);
    clean(result);
  }
});

test('Reddit stops a late claim before POST and treats a timeout after POST as unconfirmed',async t=>{
  const {service,calls,replies}=await setup(t);
  t.mock.timers.enable({apis:['setTimeout']});
  const waiting=Promise.withResolvers(),claim=Promise.withResolvers();
  const first=service.send({post,beforeSend:async()=>{
    waiting.resolve();
    return claim.promise;
  }});
  await waiting.promise;
  t.mock.timers.tick(15001);
  await assert.rejects(first,blocked);
  claim.resolve(true);
  await new Promise(resolve=>setImmediate(resolve));
  assert.ok(calls.every(request=>request.method==='GET'));

  const writing=Promise.withResolvers(),receipt=Promise.withResolvers();
  replies[submit]=()=>{writing.resolve();return receipt.promise;};
  const second=service.send(approved);
  await writing.promise;
  t.mock.timers.tick(15001);
  assert.deepEqual(await second,{state:'unconfirmed'});
  receipt.resolve(fixtureResponse(submit,success));
  await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(calls.filter(request=>request.method==='POST').map(request=>request.url),[submit]);
});

test('Top-level arrays opt in only at the exact Reddit GET link-flair endpoint',async()=>{
  const deadline=createDeadline(2000);
  const request=createHTTP(async req=>fixtureResponse(req.url,[]));
  try {
    assert.deepEqual((await request(flairs,{method:'GET'},deadline,{redditFlairList:true})).body,[]);
    for (const [url,method,flag] of [[flairs,'GET',false],[flairs,'GET','true'],[flairs,'POST',true],
      [about,'GET',true],[flairs.replace('oauth.','www.'),'GET',true],[flairs+'&extra=1','GET',true]]) {
      await assert.rejects(request(url,{method},deadline,{redditFlairList:flag}));
    }
  } finally { deadline.close(); }
});

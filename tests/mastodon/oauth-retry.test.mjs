import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {D1TestAdapter} from '../data/support.mjs';
import {fixtureResponse} from '../oauth/linkedin-provider-fixture.mjs';
import {createMastodonCipher} from '../../modules/mastodon/cipher.mjs';
import {MastodonStore} from '../../modules/mastodon/store.mjs';
import {MastodonPublishingGrantStore} from '../../modules/mastodon/publishing-grant-store.mjs';
import {configuration,createMastodonFlow,INSTANCE,pkce} from '../../modules/mastodon/oauth.mjs';
import {configuration as publishingConfig,createMastodonPublishingFlow} from '../../modules/mastodon/publishing-oauth.mjs';
import {canRetryMastodon} from '../../modules/mastodon/oauth-start.mjs';

const origin='https://planner.example',start=Date.UTC(2028,0,1);
const oldBinding='a'.repeat(43),newBinding='b'.repeat(43);
const metadata='/.well-known/oauth-authorization-server';
const state=result=>new URL(result.authorizationUrl).searchParams.get('state');

async function setup(t,publishing) {
  const db=new D1TestAdapter();
  t.after(()=>db.sql.close());
  for(const name of ['0009_mastodon_oauth','0010_mastodon_publishing']) {
    db.sql.exec(readFileSync(new URL('../../drizzle/'+name+'.sql',import.meta.url),'utf8'));
  }
  const cipher=await createMastodonCipher(JSON.stringify({activeKeyId:'k1',keys:{k1:Buffer.alloc(32,13).toString('base64')}}));
  const source={siteId:'fixture',siteOrigin:origin,instance:INSTANCE};
  const base={provider:'mastodon',siteId:source.siteId,ownerId:'owner',instance:INSTANCE};
  const config=(publishing?publishingConfig:configuration)(source);
  const profile=new MastodonStore(db,cipher,{...base,scope:'profile',callback:configuration(source).callback});
  const profileRow=publishing?await profile.write(null,{phase:'linked',subject:'123',acct:'studio'}):null;
  const store=publishing?new MastodonPublishingGrantStore(db,cipher,{...base,scope:config.scope,
    callback:config.callback,purpose:'publishing'},profileRow.version):profile;
  const calls=[],actions=[];
  const opts={time:start,allow:true,scopes:config.scope.split(' ')};
  async function transport(request) {
    const path=new URL(request.url).pathname;
    calls.push(path);
    const reply=data=>fixtureResponse(request.url,data);
    if(path===metadata) {
      await opts.onMetadata?.();
      return reply({issuer:INSTANCE,authorization_endpoint:INSTANCE+'/oauth/authorize',token_endpoint:INSTANCE+'/oauth/token',
        app_registration_endpoint:INSTANCE+'/api/v1/apps',scopes_supported:opts.scopes,code_challenge_methods_supported:['S256']});
    }
    if(path==='/api/v1/apps')return reply({client_id:'app',client_secret:'private',redirect_uris:[config.callback],
      scopes:config.scope.split(' '),client_secret_expires_at:Math.floor(start/1000)+301});
    if(path==='/oauth/token')return reply({access_token:'access',scope:config.scope,token_type:'Bearer'});
    if(path==='/api/v1/accounts/verify_credentials')return reply({id:'123',acct:'studio'});
    throw Error('Unexpected request');
  }
  const authorizeAction=async({action})=>{actions.push(action);return opts.allow;};
  const flow=(publishing?createMastodonPublishingFlow:createMastodonFlow)({
    store,config,transport,clock:()=>opts.time,authorizeAction,runtimeEnabled:true
  });
  const first=await flow.begin(oldBinding);
  await flow.complete({state:state(first),binding:oldBinding,error:'access_denied'});
  const row=await store.read();
  assert.equal(row.value.phase,'declined');
  return {opts,store,profile,profileRow,flow,first,row,calls,actions};
}

for (const publishing of [false,true]) {
  const scope=publishing?'publishing':'profile';

  test(scope+' rechecks approval and provider metadata before reusing only the declined app',async t=>{
    const {opts,store,flow,first,row,calls,actions}=await setup(t,publishing);
    await assert.rejects(flow.begin(oldBinding));
    assert.equal(actions.length,1);
    opts.allow=false;
    await assert.rejects(flow.begin(newBinding));
    assert.deepEqual(actions,[actions[0],actions[0]]);
    assert.deepEqual(calls,[metadata,'/api/v1/apps']);
    opts.allow=true;
    const valid=opts.scopes;
    opts.scopes=publishing?['profile']:[];
    await assert.rejects(flow.begin(newBinding));
    assert.deepEqual(await store.read(),row);
    opts.scopes=valid;
    opts.time+=120000;
    const second=await flow.begin(newBinding),pending=await store.read();
    assert.equal(second.expiresAtMs,first.expiresAtMs);
    assert.deepEqual(calls,[metadata,'/api/v1/apps',metadata,metadata]);
    assert.equal(pending.value.clientSecret,row.value.clientSecret);
    for(const field of ['stateHash','bindingHash','verifier'])assert.notEqual(pending.value[field],row.value[field]);
    assert.equal(new URL(second.authorizationUrl).searchParams.get('code_challenge'),await pkce(pending.value.verifier));
    await assert.rejects(flow.complete({state:state(first),binding:oldBinding,code:'old'}));
    assert.equal(actions.length,4);
    opts.allow=false;
    await assert.rejects(flow.complete({state:state(second),binding:newBinding,code:'code'}));
    assert.equal((await store.read()).value.phase,'authorization_outcome_unknown');
    await assert.rejects(flow.begin('c'.repeat(43)));
    assert.equal(actions.length,5);
    assert.equal(calls.length,4);
  });

  test(scope+' cannot reuse a malformed or unconfirmed attempt, including a denial with a token',async t=>{
    const {store,row,opts,flow,calls,actions}=await setup(t,publishing);
    const eligible=record=>canRetryMastodon(record,opts.time,store.profileVersion);
    assert.equal(eligible(row),true);
    for (const patch of [{phase:'pending'},{phase:'registration_outcome_unknown'},{phase:'exchange_outcome_unknown'},
        {accessToken:'token'},{refreshToken:'token'},{scope:'wrong'},{clientId:''},{clientSecret:123},{bindingHash:row.value.stateHash},
        {stateHash:'bad'},{verifier:'bad'},{expiresAtMs:start+300001},{expiresAtMs:start},{profileVersion:987}]) {
      assert.equal(eligible({...row,value:{...row.value,...patch}}),false);
    }
    await store.write(row,{...row.value,accessToken:'unexpected'});
    await assert.rejects(flow.begin(newBinding));
    assert.equal(actions.length,1);
    assert.equal(calls.length,2);
  });

  test(scope+' cannot advance across expiry during preflight or renew a declined attempt',async t=>{
    const {store,row,opts,flow,calls,actions}=await setup(t,publishing);
    opts.onMetadata=()=>{opts.time=row.value.expiresAtMs;};
    await assert.rejects(flow.begin(newBinding));
    assert.deepEqual(await store.read(),row);
    await assert.rejects(flow.begin(newBinding));
    assert.equal(actions.length,2);
    assert.deepEqual(calls,[metadata,'/api/v1/apps',metadata]);
  });

  test(scope+' recovery fencing during metadata lookup prevents a late retry',async t=>{
    const {store,row,opts,flow,calls}=await setup(t,publishing);
    opts.onMetadata=()=>store.write(row,{...row.value,phase:'recovery_pending',recoveryFencedAtMs:opts.time});
    await assert.rejects(flow.begin(newBinding),/STORE_CONFLICT/);
    assert.equal((await store.read()).value.phase,'recovery_pending');
    await assert.rejects(flow.begin(newBinding));
    assert.deepEqual(calls,[metadata,'/api/v1/apps',metadata]);
  });
}

test('the write login must still own its original profile version at the atomic retry and callback claims',async t=>{
  for (const duringRetry of [true,false]) {
    const {store,profile,profileRow,opts,flow,row,calls}=await setup(t,true);
    const change=()=>profile.write(profileRow,{phase:'revoked'});
    if(duringRetry) {
      opts.onMetadata=change;
      await assert.rejects(flow.begin(newBinding),/STORE_CONFLICT/);
      assert.deepEqual(await store.read(),row);
    } else {
      const current=await flow.begin(newBinding);
      await change();
      await assert.rejects(flow.complete({state:state(current),binding:newBinding,code:'code'}),/STORE_CONFLICT/);
      assert.equal((await store.read()).value.phase,'pending');
    }
    assert.deepEqual(calls,[metadata,'/api/v1/apps',metadata]);
  }
});

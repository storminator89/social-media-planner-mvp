import test from 'node:test';
import assert from 'node:assert/strict';
import {createYouTubeDiscoveryConfiguration,createYouTubeOfflineConfiguration,pinYouTubeConfiguration,
  YOUTUBE_DISCOVERY_TARGET} from '../../modules/oauth/youtube-contract.mjs';
import {YouTubeOAuthStateRepository} from '../../modules/oauth/youtube-state-repository.mjs';
import {createYouTubeCipherFromRuntime} from '../../modules/providers/youtube-cipher.mjs';
import {YouTubeCredentialStore} from '../../modules/providers/youtube-credential-store.mjs';
import {D1TestAdapter,config,grant,hash,keyring,opaque} from './support.mjs';

const {siteId,siteOrigin,clientId,redirectUri,expectedChannelId:channel}=config();
const source={siteId,siteOrigin,clientId,redirectUri,accountType:'channel',appConfigVersion:'v1'};
const alternate='UC'+'B'.repeat(22);
const clock=()=>1_000_000;

async function fixture(t){
  const db=new D1TestAdapter();
  t.after(()=>db.sql.close());
  const cipher=await createYouTubeCipherFromRuntime(keyring());
  const discovery=await createYouTubeDiscoveryConfiguration(source);
  const pin=await pinYouTubeConfiguration(discovery,channel);
  const vault=cfg=>new YouTubeCredentialStore(db,{...cfg,cipher,clock});
  const store=vault(discovery);
  const row=(who='alice')=>db.sql.prepare('SELECT * FROM planner_youtube_credentials WHERE owner_id=?').get(who);
  async function begin({who='alice',cfg=discovery,client=store,reauthorize}={}){
    const states=new YouTubeOAuthStateRepository(db,{...cfg,cipher,clock});
    const browser=opaque(),pkceVerifier=opaque();
    const {state,expiresAtMs}=await states.begin(who,browser,{nonceFingerprint:hash(opaque()),pkceVerifier});
    const stateHash=hash(state);
    const info=await client.createInstallTicket(who,{stateHash,expiresAtMs,reauthorize});
    return {info,async checkout(){
      assert.equal((await states.claim(who,state,browser)).pkceVerifier,pkceVerifier);
      const ticket=await client.getInstallTicket(who,stateHash);
      const {expectedChannelId,configFingerprint,contextFingerprint}=cfg;
      const attemptBinding={ownerId:who,siteId,stateHash,expectedChannelId,configFingerprint,contextFingerprint};
      return {ticket,attemptBinding,grant:grant(),...(cfg===discovery?{pinnedConfiguration:pin}:{})};
    }};
  }
  return {db,store,pin,discovery,vault,row,begin};
}

test('first verified grant seals the pin under the exact v1 channel context and consumes the original ticket',async t=>{
  const {db,store,pin,vault,row,begin}=await fixture(t);
  const {info,checkout}=await begin();
  assert.equal((await store.getMetadata('alice')).channelId,null);
  assert.equal(row().expected_channel_id,YOUTUBE_DISCOVERY_TARGET);
  const input=await checkout();
  const saved=store.commitGrant('alice',input);
  input.grant.channelId=alternate;
  input.grant.subject='changed-after-validation';
  const meta=await saved;
  assert.equal(meta.state,'identity_verified');
  assert.equal(meta.channelId,channel);
  assert.equal(meta.connectionId,info.connectionId);
  assert.equal(meta.revision,1);
  assert.equal(meta.authEpoch,1);
  const stored=row();
  assert.equal(stored.expected_channel_id,channel);
  assert.equal(stored.channel_id,channel);
  assert.equal(stored.subject,grant().subject);
  assert.equal(stored.config_fingerprint,config().configFingerprint);
  assert.equal(stored.context_fingerprint,config().contextFingerprint);
  assert.ok(!JSON.stringify(stored).includes(grant().accessToken));
  const ticket=db.sql.prepare('SELECT * FROM planner_youtube_install_tickets').get();
  assert.equal(ticket.status,'committed');
  assert.equal(ticket.expected_channel_id,YOUTUBE_DISCOVERY_TARGET);
  const approved=vault(pin);
  assert.deepEqual(await approved.getMetadata('alice'),meta);
  const access={connectionId:meta.connectionId,authEpoch:meta.authEpoch};
  assert.equal(await approved.withAccessToken('alice',access,(token,ctx)=>
    token===grant().accessToken&&ctx.channelId===channel),true);
  assert.equal((await store.getMetadata('alice')).state,'configuration_changed');
  await assert.rejects(store.withAccessToken('alice',access,()=>true),{code:'CREDENTIAL_NOT_AVAILABLE'});
  await assert.rejects(store.commitGrant('alice',input),{code:'INSTALL_TICKET_INVALID'});
});

test('discovery rejects missing, copied, foreign, or mismatched pins and never persists a credential',async t=>{
  const {store,pin,discovery,row,begin}=await fixture(t);
  const otherClient=await createYouTubeOfflineConfiguration({...source,clientId:'7654321-other.apps.googleusercontent.com',expectedChannelId:channel});
  const otherSite=await createYouTubeOfflineConfiguration({...source,siteId:'another-site',expectedChannelId:channel});
  for(const candidate of [undefined,{...pin},otherClient,otherSite,await pinYouTubeConfiguration(discovery,alternate)]){
    const input=await (await begin()).checkout();
    if(candidate===undefined)delete input.pinnedConfiguration;
    else input.pinnedConfiguration=candidate;
    await assert.rejects(store.commitGrant('alice',input),{code:candidate?.expectedChannelId===alternate?'GRANT_CHANNEL_INVALID':'INSTALL_BINDING_INVALID'});
    assert.equal(row().lifecycle,'empty');
    assert.equal(row().expected_channel_id,YOUTUBE_DISCOVERY_TARGET);
    assert.equal(row().ciphertext,null);
  }
});

test('simultaneous first callbacks pin only the winning channel and cannot replace another owner',async t=>{
  const {db,store,pin,discovery,vault,row,begin}=await fixture(t);
  const first=await (await begin()).checkout(),second=await (await begin()).checkout(),late=await begin();
  const other=await pinYouTubeConfiguration(discovery,alternate);
  second.grant=grant({channelId:alternate});
  second.pinnedConfiguration=other;
  const results=await Promise.allSettled([first,second].map(input=>store.commitGrant('alice',input)));
  assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
  assert.equal(results.find(r=>r.status==='rejected').reason.code,'INSTALL_FENCE_CHANGED');
  const winner=results[0].status==='fulfilled'?pin:other;
  assert.equal(row().expected_channel_id,winner.expectedChannelId);
  assert.equal(row().revision,1);
  assert.equal(db.sql.prepare("SELECT count(*) AS n FROM planner_youtube_install_tickets WHERE status='committed'").get().n,1);
  await assert.rejects(late.checkout(),{code:'INSTALL_NOT_AVAILABLE'});
  await assert.rejects(begin(),{code:'INSTALL_NOT_AVAILABLE'});
  const bob=await (await begin({who:'bob'})).checkout();
  bob.pinnedConfiguration=winner===pin?other:pin;
  bob.grant.channelId=bob.pinnedConfiguration.expectedChannelId;
  await store.commitGrant('bob',bob);
  assert.notEqual(row('bob').expected_channel_id,row().expected_channel_id);
  assert.equal((await vault(winner).getMetadata('alice')).state,'identity_verified');
});

test('disconnect retains the real pin, relink rejects another channel and discovery cannot bypass it',async t=>{
  const {store,pin,vault,begin,row}=await fixture(t);
  const installed=await store.commitGrant('alice',await (await begin()).checkout());
  const client=vault(pin);
  await assert.rejects(store.disconnect('alice',installed.connectionId,1),{code:'DISCONNECT_INPUT_INVALID'});
  const disconnected=await client.disconnect('alice',installed.connectionId,1);
  assert.equal(disconnected.channelId,channel);
  assert.equal(row().channel_id,null);
  assert.equal(row().expected_channel_id,channel);
  const reauthorize={connectionId:installed.connectionId,expectedRevision:disconnected.revision,authEpoch:disconnected.authEpoch};
  await assert.rejects(begin({reauthorize}),{code:'INSTALL_INPUT_INVALID'});
  const relink=()=>begin({client,cfg:pin,reauthorize}).then(p=>p.checkout());
  const mismatch=await relink();
  mismatch.grant.channelId=alternate;
  await assert.rejects(client.commitGrant('alice',mismatch),{code:'GRANT_CHANNEL_INVALID'});
  assert.equal(row().lifecycle,'disconnected');
  const saved=await client.commitGrant('alice',await relink());
  assert.equal(saved.channelId,channel);
  assert.equal(saved.authEpoch,3);
});

test('a pending discovery credential is usable only while empty at revision and epoch zero',async t=>{
  for(const change of ["lifecycle='disconnected'","revision=1","auth_epoch=1"]){
    const {db,store,begin}=await fixture(t);
    const pending=await begin();
    db.sql.exec('UPDATE planner_youtube_credentials SET '+change);
    await assert.rejects(store.getMetadata('alice'),{code:'STORE_RECORD_INVALID'});
    await assert.rejects(pending.checkout(),{code:'INSTALL_NOT_AVAILABLE'});
    await assert.rejects(begin(),{code:'INSTALL_NOT_AVAILABLE'});
  }
});

test('commit rechecks the empty credential and both original discovery records after checkout',async t=>{
  for(const change of ["credentials SET lifecycle='disconnected'","credentials SET revision=1","credentials SET auth_epoch=1",
    "oauth_states SET expected_channel_id='"+channel+"'","install_tickets SET expected_channel_id='"+channel+"'"]){
    const {db,store,begin,row}=await fixture(t);
    const input=await (await begin()).checkout();
    db.sql.exec('UPDATE planner_youtube_'+change);
    await assert.rejects(store.commitGrant('alice',input),{code:'INSTALL_FENCE_CHANGED'});
    assert.equal(row().ciphertext,null);
    assert.equal(row().expected_channel_id,YOUTUBE_DISCOVERY_TARGET);
  }
});

test('transaction failure rolls back the pin and token, lost acknowledgement can be resolved by pinned read',async t=>{
  for(const uncertain of [false,true]){
    const {db,store,begin,pin,vault,row}=await fixture(t);
    const input=await (await begin()).checkout();
    if(uncertain)db.unknownBatch=true;
    else db.failStatement=1;
    await assert.rejects(store.commitGrant('alice',input),{code:'STORE_OUTCOME_UNCERTAIN'});
    await assert.rejects(store.commitGrant('alice',input),{code:'INSTALL_TICKET_INVALID'});
    assert.equal(row().expected_channel_id,uncertain?channel:YOUTUBE_DISCOVERY_TARGET);
    assert.equal(row().ciphertext===null,!uncertain);
    if(uncertain)assert.equal((await vault(pin).getMetadata('alice')).state,'identity_verified');
  }
});

import {BLUESKY_CALLBACK_PATH,BLUESKY_METADATA_PATH,BLUESKY_PUBLISH_SCOPE,blueskyClientMetadata,serveBlueskyMetadata} from './client-metadata.mjs';
import {boundedJSON,hashOAuthState,OAuthHttpError,OAUTH_HTTP_HEADERS,randomBrowserBinding,trustedRequestOwner} from '../oauth/http-primitives.mjs';
import {createMastodonCipher} from '../mastodon/cipher.mjs';
import {blueskyConfiguration} from './publishing-provider.mjs';
import {BLUESKY_ISSUER,blueskyRecordRequest,blueskyToken,newBlueskyProofKey,pushBlueskyAuthorization} from './oauth-protocol.mjs';

const root='/api/providers/bluesky/oauth/';
const methods=new Map([[root+'readiness','GET'],[root+'start','POST'],[BLUESKY_CALLBACK_PATH,'GET'],[root+'disconnect','POST']]);
const uuid=value=>typeof value==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(value);
const opaque=value=>typeof value==='string'&&/^[a-zA-Z0-9_-]{43}$/.test(value);
const nonceTTL=300000;
const maxSession=14*86400000;
const refreshTimeout=30000;
const json=(value,status=200,extra={})=>Response.json(value,{status,headers:{...OAUTH_HTTP_HEADERS,...extra}});
const fail=(code,status)=>json({error:{code}},status);
const cookieName=hash=>'__Host-takt-bluesky-'+hash;
const cookie=(hash,value)=>cookieName(hash)+'='+value+'; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age='+(value?300:0);
function binding(request,hash){
  const source=request.headers.get('Cookie');
  if(!source||source.length>16384)return null;
  const field=cookieName(hash)+'=';
  const matches=source.split(';').map(part=>part.trim()).filter(part=>part.startsWith(field)).map(part=>part.slice(field.length));
  return matches.length===1&&opaque(matches[0])?matches[0]:null;
}

function redirect(site,outcome,hash){
  return new Response(null,{status:303,headers:{...OAUTH_HTTP_HEADERS,Location:site+'/?bluesky='+outcome+'#connections',
    ...(hash?{'Set-Cookie':cookie(hash,'')}:{})}});
}

async function runtime(env,site,owner,transport,clock){
  const client=blueskyClientMetadata(env);
  // A working, pinned legacy setup must never switch identities implicitly.
  if(!client||client.redirect_uris[0]!==site+BLUESKY_CALLBACK_PATH||blueskyConfiguration(env,owner,site)||
     typeof transport!=='function'||!env.DB?.prepare)return null;
  let cipher;
  try{cipher=await createMastodonCipher(env.TAKT_BLUESKY_KEYRING_JSON);}catch{return null;}
  const query=(sql,...params)=>env.DB.prepare(sql).bind(...params);
  // Reuse the aggregate AEAD with a distinct keyring, provider and purpose.
  const context=(purpose,...binding)=>['takt-bluesky-v1',site,owner,client.client_id,client.scope,BLUESKY_ISSUER,purpose,...binding];
  const sessionContext=row=>context('session',row.connection_id,row.expires_at_ms);
  const publishingEnabled=client.scope===BLUESKY_PUBLISH_SCOPE;
  async function current(){
    const row=await query('SELECT * FROM bluesky_oauth_credentials WHERE site_origin=? AND owner_id=?',site,owner).first();
    if(!row)return {stage:'ready',connection:null,revision:0};
    const revision=row.revision;
    if(!Number.isSafeInteger(revision)||revision<1||revision===Number.MAX_SAFE_INTEGER)throw Error('INVALID_CONNECTION');
    if(!row.connection_id||row.client_id!==client.client_id||row.scope!==client.scope)return {stage:'ready',connection:null,revision};
    const session=await cipher.open(sessionContext(row),revision,row.envelope);
    const expiresAtMs=row.expires_at_ms;
    if(!uuid(row.connection_id)||!Number.isSafeInteger(expiresAtMs))throw Error('INVALID_CONNECTION');
    const expired=expiresAtMs<=clock()||row.refresh_claim_ms!==null&&row.refresh_claim_ms+refreshTimeout<=clock();
    const connection={id:row.connection_id,revision,label:'@'+session.handle,expiresAtMs};
    return {stage:expired?'expired':'linked',revision,connection,session,row};
  }

  async function begin(){
    const {revision,stage}=await current();
    if(stage==='linked')return fail('BLUESKY_ALREADY_LINKED',409);
    const state=randomBrowserBinding(),browser=randomBrowserBinding(),verifier=randomBrowserBinding();
    const [stateHash,browserHash,key]=await Promise.all([hashOAuthState(state),hashOAuthState(browser),newBlueskyProofKey()]);
    const now=clock(),expiresAtMs=now+nonceTTL;
    await query('DELETE FROM bluesky_oauth_states WHERE site_origin=? AND owner_id=? AND expires_at_ms<=?',site,owner,now).run();
    const bind=context('attempt',stateHash,browserHash,expiresAtMs);
    const envelope=await cipher.seal(bind,revision,{key,verifier});
    const inserted=await query(`INSERT INTO bluesky_oauth_states
      (site_origin,owner_id,state_hash,browser_hash,expected_revision,expires_at_ms,envelope)
      SELECT ?,?,?,?,?,?,? WHERE (SELECT COUNT(*) FROM bluesky_oauth_states WHERE site_origin=? AND owner_id=?)<5`,
    site,owner,stateHash,browserHash,revision,expiresAtMs,envelope,site,owner).run();
    if(inserted.meta.changes!==1)return fail('BLUESKY_STATE_LIMIT',429);
    const auth=await pushBlueskyAuthorization({transport,clock,client,state,verifier,key});
    const sealed=await cipher.seal(bind,revision,{key,verifier,nonce:auth.nonce});
    const updated=await query(`UPDATE bluesky_oauth_states SET envelope=? WHERE site_origin=? AND owner_id=? AND state_hash=? AND expires_at_ms>?`,
      sealed,site,owner,stateHash,clock()).run();
    if(updated.meta.changes!==1)return fail('BLUESKY_STATE_EXPIRED',409);
    return json({authorizationUrl:auth.authorizationUrl,expiresAtMs:Math.min(expiresAtMs,auth.expiresAtMs)},200,
      {'Set-Cookie':cookie(stateHash,browser)});
  }

  async function complete(request,url){
    const params=url.searchParams;
    const mode=request.headers.get('Sec-Fetch-Mode'),dest=request.headers.get('Sec-Fetch-Dest');
    if((mode&&mode!=='navigate')||(dest&&dest!=='document')||url.hash||url.href.length>8192||
       !opaque(params.get('state'))||params.get('iss')!==BLUESKY_ISSUER||params.size!==new Set(params.keys()).size||
       [...params.keys()].some(field=>!['iss','code','state','error','error_description','error_uri'].includes(field))||
       (params.has('code')?(params.size!==3||!/^[\x21-\x7e]{1,2048}$/.test(params.get('code'))):!params.has('error')))return redirect(site,'failed');
    const stateHash=await hashOAuthState(params.get('state'));
    const browser=binding(request,stateHash);
    if(!browser)return redirect(site,'failed');
    const browserHash=await hashOAuthState(browser);
    const row=await query(`DELETE FROM bluesky_oauth_states WHERE site_origin=? AND owner_id=? AND state_hash=? AND browser_hash=?
      AND expires_at_ms>? AND expected_revision=COALESCE((SELECT revision FROM bluesky_oauth_credentials WHERE site_origin=? AND owner_id=?),0)
      RETURNING *`,site,owner,stateHash,browserHash,clock(),site,owner).first();
    if(!row)return redirect(site,'failed');
    if(params.has('error'))return redirect(site,params.get('error')==='access_denied'?'cancelled':'failed',stateHash);
    try{
      const ctx=context('attempt',stateHash,browserHash,row.expires_at_ms);
      const {key,verifier,nonce}=await cipher.open(ctx,row.expected_revision,row.envelope);
      if(!nonce)throw Error('INCOMPLETE_ATTEMPT');
      const now=clock();
      const session=await blueskyToken({transport,clock,client,key,nonce,verifier,code:params.get('code')});
      const credential={connection_id:crypto.randomUUID(),expires_at_ms:publishingEnabled&&session.refreshToken?now+maxSession:session.accessExpiresAtMs};
      const envelope=await cipher.seal(sessionContext(credential),row.expected_revision+1,session);
      const installed=await query(`INSERT INTO bluesky_oauth_credentials
        (site_origin,owner_id,client_id,scope,revision,connection_id,expires_at_ms,envelope)
        SELECT ?,?,?,?,?,?,?,? WHERE ?>? AND ?=COALESCE((SELECT revision FROM bluesky_oauth_credentials WHERE site_origin=? AND owner_id=?),0)
        ON CONFLICT(site_origin,owner_id) DO UPDATE SET client_id=excluded.client_id,scope=excluded.scope,revision=excluded.revision,
          connection_id=excluded.connection_id,expires_at_ms=excluded.expires_at_ms,envelope=excluded.envelope,refresh_claim_ms=NULL`,
      site,owner,client.client_id,client.scope,row.expected_revision+1,credential.connection_id,credential.expires_at_ms,envelope,
      row.expires_at_ms,clock(),row.expected_revision,site,owner).run();
      return redirect(site,installed.meta.changes===1?'linked':'failed',stateHash);
    }catch{return redirect(site,'failed',stateHash);}
  }

  async function disconnect(body){
    if(Object.keys(body).sort().join(',')!=='connectionId,revision'||!uuid(body.connectionId)||
       !Number.isSafeInteger(body.revision)||body.revision<1)return fail('INVALID_REQUEST',400);
    const result=await query(`UPDATE bluesky_oauth_credentials SET connection_id=NULL,revision=revision+1,expires_at_ms=NULL,
      envelope=NULL,refresh_claim_ms=NULL WHERE site_origin=? AND owner_id=? AND client_id=? AND scope=? AND connection_id=? AND revision=?`,
    site,owner,client.client_id,client.scope,body.connectionId,body.revision).run();
    return result.meta.changes===1?new Response(null,{status:204,headers:OAUTH_HTTP_HEADERS}):fail('BLUESKY_CONNECTION_CHANGED',409);
  }

  async function publicationSession(connectionId){
    const {stage,session,row,revision}=await current();
    if(stage!=='linked'||row.connection_id!==connectionId||row.refresh_claim_ms!==null)throw Error('CONNECTION_CHANGED');
    if(session.accessExpiresAtMs>clock()+30000)return session;
    if(!session.refreshToken)throw Error('TOKEN_EXPIRED');
    // A refresh token is single-use. Fence it permanently on an uncertain
    // provider outcome. A new login can replace the grant after the timeout.
    const now=clock();
    const claimed=await query(`UPDATE bluesky_oauth_credentials SET refresh_claim_ms=? WHERE site_origin=? AND owner_id=?
      AND connection_id=? AND revision=? AND envelope=? AND refresh_claim_ms IS NULL`,
    now,site,owner,connectionId,revision,row.envelope).run();
    if(claimed.meta.changes!==1)throw Error('REFRESH_CONFLICT');
    const next=await blueskyToken({transport,clock,client,key:session.key,nonce:session.nonce,previous:session});
    if(!next.refreshToken)row.expires_at_ms=Math.min(row.expires_at_ms,next.accessExpiresAtMs);
    const envelope=await cipher.seal(sessionContext(row),revision,next);
    const saved=await query(`UPDATE bluesky_oauth_credentials SET envelope=?,expires_at_ms=?,refresh_claim_ms=NULL
      WHERE site_origin=? AND owner_id=? AND connection_id=? AND revision=? AND refresh_claim_ms=? AND expires_at_ms>?`,
    envelope,row.expires_at_ms,site,owner,connectionId,revision,now,clock()).run();
    if(saved.meta.changes!==1)throw Error('REFRESH_CONFLICT');
    return next;
  }

  return {current,begin,complete,disconnect,publishingEnabled,publicationSession};
}

// Reading the public feed needs a verified DID, never a signing session.
export async function blueskyAnalyticsIdentity(env,{owner,siteOrigin,transport,clock}){
  const legacy=blueskyConfiguration(env,owner,siteOrigin);
  if(legacy)return {canReply:true,subject:legacy.did,label:'@'+legacy.handle,version:[legacy.pds]};
  const auth=await runtime(env,siteOrigin,owner,transport,clock);
  const state=await auth?.current();
  if(state?.stage!=='linked')return null;
  return {canReply:auth.publishingEnabled===true&&env.TAKT_BLUESKY_OAUTH_PUBLISHING_ENABLED==='true',subject:state.session.did,label:state.connection.label,version:[state.connection.id,state.revision]};
}

export async function blueskyOAuthPublishing(env,{owner,site,transport,clock}){
  if(env.TAKT_BLUESKY_OAUTH_PUBLISHING_ENABLED!=='true')return null;
  const auth=await runtime(env,site,owner,transport,clock);
  if(!auth?.publishingEnabled)return null;
  const {stage,session,connection}=await auth.current();
  if(stage!=='linked')return null;
  const config={did:session.did,pds:session.pds,handle:session.handle,oauthConnectionId:connection.id};
  return {config,
    signIn:()=>auth.publicationSession(connection.id),
    post:(token,endpoint,contentType,body)=>blueskyRecordRequest({transport,clock,session:token,endpoint,contentType,body})};
}

export async function handleBlueskyOAuth(request,env={}, {transport,clock=Date.now}={}){
  const url=new URL(request.url);
  if(url.pathname===BLUESKY_METADATA_PATH)return serveBlueskyMetadata(request,env);
  const method=methods.get(url.pathname);
  if(!method)return null;
  if(request.method!==method)return fail('METHOD_NOT_ALLOWED',405);
  const callback=url.pathname===BLUESKY_CALLBACK_PATH,readiness=url.pathname===root+'readiness';
  try{
    const owner=trustedRequestOwner(request),origin=request.headers.get('Origin');
    if((origin&&origin!==url.origin)||!callback&&['same-site','cross-site'].includes(request.headers.get('Sec-Fetch-Site')))return fail('CROSS_ORIGIN_REQUEST',403);
    if(!callback&&(url.search||url.hash))return fail('INVALID_REQUEST',400);
    if(method==='POST'){
      if(origin!==url.origin||request.headers.get('X-Planner-Request')!=='1')return fail('CROSS_ORIGIN_REQUEST',403);
      if(!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(request.headers.get('Content-Type')??''))return fail('JSON_REQUIRED',415);
    }
    const auth=await runtime(env,url.origin,owner,transport,clock);
    if(!auth)return readiness?json({provider:'bluesky',stage:'not_configured',connection:null,publishingEnabled:false}):fail('BLUESKY_NOT_CONFIGURED',503);
    if(callback)return await auth.complete(request,url);
    if(readiness){
      const {stage,connection}=await auth.current();
      return json({provider:'bluesky',stage,connection,publishingEnabled:auth.publishingEnabled});
    }
    const body=await boundedJSON(request);
    if(url.pathname===root+'disconnect')return await auth.disconnect(body);
    if(Object.keys(body).length)return fail('INVALID_REQUEST',400);
    return await auth.begin();
  }catch(error){
    if(error instanceof OAuthHttpError)return fail(error.code,error.status);
    return callback?redirect(url.origin,'failed'):fail('BLUESKY_UNAVAILABLE',503);
  }
}

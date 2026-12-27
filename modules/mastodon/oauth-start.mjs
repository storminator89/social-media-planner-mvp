import {MastodonPreflightError} from './diagnostics.mjs';
import {createDeadline} from '../oauth/deadline.mjs';
import {randomBrowserBinding as random,hashOAuthState as hash} from '../oauth/http-primitives.mjs';

const instance='https://kanoa.de';
const lifetime=300000;
const secret=value=>typeof value==='string' && /^[A-Za-z0-9._~+/-]{1,4096}$/.test(value);
const opaque=value=>typeof value==='string' && /^[A-Za-z0-9_-]{43}$/.test(value);
const digest=value=>typeof value==='string' && /^[a-f0-9]{64}$/.test(value);
const live=(expires,now)=>Number.isSafeInteger(now) && now>=0 && Number.isSafeInteger(expires) &&
  expires>=lifetime && expires>now && expires-now<=lifetime;
function requireValue(value,code) { if (!value) throw Error(code); }

// Only a successfully decrypted, complete denial carries a reusable app. The encrypted
// envelope is already authenticated against site, owner, instance, scope, callback and version.
export function canRetryMastodon(row,now,profileVersion) {
  const v=row?.value;
  if (v?.phase!=='declined' || !Number.isSafeInteger(row.version) || row.version<3 ||
      row.version>=Number.MAX_SAFE_INTEGER || !live(v.expiresAtMs,now)) return false;
  const pinned=profileVersion!==undefined;
  if (pinned && (!Number.isSafeInteger(profileVersion) || profileVersion<1 || profileVersion!==v.profileVersion)) return false;
  const fields='bindingHash,clientId,clientSecret,expiresAtMs,phase,'+(pinned?'profileVersion,':'')+'stateHash,verifier';
  return Object.keys(v).sort().join(',')===fields && secret(v.clientId) && secret(v.clientSecret) &&
    digest(v.stateHash) && digest(v.bindingHash) && v.stateHash!==v.bindingHash && opaque(v.verifier);
}

export function remainingCookieSeconds(expiresAtMs,now) {
  requireValue(live(expiresAtMs,now),'ATTEMPT_EXPIRED');
  return Math.ceil((expiresAtMs-now)/1000);
}

// A new browser gesture must pass the same permission and metadata checks even
// when the instance has already registered the app for this attempt.
export async function beginMastodon({config,store,clock,permit,call,post,pkce,binding,publishing}) {
  requireValue(opaque(binding),'BINDING_INVALID');
  const scope=publishing?'profile write:statuses':'profile';
  const action=publishing?'register_separate_publishing_application_and_start':'register_application_and_start';
  const profileVersion=publishing?store.profileVersion:undefined;
  const d=createDeadline(15000);
  let stage='storage_read',writing=false;
  try {
    let row=await d.run(store.read());
    const retry=canRetryMastodon(row,clock(),profileVersion);
    requireValue(!row || ['revoked','recovered'].includes(row.value.phase) || retry,'ATTEMPT_ALREADY_EXISTS');
    const bindingHash=await d.run(hash(binding));
    if (retry) {
      const ctx=store.context;
      requireValue(ctx.provider==='mastodon' && ctx.siteId===config.siteId && ctx.instance===instance &&
        config.instance===instance && config.scope===scope && ctx.scope===scope && ctx.callback===config.callback &&
        ctx.purpose===(publishing?'publishing':undefined) && row.value.bindingHash!==bindingHash,'ATTEMPT_INVALID');
    }
    const originalExpiry=retry?row.value.expiresAtMs:undefined;
    stage='authorization';
    await permit(action,d,originalExpiry);
    if (retry) requireValue(live(originalExpiry,clock()),'ATTEMPT_EXPIRED');
    stage='metadata';
    const metadata=await call('/.well-known/oauth-authorization-server',{method:'GET'},d);
    requireValue([instance,instance+'/'].includes(metadata.issuer) && metadata.authorization_endpoint===instance+'/oauth/authorize' &&
      metadata.token_endpoint===instance+'/oauth/token' && metadata.app_registration_endpoint===instance+'/api/v1/apps' &&
      Array.isArray(metadata.scopes_supported) && metadata.scopes_supported.every(v=>typeof v==='string') &&
      scope.split(' ').every(s=>metadata.scopes_supported.includes(s)) && Array.isArray(metadata.code_challenge_methods_supported) &&
      metadata.code_challenge_methods_supported.every(v=>typeof v==='string') &&
      metadata.code_challenge_methods_supported.includes('S256'),'REQUIRED_CAPABILITY_UNAVAILABLE');

    let clientId,clientSecret,expiresAtMs;
    if (retry) {
      ({clientId,clientSecret,expiresAtMs}=row.value);
    } else {
      // A failure after the reservation must never lead to a second registration.
      writing=true;
      row=await d.run(store.write(row,{phase:'registration_outcome_unknown',createdAtMs:clock()}));
      const app=await call('/api/v1/apps',post({client_name:publishing?'Takt – Beiträge':'Takt – Profil',
        redirect_uris:config.callback,scopes:scope,website:config.siteOrigin}),d);
      expiresAtMs=clock()+lifetime;
      requireValue(secret(app.client_id) && secret(app.client_secret) && Array.isArray(app.scopes) &&
        app.scopes.join(' ')===scope && Array.isArray(app.redirect_uris) && app.redirect_uris.length===1 &&
        app.redirect_uris[0]===config.callback && (app.client_secret_expires_at===0 ||
          Number.isSafeInteger(app.client_secret_expires_at) && app.client_secret_expires_at*1000>expiresAtMs),'APPLICATION_RESPONSE_INVALID');
      clientId=app.client_id;
      clientSecret=app.client_secret;
    }

    const state=random(),verifier=random();
    const [stateHash,challenge]=await d.run(Promise.all([hash(state),pkce(verifier)]));
    requireValue(live(expiresAtMs,clock()),'ATTEMPT_EXPIRED');
    requireValue(!retry || stateHash!==row.value.stateHash && verifier!==row.value.verifier,'ATTEMPT_INVALID');
    writing=true;
    await d.run(store.write(row,{phase:'pending',clientId,clientSecret,stateHash,bindingHash,verifier,expiresAtMs,
      ...(profileVersion!==undefined && {profileVersion})}));
    // The profile authorization starts a session. The separate write consent can use it.
    const url=new URL(instance+'/oauth/authorize');
    url.search=new URLSearchParams({response_type:'code',client_id:clientId,redirect_uri:config.callback,scope,state,
      code_challenge:challenge,code_challenge_method:'S256',...(!publishing && {force_login:'true'})});
    d.check();
    requireValue(live(expiresAtMs,clock()),'ATTEMPT_EXPIRED');
    return {authorizationUrl:url.href,expiresAtMs};
  } catch (error) {
    if (!writing) throw new MastodonPreflightError(stage,error);
    throw error;
  } finally { d.close(); }
}

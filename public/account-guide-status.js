import {guideOrigin} from './account-guide-addresses.js';
import {readMetaReadiness} from './meta-auth.js';
import {normalizeLinkedInReadiness,offersLinkedInLogin} from './linkedin-connection.js';
import {normalizeYouTubeReadiness,offersYouTubeLogin} from './youtube-connection.js';
import {normalizeXReadiness} from './x-connection.js';
import {socialIds} from './social-accounts.js';
import {canStartMastodonProfile,canStartMastodonPublishing} from './mastodon-account.js';
import {isMastodonAccount} from './mastodon-status.js';

const positive=value=>Number.isSafeInteger(value)&&value>0;
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const handle=value=>typeof value==='string'&&value.length<=253&&
  /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(value);

function pending(snapshot){
  if(['idle','loading','starting'].includes(snapshot?.phase))return 'loading';
  return snapshot?.phase==='ready'?null:'unknown';
}

function videoStatus(id,snapshot,now){
  const waiting=pending(snapshot);
  if(waiting)return waiting;
  if(snapshot.operation&&snapshot.operation!=='idle')return 'loading';
  const youtube=id==='youtube';
  const status=(youtube?normalizeYouTubeReadiness:normalizeLinkedInReadiness)(snapshot.readiness);
  const {stage,capabilities,blockerCodes,connection}=status;
  if(stage==='not_configured')return 'setup';
  if(status.mediaUnavailable)return 'storage';
  if(stage==='expired'||stage==='linked'&&connection.expiresAtMs<=now)return 'renew';
  const blocked=blockerCodes.includes(youtube?'PRIVATE_UPLOAD_DISABLED':'PUBLISHING_DISABLED');
  if((youtube?offersYouTubeLogin:offersLinkedInLogin)(status))return blocked?'profile':'login';
  if(stage==='disconnected')return 'setup';
  if(stage!=='linked'||!connection.revision||!status.canDisconnect||!capabilities.accountVerification||
      !capabilities.callback||!capabilities.tokenExchange||
      blockerCodes.some(code=>!['TOKEN_REFRESH_UNAVAILABLE','PUBLISHING_DISABLED','PRIVATE_UPLOAD_DISABLED'].includes(code)))return 'unknown';
  // A private upload already permits the YouTube review. Public visibility
  // still requires a separate choice and may remain disabled.
  return (youtube?capabilities.privateUpload:capabilities.publishing)?'ready':'profile';
}

function xProfile(snapshot,now){
  const waiting=pending(snapshot);
  if(waiting)return waiting;
  if(snapshot.operation&&snapshot.operation!=='idle')return 'loading';
  const status=normalizeXReadiness(snapshot.readiness);
  if(status.stage==='not_configured')return 'setup';
  if(!status.profileOnly||status.blockerCodes.some(code=>code!=='PUBLISHING_DISABLED'))return 'unknown';
  if(status.stage==='expired'||status.connected&&status.connection.expiresAtMs<=now)return 'renew';
  return status.connected?'profile':status.canStart?'login':'unknown';
}

// Social controllers have already validated the response (including the
// Instagram subject) and stripped it down to the display grant.
function socialStatus(id,snapshot,now){
  const waiting=pending(snapshot);
  if(waiting)return waiting;
  if(snapshot.operation?.id===id)return 'loading';
  const account=snapshot.accounts?.[id];
  if(!account)return 'unknown';
  const {stage,connection,publishingEnabled,mediaUnavailable}=account;
  if((publishingEnabled!==undefined||id==='instagram'||id==='bluesky')&&typeof publishingEnabled!=='boolean')return 'unknown';
  if(mediaUnavailable!==undefined){
    return mediaUnavailable===true&&publishingEnabled===false&&['instagram','tiktok','pinterest'].includes(id)&&
      ['ready','linked','expired'].includes(stage)?'storage':'unknown';
  }
  // The shared endpoint can report the requested write scope even when
  // credentials are missing. Direct endpoints explicitly disable the scope.
  if(stage==='not_configured'&&connection===null)return publishingEnabled&&!socialIds.includes(id)?'unknown':'setup';
  if(stage==='ready'&&connection===null)return publishingEnabled?'login':'profile';
  if(!['linked','expired'].includes(stage)||!connection)return 'unknown';
  const {id:grant,revision,expiresAtMs,label,canRefresh}=connection;
  if(typeof grant!=='string'||!uuid.test(grant)||!positive(revision)||!positive(expiresAtMs)||
     typeof label!=='string'||!label.trim()||label.length>255||/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/u.test(label)||
     id==='instagram'&&!/^@[A-Za-z0-9._]{1,30}$/.test(label)||
     id==='bluesky'&&(!label.startsWith('@')||!handle(label.slice(1)))||
     canRefresh!==undefined&&typeof canRefresh!=='boolean'||canRefresh&&stage==='linked'&&publishingEnabled)return 'unknown';
  if(stage==='expired'||expiresAtMs<=now)return 'renew';
  return publishingEnabled?'ready':'profile';
}

function blueskyStatus({social,bluesky},now){
  const oauth=social?.bluesky;
  const state=socialStatus('bluesky',oauth,now);
  if(state!=='setup')return state;
  // Only an explicitly disabled OAuth route permits a pinned app password.
  const waiting=pending(bluesky);
  if(waiting)return waiting;
  if(bluesky.handle===null)return 'setup';
  return handle(bluesky.handle)?'ready':'unknown';
}

function mastodonStatus({mastodon,mastodonLogin}){
  const waiting=pending(mastodon);
  if(waiting)return waiting;
  if(mastodonLogin?.error)return 'unknown';
  if(mastodonLogin?.busy)return 'loading';
  const profile=mastodon.state;
  if(profile?.phase==='not_configured')return 'setup';
  if(canStartMastodonProfile(mastodon)&&(profile.canStart===undefined||profile.canStart===true))return 'login';
  if(profile?.phase!=='linked'||!isMastodonAccount(profile.account)||
      profile.canStart||!Number.isSafeInteger(profile.verifiedAtMs)||profile.verifiedAtMs<0)return 'unknown';
  const grant=mastodonLogin?.publishing;
  if(!grant)return 'loading';
  if(grant.expired||grant.accountMismatch||grant.profileRequired||grant.recoveryPending||grant.recoveryReady)return 'unknown';
  if(canStartMastodonPublishing(mastodon,grant))return 'profile';
  return grant.phase==='linked'&&grant.account===profile.account&&!grant.canStart&&grant.canPublish!==false?'ready':'unknown';
}

function metaReadiness(readiness){
  // The controller drops the envelope after its first validation. Restore
  // those two constants only, without spreading unrelated data into the guide.
  const value={schemaVersion:1,provider:'meta'};
  for(const key of ['schemaVersion','provider','stage','canStart','canDisconnect','publishingEnabled','connection',
    'accountSelection','directInstagram','instagramPublishingEnabled','instagramDiscoveryEnabled',
    'instagramUpgradeEnabled','instagramUpgradePending','instagramMediaUnavailable']){
    if(Object.hasOwn(readiness,key))value[key]=readiness[key];
  }
  return readMetaReadiness(value);
}

function pageStatus(instagram,snapshot,status,now){
  const {stage,connection}=status;
  if(stage==='not_configured')return 'setup';
  if(instagram&&status.instagramMediaUnavailable)return 'storage';
  if(snapshot.phase==='choose'){
    if(!status.canStart||!status.accountSelection||!positive(snapshot.expiresAtMs)||snapshot.expiresAtMs<=now)return 'unknown';
    if(instagram&&snapshot.hasInstagramTarget!==true)return snapshot.hasInstagramTarget===false?'setup':'unknown';
    return 'choose';
  }
  if(stage==='expired'||connection&&connection.expiresAtMs<=now)return 'renew';
  if(instagram&&status.instagramUpgradePending)return 'afterFacebook';
  if(instagram&&snapshot.upgradeError)return 'unknown';
  if(instagram&&!status.instagramDiscoveryEnabled&&!status.instagramPublishingEnabled&&
      !status.instagramUpgradeEnabled&&!connection?.instagramAccountId)return 'setup';
  if(instagram&&status.instagramUpgradeEnabled)return 'login';
  if(!status.publishingEnabled)return 'profile';
  if(status.canStart)return 'login';
  if(instagram&&!status.instagramPublishingEnabled)return 'profile';
  return stage==='linked'?'ready':'unknown';
}

// Resolve only from the snapshots used to draw Connections. Never return the
// input, a grant reference, a label or a URL, even on a failed status check.
export function guideStatus(id,options,now=Date.now()){
  let route=id==='instagram'?'unknown':'direct';
  const result=state=>id==='x'?{state:'manual',route,profileState:state}:{state,route};
  try{
    if(!guideOrigin(options?.siteOrigin)||!Number.isSafeInteger(now)||now<0)return result('unknown');
    if(['loading','idle'].includes(options.phase))return result('loading');
    if(options.phase==='error')return result('unknown');
    if(id==='x')return result(xProfile(options.x,now));
    if(id==='linkedin'||id==='youtube')return result(videoStatus(id,options[id],now));
    if(id==='mastodon')return result(mastodonStatus(options));
    if(id==='bluesky')return result(blueskyStatus(options,now));
    if(socialIds.includes(id))return result(socialStatus(id,options.social,now));
    if(id==='facebook'||id==='instagram'){
      const {meta,social}=options;
      const waiting=pending(meta);
      // A failure reading Facebook must not hide an independently verified
      // Instagram login. A disabled direct route alone says nothing about Pages.
      if(id==='instagram'&&meta?.phase==='error'){
        const state=socialStatus(id,social?.instagram,now);
        if(['ready','profile','renew','storage','login'].includes(state)){
          route='direct';
          return result(state);
        }
      }
      if(meta?.phase!=='choose'&&waiting)return result(waiting);
      const status=metaReadiness(meta.readiness);
      if(id==='instagram'){
        if(!status.directInstagram&&status.stage==='not_configured')return result('setup');
        route=status.directInstagram?'direct':'facebook';
        if(status.directInstagram)return result(socialStatus(id,social?.instagram,now));
      }
      return result(pageStatus(id==='instagram',meta,status,now));
    }
  }catch{ /* Inconsistent snapshots cannot establish publication rights. */ }
  return result('unknown');
}

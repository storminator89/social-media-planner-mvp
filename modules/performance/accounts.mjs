import {blueskyAnalyticsIdentity} from '../bluesky/oauth-http.mjs';
import {MastodonPublishingGrantStore} from '../mastodon/publishing-grant-store.mjs';
import {configuration,INSTANCE,SCOPE} from '../mastodon/publishing-oauth.mjs';
import {MastodonStore} from '../mastodon/store.mjs';
import {createMastodonCipher} from '../mastodon/cipher.mjs';
import {getInsightsGrant} from '../oauth/social-http.mjs';
import {publishingRuntime} from '../social/linkedin.mjs';
import {organizations,pageHeaders} from '../social/linkedin-pages.mjs';
import {ownerConfiguration} from '../youtube/http-router.mjs';
import {readYouTubeRuntimeConfiguration} from '../youtube/runtime-config.mjs';
import {createYouTubeCipherFromRuntime} from '../providers/youtube-cipher.mjs';
import {YouTubeCredentialStore} from '../providers/youtube-credential-store.mjs';
import {readXRuntime} from '../oauth/x/http-router.mjs';
import {hostedXPolicy} from '../oauth/x/access-policy.mjs';
import {ownerContext} from '../oauth/x/contract.mjs';
import {XOAuthStore} from '../oauth/x/store.mjs';

export const channels=['bluesky','mastodon','youtube','linkedin','reddit','pinterest','threads','tiktok','x'];
const bearer=token=>{
  if(!token)throw Error('Missing grant');
  return {Authorization:'Bearer '+token};
};

async function youtube(env,{siteOrigin,owner,clock}){
  const settings=await readYouTubeRuntimeConfiguration(env);
  if(!settings.ready||settings.configuration.siteOrigin!==siteOrigin)return null;
  const config=await ownerConfiguration(env.DB,owner,settings.configuration);
  const cipher=await createYouTubeCipherFromRuntime({TAKT_TOKEN_KEYRING_JSON:settings.keyringSource});
  const {siteId,configFingerprint,contextFingerprint,expectedChannelId}=config;
  const store=new YouTubeCredentialStore(env.DB,{siteId,provider:'youtube',configFingerprint,contextFingerprint,expectedChannelId,cipher,clock});
  const {state,channelId,connectionId,authEpoch,revision,replyAccess}=await store.getMetadata(owner);
  if(state!=='identity_verified'||!channelId||channelId!==expectedChannelId)return null;
  return {canReply:replyAccess===true&&env.TAKT_YOUTUBE_REPLIES_ENABLED==='true',siteId,subject:channelId,version:[connectionId,authEpoch,revision],label:'YouTube',
    headers:()=>store.withAccessToken(owner,{connectionId,authEpoch},bearer)};
}

async function mastodon(env,{siteOrigin,owner,clock,community}){
  if(env.TAKT_MASTODON_OWNER_ID!==owner||!env.TAKT_MASTODON_CONFIGURATION||
      env.TAKT_MASTODON_ENABLED!=='true')return null;
  const config=configuration(JSON.parse(env.TAKT_MASTODON_CONFIGURATION));
  if(siteOrigin!==config.siteOrigin)return null;
  const cipher=await createMastodonCipher(env.TAKT_MASTODON_KEYRING_JSON);
  const base={provider:'mastodon',siteId:config.siteId,ownerId:owner,instance:INSTANCE};
  const profile=await new MastodonStore(env.DB,cipher,{...base,callback:siteOrigin+'/api/providers/mastodon/oauth/callback',scope:'profile'}).read();
  const g=profile?.value;
  if(g?.phase!=='linked'||!/^\d{1,40}$/.test(g.subject)||!/^\w{1,100}$/.test(g.acct)||
      (g.expiresAt!=null&&g.expiresAt<=clock()))return null;
  const identity={subject:g.subject,label:'@'+g.acct,version:[profile.version],siteId:config.siteId};
  if(community&&env.TAKT_MASTODON_PUBLISHING_ENABLED==='true'){
    const context={...base,callback:config.callback,scope:SCOPE,purpose:'publishing'};
    const row=await new MastodonPublishingGrantStore(env.DB,cipher,context,profile.version).read().catch(()=>null);
    const v=row?.value;
    if(v?.phase==='linked'&&v.purpose==='publishing'&&v.scope===SCOPE&&v.subject===g.subject&&(v.profileVersion==null||v.profileVersion===profile.version)&&
       v.accessToken&&(v.expiresAt==null||v.expiresAt>clock())){
      return {...identity,canReply:true,version:[profile.version,row.version],headers:()=>bearer(v.accessToken)};
    }
  }
  return identity;
}

async function xAccount(env,{siteOrigin,owner,clock,community}){
  if((community?env.TAKT_X_REPLIES_ENABLED:env.TAKT_X_ANALYTICS_ENABLED)!=='true')return null;
  const runtime=await readXRuntime(env,{profileOnly:true});
  if(!runtime)return null;
  const config=runtime.configuration;
  const path='/api/providers/community/comments';
  const allow=await hostedXPolicy(env,config,owner,new URL(community?path:'/api/providers/performance',siteOrigin));
  const write=community&&await hostedXPolicy(env,config,owner,new URL(path+'/reply',siteOrigin));
  if(!allow)return null;
  const context=await ownerContext(config,owner);
  const store=new XOAuthStore(env.DB,{configuration:config,cipher:runtime.cipher});
  async function current(){
    if(!allow({context,action:community?'read_x_replies':'read_x_performance',scopes:config.scopes}))return null;
    const {row,doc}=await store.read(context);
    const c=doc?.connection;
    if(!c||row.state!=='active'||c.state!=='active'||c.id!==row.connection_id||c.revision!==row.revision)return null;
    store.validateGrant(c.grant,clock());
    return c;
  }
  const c=await current();
  if(!c)return null;
  return {siteId:config.siteId,canReply:!!write&&write({context,action:'send_x_reply',scopes:config.scopes}),
    subject:c.grant.subject,label:'@'+c.grant.username,version:[c.id,c.revision],async headers(){
    const active=await current();
    if(!active||active.id!==c.id||active.revision!==c.revision)throw Error('Changed grant');
    return bearer(active.grant.accessToken);
  }};
}

// Keep account identifiers stable across reauthorization without exposing personal
// OAuth subjects or accepting a caller-supplied destination for a provider request.
async function target(provider,subject){
  const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(provider+'\n'+subject));
  return Array.from(new Uint8Array(bytes),n=>n.toString(16).padStart(2,'0')).join('');
}

async function linkedIn(env,{siteOrigin,owner,clock,transport,expectedTarget}){
  const runtime=await publishingRuntime(env,siteOrigin,clock);
  const app=await runtime?.pageStore(owner);
  if(!app)return null;
  const member=await runtime.vault.personalPublishingGrant(owner);
  const grant=await app.vault.personalPublishingGrant(owner);
  if(!member||!grant)return null;
  const pages=await organizations(transport,grant);
  const choices=await Promise.all(pages.map(async page=>({id:await target('linkedin','urn:li:organization:'+page.id),name:page.name})));
  const index=expectedTarget?choices.findIndex(p=>p.id===expectedTarget):0;
  if(!pages[index])return null;
  return {siteId:runtime.siteId,subject:'urn:li:organization:'+pages[index].id,label:pages[index].name,choices,
    version:[member.connectionId,member.revision,grant.connectionId,grant.revision],
    headers:()=>({...pageHeaders,Authorization:grant.authorization()})};
}

async function account(env,scope){
  const {provider,siteOrigin,owner,clock,transport}=scope;
  if(provider==='youtube')return youtube(env,scope);
  if(provider==='mastodon')return mastodon(env,scope);
  if(provider==='x')return xAccount(env,scope);
  if(provider==='linkedin')return linkedIn(env,scope);
  if(provider==='bluesky')return blueskyAnalyticsIdentity(env,scope);
  const grant=await getInsightsGrant(provider,env,scope);
  if(!grant)return null;
  const {siteId,subject,label,connectionId,revision}=grant;
  return {siteId,subject,label,version:[connectionId,revision],
    canReply:provider==='threads'&&env.TAKT_THREADS_PUBLISHING_ENABLED==='true'&&env.TAKT_THREADS_COMMENTS_ENABLED==='true'||
      provider==='reddit'&&env.TAKT_REDDIT_PUBLISHING_ENABLED==='true',
    async headers(){
    return {...bearer(await grant.readAccess()),...(provider==='reddit'?{'User-Agent':env.TAKT_REDDIT_USER_AGENT}:{})};
  }};
}

export async function activeAccount(env,scope){
  const info=await (scope.loadPerformanceAccount??account)(env,scope);
  if(!info?.subject)return null;
  const id=await target(scope.provider,info.subject);
  return scope.expectedTarget&&scope.expectedTarget!==id?null:{...info,id};
}

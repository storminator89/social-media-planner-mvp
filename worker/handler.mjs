import {receiveInboxEvent,readInboxSignals} from '../modules/meta/inbox-events.mjs';
import {handleCommunityInbox} from '../modules/social/community-inbox.mjs';
import {handlePerformance} from '../modules/performance/http.mjs';
import {BROWSER_HEADERS,foreignBrowserRequest,validOwnerId} from '../modules/security/http-policy.mjs';
import {serviceTick,serviceCheck} from '../modules/automation/cloud-queue.mjs';
import {handleMcp} from '../modules/automation/mcp.mjs';
import {handlePrivateLinkedIn} from '../modules/oauth/linkedin-private.mjs';
import {handleHostedPublishing} from '../modules/mastodon/publishing-hosted.mjs';
import {handleMetaOAuth,META_OAUTH_CALLBACK_PATH} from '../modules/meta/oauth-http.mjs';
import {handleMetaPublication,handleMetaMedia,META_MEDIA_PREFIX} from '../modules/meta/publication-http.mjs';
import {handleMetaPerformance} from '../modules/meta/performance-http.mjs';
import {handleMetaComments} from '../modules/meta/comments-http.mjs';
import {handleLinkedInComments} from '../modules/social/linkedin-comments.mjs';
import {runSchedules} from './schedules.mjs';
import {handleSocialPublishing} from '../modules/social/publishing-http.mjs';
import {handleTikTokMedia} from '../modules/social/tiktok-media.mjs';
import {TIKTOK_MEDIA_PREFIX} from '../modules/social/tiktok-config.mjs';
import {handleHostedMastodon} from '../modules/mastodon/hosted.mjs';
import {handleSocialOAuth,SOCIAL_CALLBACKS} from '../modules/oauth/social-http.mjs';
import {handleXOAuth,X_CALLBACK_PATH} from '../modules/oauth/x/http-router.mjs';
import {handleInstagramOAuth} from '../modules/instagram/http-router.mjs';
import {handleHostedWorkspaces} from '../modules/workspaces/runtime.mjs';
import {handleYouTube} from '../modules/youtube/http-router.mjs';
import {YOUTUBE_CALLBACK_PATH} from '../modules/oauth/youtube-contract.mjs';
import {handleLinkedInOAuth} from '../modules/oauth/http-router.mjs';
import {LINKEDIN_CALLBACK_PATH} from '../modules/oauth/linkedin-contract.mjs';
import {handleProviderStatus} from '../modules/providers/status-api.mjs';
import { handlePlannerRequest } from '../modules/data/api.mjs';
import {checkMorningStorage} from '../modules/ai/morning-access.mjs';
import {handleAIRequest,runMorningTick} from '../modules/ai/http.mjs';
import {handleBlueskyOAuth} from '../modules/bluesky/oauth-http.mjs';
import {BLUESKY_CALLBACK_PATH,BLUESKY_METADATA_PATH} from '../modules/bluesky/client-metadata.mjs';
import {handleBlueskyPublishing} from '../modules/bluesky/publishing-http.mjs';

const SECURITY = Object.freeze({
  ...BROWSER_HEADERS,
  'Strict-Transport-Security':'max-age=31536000',
  'Vary':'oai-authenticated-user-id'
});
const reserved = new Set(['/signin-with-chatgpt','/signout-with-chatgpt','/callback']);
function error(status,code,message){return new Response(JSON.stringify({error:{code,message}}),{status,headers:{...SECURITY,'Content-Type':'application/json; charset=utf-8'}});}
function secure(response,{publicResource=false}={}){
  const headers=new Headers(response.headers);
  for(const [key,value] of Object.entries(SECURITY)){
    if(publicResource && key==='Cross-Origin-Resource-Policy')continue;
    if(!headers.has(key))headers.set(key,value);
  }
  if(!publicResource && !/\bno-store\b/i.test(headers.get('Cache-Control')))headers.set('Cache-Control','private, no-store');
  return new Response(response.body,{status:response.status,headers});
}

// Browsers mark a link from mail, chat or another site as cross-site. Only
// allow a real top-level document in the hosted HTML bundle. A reload has
// different metadata and must not be required for the initial link to work.
const authKeys=new Set(['linkedin','youtube','x','bluesky','threads','tiktok','pinterest','reddit','mastodon','meta','instagram',
  'state','code','access_token','id_token','error','reason','outcome']);
function isAuthQuery(url){
  return [...url.searchParams.keys()].some(key=>authKeys.has(key.toLowerCase()));
}
function landingDocument(request,url,assets){
  if(request.method!=='GET'||request.headers.get('Sec-Fetch-Mode')!=='navigate'||
     request.headers.get('Sec-Fetch-Dest')!=='document')return false;
  const path=url.pathname==='/'?'/index.html':url.pathname;
  if(!/^\/[a-z0-9-]+\.html$/.test(path)||!Object.hasOwn(assets,path)||
     assets[path].type?.split(';')[0]!=='text/html')return false;
  if(!isAuthQuery(url))return true;
  // Continue to accept only recognized provider results on OAuth landings.
  const rootOAuthResult=url.pathname==='/'&&/^\?(linkedin|youtube|x|bluesky|threads|tiktok|pinterest|reddit)=(linked|cancelled|failed|unconfirmed)$/.test(url.search);
  const linkedInIssue=url.pathname==='/'&&/^\?linkedin=(failed|unconfirmed)&reason=(exchange|client|grant|request|scopes|token|identity|nonce|signature|issuer|audience|time|profile|network|session|storage|verification)$/.test(url.search);
  const metaOAuthResult=url.pathname==='/meta.html'&&/^\?(?:meta=(?:linked|cancelled|failed|choose|permissions|no_targets|no_instagram)|instagram=(?:linked|failed|cancelled))$/.test(url.search);
  return rootOAuthResult||linkedInIssue||metaOAuthResult||['/mastodon.html','/mastodon-publish.html','/linkedin.html'].includes(path);
}

/** Hosted-only entry: trust identity solely behind Sites Dispatch, never expose directly. */
export function createSitesHandler({assets={},providerStatus=handleProviderStatus,oauthTransport,xAuthorizeAction,aiTransport,publicTransport=request=>globalThis.fetch(request),clock=Date.now,runMetaSchedule}={}){
  const prepareMorning=(env,{owner,origin})=>runMorningTick(env,{owner,origin,clock,aiTransport,publicTransport,oauthTransport});
  return {
    async scheduled(_controller,env){
      const [delivery]=await Promise.allSettled([
        runSchedules(env,{transport:oauthTransport,clock},runMetaSchedule),
        prepareMorning(env,{owner:env.TAKT_LINKEDIN_SETUP_OWNER,origin:env.TAKT_SITE_ORIGIN})
      ]);
      if(delivery.status==='rejected')throw delivery.reason;
    },
    async fetch(request,env={},execution){
      function morningTask(env,scope){
        const work=prepareMorning(env,scope);
        execution?.waitUntil?.(work.catch(()=>{}));
        return work;
      }
      const url=new URL(request.url);
      if(url.pathname.startsWith(TIKTOK_MEDIA_PREFIX))return secure(await handleTikTokMedia(request,env,{clock}),{publicResource:true});
      if(url.origin===env.TAKT_TIKTOK_MEDIA_ORIGIN&&url.origin!==env.TAKT_SITE_ORIGIN)return error(404,'NOT_FOUND','Endpunkt nicht vorhanden.');
      // Dispatch owns these endpoints; this Worker must not implement another login flow.
      if(reserved.has(url.pathname))return error(404,'DISPATCH_ROUTE','Dieser Pfad wird vom Sites-Zugang verwaltet.');
      if(url.pathname.startsWith(META_MEDIA_PREFIX))return secure(await handleMetaMedia(request,env,{clock}),{publicResource:true});
      if(url.pathname==='/api/providers/meta/inbox-webhook')return secure(await receiveInboxEvent(request,env,clock));
      const owner=request.headers.get('oai-authenticated-user-id');
      if(owner!==null&&!validOwnerId(owner))return error(401,'SIGN_IN_REQUIRED','Bitte mit ChatGPT anmelden.');
      // Exact provider callback only; the router independently requires full server
      // configuration, matching Dispatch identity, per-attempt cookie and state.
      if(url.pathname==='/api/providers/mastodon/publishing/oauth/callback'&&request.method==='GET'){return secure(await handleHostedPublishing(request,env,{clock}));}
      if(url.pathname==='/api/providers/mastodon/oauth/callback'&&request.method==='GET'){return secure(await handleHostedMastodon(request,env,{clock}));}
      if((url.pathname===BLUESKY_METADATA_PATH||url.pathname===BLUESKY_CALLBACK_PATH)&&request.method==='GET'){
        return secure(await handleBlueskyOAuth(request,env,{transport:oauthTransport,clock}),{publicResource:url.pathname===BLUESKY_METADATA_PATH});
      }
      if(SOCIAL_CALLBACKS.includes(url.pathname)&&request.method==='GET'){
        const result=await handleSocialOAuth(request,env,{transport:oauthTransport,clock});
        if(!result)return error(404,'NOT_FOUND','Endpunkt nicht vorhanden.');
        if(url.pathname!=='/api/providers/pinterest/oauth/callback'||result.status!==303)return secure(result);
        // Pinterest requires its registered callback to serve the destination without a secondary redirect.
        const outcome=new URL(result.headers.get('Location')).searchParams.get('pinterest');
        const index=assets['/index.html']?.body;
        if(!index||!['linked','failed','cancelled'].includes(outcome))return error(503,'RETURN_UNAVAILABLE','Verbindungen erneut öffnen.');
        const script=`<script src="/pinterest-return.js" data-outcome="${outcome}"></script>`;
        const body=index.replaceAll('href="./','href="/').replaceAll('src="./','src="/')
          .replace('<head>','<head>'+script);
        const headers=new Headers({...SECURITY,'Content-Type':'text/html; charset=utf-8'});
        if(result.headers.has('Set-Cookie'))headers.set('Set-Cookie',result.headers.get('Set-Cookie'));
        return new Response(body,{headers});
      }
      if(env.TAKT_LINKEDIN_SETUP_OWNER && (url.pathname==='/linkedin.html'||url.pathname.startsWith('/api/providers/linkedin/')) &&
         request.headers.get('oai-authenticated-user-id')!==env.TAKT_LINKEDIN_SETUP_OWNER)return error(403,'PRIVATE_SETUP','Kein Zugriff.');
      if(url.pathname===LINKEDIN_CALLBACK_PATH&&request.method==='GET'){try{return secure(await handleLinkedInOAuth(request,env,{transport:oauthTransport,clock}));}catch{return error(503,'OAUTH_UNAVAILABLE','Die Kontoverbindung ist nicht verfügbar.');}}
      if(url.pathname===X_CALLBACK_PATH&&request.method==='GET'){try{return secure(await handleXOAuth(request,env,{transport:oauthTransport,authorizeAction:xAuthorizeAction,clock}));}catch{return error(503,'X_OAUTH_UNAVAILABLE','Die X-Verbindung ist nicht verfügbar.');}}
      if(url.pathname===YOUTUBE_CALLBACK_PATH&&request.method==='GET'){try{return secure(await handleYouTube(request,env,{transport:oauthTransport,clock}));}catch{return error(503,'YOUTUBE_UNAVAILABLE','Die YouTube-Verbindung ist nicht verfügbar.');}}
      if(url.pathname===META_OAUTH_CALLBACK_PATH&&request.method==='GET'){try{return secure(await handleMetaOAuth(request,env,{transport:oauthTransport,clock}));}catch{return error(503,'META_UNAVAILABLE','Die Meta-Verbindung ist nicht verfügbar.');}}
      if(url.pathname==='/api/cloud/morning-check')return secure(await serviceCheck(request,env,clock,checkMorningStorage));
      if(url.pathname==='/api/cloud/tick')return secure(await serviceTick(request,env,{clock,transport:oauthTransport,prepareMorning:morningTask}));
      const hostedDocument=landingDocument(request,url,assets);
      if(!owner){
        if((url.pathname==='/'&&request.method==='GET')||hostedDocument){
          const target=hostedDocument&&!isAuthQuery(url)?url.pathname+url.search:'/';
          return new Response('<!doctype html><html lang="de"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Takt · Anmelden</title><main><h1>Dein geschützter Planer</h1><p>Melde dich mit ChatGPT an, um deine Planung zu öffnen.</p><a href="/signin-with-chatgpt?return_to='+encodeURIComponent(target)+'" target="_top">Mit ChatGPT anmelden</a><p>Social-Media-Konten werden dadurch nicht verbunden.</p></main></html>',{status:401,headers:{...SECURITY,'Content-Type':'text/html; charset=utf-8'}});
        }
        return error(401,'SIGN_IN_REQUIRED','Bitte mit ChatGPT anmelden.');
      }
      if(foreignBrowserRequest(request,url,hostedDocument))return error(403,'CROSS_ORIGIN_REQUEST','Diese Anfrage ist nicht erlaubt.');
      // The private D1 store belongs to exactly one Site. Provider callbacks
      // and the independent signed media relays are handled above.
      if(env.TAKT_SITE_ORIGIN && url.origin!==env.TAKT_SITE_ORIGIN &&
        (url.pathname==='/mcp'||url.pathname.startsWith('/api/planner/')||
         url.pathname.startsWith('/api/ai/')||url.pathname==='/api/automation/setup')){
        return error(403,'CROSS_ORIGIN_REQUEST','Diese Planer-Adresse ist nicht freigegeben.');
      }
      // Fail closed. Hosted schema installation is a deployment step, not a request side effect.
      if(!env.DB?.prepare||!env.DB?.batch)return error(503,'STORAGE_UNAVAILABLE','Der serverseitige Speicher ist noch nicht verfügbar.');
      try{
        if(['/api/providers/linkedin/private-setup','/api/providers/linkedin/pages-setup'].includes(url.pathname))return secure(await handlePrivateLinkedIn(request,env));
        if(url.pathname==='/api/providers/status'){
          if(request.method!=='GET')return error(405,'METHOD_NOT_ALLOWED','Nur lesender Zugriff ist verfügbar.');
          if(!providerStatus)return error(503,'PROVIDER_STATUS_UNAVAILABLE','Der Verbindungsstatus ist noch nicht verfügbar.');
          return secure(await providerStatus(request,env));
        }
        if(url.pathname==='/mcp')return secure(await handleMcp(request,env,{owner:request.headers.get('oai-authenticated-user-id'),clock,hosted:true,transport:oauthTransport,prepareMorning:morningTask}));
        if(url.pathname==='/api/automation/setup'){
          if(request.method!=='GET')return error(405,'METHOD_NOT_ALLOWED','Nur lesender Zugriff ist verfügbar.');
          if(url.search)return error(400,'INVALID_REQUEST','Dieser Endpunkt erwartet keine URL-Parameter.');
          return secure(Response.json({ownerId:request.headers.get('oai-authenticated-user-id'),siteOrigin:url.origin}));
        }
        const ai=await handleAIRequest(request,env,{transport:aiTransport,publicTransport,oauthTransport,clock});if(ai)return secure(ai);
        const blueskyOAuth=await handleBlueskyOAuth(request,env,{transport:oauthTransport,clock});if(blueskyOAuth)return secure(blueskyOAuth);
        const bluesky=await handleBlueskyPublishing(request,env,{transport:oauthTransport,clock});if(bluesky)return secure(bluesky);
        const publishing=await handleHostedPublishing(request,env,{clock});if(publishing)return secure(publishing);
        const mastodon=await handleHostedMastodon(request,env,{clock});if(mastodon)return secure(mastodon);
        const meta=await handleMetaOAuth(request,env,{transport:oauthTransport,clock});if(meta)return secure(meta);
        if(url.pathname==='/api/providers/performance')return secure(await handlePerformance(request,env,{transport:oauthTransport,clock}));
        const performance=await handleMetaPerformance(request,env,{transport:oauthTransport,clock});if(performance)return secure(performance);
        if(url.pathname==='/api/providers/meta/inbox-signals')return secure(await readInboxSignals(request,env,clock));
        if(['/api/providers/community/comments','/api/providers/community/comments/reply'].includes(url.pathname))return secure(await handleCommunityInbox(request,env,{transport:oauthTransport,clock}));
        const metaComments=await handleMetaComments(request,env,{transport:oauthTransport,clock});if(metaComments)return secure(metaComments);
        const pageComments=await handleLinkedInComments(request,env,{transport:oauthTransport,clock});if(pageComments)return secure(pageComments);
        const metaPublication=await handleMetaPublication(request,env,{transport:oauthTransport,clock});if(metaPublication)return secure(metaPublication);
        const direct=await handleSocialPublishing(request,env,{transport:oauthTransport,clock});if(direct)return secure(direct);
        const social=await handleSocialOAuth(request,env,{transport:oauthTransport,clock});if(social)return secure(social);
        const instagram=await handleInstagramOAuth(request);if(instagram)return secure(instagram);
        const x=await handleXOAuth(request,env,{transport:oauthTransport,authorizeAction:xAuthorizeAction,clock});if(x)return secure(x);
        const youtube=await handleYouTube(request,env,{transport:oauthTransport,clock});if(youtube)return secure(youtube);
        const oauth=await handleLinkedInOAuth(request,env,{transport:oauthTransport,clock});if(oauth)return secure(oauth);
        const workspace=await handleHostedWorkspaces(request,env,{clock});if(workspace)return secure(workspace);
        const api=await handlePlannerRequest(request,env,{clock});if(api)return secure(api);
        if(url.pathname.startsWith('/api/'))return error(404,'NOT_FOUND','Endpunkt nicht vorhanden.');
        if(!['GET','HEAD'].includes(request.method))return error(405,'METHOD_NOT_ALLOWED','Methode nicht erlaubt.');
        const path=url.pathname==='/'?'/index.html':url.pathname;
        const asset=Object.hasOwn(assets,path)?assets[path]:null;
        if(!asset)return error(404,'NOT_FOUND','Datei nicht vorhanden.');
        const body=request.method==='HEAD'?null:asset.encoding==='base64'
          ? Uint8Array.from(atob(asset.body),character=>character.charCodeAt(0))
          : asset.body;
        return new Response(body,{headers:{...SECURITY,'Content-Type':asset.type}});
      }catch{return error(503,'SERVICE_UNAVAILABLE','Die Anfrage konnte nicht sicher verarbeitet werden. Bitte später erneut prüfen.');}
    }
  };
}

import {receiveInboxEvent} from '../modules/meta/inbox-events.mjs';
import {foreignBrowserRequest,validOwnerId} from '../modules/security/http-policy.mjs';
import {serviceTick,serviceCheck} from '../modules/automation/cloud-queue.mjs';
import {handleMcp} from '../modules/automation/mcp.mjs';
import {handleMetaMedia, META_MEDIA_PREFIX} from '../modules/meta/publication-media.mjs';
import {handleTikTokMedia} from '../modules/social/tiktok-media.mjs';
import {TIKTOK_MEDIA_PREFIX} from '../modules/social/tiktok-config.mjs';
import {handleHostedWorkspaces} from '../modules/workspaces/runtime.mjs';
import {handleProviderStatus} from '../modules/providers/status-api.mjs';
import {handlePlannerRequest} from '../modules/data/api.mjs';
import {checkMorningStorage} from '../modules/ai/morning-access.mjs';
import {handleAIRequest,runMorningTick} from '../modules/ai/http.mjs';
import {runSchedules} from './schedules.mjs';
import {error,secure,notFound} from './http.mjs';
import {oauthReturn} from './callbacks.mjs';
import {landingDocument,serveAsset,signIn} from './documents.mjs';
import {BLUESKY_METADATA_PATH,serveBlueskyMetadata} from '../modules/bluesky/client-metadata.mjs';
import {providerRequest} from './providers.mjs';

const reserved=new Set(['/signin-with-chatgpt','/signout-with-chatgpt','/callback']);
const plannerPath=path=>path==='/api/planner'||path.startsWith('/api/planner/');
const workspacePath=path=>path==='/api/planner/workspaces'||path.startsWith('/api/planner/workspaces/');
const siteData=path=>plannerPath(path)||path.startsWith('/api/ai/')||path==='/mcp'||path==='/api/automation/setup';

// When serving a recovery UI, even cached clients must obey the write pause.
// A workspace read can expire data, so archive recovery blocks those too.
function recoveryGuard(request,path,mode){
  const workspace=workspacePath(path);
  const write=!['GET','HEAD'].includes(request.method);
  if(mode==='workspace'&&workspace&&write)return error(503,'WORKSPACE_UNAVAILABLE','Arbeitsfassungen pausiert.');
  if(mode==='archive'&&(workspace||write)){
    if(write&&request.headers.get('X-Planner-Request')!=='1')return error(403,'CROSS_ORIGIN_REQUEST','Diese Anfrage ist nicht erlaubt.');
    return error(503,'PLANNER_WRITES_PAUSED','Bearbeitung und Arbeitsfassungen pausiert. Gespeicherte Beiträge bleiben verfügbar.');
  }
  return null;
}

async function privateRequest(request,env,url,owner,options,prepareMorning){
  const {clock,assets,oauthTransport,aiTransport,publicTransport,recovery,pushTransport}=options;
  const path=url.pathname;
  if(path===BLUESKY_METADATA_PATH)return serveBlueskyMetadata(request,env);
  if(path==='/mcp')return handleMcp(request,env,{owner,clock,hosted:true,transport:oauthTransport,pushTransport,prepareMorning});
  if(path==='/api/automation/setup'){
    if(request.method!=='GET')return error(405,'METHOD_NOT_ALLOWED','Nur lesender Zugriff ist verfügbar.');
    if(url.search)return error(400,'INVALID_REQUEST','Dieser Endpunkt erwartet keine URL-Parameter.');
    return Response.json({ownerId:owner,siteOrigin:url.origin});
  }
  if(path.startsWith('/api/ai/'))return handleAIRequest(request,env,{transport:aiTransport,publicTransport,oauthTransport,clock});
  if(path.startsWith('/api/providers/'))return providerRequest(request,env,path,options);
  if(plannerPath(path)){
    const pause=recoveryGuard(request,path,recovery);
    if(pause)return pause;
    if(workspacePath(path))return handleHostedWorkspaces(request,env,{clock});
    return handlePlannerRequest(request,env,{clock,pushTransport});
  }
  return path.startsWith('/api/')?notFound():serveAsset(request,url,assets);
}

/** Internal planner. Requires Sites Dispatch or the authenticated domain adapter. */
export function createSitesHandler({assets={},providerStatus=handleProviderStatus,oauthTransport,xAuthorizeAction,aiTransport,
  publicTransport=request=>globalThis.fetch(request),clock=Date.now,runMetaSchedule,recovery,pushTransport}={}){
  const options={assets,providerStatus,oauthTransport,xAuthorizeAction,aiTransport,publicTransport,clock,recovery,pushTransport};
  const prepareMorning=(env,{owner,origin})=>runMorningTick(env,{owner,origin,clock,aiTransport,publicTransport,oauthTransport});
  return {
    async scheduled(_controller,env){
      const [delivery]=await Promise.allSettled([
        runSchedules(env,{transport:oauthTransport,clock,pushTransport},runMetaSchedule),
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
      const url=new URL(request.url),path=url.pathname;

      // Signed media paths, provider events and Dispatch-owned URLs come first.
      if(path.startsWith(TIKTOK_MEDIA_PREFIX))return secure(await handleTikTokMedia(request,env,{clock}),{publicResource:true});
      if(url.origin===env.TAKT_TIKTOK_MEDIA_ORIGIN&&url.origin!==env.TAKT_SITE_ORIGIN)return notFound();
      if(reserved.has(path))return error(404,'DISPATCH_ROUTE','Dieser Pfad wird vom Sites-Zugang verwaltet.');
      if(path.startsWith(META_MEDIA_PREFIX))return secure(await handleMetaMedia(request,env,{clock}),{publicResource:true});
      if(path==='/api/providers/meta/inbox-webhook')return secure(await receiveInboxEvent(request,env,clock));

      const owner=request.headers.get('oai-authenticated-user-id');
      if(owner!==null&&!validOwnerId(owner))return error(401,'SIGN_IN_REQUIRED','Bitte mit ChatGPT anmelden.');
      if(env.TAKT_LINKEDIN_SETUP_OWNER&&owner!==env.TAKT_LINKEDIN_SETUP_OWNER&&
        (path==='/linkedin.html'||path.startsWith('/api/providers/linkedin/')))return error(403,'PRIVATE_SETUP','Kein Zugriff.');
      const callback=await oauthReturn(request,env,path,options);
      if(callback)return callback;
      if(path==='/api/cloud/morning-check')return secure(await serviceCheck(request,env,clock,checkMorningStorage));
      if(path==='/api/cloud/tick')return secure(await serviceTick(request,env,{clock,transport:oauthTransport,pushTransport,prepareMorning:morningTask}));

      // Everything below, including static assets, belongs to an authenticated user.
      const hostedDocument=landingDocument(request,url,assets);
      if(!owner)return signIn(request,url,hostedDocument);
      if(foreignBrowserRequest(request,url,hostedDocument))return error(403,'CROSS_ORIGIN_REQUEST','Diese Anfrage ist nicht erlaubt.');
      if(env.TAKT_SITE_ORIGIN&&url.origin!==env.TAKT_SITE_ORIGIN&&siteData(path)){
        return error(403,'CROSS_ORIGIN_REQUEST','Diese Planer-Adresse ist nicht freigegeben.');
      }
      if(!env.DB?.prepare||!env.DB?.batch)return error(503,'STORAGE_UNAVAILABLE','Der serverseitige Speicher ist noch nicht verfügbar.');
      try{
        const result=await privateRequest(request,env,url,owner,options,morningTask);
        return result?secure(result):notFound();
      }catch{
        return error(503,'SERVICE_UNAVAILABLE','Die Anfrage konnte nicht sicher verarbeitet werden. Bitte später erneut prüfen.');
      }
    }
  };
}

import {outcomes} from '../ai/outcomes.mjs';
import {exactFields} from '../ai/editorial.mjs';
import {handleMcp} from './mcp.mjs';
import {createSocialAutomation,isSocialProvider} from './social-publish.mjs';
import {validPinBookmark} from '../social/pinterest.mjs';
import {handlePlannerRequest} from '../data/api.mjs';
import {LIMITS,PlannerError} from '../data/domain.mjs';
import {metaMediaLimit} from '../data/planner-targets.mjs';
import {boundedJSON,OAuthHttpError} from '../oauth/http-primitives.mjs';
import {createMetaAutomationPublisher,validateMetaAutomationPayload} from '../meta/automation-publish.mjs';
import {BLUESKY_METADATA_PATH,serveBlueskyMetadata} from '../bluesky/client-metadata.mjs';
import {handleMetaMedia, META_MEDIA_PREFIX, metaAutomationMediaOrigin} from '../meta/publication-media.mjs';
import {createAutomationPost,getAutomationPost,listAutomationChannels} from './post-service.mjs';
import {automationOpenAPI} from './openapi.mjs';

const prefix = '/api/v1';
const boardsPath = prefix+'/pinterest/boards';
const hexKey = /^[a-f0-9]{64}$/i;
const loopback = new Set(['localhost','127.0.0.1','[::1]']);
const publishingModes = new Set(['schedule','publish']);
const metaProviders = new Set(['facebook','instagram']);
const publishedStates = new Set(['scheduled','processing','published','rejected','unconfirmed','blocked','cancelled','expired']);
const pendingStates = new Set(['scheduled','processing']);
const mediaTypes = new Set(['image/jpeg','image/png','image/webp','video/mp4','video/webm']);
const mediaHeaders = ['Content-Type','Content-Length','X-Planner-File-Name','X-Planner-Alt-Text'];
const encoder = new TextEncoder();
const safeHeaders = {
  'Cache-Control':'private, no-store',
  'Vary':'Authorization',
  'X-Content-Type-Options':'nosniff',
  'Referrer-Policy':'no-referrer'
};

function json(body,status=200,headers={}) {
  return Response.json(body,{status,headers:{...safeHeaders,...headers}});
}

function fail(status,code,message,headers={}) {
  return json({error:{code,message}},status,headers);
}

function requireCondition(condition,status,code,message) {
  if(!condition) throw new PlannerError(status,code,message);
}

function readBookmark(url){
  if(!url.search)return null;
  const bookmark=url.searchParams.get('bookmark');
  requireCondition(url.search.startsWith('?bookmark=') && !url.search.includes('&') &&
    !/%(?![A-Fa-f0-9]{2})/.test(url.search) && validPinBookmark(bookmark),400,'PIN_BOOKMARK_INVALID',
    'Verwende nur die Seitenmarke aus der letzten Pinnwandliste.');
  return bookmark;
}

function isAllowedProtocol(url,allowLoopbackHttp) {
  return url.protocol === 'https:' ||
    (allowLoopbackHttp && url.protocol === 'http:' && loopback.has(url.hostname));
}

function configFor(env,allowLoopbackHttp) {
  const owner = env.TAKT_AUTOMATION_OWNER_ID;
  const tokenHash = env.TAKT_AUTOMATION_TOKEN_SHA256;
  const siteOrigin = env.TAKT_AUTOMATION_SITE_ORIGIN;
  if(typeof owner !== 'string' || !owner || owner.length > 256 || owner.trim() !== owner ||
     !owner.isWellFormed() || /[\u0000-\u001f\u007f]/.test(owner) ||
     typeof tokenHash !== 'string' || !hexKey.test(tokenHash)) return null;
  try {
    const url = new URL(siteOrigin);
    if(url.origin !== siteOrigin || !isAllowedProtocol(url,allowLoopbackHttp)) return null;
  } catch {
    return null;
  }
  return {owner,siteOrigin,tokenHash,publishEnabled:env.TAKT_AUTOMATION_PUBLISH_ENABLED === 'true'};
}

async function digest(value) {
  return new Uint8Array(await crypto.subtle.digest('SHA-256',encoder.encode(value)));
}

async function authenticated(request,tokenHash) {
  const token = /^Bearer ([a-f0-9]{64})$/i.exec(request.headers.get('Authorization') ?? '')?.[1];
  if(!token) return false;
  const actual = await digest(token);
  let different = 0;
  for(let i=0;i<actual.length;i++) different |= actual[i] ^ Number.parseInt(tokenHash.slice(i*2,i*2+2),16);
  return different === 0;
}

async function publicationId(postId,channelId) {
  const bytes = await digest(JSON.stringify(['takt-automation-v1',postId,channelId]));
  return Array.from(bytes,byte=>byte.toString(16).padStart(2,'0')).join('');
}

async function uploadMedia(request,env,{owner,siteOrigin}) {
  const type = request.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase();
  if(!mediaTypes.has(type)) {
    return fail(415,'UNSUPPORTED_MEDIA','Erlaubt sind JPEG, PNG, WebP, MP4 und WebM.');
  }
  // Use the canonical upload handler with a server-established owner. Forward
  // file metadata and bytes only, never visitor identity or session headers.
  const headers = new Headers({'oai-authenticated-user-id':owner,'X-Planner-Request':'1'});
  for(const name of mediaHeaders) {
    const value = request.headers.get(name);
    if(value !== null) headers.set(name,value);
  }
  headers.set('Content-Type',type);
  const forwarded = new Request(siteOrigin+'/api/planner/media',{
    method:'POST',headers,body:request.body,duplex:'half'
  });
  const response = await handlePlannerRequest(forwarded,env);
  const body = await response.json();
  if(!response.ok) return json(body,response.status);
  const {id,filename,mimeType,size,altText,createdAt} = body;
  return json({id,filename,mimeType,size,altText,createdAt},201);
}

async function publishingReadiness(config,publisher) {
  if(!config.publishEnabled) return {enabled:false,runnerReady:false,providers:{}};
  return publisher.preflight({siteOrigin:config.siteOrigin,owner:config.owner});
}

async function checkPublishing(config,publisher,clock,{input,targets,scheduledAt,media,post}) {
  if(!publishingModes.has(input.mode)) return;
  requireCondition(targets.every(target=>metaProviders.has(target.provider)||isSocialProvider(target.provider)),422,'PUBLISH_CHANNEL_UNSUPPORTED',
    'Automatischer Versand über diese API ist für Facebook, Instagram, LinkedIn, Threads und Pinterest verfügbar.');
  requireCondition(config.publishEnabled,503,'AUTOMATION_PUBLISH_DISABLED','Automatischer API-Versand ist nicht aktiviert.');
  if(input.mode === 'schedule') {
    const delay = Date.parse(scheduledAt) - clock();
    requireCondition(delay >= 60000 && delay <= 30*86400000,400,'INVALID_SCHEDULE',
      'Der Versandtermin muss 1 Minute bis 30 Tage in der Zukunft liegen.');
  }
  const jobs = await config.social.prepare(post,input,media);
  if (!targets.some(target=>metaProviders.has(target.provider))) return jobs;
  const readiness = await publishingReadiness(config,publisher);
  requireCondition(readiness.enabled && readiness.runnerReady,503,'META_SCHEDULING_UNAVAILABLE',
    'Der Meta-Versand oder Termin-Worker ist noch nicht verfügbar.');
  const assets = new Map(media.map(asset=>[asset.id,asset]));
  for(const target of input.channels) {
    if (isSocialProvider(target.id)) continue;
    requireCondition(readiness.providers[target.id],409,'META_TARGET_UNAVAILABLE',
      'Das gewählte Meta-Ziel ist nicht versandbereit.');
    const asset = assets.get(target.mediaIds[0]);
    const valid = validateMetaAutomationPayload({
      provider:target.id,text:target.text ?? input.text,mediaIds:target.mediaIds,mediaType:asset?.mimeType
    });
    requireCondition(valid && (!asset || asset.size > 0 && asset.size <= metaMediaLimit(asset.mimeType)),
      422,'INVALID_META_POST','Facebook akzeptiert Text und bis zu ein JPG oder PNG. Instagram akzeptiert ein JPG oder MP4-Reel. Bilder bis 8 MiB, Reels bis 8 MiB.');
  }
  return jobs;
}

function projectedPublication(result,target,id) {
  const receipt = result.body;
  if(result.status !== 200 || !publishedStates.has(receipt?.state)) return null;
  const {scheduledAt,reason,remoteId,warning} = receipt;
  const state = receipt.state === 'published' && !remoteId ? 'unconfirmed' : receipt.state;
  return {id,...target,state,...(scheduledAt ? {scheduledAt} : {}),...(reason ? {reason} : {}),
    ...(state === 'published' && remoteId ? {remoteId} : {}),...(warning ? {warning} : {})};
}

async function publicationFor({owner,siteOrigin,publishEnabled},publisher,operation,target,submit) {
  const id = await publicationId(operation.postId,target.channelId);
  const stored = await publisher.status({siteOrigin,owner,publicationId:id});
  const existing = projectedPublication(stored,target,id);
  if(existing) return existing;
  if(!(stored.status === 404 || stored.status === 200 && stored.body?.state === 'review')) {
    return {id,...target,state:'unavailable',reason:'META_STATUS_UNAVAILABLE'};
  }
  if(!operation.sourceMatches) return {id,...target,state:'not_armed',reason:'SOURCE_CHANGED'};
  if(!publishEnabled) return {id,...target,state:'not_armed',reason:'AUTOMATION_PUBLISH_DISABLED'};
  if(!submit) return {id,...target,state:'not_armed'};
  const variant = operation.post.variants.find(item=>item.channelId===target.channelId);
  const result = await publisher.publish({
    siteOrigin,owner,provider:target.provider,publicationId:id,mode:operation.mode,
    text:variant.body,mediaId:variant.mediaIds[0] ?? null,
    source:{postId:operation.postId,channelId:target.channelId,revision:operation.revision}
  });
  return projectedPublication(result,target,id) ??
    {id,...target,state:'not_armed',reason:result.body?.error?.code ?? 'META_SCHEDULE_UNCONFIRMED'};
}

async function describePost(config,publisher,operation,submit) {
  const deliver = publishingModes.has(operation.mode);
  const stage = operation.post?.stage ?? 'deleted';
  const publications = deliver ? await Promise.all(operation.targets.map(target=>
    isSocialProvider(target.provider)?config.social.status(operation,target):publicationFor(config,publisher,operation,target,submit)
  )) : [];
  const states = publications.map(target=>target.state);
  let state = stage;
  if(deliver) {
    state = states.every(value=>value === states[0]) ? states[0] :
      states.every(value=>pendingStates.has(value)) ? 'processing' : 'partial';
  }
  return {id:operation.postId,mode:operation.mode,state,createdAt:operation.createdAt,scheduledAt:operation.scheduledAt,
    planner:{stage,sourceMatches:operation.sourceMatches},publications};
}

function retryHeaders(post) {
  return post.publications.some(target=>pendingStates.has(target.state)) ? {'Retry-After':'15'} : {};
}

/** Untrusted internet entry. Never mount the Sites identity router here. */
export function createAutomationHandler({clock=Date.now,createPublisher=createMetaAutomationPublisher,allowLoopbackHttp=false,
    pinterestTransport=request=>globalThis.fetch(request)}={}) {
  return {
    async fetch(request,env={}) {
      const url = new URL(request.url);
      if(url.pathname===BLUESKY_METADATA_PATH&&request.method==='GET')return serveBlueskyMetadata(request,env);
      if(url.pathname.startsWith(META_MEDIA_PREFIX)) {
        const config = configFor(env,false);
        if(config && url.origin === metaAutomationMediaOrigin(env)) {
          return await handleMetaMedia(request,env,{clock,siteOrigin:config.siteOrigin,automationOwner:config.owner});
        }
        return fail(404,'MEDIA_NOT_FOUND','Datei nicht gefunden.');
      }
      const postPath = /^\/api\/v1\/posts\/([a-zA-Z0-9_-]{1,100})$/.exec(url.pathname);
      const ingest = url.pathname === prefix+'/results';
      const method = url.pathname===prefix+'/channels' || url.pathname===prefix+'/openapi.json' || url.pathname===boardsPath || postPath ? 'GET' :
        ingest || [prefix+'/posts',prefix+'/media','/mcp'].includes(url.pathname) ? 'POST' : null;
      if(!method) return fail(404,'NOT_FOUND','API-Endpunkt nicht gefunden.');
      if(!isAllowedProtocol(url,allowLoopbackHttp)) return fail(400,'HTTPS_REQUIRED','Verwende HTTPS für die API.');
      if(url.search && url.pathname!==boardsPath) return fail(400,'INVALID_REQUEST','Dieser Endpunkt erwartet keine URL-Parameter.');
      if(url.pathname === prefix+'/openapi.json') {
        return request.method === method ? json(automationOpenAPI) :
          fail(405,'METHOD_NOT_ALLOWED','Methode nicht erlaubt.',{Allow:method});
      }

      try {
        const config = configFor(env,allowLoopbackHttp);
        if(!config) return fail(503,'AUTOMATION_UNAVAILABLE','Die API ist noch nicht eingerichtet.');
        const authHash = ingest ? env.TAKT_RESULTS_TOKEN_SHA256 : config.tokenHash;
        if(ingest && (typeof authHash !== 'string' || !hexKey.test(authHash) || authHash.toLowerCase()===config.tokenHash.toLowerCase())) {
          return fail(503,'RESULTS_DISABLED','Import ist nicht eingerichtet.');
        }
        if(!await authenticated(request,authHash)) {
          return fail(401,'UNAUTHORIZED','Ein gültiger Bearer-Schlüssel ist erforderlich.',{'WWW-Authenticate':'Bearer realm="takt"'});
        }
        if(url.pathname==='/mcp')return await handleMcp(request,env,{owner:config.owner,clock});
        if(request.method !== method) return fail(405,'METHOD_NOT_ALLOWED','Methode nicht erlaubt.',{Allow:method});
        if(url.pathname === prefix+'/media') return await uploadMedia(request,env,config);
        if(ingest) {
          if(!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(request.headers.get('Content-Type') ?? ''))
            return fail(415,'JSON_REQUIRED','Erwarte JSON als Anfrageinhalt.');
          const body = await boundedJSON(request,65536,5000);
          if(!exactFields(body,['rows'])) return fail(400,'RESULTS_INPUT','Nur Tageswerte übermitteln.');
          return await outcomes({env,owner:config.owner,origin:config.siteOrigin,now:clock(),
            body:{action:'import',rows:body.rows},json,error:fail,ingest:true});
        }
        config.social = createSocialAutomation(env,config,clock,pinterestTransport);
        if(url.pathname===boardsPath) {
          const bookmark=readBookmark(url);
          return json(await config.social.boards(bookmark));
        }
        const publisher = createPublisher(env,{clock});
        if(url.pathname === prefix+'/channels') {
          const [channels,readiness,social] = await Promise.all([
            listAutomationChannels(env,{owner:config.owner}),publishingReadiness(config,publisher),config.social.channels()
          ]);
          return json({channels:channels.map(channel=>({...channel,canPublish:Boolean(channel.enabled &&
            (isSocialProvider(channel.provider)?social[channel.provider]:metaProviders.has(channel.provider) &&
              readiness.enabled && readiness.runnerReady && readiness.providers[channel.provider]))})),
          publication:{enabled:readiness.enabled||config.social.enabled,runnerReady:readiness.runnerReady||Object.values(social).some(Boolean)}});
        }
        if(postPath) {
          const operation = await getAutomationPost(env,{owner:config.owner,id:postPath[1]});
          if(!operation) return fail(404,'POST_NOT_FOUND','API-Beitrag nicht gefunden.');
          const post = await describePost(config,publisher,operation,false);
          return json(post,200,retryHeaders(post));
        }
        if(!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(request.headers.get('Content-Type') ?? '')) {
          return fail(415,'JSON_REQUIRED','Erwarte JSON als Anfrageinhalt.');
        }
        const input = await boundedJSON(request,LIMITS.jsonBytes,5000);
        const operation = await createAutomationPost(env,{
          owner:config.owner,idempotencyKey:request.headers.get('Idempotency-Key'),input,clock,
          beforeCreate:context=>checkPublishing(config,publisher,clock,context)
        });
        const post = await describePost(config,publisher,operation,true);
        const retry = retryHeaders(post);
        return json(post,retry['Retry-After'] ? 202 : operation.replayed ? 200 : 201,
          {Location:prefix+'/posts/'+operation.postId,...retry});
      } catch(error) {
        if(error instanceof PlannerError) return fail(error.status,error.code,error.message);
        if(error instanceof OAuthHttpError) return fail(error.status,error.code,'Anfrageinhalt konnte nicht gelesen werden.');
        if(ingest)return fail(503,'IMPORT_UNCONFIRMED','Tageswerte erneut übertragen.');
        return fail(503,'REQUEST_UNCONFIRMED','Der Ausgang ist unklar. Wiederhole eine Beitragserstellung mit demselben Idempotency-Key.');
      }
    }
  };
}

import {deliveryHealth} from '../automation/delivery-health.mjs';
import {alertRequest} from '../alerts/api.mjs';
import {readRequestBytes} from '../security/request-body.mjs';
import {validOwnerId,foreignBrowserRequest} from '../security/http-policy.mjs';
import {deskDocument} from './desk.mjs';
import {assertDesignScope,designRequest} from '../designer/api.mjs';
import {PlannerRepository} from './repository.mjs';
import {PlannerError,LIMITS,validId,resolveLocalTime} from './domain.mjs';
import {MANUAL_PUBLICATION_PATH,confirmManualPublication,listManualPublications,removeManualPublication} from './manual-publication.mjs';
import {mastodonPlannerSite} from '../mastodon/planner-source.mjs';
const MEDIA_TYPES=['image/png','image/jpeg','image/gif','image/webp','video/mp4','video/webm'];
const PREFIX='/api/planner';
const HEADERS={'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Vary':'oai-authenticated-user-id'};
function json(data,status=200){return new Response(JSON.stringify(data),{status,headers:HEADERS});}
function principal(request){
  // Only trusted ingress can set this value. On a custom domain the outer
  // handler strips incoming identity headers and verifies the Google session.
  const owner=request.headers.get('oai-authenticated-user-id');
  if(!validOwnerId(owner))throw new PlannerError(401,'SIGN_IN_REQUIRED','Bitte mit ChatGPT anmelden.');
  return owner;
}
async function bytes(request,max,timeoutMs=30000){
  try{return await readRequestBytes(request,max,timeoutMs);}
  catch(error){
    if(error.status===413)throw new PlannerError(413,'PAYLOAD_TOO_LARGE','Die Datei oder Anfrage ist zu groß.');
    if(error.status===408)throw new PlannerError(408,'REQUEST_TIMEOUT','Die Übertragung hat zu lange gedauert.');
    throw new PlannerError(400,'INVALID_REQUEST','Die Anfrage ist ungültig oder unvollständig.');
  }
}
async function bodyJSON(request,max=LIMITS.jsonBytes){if(request.headers.get('content-type')?.split(';')[0]!=='application/json')throw new PlannerError(415,'JSON_REQUIRED','JSON erwartet.');try{return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(await bytes(request,max)));}catch(e){if(e instanceof PlannerError)throw e;throw new PlannerError(400,'INVALID_JSON','Ungültiges JSON.');}}
function namedHeader(request,key,max,fallback=''){let value=request.headers.get(key);if(value==null)return fallback;try{value=decodeURIComponent(value);}catch{throw new PlannerError(400,'INVALID_HEADER','Ungültige Dateiinformation.');}if(value.length>max||/[\u0000-\u001f\u007f]/.test(value))throw new PlannerError(400,'INVALID_HEADER','Ungültige Dateiinformation.');return value;}
export function validMediaSignature(bytes,mime){
  const at=(arr,index=0)=>arr.every((b,i)=>bytes[index+i]===b);const ascii=(text,index=0)=>at([...text].map(c=>c.charCodeAt(0)),index);
  return (mime==='image/png'&&at([137,80,78,71,13,10,26,10]))||(mime==='image/jpeg'&&at([255,216,255]))||(mime==='image/gif'&&(ascii('GIF87a')||ascii('GIF89a')))||(mime==='image/webp'&&ascii('RIFF')&&ascii('WEBP',8))||(mime==='video/mp4'&&ascii('ftyp',4))||(mime==='video/webm'&&at([0x1a,0x45,0xdf,0xa3]));
}
// Only single ranges are served. Unsupported units/multipart ranges are ignored
// (full 200); malformed or unsatisfiable single byte ranges return 416.
export function mediaRange(value,size){
  if(!value||!value.startsWith('bytes=')||value.includes(','))return null;
  const match=/^bytes=(\d*)-(\d*)$/.exec(value);
  if(!match||(!match[1]&&!match[2]))return false;
  const first=match[1]?Number(match[1]):null,last=match[2]?Number(match[2]):null;
  if((first!==null&&!Number.isSafeInteger(first))||(last!==null&&!Number.isSafeInteger(last)))return false;
  if(first===null){if(!last)return false;const length=Math.min(last,size);return {offset:size-length,length};}
  if(first>=size||(last!==null&&last<first))return false;
  return {offset:first,length:Math.min(last??size-1,size-1)-first+1};
}
async function manualPublication(request,url,env,owner,clock){
  const db=env.DB;
  if((request.headers.has('Origin')&&request.headers.get('Origin')!==url.origin)||request.headers.get('Sec-Fetch-Site')==='cross-site')throw new PlannerError(403,'CROSS_ORIGIN_REQUEST','Diese Anfrage ist nicht erlaubt.');
  if(url.search)throw new PlannerError(400,'INVALID_MANUAL_RECEIPT','Ungültige Abfrage zur manuellen Veröffentlichung.');
  try{
    if(request.method==='GET')return json({receipts:await listManualPublications(db,owner)});
    if(request.method==='POST'){
      const body=await bodyJSON(request,8192);
      const mastodonSiteId=body?.channelId==='mastodon'?mastodonPlannerSite(env,owner,url.origin):null;
      const {receipt,created}=await confirmManualPublication(db,owner,body,clock,{mastodonSiteId});
      return json({receipt},created?201:200);
    }
    if(request.method==='DELETE'){
      await removeManualPublication(db,owner,await bodyJSON(request,8192));
      return new Response(null,{status:204,headers:HEADERS});
    }
    throw new PlannerError(405,'METHOD_NOT_ALLOWED','Methode nicht erlaubt.');
  }catch(error){
    if(error instanceof PlannerError)throw error;
    throw new PlannerError(503,'MANUAL_PUBLICATIONS_UNAVAILABLE','Manuelle Veröffentlichungen sind derzeit nicht verfügbar. Bitte neu laden und prüfen.');
  }
}
/** Returns null for non-planner routes; integrate before the app's normal router. */
export async function handlePlannerRequest(request,env,{clock=Date.now,pushTransport}={}){
  const url=new URL(request.url);if(url.pathname!==PREFIX&&!url.pathname.startsWith(PREFIX+'/'))return null;
  try{
    const owner=principal(request);
    if(foreignBrowserRequest(request,url) ||
       (!['GET','HEAD'].includes(request.method)&&request.headers.get('X-Planner-Request')!=='1')){
      throw new PlannerError(403,'CROSS_ORIGIN_REQUEST','Diese Anfrage ist nicht erlaubt.');
    }
    if(url.pathname===PREFIX+'/desk/sets'||url.pathname===PREFIX+'/desk/pad'){
      if(url.search)throw new PlannerError(400,'INVALID_REQUEST','Keine Abfrageparameter erwartet.');
      if(!['GET','PUT'].includes(request.method))throw new PlannerError(405,'METHOD_NOT_ALLOWED','Nur Lesen und Speichern möglich.');
      if(request.headers.has('Origin')&&request.headers.get('Origin')!==url.origin||request.headers.get('Sec-Fetch-Site')==='cross-site')
        throw new PlannerError(403,'CROSS_ORIGIN_REQUEST','Nur aus dem Planer verfügbar.');
      const body=request.method==='PUT'?await bodyJSON(request,1024*1024):undefined;
      return json(await deskDocument(env.DB,owner,url.pathname.split('/').pop(),body));
    }
    if(url.pathname===MANUAL_PUBLICATION_PATH)return await manualPublication(request,url,env,owner,clock);
    const activeOnly=request.headers.get('X-Planner-View')==='active';
    const repo=new PlannerRepository(env.DB,{hasBucket:!!env.BUCKET,activeOnly});
    const path=url.pathname.slice(PREFIX.length);
    if(path==='/designs'||path.startsWith('/designs/')){
      return json(await designRequest(request,env.DB,{owner,url,path,read:max=>bodyJSON(request,max),clock}));
    }
    if(path==='/delivery-alerts'||path==='/delivery-alerts/test'){
      const read=()=>bodyJSON(request,6144);
      return json(await alertRequest(request,env,{owner,origin:url.origin,path,clock,pushTransport,read}));
    }
    if(path==='/delivery-health'){
      if(request.method!=='GET')throw new PlannerError(405,'METHOD_NOT_ALLOWED','Nur lesender Zugriff ist verfügbar.');
      if(url.search)throw new PlannerError(400,'INVALID_REQUEST','Keine Abfrageparameter erwartet.');
      return json(await deliveryHealth(env,owner,url.origin,clock()));
    }
    if(path==='/revision'){
      if(request.method!=='GET')throw new PlannerError(405,'METHOD_NOT_ALLOWED','Nur lesender Zugriff ist verfügbar.');
      if(url.search)throw new PlannerError(400,'INVALID_REQUEST','Dieser Endpunkt erwartet keine URL-Parameter.');
      return json({revision:await repo.loadRevision(owner)});
    }
    if(path==='/state'&&request.method==='GET')return json(await repo.load(owner));
    if(path==='/archive'&&request.method==='POST')return json(await repo.archivePage(owner,await bodyJSON(request,4096)));
    if(path==='/state'&&request.method==='PUT'){
      const input=await bodyJSON(request,LIMITS.planBytes+2*1024*1024);
      if(activeOnly!==(input?.plannerView==='active'))throw new PlannerError(409,'STATE_SCHEMA_CHANGED','Planeransicht geändert. Bitte neu laden.');
      return json(await repo.save(owner,input));
    }
    if(path==='/resolve-time'&&request.method==='POST'){const body=await bodyJSON(request);return json({scheduledAt:resolveLocalTime(body.local,body.timezone,body.disambiguation)});}
    if(path==='/media'&&request.method==='POST'){
      if(request.headers.has('X-Planner-Design-Scope'))await assertDesignScope(request,owner,url.origin);
      if(!env.BUCKET)throw new PlannerError(503,'MEDIA_UNAVAILABLE','Medienspeicher ist noch nicht verfügbar.');
      const mimeType=request.headers.get('content-type')?.split(';')[0]??'';
      if(!MEDIA_TYPES.includes(mimeType))throw new PlannerError(415,'UNSUPPORTED_MEDIA','Erlaubt sind PNG, JPEG, GIF, WebP, MP4 und WebM.');
      const filename=namedHeader(request,'X-Planner-File-Name',255,'Medium');const altText=namedHeader(request,'X-Planner-Alt-Text',2000);
      const content=await bytes(request,LIMITS.uploadBytes,120000);
      if(!content.byteLength||!validMediaSignature(content,mimeType))throw new PlannerError(415,'INVALID_MEDIA','Dateiinhalt und Dateityp passen nicht zusammen.');
      const id=crypto.randomUUID();const key=`planner-media/${crypto.randomUUID()}/${id}`;
      await env.BUCKET.put(key,content,{httpMetadata:{contentType:mimeType}});
      try{return json(await repo.addMedia(owner,{id,key,filename,mimeType,size:content.byteLength,altText}),201);}
      catch(error){
        // Never delete bytes after an uncertain write or failed readback: the SQL
        // row may already be committed. Only a confirmed zero-row quota rejection
        // proves this request's new random object was never registered.
        if(error instanceof PlannerError&&error.code==='MEDIA_LIMIT'&&error.status===413){try{await env.BUCKET.delete(key);}catch{/* Private unregistered object retained; never expose its key. */}throw error;}
        throw new PlannerError(503,'MEDIA_STORAGE_UNCERTAIN','Der Ausgang der Bildspeicherung ist unklar. Bitte neu laden und prüfen; nicht automatisch erneut speichern.');
      }
    }
    const galleryItem=path.match(/^\/media\/([A-Za-z0-9_-]{1,100})\/description$/);
    if(galleryItem&&request.method==='PUT'){
      const {previous,alt}=await bodyJSON(request,16384)??{};
      if(typeof previous!=='string'||previous.length>500||typeof alt!=='string'||!alt.trim()||
         !alt.isWellFormed()||alt.length>500||alt.includes('\0'))
        throw new PlannerError(400,'INVALID_ALT','Bitte eine Bildbeschreibung mit bis zu 500 Zeichen eingeben.');
      return json(await repo.describeGalleryImage(owner,validId(galleryItem[1]),previous,alt.trim()));
    }
    const mediaMatch=path.match(/^\/media\/([A-Za-z0-9_-]{1,100})$/);
    if(mediaMatch&&['GET','HEAD'].includes(request.method)){
      return await servePlannerMedia(request,env,repo,owner,mediaMatch[1]);
    }
    return json({error:{code:'NOT_FOUND',message:'Planer-Endpunkt nicht gefunden.'}},404);
  }catch(error){if(error instanceof PlannerError)return json({error:{code:error.code,message:error.message,...(error.details?{details:error.details}:{})}},error.status);
    // Never send SQL, tokens, internal object keys, or raw exceptions to the browser.
    return json({error:{code:'STORAGE_ERROR',message:'Die Änderung konnte nicht sicher gespeichert werden. Bitte erneut laden und prüfen.'}},500);
  }
}

// Callers must establish authorization for this exact owner and media id.
export async function servePlannerMedia(request,env,repo,owner,mediaId){
  if(!env.BUCKET)throw new PlannerError(503,'MEDIA_UNAVAILABLE','Medienspeicher ist noch nicht verfügbar.');
  const media=await repo.getMedia(owner,validId(mediaId));
  if(!media)throw new PlannerError(404,'NOT_FOUND','Medium nicht gefunden.');
  // Ownership is established before parsing ranges, reporting length or R2 access.
  if(!MEDIA_TYPES.includes(media.mime_type))throw new PlannerError(500,'INVALID_MEDIA','Unzulässiger Medientyp.');
  const size=media.byte_size;
  if(!Number.isSafeInteger(size)||size<1||size>LIMITS.uploadBytes)throw new PlannerError(500,'INVALID_MEDIA','Ungültige Mediengröße.');
  const headers={'Content-Type':media.mime_type,'Content-Length':String(size),'Content-Disposition':`inline; filename*=UTF-8''${encodeURIComponent(media.filename)}`,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; sandbox",'Vary':'oai-authenticated-user-id','Accept-Ranges':'bytes'};
  // Range applies only to GET. Without validators, If-Range cannot match.
  const range=request.method==='GET'&&!request.headers.has('If-Range')?mediaRange(request.headers.get('Range'),size):null;
  if(range===false)return new Response(null,{status:416,headers:{...headers,'Content-Length':'0','Content-Range':`bytes */${size}`}});
  if(request.method==='HEAD'){
    const object=typeof env.BUCKET.head==='function'?await env.BUCKET.head(media.object_key):await env.BUCKET.get(media.object_key);
    if(!object)throw new PlannerError(404,'NOT_FOUND','Medium nicht gefunden.');
    if(object.body)void object.body.cancel().catch(()=>{});
    if(object.size!==size)throw new PlannerError(500,'INVALID_MEDIA','Mediengröße konnte nicht bestätigt werden.');
    return new Response(null,{headers});
  }
  const object=await env.BUCKET.get(media.object_key,range?{range}:undefined);
  if(!object)throw new PlannerError(404,'NOT_FOUND','Medium nicht gefunden.');
  // R2 can describe a full read as [0, size). Some stores omit that metadata.
  // An explicit range always requires an exact match, even for bytes=0-.
  const expected=range??{offset:0,length:size};
  const matches=object.range==null ? range===null :
    object.range.offset===expected.offset&&object.range.length===expected.length;
  if(!object.body||object.size!==size||!matches){
    void object.body?.cancel().catch(()=>{});throw new PlannerError(500,'INVALID_MEDIA','Medienbereich konnte nicht bestätigt werden.');
  }
  if(range){headers['Content-Length']=String(range.length);headers['Content-Range']=`bytes ${range.offset}-${range.offset+range.length-1}/${size}`;}
  return new Response(object.body,{status:range?206:200,headers});
}

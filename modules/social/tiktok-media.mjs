import {PlannerRepository} from '../data/repository.mjs';
import {mediaRange,validMediaSignature} from '../data/api.mjs';
import {hashOAuthState,OAuthHttpError,OAUTH_HTTP_HEADERS} from '../oauth/http-primitives.mjs';
import {createDeadline} from '../oauth/deadline.mjs';
import {TIKTOK_MEDIA_PREFIX,tiktokUploadEnabled} from './tiktok-config.mjs';

const invalid=()=>new OAuthHttpError(409,'TIKTOK_MEDIA_INVALID');
const unavailable=()=>new Response(null,{status:404,headers:OAUTH_HTTP_HEADERS});
const sizeLimit=8*1024*1024;

async function readBytes(bucket,entry) {
  const deadline=createDeadline(8000);
  let reader;
  try {
    const object=await deadline.run(bucket.get(entry.object_key));
    if (!object || object.size!==entry.byte_size || !object.body?.getReader) {
      void object?.body?.cancel().catch(()=>{});
      throw invalid();
    }
    reader=object.body.getReader();
    const bytes=new Uint8Array(entry.byte_size);
    let offset=0;
    for (;;) {
      const {done,value}=await deadline.run(reader.read());
      if (done) break;
      if (!(value instanceof Uint8Array) || offset+value.length>bytes.length) throw invalid();
      bytes.set(value,offset);
      offset+=value.length;
    }
    if (offset!==bytes.length || !validMediaSignature(bytes,entry.mime_type)) throw invalid();
    return bytes;
  } finally {
    void reader?.cancel().catch(()=>{});
    deadline.close();
  }
}

export async function readTikTokVideo(env,owner,id) {
  if (!tiktokUploadEnabled(env) || typeof id!=='string' || !/^[A-Za-z0-9_-]{1,100}$/.test(id)) throw invalid();
  const entry=await new PlannerRepository(env.DB).getMedia(owner,id);
  if (!entry || !['video/mp4','video/webm'].includes(entry.mime_type) || !Number.isSafeInteger(entry.byte_size) ||
      entry.byte_size<1 || entry.byte_size>sizeLimit || !entry.filename?.trim() || entry.filename.length>255 ||
      /[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/.test(entry.filename)) throw invalid();
  const bytes=await readBytes(env.BUCKET,entry);
  const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
  return {bytes,video:{id,type:entry.mime_type,name:entry.filename,size:entry.byte_size,digest}};
}

export async function verifiedTikTokVideo(env,row) {
  const {video,bytes}=await readTikTokVideo(env,row.owner_id,row.media_id);
  if (row.media_origin!==env.TAKT_TIKTOK_MEDIA_ORIGIN || video.type!==row.media_type || video.size!==row.media_size ||
      video.name!==row.media_name || video.digest!==row.media_digest) throw new OAuthHttpError(409,'SOCIAL_SOURCE_CHANGED');
  return {video,bytes};
}

// Capability URL for one approved video. This endpoint may run separately without
// a planner session, OAuth secrets or the keyring. It never accepts a bucket key.
export async function handleTikTokMedia(request,env,{clock=Date.now}={}) {
  try {
    const url=new URL(request.url);
    const ticket=url.pathname.slice(TIKTOK_MEDIA_PREFIX.length);
    if (!tiktokUploadEnabled(env) || url.origin!==env.TAKT_TIKTOK_MEDIA_ORIGIN ||
        url.href!==url.origin+TIKTOK_MEDIA_PREFIX+ticket || !/^[A-Za-z0-9_-]{43}$/.test(ticket) ||
        !['GET','HEAD'].includes(request.method)) return unavailable();
    const hash=await hashOAuthState(ticket);
    const find=()=>env.DB.prepare(
      "SELECT r.* FROM tiktok_publications AS r JOIN planner_social_credentials AS g "+
      "ON g.site_id=r.site_id AND g.owner_id=r.owner_id AND g.provider='tiktok' AND g.connection_id=r.connection_id "+
      "AND g.subject=r.target_subject AND g.revision>=r.connection_revision AND g.expires_at_ms>? "+
      "WHERE r.site_origin=? AND r.site_id=? AND r.media_origin=? AND r.ticket_hash=? "+
      "AND r.ticket_until_ms>? AND r.state IN ('sending','processing') AND r.cancel_requested_ms IS NULL"
    ).bind(clock(),env.TAKT_SITE_ORIGIN,env.TAKT_SITE_ID,url.origin,hash,clock()).first();
    const row=await find();
    if (!row) return unavailable();
    const {video,bytes}=await verifiedTikTokVideo(env,row);
    // Expiry, account disconnection, cancellation and delivery may race with R2.
    if ((await find())?.id!==row.id || !tiktokUploadEnabled(env) || clock()>=row.ticket_until_ms) return unavailable();
    const headers={...OAUTH_HTTP_HEADERS,'Content-Type':video.type,'Content-Length':String(video.size),
      'Accept-Ranges':'bytes','X-Robots-Tag':'noindex, nofollow, noarchive'};
    if (request.method==='HEAD') return new Response(null,{headers});
    const range=request.headers.has('If-Range')?null:mediaRange(request.headers.get('Range'),video.size);
    if (range===false) return new Response(null,{status:416,headers:{...headers,'Content-Length':'0',
      'Content-Range':'bytes */'+video.size}});
    if (!range) return new Response(bytes,{headers});
    const {offset,length}=range;
    return new Response(bytes.subarray(offset,offset+length),{status:206,headers:{...headers,
      'Content-Length':String(length),'Content-Range':'bytes '+offset+'-'+(offset+length-1)+'/'+video.size}});
  } catch { return unavailable(); }
}

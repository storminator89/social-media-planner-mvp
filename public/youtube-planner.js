import {createYouTubeConnectionClient} from './youtube-connection.js';
import {normalizeYouTubePlannerSource,validateYouTubeFile,YT_MAX_BYTES} from './youtube-upload-data.js';
import {inspectScheduleBinding} from './workflows/posting-schedules.mjs';

const validId=value=>typeof value==='string' && /^[A-Za-z0-9_-]{1,100}$/.test(value);
const changed=()=>Error('VIDEO_NOT_AVAILABLE');
const account=()=>Error('YOUTUBE_NOT_READY');
const text=value=>typeof value==='string' && value.isWellFormed();
const options={credentials:'same-origin',cache:'no-store',redirect:'error',headers:{'X-Planner-Request':'1'}};

export function youtubePlannerReference(hash) {
  if (typeof hash!=='string' || !hash.startsWith('#youtube-planner=') || hash.length>300) return null;
  const values=new URLSearchParams(hash.slice(1));
  const postId=values.get('youtube-planner'),channelId=values.get('channel'),revision=values.get('revision');
  if (values.size!==3 || !validId(postId) || !validId(channelId) || !/^(?:0|[1-9]\d*)$/.test(revision) ||
      !Number.isSafeInteger(Number(revision))) return null;
  return {postId,channelId,revision:Number(revision)};
}

// The deep link is only a reference. Use the signed-in planner's current variant and its private
// media record, never a remote URL, title or file provided by the caller.
export function youtubePlannerSource(state,ref) {
  if (!ref || state?.schemaVersion!==3 || state.revision!==ref.revision ||
      !Array.isArray(state.channels) || !Array.isArray(state.posts) || !Array.isArray(state.media)) throw changed();
  const channel=state.channels.find(c=>c.id===ref.channelId);
  const post=state.posts.find(p=>p.id===ref.postId);
  const variant=post?.variants?.find(v=>v.channelId===ref.channelId);
  if (!channel?.enabled || channel.platform!=='youtube' || !['planned','draft'].includes(post?.stage) ||
      post.cover!==null || !text(post.title) || variant?.format!=='post' || variant.status!==post.stage ||
      !Array.isArray(variant.mediaIds) || variant.mediaIds.length!==1 || !validId(variant.mediaIds[0]) ||
      typeof variant.inheritsBody!=='boolean') throw changed();
  if (post.scheduleBinding && inspectScheduleBinding(post,state.channels).state==='needs_review') throw changed();
  const media=state.media.find(m=>m.id===variant.mediaIds[0]);
  const description=variant.inheritsBody?post.body:variant.body;
  if (!media || !['video/mp4','video/webm'].includes(media.mimeType) || !text(media.filename) ||
      media.url!=='/api/planner/media/'+media.id || !Number.isSafeInteger(media.size) ||
      media.size<1 || media.size>YT_MAX_BYTES || !text(description)) throw changed();
  const suggestion=description.trim().split(/[\r\n]/,1)[0] || media.filename.replace(/\.[^.]+$/,'');
  const heading=post.title.trim() || Array.from(suggestion).slice(0,100).join('');
  return {media,title:heading,description};
}

async function readFile(response,media,signal) {
  if (response.status!==200 || response.redirected || response.headers.get('Content-Type')!==media.mimeType ||
      response.headers.get('Content-Length')!==String(media.size) || !response.body) {
    await response.body?.cancel();
    throw changed();
  }
  const reader=response.body.getReader(),parts=[];
  let size=0;
  try {
    while (true) {
      signal.throwIfAborted();
      const {done,value}=await reader.read();
      if (done) break;
      size+=value.byteLength;
      if (size>media.size) throw changed();
      parts.push(value);
    }
  } finally { await reader.cancel().catch(()=>{}); }
  if (size!==media.size) throw changed();
  const file=new File(parts,media.filename,{type:media.mimeType});
  validateYouTubeFile(file);
  return file;
}

export async function loadYoutubePlannerVideo(ref,{signal,fetcher=globalThis.fetch.bind(globalThis),
  client=createYouTubeConnectionClient({fetcher}),now=Date.now}={}) {
  let source;
  try { source=normalizeYouTubePlannerSource(ref); } catch { throw changed(); }
  const request={...options,signal};
  const response=await fetcher('/api/planner/state',request);
  if (response.status!==200 || response.redirected || !/^application\/json(?:\s*;|$)/i.test(response.headers.get('Content-Type'))) throw changed();
  const {media,title,description}=youtubePlannerSource(await response.json(),source);
  signal.throwIfAborted();
  const readiness=await client.load({signal}).catch(()=>{throw account();});
  const valid=()=>readiness?.stage==='linked' && readiness.targetConfirmed && readiness.capabilities?.privateUpload &&
    readiness.capabilities.mediaIngest && readiness.connection?.expiresAtMs>now() &&
    readiness.connection.channelId===readiness.expectedChannelId;
  if (!valid()) throw account();
  signal.throwIfAborted();
  const file=await readFile(await fetcher(media.url,request),media,signal);
  signal.throwIfAborted();
  if (!valid()) throw account();
  return {readiness,draft:{file,title,description,source}};
}

import {normalizeChannelMediaItems,normalizeMediaItems} from './workflows/media-items.mjs';

function savedLists(post) {
  const lists=Object.hasOwn(post,'channelMediaItems') ? post.channelMediaItems :
    Object.fromEntries(post.channels.map(id=>[id,post.mediaItems]));
  return normalizeChannelMediaItems(lists,post.channels,post.mediaItems);
}

export function channelMediaEligible({state,postId,revision,savedRevision,editor,initialEditor,busy=false,restored=false,open=false}={}) {
  const post=state?.posts?.find(p=>p.id===postId);
  if (!post || !open || busy || restored || editor!==initialEditor || typeof editor!=='string' ||
      !Number.isSafeInteger(revision) || revision!==state.revision || revision!==savedRevision ||
      post.status!=='draft' || post.scheduledAt!==null || post.scheduledInstant!==null || post.scheduleBinding!==null ||
      !Array.isArray(post.channels) || post.channels.length<2) return false;
  try { savedLists(post); return true; } catch { return false; }
}

// The picker sees only stored references present in loaded posts. Any conflicting
// occurrence, including an image and a video sharing one ID, excludes that ID.
function savedCatalog(state) {
  const catalog=new Map(),blocked=new Set();
  for (const post of state.posts) {
    for (const list of [post.mediaItems,...Object.values(post.channelMediaItems??{})]) {
      if (!Array.isArray(list)) continue;
      for (const candidate of list) {
        const id=Object.getOwnPropertyDescriptor(candidate??{},'id')?.value;
        if (typeof id!=='string' || blocked.has(id)) continue;
        try {
          const [media]=normalizeMediaItems([candidate]);
          if (media.alt.trim() && (!catalog.has(id) || JSON.stringify(media)===JSON.stringify(catalog.get(id)))) {
            catalog.set(id,media);
            continue;
          }
        } catch { /* Invalid metadata must also exclude an earlier matching ID. */ }
        blocked.add(id);
        catalog.delete(id);
      }
    }
  }
  return catalog;
}

export function prepareChannelMedia(context) {
  if (!channelMediaEligible(context)) throw Error('Gespeicherten Entwurf mit mindestens zwei Kanälen erneut öffnen.');
  const post=context.state.posts.find(p=>p.id===context.postId);
  return {postId:post.id,revision:context.revision,editor:context.editor,generation:context.generation,
    state:JSON.stringify(context.state),post:structuredClone(post),channelMediaItems:savedLists(post),catalog:savedCatalog(context.state)};
}

export function channelMediaMatches(preview,context) {
  return !!preview && channelMediaEligible(context) && preview.postId===context.postId &&
    preview.revision===context.revision && preview.editor===context.editor && preview.generation===context.generation &&
    preview.state===JSON.stringify(context.state);
}

function normalizedSelection(preview,selection) {
  const primary=Object.getOwnPropertyDescriptor(selection??{},preview.post.channels[0])?.value;
  return normalizeChannelMediaItems(selection,preview.post.channels,primary);
}

export function validateChannelMediaSelection(preview,selection) {
  const map=normalizedSelection(preview,selection);
  for (const media of Object.values(map).flat()) {
    if (JSON.stringify(media)!==JSON.stringify(preview.catalog.get(media.id))) {
      throw Error('Medium oder Beschreibung nicht bestätigt. Bitte die Auswahl erneut öffnen.');
    }
  }
  return map;
}

export function channelMediaRecovery(preview,selection) {
  const map=normalizedSelection(preview,selection);
  return {...structuredClone(preview.post),mediaItems:structuredClone(map[preview.post.channels[0]]),channelMediaItems:map};
}

// A private planner URL is the only permitted source. No data URL, upload or autoplay.
export function decodeChannelVideo(media,{signal,doc=document,timeoutMs=15000}={}) {
  const [stored]=normalizeMediaItems([media]);
  if (!stored.id || !stored.type.startsWith('video/')) throw Error('Ungültige Videoreferenz.');
  return new Promise((resolve,reject)=>{
    const video=doc.createElement('video');
    let done=false;
    const finish=error=>{
      if (done) return;
      done=true;
      clearTimeout(timer);
      signal?.removeEventListener('abort',cancel);
      video.onloadeddata=null;
      video.onerror=null;
      try { video.removeAttribute('src'); video.load(); } catch { /* Detached player. */ }
      if (error) reject(error); else resolve();
    };
    const cancel=()=>finish(Error('Videoauswahl abgebrochen.'));
    const failed=()=>finish(Error('Video konnte nicht geladen werden. Die Auswahl bleibt erhalten.'));
    const timer=setTimeout(failed,timeoutMs);
    signal?.addEventListener('abort',cancel,{once:true});
    if (signal?.aborted) return cancel();
    video.muted=true;
    video.playsInline=true;
    video.preload='auto';
    video.onloadeddata=()=>{
      if (video.videoWidth>0 && video.videoHeight>0) finish();
      else failed();
    };
    video.onerror=failed;
    try { video.src=stored.url; } catch { failed(); }
  });
}

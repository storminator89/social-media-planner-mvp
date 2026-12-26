import {PlannerError} from '../data/domain.mjs';
import {preparePin} from '../social/pin-data.mjs';
import {pinterestTarget,validPinBookmark} from '../social/pinterest.mjs';
import {heartbeatAge} from './cloud-config.mjs';
import {scheduleFresh} from '../social/publication-store.mjs';

const unavailable=()=>new PlannerError(409,'SOCIAL_TARGET_UNAVAILABLE','Prüfe die Pinterest-Freigabe, die Laufzeit und den Terminversand.');
const invalidMedia=()=>new PlannerError(409,'PIN_MEDIA_INVALID','Das Pinterest-Bild ist nicht verfügbar oder wurde geändert.');

// Only the explicitly requested public list or individual board may be read.
// With no selector (local readiness checks), even a GET must fail closed.
export function boardReader(transport,{boardId,bookmark}={}) {
  const base='https://api.pinterest.com/v5/boards';
  let expected=null;
  if (typeof boardId==='string' && /^[1-9][0-9]{0,31}$/.test(boardId) && bookmark===undefined) {
    expected=base+'/'+boardId;
  } else if (boardId===undefined && (bookmark===null || validPinBookmark(bookmark))) {
    const query=new URLSearchParams({privacy:'PUBLIC',page_size:'20'});
    if (bookmark!==null) query.set('bookmark',bookmark);
    expected=base+'?'+query;
  }
  return request=>{
    if (!expected || !(request instanceof Request) || request.url!==expected ||
        request.method!=='GET' || request.body!==null || !['error','manual'].includes(request.redirect) ||
        request.signal?.aborted || request.headers.has('cookie') || request.headers.has('oai-authenticated-user-id')) {
      throw Error('API_PROVIDER_NETWORK_DISABLED');
    }
    return transport(request);
  };
}

export function createPinAutomation(env,{owner,siteOrigin,enabled},clock,transport) {
  async function available(selector) {
    if (!enabled || env.TAKT_PINTEREST_AUTOMATION_ENABLED!=='true' || typeof transport!=='function') return null;
    try {
      const target=await pinterestTarget(env,{owner,siteOrigin,clock,transport:boardReader(transport,selector)});
      if (target && await scheduleFresh(env.DB,siteOrigin,target.siteId,'pinterest',clock(),env)) return target;
    } catch { /* Missing migrations or unreadable credentials cannot authorize a Pin. */ }
    return null;
  }

  // Pinterest I/O may overlap a disconnect, a new grant or a scheduler outage.
  async function verify(target) {
    const current=await available();
    if (!current || current.siteId!==target.siteId || current.connectionId!==target.connectionId ||
        current.revision!==target.revision || current.subject!==target.subject || current.label!==target.label ||
        current.expiresAtMs!==target.expiresAtMs) throw unavailable();
  }

  async function boards(bookmark=null) {
    if (bookmark!==null && !validPinBookmark(bookmark)) {
      throw new PlannerError(400,'PIN_BOOKMARK_INVALID','Verwende nur die Seitenmarke aus der letzten Pinnwandliste.');
    }
    const target=await available({bookmark});
    if (!target) throw unavailable();
    let page;
    try { page=await target.boards(bookmark); }
    catch { throw new PlannerError(503,'PIN_BOARDS_UNAVAILABLE','Die Pinterest-Pinnwände sind gerade nicht erreichbar.'); }
    await verify(target);
    return {targetLabel:target.label,...page};
  }

  async function prepare(post,variant,input,media,target) {
    const channel=input?.channels?.find(item=>item.id==='pinterest');
    const asset=media?.find(item=>item.id===variant.mediaIds[0]);
    if (variant.mediaIds.length!==1 || typeof asset?.altText!=='string' || !asset.altText.trim() || channel?.mediaIds?.length!==1 ||
        channel.mediaIds[0]!==asset.id || !['publish','schedule'].includes(input.mode)) {
      throw new PlannerError(422,'INVALID_PIN_POST','Wähle für Pinterest ein Bild mit Alternativtext.');
    }
    let pin;
    try {
      pin=await preparePin(env,owner,target,{boardId:channel.boardId,title:post.title,description:variant.body,
        mediaId:asset.id,alt:asset.altText,link:null});
    } catch (error) {
      if (error?.message==='PINTEREST_BOARD_UNAVAILABLE' || error?.code==='PIN_BOARD_INVALID') {
        throw new PlannerError(error.status===400?400:409,'PIN_BOARD_INVALID','Wähle eine eigene öffentliche Pinterest-Pinnwand.');
      }
      if (error?.code==='PIN_FIELDS_INVALID' || error?.code==='SOCIAL_TEXT_INVALID') {
        throw new PlannerError(422,'INVALID_PIN_POST','Prüfe Titel, Beschreibung und Alternativtext des Pins.');
      }
      throw invalidMedia();
    }
    if (pin.image.alt!==pin.alt || pin.image.type!==asset.mimeType || pin.image.size!==asset.size) throw invalidMedia();
    await verify(target);
    return pin;
  }
  return {available,boards,prepare};
}

// The planner CAS protects the post, not the independently rotating grant or the media library.
// Preserve a blocked receipt when any of those prerequisites changed before the final batch.
export function pinGuards({siteOrigin,owner,target,pin,now,due,env}) {
  const {siteId,connectionId,revision,subject}=target;
  return {
    sql:`OR NOT EXISTS (SELECT 1 FROM planner_social_credentials WHERE site_id=? AND owner_id=? AND provider='pinterest'
        AND connection_id=? AND revision=? AND subject=? AND expires_at_ms>?)
      OR NOT EXISTS (SELECT 1 FROM pinterest_schedule_heartbeats WHERE site_origin=? AND site_id=? AND provider='pinterest'
        AND last_seen_at_ms BETWEEN ? AND ?)
      OR NOT EXISTS (SELECT 1 FROM planner_media WHERE owner_id=? AND id=? AND mime_type=? AND byte_size=? AND alt_text=?)`,
    values:[siteId,owner,connectionId,revision,subject,Math.max(due,now),siteOrigin,siteId,now-heartbeatAge(env),now,
      owner,pin.image.id,pin.image.type,pin.image.size,pin.image.alt]
  };
}

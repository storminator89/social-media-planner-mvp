import {CHANNELS,META_TEXT_LIMITS} from './data-client/planner-targets.mjs';
import {readInstagramReadiness,readMetaReadiness} from './meta-auth.js';
import {canSendMetaMedia,metaHandoffReference} from './meta-handoff.js';
import {isTimeZone} from './model.js';
import {batchRequest} from './queue-batch-request.js';
import {scheduleIssueMessage,scheduleTooSoon} from './schedule-feedback.js';
import {normalizeMediaItems} from './workflows/media-items.mjs';

const publishing = '/api/providers/meta/publishing/';
const previews = new WeakMap();
const invalid = 'Vorschau nicht bestätigt. Prüfe Konto und Beitrag.';
const changed = 'Beitrag oder Termin geändert. Prüfe die Vorschau erneut.';
const expired = 'Vorschau abgelaufen. Prüfe den Beitrag erneut.';
const connect = 'Verbinde das Konto erneut.';
const blocked = message => ({state:'blocked',message});
const unknown = () => ({state:'unconfirmed',message:'Freigabe unklar. Prüfe den Versandverlauf.'});
const id = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,100}$/.test(value);
const metaId = value => typeof value === 'string' && /^[1-9][0-9]{0,30}$/.test(value);
const instant = value => typeof value === 'string' && value.length === 24 && new Date(value).toJSON() === value;
const label = value => typeof value === 'string' && value.trim() && value.length <= 255 && value.isWellFormed() &&
  !/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/u.test(value);
const targetName = value => label(value) && value === value.trim() &&
  !/[<>\x80-\x9f\u2028\u2029]|https?:\/\/|(?:access_token|refresh_token|client_secret)=|^Bearer\s/i.test(value);

// Only exact server refusals before acceptance can release the approval.
const refusals = {
  META_PUBLISHING_DISABLED:[503,'Versand nicht freigeschaltet.'],
  META_INSTAGRAM_MEDIA_DISABLED:[503,'Instagram-Medienabruf nicht freigeschaltet.'],
  META_MEDIA_UNAVAILABLE:[400,'Gespeichertes Medium nicht verfügbar.'],
  META_CONNECTION_REQUIRED:[409,connect],
  META_CONNECTION_CHANGED:[409,'Konto geändert. Prüfe die Verbindung.'],
  META_REVIEW_EXPIRED:[409,expired],
  META_SOURCE_CHANGED:[409,changed],
  META_SCHEDULE_SOURCE_CHANGED:[409,changed],
  META_SCHEDULE_CONFLICT:[409,'Prüfe den vorhandenen Versand im Verlauf.'],
  META_DUPLICATE:[409,'Bereits veröffentlicht. Prüfe den Verlauf.'],
  META_ALREADY_MANUALLY_PUBLISHED:[409,'Bereits manuell bestätigt.'],
  META_SCHEDULING_UNAVAILABLE:[503,scheduleIssueMessage('unavailable')],
  META_SCHEDULE_TOO_SOON:[409,scheduleIssueMessage('too_soon')],
  META_SCHEDULE_TOO_FAR:[409,scheduleIssueMessage('too_late')],
  META_SCHEDULE_ACCESS_EXPIRES:[409,scheduleIssueMessage('access_expires')]
};

function refusal(status,value,immediate=false) {
  const code = value?.error?.code;
  if (typeof code !== 'string' || Object.keys(value).length !== 1 || Object.keys(value.error).length !== 1) return null;
  if (!Object.hasOwn(refusals,code) || (immediate ? code.startsWith('META_SCHEDUL') : code === 'META_SOURCE_CHANGED')) return null;
  const [expected,message] = refusals[code];
  return status === expected ? message : null;
}

function source(item,immediate,week=false) {
  const {provider,text,postId,channelId,revision,scheduledAt,timezone,media} = item;
  if (immediate) {
    if (item.mode !== 'immediate' || scheduledAt !== null || timezone !== null ||
        Object.keys(item).sort().join(',') !== 'channelId,media,mode,postId,provider,revision,scheduledAt,text,timezone' ||
        channelId !== provider && CHANNELS.some(channel=>channel.id===channelId)) throw Error(invalid);
  } else if (item.mode !== undefined || !instant(scheduledAt) || !isTimeZone(timezone) || timezone.length > 100) throw Error(invalid);
  if(provider==='facebook' && media?.type==='video/mp4' && (!week || immediate))throw Error(invalid);
  const items = normalizeMediaItems(media === null ? [] : [media]);
  if (!metaHandoffReference(postId,channelId,revision) || !canSendMetaMedia(provider,items) ||
      items.length && (!label(items[0].name) || !items[0].alt.isWellFormed()) ||
      typeof text !== 'string' || text.length > 10000 || !text.isWellFormed() || /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(text) ||
      [...text].length > META_TEXT_LIMITS[provider] || !text.trim() && !items.length) throw Error(invalid);
  const body = {provider,text,mediaId:items[0]?.id ?? null,source:{postId,channelId,revision}};
  return {body,media:items[0] ?? null,scheduledAt,timezone};
}

function windowIssue(scheduledAt,time,native=false) {
  if (native && scheduleTooSoon(scheduledAt,time,true)) return scheduleIssueMessage('facebook_too_soon');
  if (scheduleTooSoon(scheduledAt,time)) return scheduleIssueMessage('too_soon');
  if (Date.parse(scheduledAt) - time > 30 * 86400000) return scheduleIssueMessage('too_late');
}

async function readiness(provider,options) {
  async function get(name,parse) {
    const {status,value} = await batchRequest('/api/providers/'+name+'/oauth/readiness',undefined,options);
    if (status !== 200) throw Error(invalid);
    return parse(value);
  }
  const meta = await get('meta',readMetaReadiness);
  return provider === 'instagram' && meta.directInstagram ? get('instagram',readInstagramReadiness) : meta;
}

function grantIssue(status,provider,time) {
  const instagram = provider === 'instagram';
  if (instagram && status.instagramMediaUnavailable) return 'Instagram-Medienspeicher fehlt.';
  if (status.stage === 'not_configured') return 'Konto nicht eingerichtet.';
  if (status.stage !== 'linked' || status.connection.expiresAtMs <= time) return connect;
  if (!status.publishingEnabled || instagram && !status.instagramPublishingEnabled) return 'Versand nicht freigeschaltet.';
}

function readPreview(value,expected,account,time) {
  const {body,media,scheduledAt,timezone} = expected;
  const facebook = body.provider === 'facebook';
  const targetId = facebook ? account.pageId : account.instagramAccountId;
  const targetLabel = facebook ? account.pageName : '@'+account.instagramUsername;
  const {id,expiresAtMs,target} = value ?? {};
  const reel = media?.type === 'video/mp4';
  const hasSlot = Object.hasOwn(value,'schedule'), hasIssue = Object.hasOwn(value,'scheduleIssue');
  if (typeof id !== 'string' || !/^[a-f0-9]{64}$/.test(id) || value.state !== 'review' ||
      value.provider !== body.provider || value.text !== body.text || Object.keys(value).length !== (hasSlot || hasIssue ? 8 : 7) ||
      !Number.isSafeInteger(time) || time < 0 || !Number.isSafeInteger(expiresAtMs) || expiresAtMs <= time ||
      !Number.isFinite(new Date(expiresAtMs).getTime()) || account.expiresAtMs <= time ||
      !targetId || target?.id !== targetId || !targetName(targetLabel) || target.label !== targetLabel || Object.keys(target).length !== 2 ||
      (media ? value.media?.id !== media.id || value.media.name !== media.name ||
        value.media.kind !== (reel ? 'reel' : undefined) || Object.keys(value.media).length !== (reel ? 3 : 2) : value.media !== null)) throw Error(invalid);
  if (scheduledAt === null) {
    if (hasSlot || hasIssue || !metaId(targetId)) throw Error(invalid);
    return Object.freeze({id,targetLabel,expiresAtMs:Math.min(expiresAtMs,account.expiresAtMs)});
  }
  const native = facebook && value.schedule?.nativeFacebook===true;
  const hourly = value.schedule?.hourly===true;
  let issue;
  if (hasSlot) {
    if (hasIssue || value.schedule?.scheduledAt !== scheduledAt || value.schedule.timezone !== timezone ||
        Object.keys(value.schedule).length !== (native || hourly ? 3 : 2)) throw Error(invalid);
    issue = windowIssue(scheduledAt,time,native);
    if (!issue && Date.parse(scheduledAt) >= account.expiresAtMs) issue = scheduleIssueMessage('access_expires');
  } else {
    issue = scheduleIssueMessage(hasIssue ? value.scheduleIssue : 'unavailable');
  }
  return Object.freeze({id,targetLabel,expiresAtMs,...(native && {nativeFacebook:true}),
    ...(hourly && {hourly:true}),...(issue ? {issue} : {})});
}

async function preview(item,immediate,{fetcher=globalThis.fetch,now=Date.now,signal}={},week=false) {
  let message;
  try {
    const expected = source(item,immediate,week);
    const status = await readiness(expected.body.provider,{fetcher,signal});
    const time = now();
    message = grantIssue(status,expected.body.provider,time);
    if (message || !Number.isSafeInteger(time) || time < 0 ||
        immediate && JSON.stringify(expected) !== JSON.stringify(source(item,true))) throw Error(invalid);
    const result = await batchRequest(publishing+'preview',expected.body,{fetcher,signal});
    if (result.status !== 200) {
      message = result.status === 409 && result.value?.error?.code === 'META_SOURCE_CHANGED'
        ? changed : refusal(result.status,result.value) ?? invalid;
      throw Error(message);
    }
    const review = readPreview(result.value,expected,status.connection,now());
    if (signal?.aborted || JSON.stringify(expected) !== JSON.stringify(source(item,immediate,week))) throw Error(invalid);
    // Keep the approved source out of the DOM. A copied ID cannot authorize a different variant.
    previews.set(review,{expected,immediate,week,account:immediate ? status.connection : null,signal});
    return review;
  } catch {
    throw Error(message ?? invalid);
  }
}

export const previewMetaSlot = (item,options) => preview(item,false,options);
export const previewMetaWeekSlot = (item,options) => preview(item,false,options,true);
export const previewMetaNow = (item,options) => preview(item,true,options);

async function schedule(review,{body,scheduledAt,timezone},fetcher) {
  try {
    const {status,value} = await batchRequest(publishing+'schedule',{id:review.id,confirm:true},
      {fetcher,timeoutMs:review.nativeFacebook ? 55000 : 15000});
    if (status !== 200) {
      const message = refusal(status,value);
      return message ? blocked(message) : unknown();
    }
    if (value?.id !== review.id || value.provider !== body.provider || value.state !== 'scheduled' || value.scheduled !== true ||
        value.scheduledAt !== scheduledAt || value.timezone !== timezone || value.targetLabel !== review.targetLabel ||
        value.postId !== body.source.postId || value.channelId !== body.source.channelId || !id(value.variantId) ||
        !instant(value.recordedAt) || value.nativeFacebook !== review.nativeFacebook ||
        Object.keys(value).length !== (review.nativeFacebook ? 12 : 11)) return unknown();
    return {state:'scheduled'};
  } catch {
    return unknown();
  }
}

function immediateReceipt(value,review,{expected,account}) {
  const {provider} = expected.body;
  if (value?.id !== review.id || value.provider !== provider) return unknown();
  const fields = Object.keys(value).length;
  const instagram = provider === 'instagram';
  if (value.state === 'rejected' && fields === 3) return blocked('Versand abgelehnt. Prüfe Konto und Beitrag.');
  // Instagram container creation is not publication. Only the individual
  // receipt permits the separate, explicit step to finish processing.
  if (instagram && value.state === 'processing' && fields === 3) {
    return {state:'processing',message:'Im Versandverlauf abschließen.'};
  }
  if (value.state !== 'published' || typeof value.remoteId !== 'string') return unknown();
  if (instagram) {
    if (!metaId(value.remoteId)) return unknown();
    if (fields === 5 && value.warning === 'CAPTION_NOT_ATTACHED') return {state:'published',message:'Bildunterschrift fehlt.'};
    if (fields === 5 && value.warning === 'USER_TAGGING_FAILURE') return {state:'published',message:'Kontomarkierung fehlgeschlagen.'};
  } else if (!value.remoteId.startsWith(account.pageId+'_') || !metaId(value.remoteId.slice(account.pageId.length+1))) return unknown();
  return fields === 4 ? {state:'published'} : unknown();
}

async function submit(item,review,entry,{fetcher,now,signal}) {
  try {
    const {provider} = entry.expected.body;
    const status = await readiness(provider,{fetcher,signal});
    const time = now();
    if (!Number.isSafeInteger(time) || time < 0 || time >= review.expiresAtMs) return blocked(expired);
    const issue = grantIssue(status,provider,time);
    if (issue) return blocked(issue);
    if (JSON.stringify(status.connection) !== JSON.stringify(entry.account)) return blocked('Konto geändert. Prüfe die Verbindung.');
    if (signal?.aborted || JSON.stringify(source(item,true)) !== JSON.stringify(entry.expected)) return blocked(changed);
  } catch {
    return blocked(invalid);
  }
  try {
    // Include time for the server to fetch and verify media before sending.
    const {status,value} = await batchRequest(publishing+'submit',{id:review.id,confirm:true},{fetcher,signal,immediate:true,timeoutMs:35000});
    if (status === 200) return immediateReceipt(value,review,entry);
    const message = refusal(status,value,true);
    return message ? blocked(message) : unknown();
  } catch {
    return unknown();
  }
}

async function approve(item,review,immediate,{fetcher=globalThis.fetch,now=Date.now,signal}={}) {
  const entry = previews.get(review);
  try {
    if (!entry || entry.immediate !== immediate || JSON.stringify(source(item,immediate,entry.week)) !== JSON.stringify(entry.expected)) return blocked(changed);
    if (entry.result) return entry.result;
    if (immediate && entry.signal) signal = signal ? AbortSignal.any([entry.signal,signal]) : entry.signal;
    if (immediate && signal?.aborted) return blocked(changed);
    if (review.issue) return blocked(review.issue);
    const time = now();
    if (!Number.isSafeInteger(time) || time < 0 || time >= review.expiresAtMs) return blocked(expired);
    const issue = !immediate && windowIssue(entry.expected.scheduledAt,time,review.nativeFacebook);
    if (issue) return blocked(issue);
  } catch {
    return blocked(changed);
  }
  // Reserve this approval before the first await, including the grant recheck.
  entry.result = Promise.resolve().then(() => immediate
    ? submit(item,review,entry,{fetcher,now,signal}) : schedule(review,entry.expected,fetcher));
  return entry.result;
}

export const approveMetaSlot = (item,review,options) => approve(item,review,false,options);
export const publishMetaNow = (item,review,options) => approve(item,review,true,options);

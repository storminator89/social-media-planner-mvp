import {META_TEXT_LIMITS} from './data-client/planner-targets.mjs';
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
  META_SCHEDULE_SOURCE_CHANGED:[409,changed],
  META_SCHEDULE_CONFLICT:[409,'Prüfe den vorhandenen Versand im Verlauf.'],
  META_DUPLICATE:[409,'Bereits veröffentlicht. Prüfe den Verlauf.'],
  META_ALREADY_MANUALLY_PUBLISHED:[409,'Bereits manuell bestätigt.'],
  META_SCHEDULING_UNAVAILABLE:[503,scheduleIssueMessage('unavailable')],
  META_SCHEDULE_TOO_SOON:[409,scheduleIssueMessage('too_soon')],
  META_SCHEDULE_TOO_FAR:[409,scheduleIssueMessage('too_late')],
  META_SCHEDULE_ACCESS_EXPIRES:[409,scheduleIssueMessage('access_expires')]
};

function refusal(status,value) {
  const code = value?.error?.code;
  if (typeof code !== 'string' || !Object.hasOwn(refusals,code) ||
      Object.keys(value).length !== 1 || Object.keys(value.error).length !== 1) return null;
  const [expected,message] = refusals[code];
  return status === expected ? message : null;
}

function slot({provider,text,postId,channelId,revision,scheduledAt,timezone,media}) {
  const items = normalizeMediaItems(media === null ? [] : [media]);
  if (!metaHandoffReference(postId,channelId,revision) || !canSendMetaMedia(provider,items) ||
      items.length && (!label(items[0].name) || !items[0].alt.isWellFormed()) ||
      !instant(scheduledAt) || !isTimeZone(timezone) || timezone.length > 100 ||
      typeof text !== 'string' || text.length > 10000 || !text.isWellFormed() || /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(text) ||
      [...text].length > META_TEXT_LIMITS[provider] || !text.trim() && !items.length) throw Error(invalid);
  const body = {provider,text,mediaId:items[0]?.id ?? null,source:{postId,channelId,revision}};
  return {body,media:items[0] ?? null,scheduledAt,timezone};
}

function windowIssue(scheduledAt,time) {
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
  let issue;
  if (hasSlot) {
    if (hasIssue || value.schedule?.scheduledAt !== scheduledAt || value.schedule.timezone !== timezone ||
        Object.keys(value.schedule).length !== 2) throw Error(invalid);
    issue = windowIssue(scheduledAt,time);
    if (!issue && Date.parse(scheduledAt) >= account.expiresAtMs) issue = scheduleIssueMessage('access_expires');
  } else {
    issue = scheduleIssueMessage(hasIssue ? value.scheduleIssue : 'unavailable');
  }
  return Object.freeze({id,targetLabel,expiresAtMs,...(issue ? {issue} : {})});
}

export async function previewMetaSlot(item,{fetcher=globalThis.fetch,now=Date.now,signal}={}) {
  let message;
  try {
    const expected = slot(item);
    const instagram = expected.body.provider === 'instagram';
    const status = await readiness(expected.body.provider,{fetcher,signal});
    const time = now();
    if (instagram && status.instagramMediaUnavailable) message = 'Instagram-Medienspeicher fehlt.';
    else if (status.stage === 'not_configured') message = 'Konto nicht eingerichtet.';
    else if (status.stage !== 'linked' || status.connection.expiresAtMs <= time) message = connect;
    else if (!status.publishingEnabled || instagram && !status.instagramPublishingEnabled) message = 'Versand nicht freigeschaltet.';
    if (message || !Number.isSafeInteger(time) || time < 0) throw Error(invalid);
    const result = await batchRequest(publishing+'preview',expected.body,{fetcher,signal});
    if (result.status !== 200) {
      message = result.status === 409 && result.value?.error?.code === 'META_SOURCE_CHANGED'
        ? changed : refusal(result.status,result.value) ?? invalid;
      throw Error(message);
    }
    const review = readPreview(result.value,expected,status.connection,now());
    if (signal?.aborted || JSON.stringify(expected) !== JSON.stringify(slot(item))) throw Error(invalid);
    // Keep the approved source out of the DOM. A copied ID cannot authorize a different variant.
    previews.set(review,{expected});
    return review;
  } catch {
    throw Error(message ?? invalid);
  }
}

async function schedule(review,{body,scheduledAt,timezone},fetcher) {
  try {
    const {status,value} = await batchRequest(publishing+'schedule',{id:review.id,confirm:true},{fetcher});
    if (status !== 200) {
      const message = refusal(status,value);
      return message ? blocked(message) : unknown();
    }
    if (value?.id !== review.id || value.provider !== body.provider || value.state !== 'scheduled' || value.scheduled !== true ||
        value.scheduledAt !== scheduledAt || value.timezone !== timezone || value.targetLabel !== review.targetLabel ||
        value.postId !== body.source.postId || value.channelId !== body.source.channelId || !id(value.variantId) ||
        !instant(value.recordedAt) || Object.keys(value).length !== 11) return unknown();
    return {state:'scheduled'};
  } catch {
    return unknown();
  }
}

export async function approveMetaSlot(item,review,{fetcher=globalThis.fetch,now=Date.now}={}) {
  const entry = previews.get(review);
  try {
    if (!entry || JSON.stringify(slot(item)) !== JSON.stringify(entry.expected)) return blocked(changed);
    if (entry.result) return entry.result;
    if (review.issue) return blocked(review.issue);
    const time = now();
    if (!Number.isSafeInteger(time) || time < 0 || time >= review.expiresAtMs) return blocked(expired);
    const issue = windowIssue(entry.expected.scheduledAt,time);
    if (issue) return blocked(issue);
  } catch {
    return blocked(changed);
  }
  // Double clicks and lost responses must never start another scheduling request.
  entry.result = Promise.resolve().then(() => schedule(review,entry.expected,fetcher));
  return entry.result;
}

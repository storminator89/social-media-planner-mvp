import {batchRequest} from './queue-batch-request.js';
import {checkSocialSlot,readSocialResult,socialErrorMessage} from './social-publish.js';
import {validSocialText} from './social-text.js';
import {scheduleIssueMessage,scheduleTooSoon} from './schedule-feedback.js';

const reviews = new WeakMap();
const pages = new WeakSet();
const validId = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,100}$/.test(value);
const endpoint = provider => '/api/providers/'+provider+'/publishing/';
const blocked = message => ({state:'blocked',message});
const uncertain = () => ({state:'unconfirmed',message:'Freigabe unklar. Prüfe den Versandverlauf.'});
const invalid = () => Error('SOCIAL_SOURCE_CHANGED');
const same = (snapshot,item) => Object.keys(snapshot).every(key => snapshot[key] === item?.[key]) &&
  (!snapshot.mode || Object.keys(item).length === Object.keys(snapshot).length);

function snapshot(item,immediate,page) {
  const {provider,postId,channelId,revision,text,media,scheduledAt,timezone,mode} = item;
  if (!['threads','linkedin'].includes(provider) || !validId(postId) || !validId(channelId) ||
      !Number.isSafeInteger(revision) || revision < 0 || media !== null && (provider!=='linkedin'||!validId(media?.id)||
        media.url!=='/api/planner/media/'+media.id||
        !(media.type==='video/mp4' && page || ['image/jpeg','image/png'].includes(media.type))||typeof media.alt!=='string') ||
      (immediate ? mode !== 'immediate' || scheduledAt !== null || timezone !== null : mode !== undefined || !scheduledAt)) throw invalid();
  checkSocialSlot(scheduledAt,timezone);
  if (!validSocialText(provider,text)) throw Error('SOCIAL_TEXT_INVALID');
  const slot = {provider,postId,channelId,revision,text,media,scheduledAt,timezone,mode};
  if (!same(slot,item)) throw invalid();
  return slot;
}

function windowIssue(scheduledAt,time) {
  if (scheduleTooSoon(scheduledAt,time)) return 'too_soon';
  if (Date.parse(scheduledAt) - time > 30 * 86400000) return 'too_late';
}

function matchesSlot(data,slot) {
  return data.scheduledAt === slot.scheduledAt && data.timezone === slot.timezone;
}

// Extra target fields are forbidden except for an explicitly selected Page.
function readResult(value,provider,id,time,page=null) {
  const data = readSocialResult(value,provider,id,time);
  if (Object.keys(value).some(key => !Object.hasOwn(data,key) && !(page && key==='organizationId'))) throw invalid();
  return data;
}

export const previewSocialSlot = (item,options) => preview(item,false,options);
export const previewSocialNow = (item,options) => preview(item,true,options);

// A Page can only be chosen from this session's server-provided list. Never
// turn a failed Page lookup or a changed organization into a member preview.
export async function readLinkedInPages({fetcher=globalThis.fetch,signal}={}) {
  const {status,value} = await batchRequest(endpoint('linkedin')+'pages',undefined,{fetcher,signal,timeoutMs:20000});
  if (status!==200 || typeof value?.configured!=='boolean' || typeof value.connected!=='boolean' ||
      !Array.isArray(value.pages) || value.pages.length>30 || value.connected && !value.configured ||
      value.pages.length && !value.connected || signal?.aborted) throw invalid();
  const ids=new Set();
  const choices=value.pages.map(({id,name})=>{
    if(typeof id!=='string' || !/^[1-9]\d{0,18}$/.test(id) || ids.has(id) || typeof name!=='string' ||
       !name.trim() || name.trim()!==name || name.length>230 || !name.isWellFormed() ||
       /[<>\x00-\x1f\x7f-\x9f\u2028-\u202e\u2066-\u2069]|https?:\/\/|(?:access_token|refresh_token|client_secret)=|^Bearer\s/i.test(name))
      throw invalid();
    ids.add(id);
    const page=Object.freeze({id,name});
    pages.add(page);
    return page;
  });
  return {connected:value.connected,pages:choices};
}

export function previewLinkedInPageSlot(item,page,options) {
  if(!pages.has(page)||item.provider!=='linkedin')throw invalid();
  return preview(item,false,options,page);
}

async function preview(item,immediate,{fetcher=globalThis.fetch,now=Date.now,signal}={},page=null) {
  try {
    const slot = snapshot(item,immediate,page);
    const {provider,postId,channelId,revision} = slot;
    const {status,value} = await batchRequest(endpoint(provider)+'preview',
      {source:{postId,channelId,revision},...(page && {organizationId:page.id})},{fetcher,signal});
    if (status !== 200) throw Error(typeof value?.error?.code === 'string' ? value.error.code : 'SOCIAL_UNAVAILABLE');
    const time = now();
    if (!Number.isSafeInteger(time) || time < 0 || signal?.aborted) throw invalid();
    if(page && (value?.organizationId!==page.id || value.targetLabel!=='Unternehmensseite · '+page.name))
      throw Error('LINKEDIN_PAGE_UNAVAILABLE');
    const data = readResult(value,provider,null,time,page);
    const {id,targetLabel,expiresAtMs} = data;
    if((data.image?.id??null)!==(slot.media?.id??null)||data.image&&
       (data.image.type!==slot.media.type||data.image.alt!==slot.media.alt))throw invalid();
    if (data.state !== 'review' || !same(slot,item) || !matchesSlot(data,slot) || data.text !== slot.text ||
        !Number.isFinite(new Date(expiresAtMs).getTime()) ||
        targetLabel !== targetLabel.trim() || !targetLabel.isWellFormed() ||
        /[<>\x80-\x9f\u2028\u2029]|https?:\/\/|(?:access_token|refresh_token|client_secret)=|^Bearer\s/i.test(targetLabel) ||
        provider === 'threads' && !/^@[A-Za-z0-9._]{1,30}$/.test(targetLabel)) throw invalid();
    const reason = immediate ? null : data.canSchedule ? windowIssue(slot.scheduledAt,time) : data.scheduleIssue ?? 'unavailable';
    const review = Object.freeze({id,targetLabel,expiresAtMs,...(data.hourly && {hourly:true}),
      ...(page && {page}),...(reason ? {issue:scheduleIssueMessage(reason)} : {})});
    reviews.set(review,{slot,immediate,signal});
    return review;
  } catch (error) {
    throw Error(socialErrorMessage(error?.message));
  }
}

async function commit({slot,immediate},review,fetcher) {
  try {
    const action = immediate ? 'publish' : 'schedule';
    const {status,value} = await batchRequest(endpoint(slot.provider)+action,{id:review.id,confirm:true},
      immediate ? {fetcher,immediate:true,timeoutMs:35000} : {fetcher});
    const code = value?.error?.code;
    // Missing receipts, duplicates and unexpected responses cannot rule out an existing approval.
    if (status === 409 && (['SOCIAL_SOURCE_CHANGED','SOCIAL_REVIEW_EXPIRED'].includes(code) || !immediate && code === 'SOCIAL_SCHEDULE_UNAVAILABLE')
        && Object.keys(value).length === 1)
      return blocked(socialErrorMessage(code));
    if (status !== 200) return uncertain();
    const receipt = readResult(value,slot.provider,review.id);
    if (!matchesSlot(receipt,slot) || receipt.targetLabel !== review.targetLabel ||
        receipt.postId !== slot.postId || receipt.channelId !== slot.channelId)
      return uncertain();
    if (immediate && receipt.state === 'rejected') return blocked('Versand abgelehnt. Prüfe Konto und Beitrag.');
    const state = immediate ? 'published' : 'scheduled';
    return receipt.state === state ? {state} : uncertain();
  } catch { return uncertain(); }
}

export const approveSocialSlot = (item,review,options) => approve(item,review,false,options);
export const publishSocialNow = (item,review,options) => approve(item,review,true,options);

async function approve(item,review,immediate,{fetcher=globalThis.fetch,now=Date.now,signal}={}) {
  const entry = reviews.get(review);
  try {
    if (entry?.immediate !== immediate || !same(entry.slot,item)) return blocked(socialErrorMessage('SOCIAL_SOURCE_CHANGED'));
    if (entry.result) return entry.result;
    if (immediate && (signal?.aborted || entry.signal?.aborted)) return blocked(socialErrorMessage('SOCIAL_SOURCE_CHANGED'));
    if (review.issue) return blocked(review.issue);
    const time = now();
    if (!Number.isSafeInteger(time) || time < 0 || time >= review.expiresAtMs)
      return blocked(socialErrorMessage('SOCIAL_REVIEW_EXPIRED'));
    const reason = !immediate && windowIssue(entry.slot.scheduledAt,time);
    if (reason) return blocked(scheduleIssueMessage(reason));
  } catch { return blocked(socialErrorMessage('SOCIAL_UNAVAILABLE')); }
  // Share the first result even if the request times out or the response is lost.
  entry.result = Promise.resolve().then(() => commit(entry,review,fetcher));
  return entry.result;
}

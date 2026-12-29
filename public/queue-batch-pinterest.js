import {checkPinSlot,pinErrorMessage,readBoards,readPinImage,readPinResult,validPinField} from './pinterest-publish.js';
import {batchRequest} from './queue-batch-request.js';
import {scheduleIssueMessage,scheduleTooSoon} from './schedule-feedback.js';
import {readSocialAccounts} from './social-accounts.js';
import {normalizeMediaItems} from './workflows/media-items.mjs';

const endpoint = '/api/providers/pinterest/publishing/';
const pages = new WeakMap(), owners = new WeakMap(), reviews = new WeakMap();
const validId = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,100}$/.test(value);
const changed = () => Error('SOCIAL_SOURCE_CHANGED');
const invalidBoard = () => Error('PIN_BOARD_INVALID');
const blocked = message => ({state:'blocked',message});
const unknown = () => ({state:'unconfirmed',message:'Freigabe unklar. Prüfe den Versandverlauf.'});
const same = (expected,actual) => !!actual && Object.keys(expected).length === Object.keys(actual).length &&
  Object.keys(expected).every(key => expected[key] === actual[key]);

async function request(path,body,options) {
  const {status,value} = await batchRequest(path,body,options);
  if (options.signal?.aborted) throw Error('SOCIAL_UNAVAILABLE');
  if (status !== 200) throw Error(typeof value?.error?.code === 'string' ? value.error.code : 'SOCIAL_UNAVAILABLE');
  return value;
}

function active(grant,time) {
  return Number.isSafeInteger(time) && time >= 0 && grant.expiresAtMs > time;
}

// Board pages expose no identity. Keep the exact grant in memory across pages
// and recheck it after the server has verified the board for this review.
async function grant(options,expected) {
  const status = await request('/api/providers/social/readiness',undefined,options);
  const account = readSocialAccounts(status).pinterest;
  const current = account.connection;
  if (account.stage !== 'linked' || !account.publishingEnabled || !active(current,options.now()) ||
      !/^@[A-Za-z0-9_]{1,64}$/.test(current.label)) throw Error('SOCIAL_DISABLED');
  if (expected && !same(expected,current)) throw Error('PIN_ACCOUNT_CHANGED');
  return current;
}

export async function readBatchBoards(bookmark=null,{previousPage,signal,fetcher=globalThis.fetch,now=Date.now}={}) {
  try {
    const previous = pages.get(previousPage);
    if (bookmark === null ? previousPage != null : !previous || previousPage.bookmark !== bookmark) throw invalidBoard();
    const options = {signal,fetcher,now};
    const account = await grant(options,previous?.account);
    const path = endpoint+'boards'+(bookmark === null ? '' : '?bookmark='+encodeURIComponent(bookmark));
    const value = await request(path,undefined,options);
    const {boards,bookmark:next} = readBoards(value);
    const ids = new Set(previous?.ids), cursors = new Set(previous?.cursors);
    if (!active(account,now())) throw Error('SOCIAL_DISABLED');
    if (cursors.has(next) || Object.keys(value).length !== 2) throw invalidBoard();
    if (next !== null) cursors.add(next);
    for (const board of boards) {
      if (ids.has(board.id) || /[<>\x80-\x9f\u2028\u2029]|https?:\/\/|(?:access_token|refresh_token|client_secret)=|^Bearer\s/i.test(board.name))
        throw invalidBoard();
      ids.add(board.id);
      owners.set(Object.freeze(board),account);
    }
    const page = Object.freeze({boards:Object.freeze(boards),bookmark:next,targetLabel:account.label});
    pages.set(page,{account,ids,cursors});
    return page;
  } catch (error) {
    throw Error(pinErrorMessage(error?.message));
  }
}

const draftFields = new Set(['provider','postId','channelId','revision','title','text','media','imageSize','scheduledAt','timezone','link','mode']);

function snapshot(item,immediate) {
  const {provider,postId,channelId,revision,title,text,media,imageSize,scheduledAt,timezone,link,mode} = item;
  if (provider !== 'pinterest' || !validId(postId) || !validId(channelId) || !Number.isSafeInteger(revision) ||
      revision < 0 || link != null || (immediate ? mode !== 'immediate' || scheduledAt !== null || timezone !== null ||
      Object.keys(item).some(key => !draftFields.has(key)) : mode !== undefined || !scheduledAt)) throw changed();
  checkPinSlot(scheduledAt,timezone);
  const [file] = normalizeMediaItems([media]);
  const image = readPinImage({...file,size:imageSize});
  if (!image || !image.name.trim() || !image.name.isWellFormed() ||
      /[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/u.test(image.name)) throw Error('PIN_MEDIA_INVALID');
  if (!validPinField(title,100) || !validPinField(text,800) || !validPinField(image.alt,500)) throw Error('PIN_FIELDS_INVALID');
  return {source:{postId,channelId,revision},title,description:text,image,scheduledAt,timezone,immediate};
}

const matches = (slot,item) => JSON.stringify(slot) === JSON.stringify(snapshot(item,slot.immediate));
const sameTime = (slot,data) => data.scheduledAt === slot.scheduledAt && data.timezone === slot.timezone;
function timing(slot,time,account) {
  if (scheduleTooSoon(slot.scheduledAt,time)) return 'too_soon';
  const due = Date.parse(slot.scheduledAt);
  if (due - time > 30 * 86400000) return 'too_late';
  if (due >= account.expiresAtMs) return 'access_expires';
}

export const previewPinSlot = (item,options) => preview(item,false,options);
export const previewPinNow = (item,options) => preview(item,true,options);

async function preview(item,immediate,{board,signal,fetcher=globalThis.fetch,now=Date.now}={}) {
  try {
    const account = owners.get(board);
    if (!account) throw invalidBoard();
    if (!active(account,now())) throw Error('SOCIAL_DISABLED');
    const slot = snapshot(item,immediate);
    const {source,title,description,image} = slot;
    const options = {signal,fetcher,now};
    // The standalone editor may overwrite title and alt text. A batch can
    // only use the original fields, including empty strings, without a link.
    const saved = await request(endpoint+'source',{source},options);
    if (!sameTime(slot,saved) || saved.title !== title || saved.description !== description ||
        !same(image,saved.image) || Object.keys(saved).length !== 5 || !matches(slot,item)) throw changed();
    const fields = {boardId:board.id,title,alt:image.alt,link:null};
    const raw = await request(endpoint+'preview',{source,...fields},options);
    const data = readPinResult(raw,null,now());
    const {id,targetLabel,expiresAtMs} = data;
    const pin = {...fields,boardName:board.name,description,mediaId:image.id,type:image.type};
    if (targetLabel !== account.label) throw Error('PIN_ACCOUNT_CHANGED');
    if (data.pin?.boardId !== board.id || data.pin.boardName !== board.name) throw invalidBoard();
    if (data.state !== 'review' || !sameTime(slot,data) || !same(pin,raw.pin) ||
        Object.keys(raw).length !== Object.keys(data).length || expiresAtMs > account.expiresAtMs ||
        !Number.isFinite(new Date(expiresAtMs).getTime())) throw changed();
    await grant(options,account);
    const time = now();
    if (!active(account,time) || time >= expiresAtMs) throw Error('SOCIAL_REVIEW_EXPIRED');
    if (signal?.aborted || !matches(slot,item)) throw changed();
    const reason = immediate ? null : data.canSchedule ? timing(slot,time,account) : data.scheduleIssue ?? 'unavailable';
    const review = Object.freeze({id,targetLabel,expiresAtMs,board,...(data.hourly && {hourly:true}),
      ...(reason ? {issue:scheduleIssueMessage(reason)} : {})});
    reviews.set(review,{slot,account,signal});
    return review;
  } catch (error) {
    throw Error(pinErrorMessage(error?.message));
  }
}

async function commit(slot,review,fetcher) {
  try {
    const action = slot.immediate ? 'publish' : 'schedule';
    const {status,value} = await batchRequest(endpoint+action,{id:review.id,confirm:true},
      slot.immediate ? {fetcher,immediate:true,timeoutMs:35000} : {fetcher});
    const code = value?.error?.code;
    if (status === 409 && (['SOCIAL_SOURCE_CHANGED','SOCIAL_REVIEW_EXPIRED','PIN_BOARD_INVALID','PIN_MEDIA_INVALID'].includes(code) ||
        !slot.immediate && code === 'SOCIAL_SCHEDULE_UNAVAILABLE') && Object.keys(value).length === 1) return blocked(pinErrorMessage(code));
    if (status !== 200) return unknown();
    const receipt = readPinResult(value,review.id);
    if (!sameTime(slot,receipt) || receipt.targetLabel !== review.targetLabel ||
        receipt.boardName !== review.board.name || receipt.postId !== slot.source.postId ||
        receipt.channelId !== slot.source.channelId || !same(receipt,value)) return unknown();
    if (slot.immediate && receipt.state === 'rejected') return blocked('Versand abgelehnt. Prüfe Konto und Beitrag.');
    const state = slot.immediate ? 'published' : 'scheduled';
    return receipt.state === state ? {state} : unknown();
  } catch { return unknown(); }
}

export const approvePinSlot = (item,review,options) => approve(item,review,false,options);
export const publishPinNow = (item,review,options) => approve(item,review,true,options);

async function approve(item,review,immediate,{fetcher=globalThis.fetch,now=Date.now,signal}={}) {
  const entry = reviews.get(review);
  try {
    if (entry?.slot.immediate !== immediate || !matches(entry.slot,item)) return blocked(pinErrorMessage('SOCIAL_SOURCE_CHANGED'));
    if (entry.result) return entry.result;
    if (entry.signal?.aborted || immediate && signal?.aborted) return blocked(pinErrorMessage('PIN_BOARD_INVALID'));
    if (review.issue) return blocked(review.issue);
    const time = now();
    if (!active(entry.account,time) || time >= review.expiresAtMs) return blocked(pinErrorMessage('SOCIAL_REVIEW_EXPIRED'));
    const reason = !immediate && timing(entry.slot,time,entry.account);
    if (reason) return blocked(scheduleIssueMessage(reason));
  } catch { return blocked(pinErrorMessage('SOCIAL_SOURCE_CHANGED')); }
  // Keep the first outcome, including a lost response. Never switch modes.
  entry.result = Promise.resolve().then(() => commit(entry.slot,review,fetcher));
  return entry.result;
}

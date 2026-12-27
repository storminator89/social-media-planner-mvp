import {validMediaSignature} from '../data/api.mjs';
import {PINTEREST_MAX_IMAGE_BYTES,pinterestImageType} from '../data/planner-targets.mjs';
import {getPinterestPublishingGrant,pinterestPublishingReady as isReady} from '../oauth/social-http.mjs';
import {createDeadline} from '../oauth/deadline.mjs';
import {createHTTP} from '../oauth/provider-http.mjs';
import {textId} from '../providers/token-cipher.mjs';

const api = 'https://api.pinterest.com/v5';
const numeric = id => typeof id === 'string' && /^[1-9][0-9]{0,31}$/.test(id);
export const validPinBookmark = value => typeof value === 'string' && /^[\x21-\x7e]{1,2048}$/.test(value);
const blocked = () => Error('PINTEREST_SEND_BLOCKED');
const unavailable = () => Error('PINTEREST_BOARD_UNAVAILABLE');

export async function pinterestPublishingReady(env,siteOrigin) {
  return isReady(env,siteOrigin);
}

export function validPinField(value,max) {
  return typeof value === 'string' && value.length <= max*2 &&
    !/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f\ud800-\udfff]/u.test(value) && Array.from(value).length <= max;
}

export function validPinLink(link) {
  if (link === null) return true;
  if (!validPinField(link,2048) || !/^https:\/\/[^/\\?#\s@]+(?:[/?#]|$)/i.test(link) || /[\s\\]/u.test(link)) return false;
  try {
    const url = new URL(link);
    return url.protocol === 'https:' && !!url.hostname && !url.username && !url.password;
  } catch { return false; }
}

function validName(value) {
  return validPinField(value,200) && !!value && value === value.trim() &&
    !/[\t\n\r\u202a-\u202e\u2066-\u2069]/u.test(value);
}

function base64(bytes) {
  if (typeof bytes.toBase64 === 'function') return bytes.toBase64();
  // Bound spread size on Workers without Uint8Array.toBase64. Only the last block may have padding.
  let data = '';
  const size = 3*4096;
  for (let i=0;i<bytes.length;i+=size) data += btoa(String.fromCharCode(...bytes.subarray(i,i+size)));
  return data;
}

function payload({boardId,boardName,title,description,link,alt,type},bytes) {
  if (!numeric(boardId) || !validName(boardName) || !validPinField(title,100) || !validPinField(description,800) || !validPinField(alt,500) ||
      !pinterestImageType(type) || !(bytes instanceof Uint8Array) ||
      bytes.byteLength > PINTEREST_MAX_IMAGE_BYTES || !validMediaSignature(bytes,type)) throw blocked();
  if (!validPinLink(link)) throw blocked();
  const data = JSON.stringify({board_id:boardId,...(title && {title}),...(description && {description}),
    ...(link && {link}),...(alt && {alt_text:alt}),
    media_source:{source_type:'image_base64',content_type:type,data:base64(bytes)}});
  return {boardId,boardName,data};
}

function outcome(status,body,boardId) {
  if ([200,201].includes(status) && numeric(body.id) && body.code === undefined && body.error === undefined &&
      body.success !== false && body.is_owner !== false && body.is_removable !== true &&
      (body.board_id === undefined || body.board_id === boardId)) {
    return {state:'published',remoteId:body.id,remoteUrl:'https://www.pinterest.com/pin/'+body.id+'/'};
  }
  if ([400,401,403,404,429].includes(status) && !Object.hasOwn(body,'id') && body.success !== true &&
      Number.isSafeInteger(body.code) && typeof body.message === 'string' && body.message.trim()) {
    return {state:'rejected'};
  }
  return {state:'unconfirmed'};
}

export async function pinterestTarget(env,{owner,siteOrigin,transport,clock=Date.now}) {
  if (!textId(owner) || owner.trim() !== owner || typeof transport !== 'function' || typeof clock !== 'function') return null;
  const grant = await getPinterestPublishingGrant(env,{owner,siteOrigin,clock});
  if (!grant || !/^[1-9][0-9]{0,39}$/.test(grant.subject) || !/^@[A-Za-z0-9_]{1,64}$/.test(grant.label)) return null;
  const {siteId,connectionId,revision,subject,label,expiresAtMs} = grant;
  const username = label.slice(1).toLowerCase();

  function checkTime() {
    const now = clock();
    if (!Number.isSafeInteger(now) || now < 0 || now >= expiresAtMs ||
        env.TAKT_PINTEREST_PUBLISHING_ENABLED !== 'true' || typeof env.BUCKET?.get !== 'function') throw blocked();
  }
  async function access(deadline) {
    const token = await deadline.run(grant.readAccess());
    if (!token) throw blocked();
    checkTime();
    return token;
  }
  const headers = token => ({Authorization:'Bearer '+token,Accept:'application/json','Cache-Control':'no-store'});

  // boards/list also returns group boards shared with the user. pins/create targets owned boards.
  function eligible(row,token) {
    const name = row?.name;
    if (!numeric(row?.id) || !validName(name) || name.includes(token) || row.privacy !== 'PUBLIC' ||
        (row.is_ads_only !== undefined && row.is_ads_only !== false) || typeof row.owner?.username !== 'string' ||
        !/^[A-Za-z0-9_]{1,64}$/.test(row.owner.username) || row.owner.username.toLowerCase() !== username) return null;
    return {id:row.id,name};
  }

  async function read(deadline,id,bookmark) {
    const query = new URLSearchParams({privacy:'PUBLIC',page_size:'20'});
    if (id !== null && !numeric(id)) throw unavailable();
    if (bookmark !== null) {
      if (!validPinBookmark(bookmark)) throw unavailable();
      query.set('bookmark',bookmark);
    }
    const token = await access(deadline);
    const url = api+'/boards'+(id === null ? '?'+query : '/'+id);
    const {status,body} = await createHTTP(transport)(url,{method:'GET',headers:headers(token)},deadline);
    checkTime();
    if (status !== 200 || body.error !== undefined || body.code !== undefined) throw unavailable();
    if (id !== null) {
      const match = eligible(body,token);
      if (match?.id !== id) throw unavailable();
      return match;
    }
    const next = body.bookmark ?? null;
    if (!Array.isArray(body.items) || body.items.length > 20 ||
        (next !== null && (!validPinBookmark(next) || next === bookmark || next.includes(token)))) throw unavailable();
    const boards = body.items.map(row=>eligible(row,token)).filter(Boolean);
    if (new Set(boards.map(row=>row.id)).size !== boards.length) throw unavailable();
    return {boards,bookmark:next};
  }

  async function lookup(id,bookmark) {
    const deadline = createDeadline(8000);
    try { return await read(deadline,id,bookmark); }
    catch { throw unavailable(); }
    finally { deadline.close(); }
  }
  const boards = (bookmark=null) => lookup(null,bookmark);
  async function board(id) {
    if (!numeric(id)) throw unavailable();
    return lookup(id,null);
  }

  async function send({beforeSend,pin,bytes}) {
    let attempted = false;
    const deadline = createDeadline(15000);
    try {
      if (typeof beforeSend !== 'function') throw blocked();
      const {boardId,boardName,data} = payload(pin,bytes);
      const current = await read(deadline,boardId,null);
      if (current.name !== boardName) throw unavailable();
      // Re-read the encrypted grant after the network round trip, before claiming the write.
      const token = await access(deadline);
      const post = createHTTP(async request=>{
        if (await beforeSend() !== true) throw blocked();
        deadline.check();
        checkTime();
        attempted = true;
        return transport(request);
      });
      const {status,body} = await post(api+'/pins',{method:'POST',
        headers:{...headers(token),'Content-Type':'application/json'},body:data},deadline);
      return outcome(status,body,boardId);
    } catch (error) {
      if (!attempted) {
        const failure=blocked();
        if (error?.message==='PINTEREST_BOARD_UNAVAILABLE') failure.code='PIN_BOARD_INVALID';
        throw failure;
      }
      return {state:'unconfirmed'};
    } finally { deadline.close(); }
  }

  return Object.freeze({siteId,connectionId,revision,subject,label,expiresAtMs,boards,board,send});
}

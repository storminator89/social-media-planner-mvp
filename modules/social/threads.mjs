import {getThreadsPublishingGrant} from '../oauth/social-http.mjs';
import {createDeadline} from '../oauth/deadline.mjs';
import {createHTTP} from '../oauth/provider-http.mjs';
import {textId} from '../providers/token-cipher.mjs';

let segmenter;
const bytes = new TextEncoder();
const numericId = value => typeof value === 'string' && /^[1-9][0-9]{0,39}$/.test(value);
const blocked = () => Error('THREADS_SEND_BLOCKED');

export function validThreadsPost(text) {
  if (typeof text !== 'string' || text.length > 4000 || !text.trim() ||
      /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f\ud800-\udfff]/u.test(text)) return false;
  // Meta counts an emoji sequence by UTF-8 bytes. Non-emoji text uses graphemes.
  if (typeof globalThis.Intl?.Segmenter !== 'function') return bytes.encode(text).length <= 500;
  segmenter ??= new Intl.Segmenter('und',{granularity:'grapheme'});
  let count = 0;
  for (const {segment} of segmenter.segment(text)) {
    count += /\p{Emoji_Presentation}|\uFE0F|\u20E3/u.test(segment) ? bytes.encode(segment).length : 1;
    if (count > 500) return false;
  }
  return true;
}

function rejected(status,body) {
  if (![400,401,403,429].includes(status) || Object.hasOwn(body,'id') || Object.hasOwn(body,'post_id')) return false;
  const code = body.error?.code;
  return Number.isInteger(code) && body.error.is_transient !== true &&
    ([4,10,17,32,100,190,368,613].includes(code) || (code >= 200 && code <= 299));
}

export async function threadsTarget(env,{owner,siteOrigin,transport,clock=Date.now}) {
  if (!textId(owner) || owner.trim() !== owner || typeof transport !== 'function' || typeof clock !== 'function') return null;
  const grant = await getThreadsPublishingGrant(env,{owner,siteOrigin,clock});
  if (!grant || !numericId(grant.subject) || !/^@[A-Za-z0-9._]{1,30}$/.test(grant.label)) return null;
  const {siteId,connectionId,revision,subject,label,expiresAtMs} = grant;
  const endpoint = 'https://graph.threads.com/v1.0/'+subject+'/threads';

  async function send({text,beforeSend}) {
    if (!validThreadsPost(text) || typeof beforeSend !== 'function') throw blocked();
    let attempted = false;
    const deadline = createDeadline(12000);
    try {
      const token = await deadline.run(grant.readAccess());
      if (!token) throw blocked();
      const request = createHTTP(async req => {
        if (await beforeSend() !== true) throw blocked();
        deadline.check();
        const now = clock();
        if (!Number.isSafeInteger(now) || now < 0 || now >= expiresAtMs ||
            env.TAKT_THREADS_PUBLISHING_ENABLED !== 'true') throw blocked();
        attempted = true;
        return transport(req);
      },{stringIds:['id']});
      // This call is itself the publish operation. Never follow it with /threads_publish.
      const {status,body} = await request(endpoint,{method:'POST',
        headers:{Accept:'application/json','Content-Type':'application/x-www-form-urlencoded',
          'Cache-Control':'no-store',Authorization:'Bearer '+token},
        body:new URLSearchParams({media_type:'TEXT',text,auto_publish_text:'true'}).toString()},deadline);
      if (status === 200 && numericId(body.id) && body.error === undefined && body.success !== false) {
        // The numeric ID is not a Threads shortcode. A public URL cannot be inferred.
        return {state:'published',remoteId:body.id,remoteUrl:null};
      }
      return {state:rejected(status,body) ? 'rejected' : 'unconfirmed'};
    } catch {
      if (!attempted) throw blocked();
      return {state:'unconfirmed'};
    } finally { deadline.close(); }
  }

  return Object.freeze({siteId,connectionId,revision,subject,label,expiresAtMs,send});
}

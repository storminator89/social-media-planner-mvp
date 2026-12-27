import {createDeadline} from '../oauth/deadline.mjs';
import {createHTTP} from '../oauth/provider-http.mjs';
import {blueskyBlob,matchesBlueskyBlob} from './publishing-images.mjs';

const collection = 'app.bsky.feed.post';
const pdsPattern = /^https:\/\/[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.host\.bsky\.network$/;
const didPattern = /^did:plc:[2-7a-z]{24}$/;
const handlePattern = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const tokenPattern = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;
let segmenter;
const bytes = new TextEncoder();
const timeAlphabet = '234567abcdefghijklmnopqrstuvwxyz';

export function blueskyConfiguration(env,owner,origin) {
  const {TAKT_BLUESKY_SITE_ORIGIN: site, TAKT_BLUESKY_OWNER_ID: boundOwner, TAKT_BLUESKY_DID: did,
    TAKT_BLUESKY_PDS_ORIGIN: pds, TAKT_BLUESKY_HANDLE: handle, TAKT_BLUESKY_APP_PASSWORD: password} = env;
  if (env.TAKT_BLUESKY_ENABLED !== 'true' || owner !== boundOwner || site !== origin || !site?.startsWith('https://') ||
      typeof did !== 'string' || !didPattern.test(did) || typeof pds !== 'string' || pds.length > 200 || !pdsPattern.test(pds) ||
      typeof handle !== 'string' || handle.length > 253 || !handlePattern.test(handle) ||
      typeof password !== 'string' || !/^[a-z0-9]{4}(?:-[a-z0-9]{4}){3}$/.test(password)) return null;
  return {did,pds,handle,password};
}

export function validBlueskyPost(text,hasImages = false) {
  if (typeof text !== 'string' || text.length > 3000 || (!hasImages && !text.trim()) ||
      /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f\ud800-\udfff]/u.test(text) || bytes.encode(text).length > 3000) return false;
  // Counting code points is a conservative upper bound when segmentation is unavailable.
  if (typeof globalThis.Intl?.Segmenter !== 'function') return Array.from(text).length <= 300;
  segmenter ??= new Intl.Segmenter('und',{granularity:'grapheme'});
  return [...segmenter.segment(text)].length <= 300;
}

export function blueskyRecordKey(now) {
  const random = crypto.getRandomValues(new Uint16Array(2));
  const clockId = BigInt(random[0] & 1023);
  // Ten random bits cover 0..1023. Reject the extra values so each
  // microsecond in this millisecond has the same probability.
  while ((random[1] & 1023) >= 1000) crypto.getRandomValues(random.subarray(1));
  const offsetUs = BigInt(random[1] & 1023);
  let timeId = ((BigInt(now)*1000n + offsetUs) << 10n) | clockId;
  let result = '';
  for (let index=0; index<13; index++) {
    result = timeAlphabet[Number(timeId&31n)] + result;
    timeId >>= 5n;
  }
  return result;
}

export function blueskyRecordLink(did,recordKey) {
  if (!didPattern.test(did) || !/^[234567a-z]{13}$/.test(recordKey)) return null;
  return `https://bsky.app/profile/${did}/post/${recordKey}`;
}

function recordURI(did,recordKey) {
  return `at://${did}/${collection}/${recordKey}`;
}

const embedType = 'app.bsky.embed.images';

function linkFacets(text) {
  const facets = [];
  for (const match of text.matchAll(/(?:^|[\s(\[])((?:https?):\/\/[^\s<>"\[\](){}`]+)/giu)) {
    const literal = match[1].replace(/[.,!?;:…]+$/u,'');
    if (!literal) continue;
    let url;
    try { url = new URL(literal); } catch { continue; }
    if (!url.hostname.includes('.') || url.username || url.password) continue;
    const start = match.index + match[0].length - match[1].length;
    const index = {byteStart:bytes.encode(text.slice(0,start)).length,byteEnd:bytes.encode(text.slice(0,start+literal.length)).length};
    facets.push({index,features:[{$type:'app.bsky.richtext.facet#link',uri:url.href}]});
  }
  return facets;
}

function recordEmbed(images) {
  return {$type:embedType,images:images.map(image => ({alt:image.alt,image:blueskyBlob(image)}))};
}

function matchesEmbed(embed,images) {
  if (!images.length) return embed === undefined;
  return embed?.$type === embedType && Array.isArray(embed.images) && embed.images.length === images.length &&
    embed.images.every((item,index) => item?.alt === images[index].alt && matchesBlueskyBlob(item.image,images[index]));
}

export function createBlueskyPublisher(transport,config,oauth = null) {
  const request = createHTTP(transport,{requestCache:false,requestRedirect:'manual'});
  async function rpc(method,endpoint,{token,body,query,contentType='application/json'}={}) {
    if (oauth && method === 'POST') {
      return oauth.post(token,endpoint,contentType,contentType === 'application/json' ? JSON.stringify(body) : body);
    }
    const deadline = createDeadline(8000);
    try {
      const url = new URL(config.pds + '/xrpc/' + endpoint);
      if (query) url.search = new URLSearchParams(query);
      return await request(url.href,{
        method,headers:{'Accept':'application/json','Cache-Control':'no-store',
          ...(body ? {'Content-Type':contentType} : {}),...(token ? {Authorization:`Bearer ${token}`} : {})},
        body:body && contentType === 'application/json' ? JSON.stringify(body) : body
      },deadline);
    } finally { deadline.close(); }
  }

  return {
    async signIn() {
      if (oauth) return oauth.signIn();
      const {status,body} = await rpc('POST','com.atproto.server.createSession',{body:{identifier:config.did,password:config.password}});
      if (status !== 200 || body.did !== config.did || body.handle !== config.handle || body.active === false ||
          typeof body.accessJwt !== 'string' || body.accessJwt.length > 4096 || !tokenPattern.test(body.accessJwt)) return null;
      return body.accessJwt;
    },
    async uploadImage(token,photo) {
      const {status,body} = await rpc('POST','com.atproto.repo.uploadBlob',{
        token,body:photo.bytes,contentType:photo.image.type,
      });
      return status === 200 && matchesBlueskyBlob(body.blob,photo.image);
    },
    async publish(token,row,images,reply=null) {
      const facets = linkFacets(row.post_text);
      const {status,body} = await rpc('POST','com.atproto.repo.createRecord',{
        token,body:{repo:config.did,collection,rkey:row.record_key,validate:true,record:{
          $type:collection,text:row.post_text,createdAt:new Date(row.sent_at_ms).toISOString(),
          ...(reply?{reply}:{}),...(facets.length ? {facets} : {}),...(images.length ? {embed:recordEmbed(images)} : {}),
        }}
      });
      return status === 200 && body.uri === recordURI(config.did,row.record_key) &&
        typeof body.cid === 'string' && /^b[a-z2-7]{30,120}$/.test(body.cid) &&
        (body.validationStatus === undefined || body.validationStatus === 'valid');
    },
    async verify(row) {
      const {status,body} = await rpc('GET','com.atproto.repo.getRecord',{
        query:{repo:config.did,collection,rkey:row.record_key}
      });
      return status === 200 && body.uri === recordURI(config.did,row.record_key) && body.value?.$type === collection &&
        body.value.text === row.post_text && body.value.createdAt === new Date(row.sent_at_ms).toISOString() &&
        matchesEmbed(body.value.embed,JSON.parse(row.images_json));
    }
  };
}

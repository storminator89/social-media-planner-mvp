import {OAUTH_HTTP_HEADERS, trustedRequestOwner} from '../oauth/http-primitives.mjs';
import {createDeadline, createHTTP} from '../oauth/x/http.mjs';
import {isMetaId, isMetaOwner, META_GRAPH_ORIGIN, metaAppSecretProof} from './oauth-contract.mjs';
import {getMetaConnection} from './oauth-store.mjs';

const path = '/api/providers/meta/performance';
const fields = {
  facebook:'id,reactions.limit(0).summary(true),comments.limit(0).summary(true),shares',
  instagram:'id,like_count,comments_count,permalink',
};
const maximumPosts = 20;
const dayMs = 86_400_000;
const json = (body,status=200) => Response.json(body,{status,headers:OAUTH_HTTP_HEADERS});
const failure = (status,code) => json({error:{code}},status);
const count = value => Number.isSafeInteger(value) && value >= 0 ? value : null;

function originalLink(provider,targetId,remoteId,permalink) {
  if (provider === 'facebook') return `https://www.facebook.com/${targetId}/posts/${remoteId.split('_')[1]}`;
  if (typeof permalink !== 'string' || permalink.length > 200) return null;
  const match = permalink.match(/^https:\/\/(?:www\.)?instagram\.com\/(p|reel|tv)\/([A-Za-z0-9_-]{1,60})\/?(?:[?#].*)?$/);
  return match ? `https://www.instagram.com/${match[1]}/${match[2]}/` : null;
}

async function readPerformance(request,deadline,connection,{provider,targetId,proof,row}) {
  const remoteId = row.remote_id;
  const text = row.post_text.replace(/\s+/g,' ').trim();
  const title = text.length > 96 ? text.slice(0,95).toWellFormed() + '…' : text;
  const base = {id:remoteId,date:new Date(row.recorded_at_ms).toISOString(),title};
  let data;
  try {
    const url = new URL(`${META_GRAPH_ORIGIN}/${connection.apiVersion}/${remoteId}`);
    url.search = new URLSearchParams({fields:fields[provider],appsecret_proof:proof});
    const {status,body} = await request(url.href,{method:'GET',headers:{
      Accept:'application/json','Cache-Control':'no-store',Authorization:`Bearer ${connection.pageAccessToken}`,
    }},deadline);
    if (status === 200 && body.id === remoteId && !Object.hasOwn(body,'error')) data = body;
  } catch { /* An unavailable post cannot supply counts. */ }
  return {...base, link:data ? originalLink(provider,targetId,remoteId,data.permalink) : null, metrics:{
    reactions:count(provider === 'facebook' ? data?.reactions?.summary?.total_count : data?.like_count),
    comments:count(provider === 'facebook' ? data?.comments?.summary?.total_count : data?.comments_count),
    ...(provider === 'facebook' ? {shares:count(data?.shares?.count)} : {}),
  }};
}

export async function handleMetaPerformance(request,env,{clock=Date.now,transport,loadConnection=getMetaConnection}={}) {
  const url = new URL(request.url);
  if (url.pathname !== path) return null;
  if (request.method !== 'GET') return failure(405,'METHOD_NOT_ALLOWED');
  if (request.headers.get('Sec-Fetch-Site') === 'cross-site' ||
      (request.headers.has('Origin') && request.headers.get('Origin') !== url.origin)) return failure(403,'CROSS_ORIGIN_REQUEST');
  let owner;
  try { owner = trustedRequestOwner(request); } catch { return failure(401,'SIGN_IN_REQUIRED'); }
  if (!isMetaOwner(owner)) return failure(401,'SIGN_IN_REQUIRED');
  const provider = url.searchParams.get('provider');
  const days = url.searchParams.get('days');
  if (url.searchParams.size !== 2 || !Object.hasOwn(fields,provider) || !['7','30','90'].includes(days)) {
    return failure(400,'INVALID_REQUEST');
  }
  if (env.TAKT_META_ENABLED !== 'true' || typeof transport !== 'function') return failure(503,'META_UNAVAILABLE');
  const scope = {owner,siteOrigin:url.origin,clock};
  const connection = await loadConnection(env,scope);
  const targetId = provider === 'facebook' ? connection?.pageId : connection?.instagramAccountId;
  if (!isMetaId(targetId) || !/^v(?:25|26|27)\.0$/.test(connection.apiVersion)) {
    return failure(409,'META_CONNECTION_REQUIRED');
  }
  const now = clock();
  const {results} = await env.DB.prepare(`SELECT remote_id,post_text,recorded_at_ms
    FROM meta_publications WHERE site_origin=? AND owner_id=? AND provider=? AND target_id=?
    AND status='published' AND remote_id IS NOT NULL AND recorded_at_ms BETWEEN ? AND ?
    ORDER BY recorded_at_ms DESC,id DESC LIMIT ?`).bind(url.origin,owner,provider,targetId,now - Number(days) * dayMs,now,maximumPosts+1).all();
  const ownsId = provider === 'facebook' ? id => {
    const parts = id.split('_');
    return parts.length === 2 && parts[0] === targetId && isMetaId(parts[1]);
  } : isMetaId;
  const posts = [];
  const rows = [...new Map(results.slice(0,maximumPosts).filter(row => ownsId(row.remote_id))
    .map(row => [row.remote_id,row])).values()];
  if (rows.length) {
    const deadline = createDeadline(12000);
    try {
      const readGraph = createHTTP(transport,{requestCache:false,requestRedirect:'manual'});
      const proof = await deadline.run(metaAppSecretProof(env.TAKT_META_APP_SECRET,connection.pageAccessToken));
      for (let start=0; start<rows.length; start+=4) {
        posts.push(...await Promise.all(rows.slice(start,start+4).map(row =>
          readPerformance(readGraph,deadline,connection,{provider,targetId,proof,row}))));
      }
    } finally { deadline.close(); }
    const current = await loadConnection(env,scope);
    if (current?.connectionId !== connection.connectionId || current?.revision !== connection.revision) {
      return failure(409,'META_CONNECTION_REQUIRED');
    }
  }
  return json({provider,days:Number(days),posts,hasMore:results.length > maximumPosts});
}

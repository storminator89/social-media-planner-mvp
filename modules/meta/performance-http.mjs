import {postPatterns} from './post-patterns.mjs';
import {OAUTH_HTTP_HEADERS, trustedRequestOwner} from '../oauth/http-primitives.mjs';
import {createDeadline} from '../oauth/deadline.mjs';
import {createHTTP} from '../oauth/provider-http.mjs';
import {isMetaId, isMetaOwner, META_GRAPH_ORIGIN, metaAppSecretProof} from './oauth-contract.mjs';
import {getMetaConnection} from './oauth-store.mjs';
import {confirmedMetaPosts,isMetaPostId,metaPostTitle} from './confirmed-posts.mjs';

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
  const base = {id:remoteId,date:new Date(row.recorded_at_ms).toISOString(),title:metaPostTitle(row.post_text)};
  let data;
  try {
    const url = new URL(`${connection.instagramLogin?'https://graph.instagram.com':META_GRAPH_ORIGIN}/${connection.apiVersion}/${remoteId}`);
    url.search = new URLSearchParams({fields:fields[provider],appsecret_proof:proof});
    const {status,body} = await request(url.href,{method:'GET',headers:{
      Accept:'application/json','Cache-Control':'no-store',Authorization:`Bearer ${connection.instagramLogin?connection.userAccessToken:connection.pageAccessToken}`,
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
  return metaReport(env,{owner,siteOrigin:url.origin,provider,days,clock,transport,loadConnection});
}

export async function metaReport(env,{owner,siteOrigin,provider,days,clock,transport,loadConnection=getMetaConnection,expectedTarget,timeoutMs=12000}) {
  if (env.TAKT_META_ENABLED !== 'true' || typeof transport !== 'function') return failure(503,'META_UNAVAILABLE');
  const scope = {owner,siteOrigin,clock,provider};
  const connection = await loadConnection(env,scope);
  const targetId = provider === 'facebook' ? connection?.pageId : connection?.instagramAccountId;
  if (!isMetaId(targetId) || (expectedTarget!==undefined&&targetId!==expectedTarget) || !/^v(?:25|26|27)\.0$/.test(connection.apiVersion)) {
    return failure(409,'META_CONNECTION_REQUIRED');
  }
  const now = clock();
  const {results} = await confirmedMetaPosts(env.DB,{...scope,provider,targetId,
    earliest:now - Number(days) * dayMs,latest:now,limit:maximumPosts+1});
  const posts = [];
  const rows = [...new Map(results.slice(0,maximumPosts).filter(row => isMetaPostId(provider,targetId,row.remote_id))
    .map(row => [row.remote_id,row])).values()];
  if (rows.length) {
    const deadline = createDeadline(timeoutMs);
    try {
      const readGraph = createHTTP(transport,{requestCache:false,requestRedirect:'manual'});
      const proof = await deadline.run(metaAppSecretProof(
        connection.instagramLogin?env.TAKT_INSTAGRAM_CLIENT_SECRET:env.TAKT_META_APP_SECRET,
        connection.instagramLogin?connection.userAccessToken:connection.pageAccessToken));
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
  const learning=postPatterns(provider,posts,rows,now);
  const account=provider==='facebook'?connection.pageName:connection.instagramUsername;
  return json({provider,days:Number(days),measuredAt:now,posts,learning,targetId,account:account||null,hasMore:results.length > maximumPosts});
}

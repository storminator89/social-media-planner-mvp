import {eventsEnabled} from './inbox-events.mjs';
import {previewPicture} from './preview-picture.mjs';
import {boundedJSON,OAUTH_HTTP_HEADERS,OAuthHttpError,trustedRequestOwner} from '../oauth/http-primitives.mjs';
import {createDeadline} from '../oauth/deadline.mjs';
import {createHTTP} from '../oauth/provider-http.mjs';
import {confirmedMetaPosts,isMetaPostId,metaPostTitle} from './confirmed-posts.mjs';
import {isMetaId,isMetaOwner,META_GRAPH_ORIGIN,metaAppSecretProof} from './oauth-contract.mjs';
import {getMetaConnection} from './oauth-store.mjs';

const root = '/api/providers/meta/comments';
const postsLimit = 12;
const commentsLimit = 12;
const dayMs = 86_400_000;
const fields = {
  facebook:'id,message,created_time,from{name},can_comment',
  instagram:'id,text,timestamp,from{username}',
};
const json = (body,status=200) => Response.json(body,{status,headers:OAUTH_HTTP_HEADERS});
const failure = (status,code) => json({error:{code}},status);
const safeText = (value,limit) => typeof value === 'string' ? value.slice(0,limit).toWellFormed() : '';
const isCommentId = (provider,id) => isMetaId(id) || provider === 'facebook' && typeof id === 'string' &&
  /^[1-9][0-9]{0,30}_[1-9][0-9]{0,30}$/.test(id);
const sameConnection = (current,connection) => current && current.connectionId === connection.connectionId &&
  current.revision === connection.revision;

function normalizedComments(data,provider) {
  return data.filter(item => isCommentId(provider,item?.id)).map(item => {
    const time = Date.parse(provider === 'facebook' ? item.created_time : item.timestamp);
    return {id:item.id,time:Number.isFinite(time) ? new Date(time).toISOString() : null,
      text:safeText(provider === 'facebook' ? item.message : item.text,2000),
      author:safeText(provider === 'facebook' ? item.from?.name : item.from?.username,120),
      canReply:provider === 'instagram' || item.can_comment === true};
  });
}

async function graphClient({env,connection,provider,transport,deadline}) {
  const request = createHTTP(transport,{requestCache:false,requestRedirect:'manual'});
  const token = provider === 'instagram' ? connection.userAccessToken : connection.pageAccessToken;
  const proof = await deadline.run(metaAppSecretProof(env.TAKT_META_APP_SECRET,token));
  return async (id,edge,{params = {},message} = {}) => {
    const url = new URL(`${META_GRAPH_ORIGIN}/${connection.apiVersion}/${id}${edge ? '/'+edge : ''}`);
    const write = message !== undefined;
    if (!write) url.search = new URLSearchParams({...params,appsecret_proof:proof});
    const {status,body} = await request(url.href,{method:write?'POST':'GET',headers:{
      Accept:'application/json','Cache-Control':'no-store',Authorization:`Bearer ${token}`,
    },body:write ? new URLSearchParams({message,appsecret_proof:proof}) : undefined},deadline);
    if ((write ? status < 200 || status >= 300 : status !== 200) || Object.hasOwn(body,'error')) {
      if (write && [400,403].includes(status) && [10,200].includes(body?.error?.code) && !body.id)
        throw new OAuthHttpError(403,'META_REPLY_PERMISSION');
      if (!write && [10,200].includes(body?.error?.code)) throw new OAuthHttpError(403,'META_COMMENT_PERMISSION');
      throw new Error('Comments request failed');
    }
    return body;
  };
}

const validCursor = value => typeof value === 'string' && /^[a-zA-Z0-9_+=.\/-]{1,2048}$/.test(value);

async function listComments(readGraph,provider,id,edge='comments',threads=false,page=null) {
  const params = {fields:fields[provider],limit:String(commentsLimit)};
  if (provider === 'facebook' && !threads) params.filter = page ? 'stream' : 'toplevel';
  if (provider==='facebook' && !threads) params.order='reverse_chronological';
  if (page?.after) params.after = page.after;
  const body = await readGraph(id,edge,{params});
  if (!Array.isArray(body.data) || body.data.length > commentsLimit) throw new Error('Invalid comments response');
  const result = {comments:normalizedComments(body.data,provider),hasMore:!!body.paging?.next};
  // Never forward paging URLs containing credentials. Only accept opaque cursors.
  const cursor = body.paging?.cursors?.after;
  if (page && result.hasMore && validCursor(cursor) && cursor !== page.after) result.after = cursor;
  return result;
}

async function listPosts(db,scope,readGraph,now) {
  const {provider,targetId} = scope;
  const {results} = await confirmedMetaPosts(db,{...scope,earliest:now-90*dayMs,latest:now,limit:postsLimit+1});
  const posts = [];
  const unique = new Map(results.slice(0,postsLimit).filter(row => isMetaPostId(provider,targetId,row.remote_id))
    .map(row => [row.remote_id,row]));
  const rows = [...unique.values()];
  for (let start=0; start<rows.length; start+=4) {
    posts.push(...await Promise.all(rows.slice(start,start+4).map(async row => {
      const base = {id:row.remote_id,title:metaPostTitle(row.post_text)};
      try { return {...base,...await listComments(readGraph,provider,row.remote_id)}; }
      catch { return {...base,comments:null,hasMore:false}; }
    })));
  }
  return {provider,posts,hasMore:results.length > postsLimit};
}

async function publicationOwned(db,scope,postId) {
  if (!isMetaPostId(scope.provider,scope.targetId,postId)) return false;
  return !!await db.prepare(`SELECT id FROM meta_publications WHERE site_origin=? AND owner_id=? AND provider=?
    AND target_id=? AND remote_id=? AND status='published' LIMIT 1`)
    .bind(scope.siteOrigin,scope.owner,scope.provider,scope.targetId,postId).first();
}

function replyReceipt(row) {
  return row.remote_id ? json({state:'published',id:row.remote_id}) : json({state:'unconfirmed'},202);
}

async function submitReply({env,scope,connection,request,readGraph,loadConnection,deadline}) {
  if (env.TAKT_META_PUBLISHING_ENABLED !== 'true') return failure(503,'META_PUBLISHING_DISABLED');
  const {postId,commentId,text} = request;
  const send = async (id,edge) => readGraph(id,edge,{message:text});
  const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text))),
    byte => byte.toString(16).padStart(2,'0')).join('');
  const key = [scope.siteOrigin,scope.owner,scope.provider,scope.targetId,commentId,hash];
  const where = 'site_origin=? AND owner_id=? AND provider=? AND target_id=? AND comment_id=? AND text_hash=?';
  const getReceipt = () => env.DB.prepare(`SELECT remote_id FROM meta_comment_replies WHERE ${where}`).bind(...key).first();
  const existing = await getReceipt();
  if (existing) return replyReceipt(existing);
  const {comments} = await listComments(readGraph,scope.provider,postId,'comments',false,
    request.receipt ? {after:request.after} : null);
  if (!comments.some(comment => comment.id === commentId && comment.canReply)) return failure(409,'META_COMMENT_CHANGED');
  if (!sameConnection(await loadConnection(env,scope),connection)) return failure(409,'META_CONNECTION_REQUIRED');
  deadline.check();
  const claim = await env.DB.prepare(`INSERT INTO meta_comment_replies (site_origin,owner_id,provider,target_id,comment_id,text_hash)
    SELECT ?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM planner_meta_credentials WHERE site_id=? AND owner_id=?
      AND connection_id=? AND revision=? AND expires_at_ms>?) ON CONFLICT DO NOTHING RETURNING comment_id`)
    .bind(...key,connection.siteId,scope.owner,connection.connectionId,connection.revision,scope.clock()).first();
  if (!claim) {
    const receipt = await getReceipt();
    return receipt ? replyReceipt(receipt) : failure(409,'META_CONNECTION_REQUIRED');
  }
  try {
    const result = await send(commentId,scope.provider==='instagram'?'replies':'comments');
    if (isCommentId(scope.provider,result.id)) {
      const stored = await env.DB.prepare(`UPDATE meta_comment_replies SET remote_id=? WHERE ${where} RETURNING remote_id`)
        .bind(result.id,...key).first();
      if (stored) return replyReceipt(stored);
    }
  } catch (error) {
    if(error instanceof OAuthHttpError && error.code==='META_REPLY_PERMISSION'){
      await env.DB.prepare('DELETE FROM meta_comment_replies WHERE '+where+' AND remote_id IS NULL').bind(...key).run();
      return failure(403,error.code);
    }
    // An uncertain provider mutation stays fenced by the receipt.
  }
  return json({state:'unconfirmed'},202);
}

export async function handleMetaComments(request,env,{clock=Date.now,transport,loadConnection=getMetaConnection}={}) {
  const url = new URL(request.url);
  const category = url.pathname===root ? 'list' : url.pathname===root+'/picture' ? 'picture' : url.pathname===root+'/post' ? 'post' : url.pathname===root+'/thread' ? 'thread' : url.pathname===root+'/reply' ? 'reply' : null;
  if (!category) return null;
  const writing = category === 'reply';
  if (request.method !== (writing?'POST':'GET')) return failure(405,'METHOD_NOT_ALLOWED');
  const origin = request.headers.get('Origin');
  if (request.headers.get('Sec-Fetch-Site') === 'cross-site' || origin !== null && origin !== url.origin ||
      writing && (origin !== url.origin || request.headers.get('X-Planner-Request')!=='1')) return failure(403,'CROSS_ORIGIN_REQUEST');
  try {
    const owner = trustedRequestOwner(request);
    if (!isMetaOwner(owner)) return failure(401,'SIGN_IN_REQUIRED');
    let input;
    if (writing) {
      if (url.search || !/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(request.headers.get('Content-Type') || '')) {
        return failure(400,'INVALID_REQUEST');
      }
      input = await boundedJSON(request,16000);
      const expected=input.receipt===true?'after,commentId,postId,provider,receipt,text':'commentId,postId,provider,text';
      if (Object.keys(input).sort().join(',') !== expected || (input.receipt && input.after!==null && !validCursor(input.after)) || typeof input.text !== 'string' ||
          !input.text.trim() || input.text.length > 2000 || !input.text.isWellFormed() || /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(input.text)) {
        return failure(400,'INVALID_REQUEST');
      }
      input.text = input.text.trim();
    } else {
      const expected = category==='list'?'provider':category==='picture'?'postId,provider':category==='post'?(url.searchParams.has('after')?'after,postId,provider':'postId,provider'):'commentId,postId,provider';
      if ([...url.searchParams.keys()].sort().join(',') !== expected) return failure(400,'INVALID_REQUEST');
      input = Object.fromEntries(url.searchParams);
    }
    const {provider,postId,commentId} = input;
    if (category==='picture' && provider!=='facebook' || typeof provider !== 'string' || !Object.hasOwn(fields,provider) || category==='post' && input.after !== undefined && !validCursor(input.after) ||
        (writing || category==='thread') && !isCommentId(provider,commentId)) {
      return failure(400,'INVALID_REQUEST');
    }
    // The receipt can read with the existing Page grant. Do not change OAuth
    // requirements or enable reply endpoints for this read-only feature.
    const pageInbox = provider==='facebook' && env.TAKT_META_PAGE_INBOX_ENABLED==='true';
    const receiptRead = ['picture','post'].includes(category) && provider==='facebook' && env.TAKT_META_RECEIPT_COMMENTS_ENABLED==='true';
    if (env.TAKT_META_ENABLED!=='true' || (!pageInbox && !receiptRead && env.TAKT_META_COMMENTS_ENABLED!=='true') || typeof transport!=='function') {
      return failure(503,'META_COMMENTS_DISABLED');
    }
    const scope = {siteOrigin:url.origin,owner,provider,clock};
    const connection = await loadConnection(env,scope);
    // The standalone grant requests publishing and profile access only.
    if(connection?.instagramLogin)return failure(503,'META_COMMENTS_DISABLED');
    const targetId = provider==='instagram' ? connection?.instagramAccountId : connection?.pageId;
    if (!isMetaId(targetId) || !/^v(?:25|26|27)\.0$/.test(connection.apiVersion)) return failure(409,'META_CONNECTION_REQUIRED');
    scope.targetId = targetId;
    if (category !== 'list' && !await publicationOwned(env.DB,scope,postId)) return failure(404,'META_COMMENT_NOT_FOUND');
    const deadline = createDeadline(12000);
    try {
      const readGraph = await graphClient({env,connection,provider,transport,deadline});
      if (category==='picture') {
        const row=await env.DB.prepare(`SELECT post_text FROM meta_publications WHERE site_origin=? AND owner_id=? AND provider='facebook'
          AND target_id=? AND remote_id=? AND status='published' LIMIT 1`).bind(scope.siteOrigin,owner,targetId,postId).first();
        if(!row)return failure(404,'META_COMMENT_NOT_FOUND');
        const image=await previewPicture({readGraph,postId,text:row.post_text,origin:env.TAKT_LINK_PREVIEW_ORIGIN,transport,deadline});
        if(!sameConnection(await loadConnection(env,scope),connection))return failure(409,'META_CONNECTION_REQUIRED');
        return image || failure(404,'PICTURE_UNAVAILABLE');
      }
      if (writing) return await submitReply({env,scope,connection,request:input,readGraph,loadConnection,deadline});
      let data;
      if (category === 'post') {
        data = await listComments(readGraph,provider,postId,'comments',false,{after:input.after});
        if ((pageInbox || env.TAKT_META_COMMENTS_ENABLED==='true') && env.TAKT_META_PUBLISHING_ENABLED==='true') data.canPublish=true;
      }
      else if (category === 'list') data = {...await listPosts(env.DB,scope,readGraph,clock()),
        ...(eventsEnabled(env)?{events:true}:{}),
        canPublish:env.TAKT_META_PUBLISHING_ENABLED==='true'};
      else {
        const {comments} = await listComments(readGraph,provider,postId);
        if (!comments.some(comment => comment.id===commentId)) return failure(404,'META_COMMENT_NOT_FOUND');
        data = await listComments(readGraph,provider,commentId,provider==='instagram'?'replies':'comments',true);
      }
      if (!sameConnection(await loadConnection(env,scope),connection)) return failure(409,'META_CONNECTION_REQUIRED');
      return json(data);
    } finally { deadline.close(); }
  } catch (error) {
    if (error instanceof OAuthHttpError) return failure(error.status,error.code);
    return failure(503,'META_COMMENTS_UNAVAILABLE');
  }
}

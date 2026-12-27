import {boundedJSON,OAuthHttpError,OAUTH_HTTP_HEADERS,trustedRequestOwner} from '../oauth/http-primitives.mjs';
import {createDeadline} from '../oauth/deadline.mjs';
import {createHTTP} from '../oauth/provider-http.mjs';
import {publishingRuntime} from './linkedin.mjs';
import {organizations,pageHeaders} from './linkedin-pages.mjs';

const root='/api/providers/linkedin/comments';
const postPattern=/^urn:li:(?:share|ugcPost):[1-9]\d{0,19}$/;
const commentPattern=/^urn:li:comment:\(urn:li:activity:[1-9]\d{0,19},([1-9]\d{0,19})\)$/;
const json=(value,status=200)=>Response.json(value,{status,headers:OAUTH_HTTP_HEADERS});
const fail=(status,code)=>json({error:{code}},status);
const invalid=()=>fail(400,'INVALID_REQUEST');
const reconnect=()=>new OAuthHttpError(409,'LINKEDIN_CONNECTION_REQUIRED');
const limit=12;
const clean=(value,n)=>typeof value==='string'?value.slice(0,n).toWellFormed():'';
function endpoint(urn){
  const key=encodeURIComponent(urn).replaceAll('(','%28').replaceAll(')','%29');
  return 'https://api.linkedin.com/rest/socialActions/'+key+'/comments';
}

async function client(env,owner,origin,transport,clock,deadline){
  const runtime=await publishingRuntime(env,origin,clock);
  const app=await runtime?.pageStore(owner);
  if(!app)throw reconnect();
  const member=await runtime.vault.personalPublishingGrant(owner);
  const grant=await app.vault.personalPublishingGrant(owner);
  if(!member||!grant)throw reconnect();
  const pages=await deadline.run(organizations(transport,grant));
  if(!pages.length)throw reconnect();
  const names=new Map(pages.map(page=>['urn:li:organization:'+page.id,page.name]));
  const http=createHTTP(transport,{stringIds:['id']});
  const headers={...pageHeaders,Authorization:grant.authorization(),Accept:'application/json','Cache-Control':'no-store'};
  async function current(){
    for(const [vault,initial] of [[app.vault,grant],[runtime.vault,member]]){
      const active=await deadline.run(vault.personalPublishingGrant(owner));
      if(!active||active.connectionId!==initial.connectionId||active.revision!==initial.revision||
         active.subject!==initial.subject)throw reconnect();
    }
  }
  async function list(urn){
    const {status,body}=await http(endpoint(urn)+'?count='+limit,{method:'GET',headers},deadline);
    if(status===401||status===403)throw new OAuthHttpError(403,'LINKEDIN_COMMENT_PERMISSION');
    if(status===429)throw new OAuthHttpError(429,'LINKEDIN_COMMENT_LIMIT');
    if(status!==200||!Array.isArray(body.elements)||body.error||body.elements.length>limit)
      throw new OAuthHttpError(502,'LINKEDIN_COMMENTS_UNAVAILABLE');
    const comments=[];
    for(const row of body.elements){
      if(row.parentComment&&row.parentComment!==urn)continue;
      const id=row.commentUrn??('urn:li:comment:('+row.object+','+row.id+')');
      const match=typeof id==='string'&&commentPattern.exec(id);
      if(!match||row.id!==undefined&&match[1]!==row.id)throw new OAuthHttpError(502,'LINKEDIN_COMMENT_FORMAT');
      const time=new Date(row.created?.time??NaN);
      const author=names.get(row.actor)??(row.actor?.startsWith('urn:li:organization:')?'LinkedIn-Seite':'LinkedIn-Mitglied');
      const text=clean(row.message?.text,2000);
      if(text.includes(headers.Authorization.slice(7)))throw new Error('Invalid response');
      comments.push({id,author,text,time:Number.isFinite(+time)?time.toISOString():null,canReply:postPattern.test(urn)});
    }
    const paging=body.paging;
    return {comments,hasMore:!!(paging?.links?.some(link=>link.rel==='next')||paging?.total>body.elements.length||
      paging?.total===undefined&&body.elements.length===limit)};
  }
  async function send(actor,parentComment,object,text){
    const {status,body}=await http(endpoint(parentComment),{method:'POST',
      headers:{...headers,'Content-Type':'application/json'},
      body:JSON.stringify({actor,object,parentComment,message:{text}})},deadline,{allowEmpty:true});
    if([401,403,429].includes(status)&&!body.id)
      throw new OAuthHttpError(status,status===429?'LINKEDIN_COMMENT_LIMIT':'LINKEDIN_COMMENT_PERMISSION');
    if(status===201&&!body.error&&!body.serviceErrorCode&&(!body.actor||body.actor===actor)&&
       (!body.parentComment||body.parentComment===parentComment)&&typeof body.id==='string'&&/^[1-9]\d{0,19}$/.test(body.id))return body.id;
    return null;
  }
  return {siteId:runtime.siteId,appId:app.siteId,grant,member,names,current,list,send};
}

// Keep only a digest and receipt. After an ambiguous send the same reply
// cannot be sent again, even if a different tab retries the request.
async function reply(db,scope,api,actor,{postId,commentId,text},clock,deadline){
  const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text));
  const hash=Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('');
  const key=[...scope,actor,commentId,hash];
  const where='site_origin=? AND site_id=? AND owner_id=? AND organization=? AND comment_urn=? AND text_hash=?';
  const [,siteId,owner]=scope;
  const active="SELECT 1 FROM planner_provider_credentials WHERE site_id=? AND owner_id=? AND provider='linkedin' AND connection_id=? AND revision=? AND lifecycle='active' AND expires_at_ms>?";
  const binding=(site,grant)=>[site,owner,grant.connectionId,grant.revision,clock()];
  const claim=await db.prepare('INSERT INTO linkedin_comment_replies (site_origin,site_id,owner_id,organization,comment_urn,text_hash) '+
    'SELECT ?,?,?,?,?,? WHERE EXISTS ('+active+') AND EXISTS ('+active+') ON CONFLICT DO NOTHING RETURNING comment_urn')
    .bind(...key,...binding(api.appId,api.grant),...binding(siteId,api.member)).first();
  const uncertain=()=>json({state:'unconfirmed'},202);
  if(!claim){
    const prior=await db.prepare('SELECT remote_id FROM linkedin_comment_replies WHERE '+where).bind(...key).first();
    if(!prior)throw reconnect();
    return prior.remote_id?json({state:'published',id:prior.remote_id}):uncertain();
  }
  try{
    deadline.check();
    const id=await api.send(actor,commentId,postId,text);
    if(id){
      const saved=await db.prepare('UPDATE linkedin_comment_replies SET remote_id=? WHERE '+where+' RETURNING remote_id')
        .bind(id,...key).first();
      if(saved)return json({state:'published',id});
    }
  }catch(error){
    if(error instanceof OAuthHttpError){
      await db.prepare('DELETE FROM linkedin_comment_replies WHERE '+where+' AND remote_id IS NULL').bind(...key).run();
      throw error;
    }
  }
  return uncertain();
}

export async function handleLinkedInComments(request,env,{transport,clock=Date.now}={}){
  const url=new URL(request.url);
  const write=url.pathname===root+'/reply',thread=url.pathname===root+'/thread';
  if(!write&&!thread&&url.pathname!==root)return null;
  if(request.method!==(write?'POST':'GET'))return fail(405,'METHOD_NOT_ALLOWED');
  const origin=request.headers.get('Origin');
  if(['cross-site','same-site'].includes(request.headers.get('Sec-Fetch-Site'))||origin&&origin!==url.origin||
    write&&(origin!==url.origin||request.headers.get('X-Planner-Request')!=='1'))return fail(403,'CROSS_ORIGIN_REQUEST');
  if(write&&!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(request.headers.get('Content-Type')??''))return fail(415,'JSON_REQUIRED');
  if(url.hash||write&&url.search||!write&&url.searchParams.size!==(thread?3:1))return invalid();
  const deadline=createDeadline(15500);
  try{
    const owner=trustedRequestOwner(request);
    const input=write?await boundedJSON(request,9000):Object.fromEntries(url.searchParams);
    const {provider,postId,commentId,text}=input;
    const keys=write?'commentId,postId,provider,text':thread?'commentId,postId,provider':'provider';
    if(provider!=='linkedin'||Object.keys(input).sort().join(',')!==keys||
      (write||thread)&&(typeof postId!=='string'||!postPattern.test(postId)||typeof commentId!=='string'||!commentPattern.test(commentId))||
      write&&(typeof text!=='string'||text.trim()!==text||!text||text.length>1250||!text.isWellFormed()||
        /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(text)))return invalid();
    const api=await client(env,owner,url.origin,transport,clock,deadline);
    const scope=[url.origin,api.siteId,owner];
    const actors=[...api.names.keys()];
    const {results}=await env.DB.prepare("SELECT remote_id,target_subject,post_text FROM social_publications "+
      "WHERE site_origin=? AND site_id=? AND owner_id=? AND provider='linkedin' AND state='published' "+
      "AND target_subject IN ("+actors.map(()=>'?').join(',')+") AND remote_id IS NOT NULL "+
      (postId?'AND remote_id=? ':'')+'ORDER BY recorded_at_ms DESC LIMIT 13')
      .bind(...scope,...actors,...(postId?[postId]:[])).all();
    const rows=results.filter(row=>postPattern.test(row.remote_id)&&api.names.has(row.target_subject));
    if(postId){
      if(rows.length!==1)return fail(404,'LINKEDIN_POST_NOT_FOUND');
      const parent=await api.list(postId);
      if(!parent.comments.some(item=>item.id===commentId&&item.canReply))return fail(409,'LINKEDIN_COMMENT_CHANGED');
      if(write){
        await api.current();
        return await reply(env.DB,scope,api,rows[0].target_subject,input,clock,deadline);
      }
      const replies=await api.list(commentId);
      await api.current();
      return json(replies);
    }
    const posts=[];
    for(let start=0;start<Math.min(rows.length,limit);start+=3){
      posts.push(...await Promise.all(rows.slice(start,start+3).map(async row=>{
        const post={id:row.remote_id,page:api.names.get(row.target_subject),title:clean(row.post_text,180)};
        try{return {...post,...await api.list(post.id)};}
        catch(error){
          if(error instanceof OAuthHttpError&&[403,429].includes(error.status))throw error;
          return {...post,comments:null,hasMore:false};
        }
      })));
    }
    await api.current();
    return json({provider,posts,pages:[...api.names.values()],hasMore:rows.length>limit,canPublish:true});
  }catch(error){
    if(error instanceof OAuthHttpError)return fail(error.status,error.code);
    if(error?.message==='LINKEDIN_PAGE_UNAVAILABLE')return fail(403,'LINKEDIN_PAGE_UNAVAILABLE');
    return fail(503,'LINKEDIN_COMMENTS_UNAVAILABLE');
  }finally{deadline.close();}
}

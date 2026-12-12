import {boundedJSON,OAuthHttpError,OAUTH_HTTP_HEADERS, trustedRequestOwner} from '../oauth/http-primitives.mjs';
import {canSchedule,claim,conflicts,finish,getPublication,history,insertReview,receipt,sameGrant,savedVariant} from './publication-store.mjs';
import {dispatch,socialSite,socialTargets,validSocialPost} from './publishing.mjs';

const historyPath='/api/providers/social/publishing/history';
const path=/^\/api\/providers\/(linkedin|threads)\/publishing\/(readiness|status|preview|publish|schedule|cancel)$/;
const isReceipt=id=>typeof id==='string' && /^[A-Za-z0-9_-]{43}$/.test(id);
const isId=id=>typeof id==='string' && /^[A-Za-z0-9_-]{1,100}$/.test(id);
const keys=value=>Object.keys(value).sort().join(',');
const reply=(body,status=200)=>Response.json(body,{status,headers:OAUTH_HTTP_HEADERS});
const fail=(code,status=409)=>reply({error:{code}},status);
const invalid=()=>fail('INVALID_REQUEST',400);
const disabled=()=>fail('SOCIAL_DISABLED',503);
const expired=()=>fail('SOCIAL_REVIEW_EXPIRED');
const missing=()=>fail('SOCIAL_REVIEW_MISSING',404);

async function review(env,row,target,clock) {
  const now=clock();
  if (!sameGrant(row,target) || row.review_until_ms<=now) return expired();
  const available=env.TAKT_SOCIAL_SCHEDULING_ENABLED==='true' && await canSchedule(env.DB,row,now,target.expiresAtMs);
  return reply({id:row.id,state:'review',provider:row.provider,text:row.post_text,targetLabel:row.target_label,
    expiresAtMs:row.review_until_ms,scheduledAt:row.scheduled_at,timezone:row.timezone,canSchedule:available});
}

async function preview(env,scope,target,body) {
  if (!target) return disabled();
  if (!['source','text'].includes(keys(body))) return invalid();
  const source=body.source;
  if (Object.hasOwn(body,'source') && (!source || keys(source)!=='channelId,postId,revision' ||
      !isId(source.postId) || !isId(source.channelId) || !Number.isSafeInteger(source.revision) || source.revision<0)) return invalid();
  const variant=source?await savedVariant(env.DB,scope,source):null;
  if (source && !variant) return fail('SOCIAL_SOURCE_CHANGED');
  const text=variant?variant.text:body.text;
  if (!validSocialPost(scope.provider,text)) return fail('SOCIAL_TEXT_INVALID',400);
  const label=target.verifyLabel?await target.verifyLabel():target.label;
  const now=scope.clock();
  if (target.expiresAtMs<=now) return disabled();
  const row=await insertReview(env.DB,scope,target,label,text,source,variant,now);
  if (!row) return fail('SOCIAL_REVIEW_LIMIT',429);
  return review(env,row,target,scope.clock);
}

async function handleAction(env,scope,action,body) {
  const {provider,clock}=scope;
  const db=env.DB;
  const load=()=>socialTargets[provider](env,scope);
  if (action==='readiness') {
    const target=await load();
    return reply({ready:!!target,targetLabel:target?.label??null});
  }
  if (action==='preview') return preview(env,scope,await load(),body);
  if (!isReceipt(body.id) || action!=='status' && (keys(body)!=='confirm,id' || body.confirm!==true)) return invalid();
  const row=await getPublication(db,scope,body.id);
  if (!row) return missing();
  if (action==='cancel') {
    if (row.state==='review') return invalid();
    if (row.state==='scheduled') await finish(db,row,'scheduled','cancelled',clock());
    return reply(receipt(await getPublication(db,scope,row.id)));
  }
  // Existing results are safe to read again, even after the account has been disconnected.
  if (row.state!=='review') return reply(receipt(row));
  if (row.review_until_ms<=clock()) return expired();
  const target=await load();
  if (!sameGrant(row,target)) return expired();
  if (action==='status') return review(env,row,target,clock);
  const now=clock();
  if (now>=row.review_until_ms) return expired();
  if (action==='schedule') {
    if (env.TAKT_SOCIAL_SCHEDULING_ENABLED!=='true'||!await canSchedule(db,row,now,target.expiresAtMs))
      return fail('SOCIAL_SCHEDULE_UNAVAILABLE');
    await claim(db,row,target,clock(),'schedule');
  } else {
    await dispatch(db,row,target,clock);
  }
  const current=await getPublication(db,scope,row.id);
  if (!current) return missing();
  if (current.state!=='review') return reply(receipt(current));
  if (await conflicts(db,row,clock())) return fail('SOCIAL_DUPLICATE');
  return clock()>=row.review_until_ms?expired():fail('SOCIAL_SOURCE_CHANGED');
}

export async function handleSocialPublishing(request,env,{transport,clock=Date.now}={}) {
  const url=new URL(request.url);
  const journal=url.pathname===historyPath;
  const match=path.exec(url.pathname);
  if (!match && !journal) return null;
  const [,provider,action]=match??[null,null,'history'];
  const write=!['readiness','status','history'].includes(action);
  if (request.method!==(write?'POST':'GET')) return fail('METHOD_NOT_ALLOWED',405);
  const origin=request.headers.get('Origin');
  if (['cross-site','same-site'].includes(request.headers.get('Sec-Fetch-Site')) || origin && origin!==url.origin ||
      write && (origin!==url.origin || request.headers.get('X-Planner-Request')!=='1')) return fail('CROSS_ORIGIN_REQUEST',403);
  if (url.hash || (action==='status'?url.searchParams.size!==1:url.search)) return invalid();
  if (write && !/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(request.headers.get('Content-Type')??'')) return fail('JSON_REQUIRED',415);
  try {
    const owner=trustedRequestOwner(request);
    const providers=Object.keys(socialTargets);
    const sites={};
    for (const id of providers) {
      const site=socialSite(env,id);
      sites[id]=site.siteOrigin===url.origin && typeof site.siteId==='string'?site.siteId:null;
    }
    const scope={provider,owner,siteOrigin:url.origin,siteId:sites[provider],transport,clock};
    if (journal) {
      const result=await history(env.DB,{...scope,sites});
      const accounts=await Promise.allSettled(providers.map(id=>socialTargets[id](env,{...scope,provider:id})));
      return reply({...result,readyProviders:providers.filter((_,i)=>!!accounts[i].value)});
    }
    const body=write?await boundedJSON(request,25000):{id:url.searchParams.get('id')};
    return await handleAction(env,scope,action,body);
  } catch (error) {
    return error instanceof OAuthHttpError?fail(error.code,error.status):fail('SOCIAL_UNAVAILABLE',503);
  }
}

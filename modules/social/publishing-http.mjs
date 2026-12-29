import {linkedInPages} from './linkedin.mjs';
import {receiptScope} from '../providers/receipt-scope.mjs';
import {boundedJSON,OAuthHttpError,OAUTH_HTTP_HEADERS, trustedRequestOwner} from '../oauth/http-primitives.mjs';
import {canSchedule,claim,conflicts,finish,getPublication,history,insertReview,receipt,sameGrant,savedVariant,scheduleIssue} from './publication-store.mjs';
import {dispatch,socialSite,publishingTargets,validSocialPost} from './publishing.mjs';
import {readImage,pinSource,preparePin,reviewedPin,pinRequest} from './pin-data.mjs';
import {validPinBookmark} from './pinterest.mjs';
import {redditTarget} from './reddit.mjs';
import {tiktokTarget} from './tiktok.mjs';
import {previewTikTok,tiktokAction} from './tiktok-inbox.mjs';
import {renewablePublisher} from '../oauth/social-http.mjs';
import {redditPolicy,prepareReddit,reviewedReddit,redditRequest} from './reddit-data.mjs';

// Interactive actions never belong to the scheduler's target list.
const directTargets=Object.freeze({...publishingTargets,reddit:redditTarget,tiktok:tiktokTarget});
const historyPath='/api/providers/social/publishing/history';
const path=/^\/api\/providers\/(linkedin|threads|pinterest|reddit|tiktok)\/publishing\/(pages|readiness|status|preview|publish|schedule|cancel|boards|source|community|upload|check)$/;
const isReceipt=id=>typeof id==='string' && /^[A-Za-z0-9_-]{43}$/.test(id);
const isId=id=>typeof id==='string' && /^[A-Za-z0-9_-]{1,100}$/.test(id);
const keys=value=>Object.keys(value).sort().join(',');
const reply=(body,status=200)=>Response.json(body,{status,headers:OAUTH_HTTP_HEADERS});
const fail=(code,status=409)=>reply({error:{code}},status);
const invalid=()=>fail('INVALID_REQUEST',400);
const disabled=()=>fail('SOCIAL_DISABLED',503);
const expired=()=>fail('SOCIAL_REVIEW_EXPIRED');
const missing=()=>fail('SOCIAL_REVIEW_MISSING',404);

import {cloudMinutes} from '../automation/cloud-config.mjs';

async function review(env,row,target,clock) {
  const now=clock();
  if (!sameGrant(row,target) || row.review_until_ms<=now) return expired();
  if (row.provider==='reddit') return reply({id:row.id,state:'review',provider:row.provider,targetLabel:row.target_label,
    expiresAtMs:row.review_until_ms,post:reviewedReddit(row),policyId:row.policy_id});
  const issue=env.TAKT_SOCIAL_SCHEDULING_ENABLED==='true'?
    await scheduleIssue(env.DB,row,now,target.expiresAtMs,env):'disabled';
  const content=row.provider==='pinterest'?{pin:reviewedPin(row)}:{text:row.post_text};
  return reply({id:row.id,state:'review',provider:row.provider,...content,...(row.provider==='linkedin'&&target.subject.startsWith('urn:li:organization:')?{organizationId:target.subject.slice(20)}:{}),targetLabel:row.target_label,
    ...(row.provider==='linkedin'&&row.media_id?{image:{id:row.media_id,type:row.media_type,alt:row.source_alt}}:{}),
    expiresAtMs:row.review_until_ms,scheduledAt:row.scheduled_at,timezone:row.timezone,canSchedule:issue===null,...(issue===null && cloudMinutes(env)===60?{hourly:true}:{}),
    ...(row.scheduled_at && issue?{scheduleIssue:issue}:{})});
}

async function preview(env,scope,target,body,action) {
  if (!target) return disabled();
  const pinterest=scope.provider==='pinterest';
  const isReddit=scope.provider==='reddit';
  const schemas=action==='source'?['source']:scope.provider==='tiktok'?['mediaId','source']:isReddit?
    ['community,flairId,nsfw,policyId,source,spoiler,title','community,flairId,nsfw,policyId,spoiler,text,title']:pinterest?
    ['alt,boardId,link,source,title','alt,boardId,description,link,mediaId,title']:['source','text'];
  if(scope.provider==='linkedin'&&action==='preview')schemas.push('organizationId,source','organizationId,text');
  if (!schemas.includes(keys(body))) return invalid();
  const source=body.source;
  if (Object.hasOwn(body,'source') && (!source || keys(source)!=='channelId,postId,revision' ||
      !isId(source.postId) || !isId(source.channelId) || !Number.isSafeInteger(source.revision) || source.revision<0)) return invalid();
  const variant=source?await savedVariant(env.DB,scope,source):null;
  if (source && !variant) return fail('SOCIAL_SOURCE_CHANGED');
  if (scope.provider==='tiktok') return reply(await previewTikTok(env,scope,target,body,variant));
  if (action==='source') return reply(isReddit?{title:variant.title,text:variant.text}:await pinSource(env,scope.owner,variant));
  const pin=pinterest?await preparePin(env,scope.owner,target,body,variant):null;
  const reddit=isReddit?await prepareReddit(target,body,variant):null;
  const text=pin?pin.description:reddit?reddit.text:variant?variant.text:body.text;
  if (!pin && !reddit && !validSocialPost(scope.provider,text)) return fail('SOCIAL_TEXT_INVALID',400);
  let image=null;
  if(scope.provider==='linkedin'&&variant){
    const [id]=JSON.parse(variant.media_ids_json);
    if(id!==undefined){
      const file=await readImage(env,scope.owner,id,'linkedin');
      if(file.image.type==='video/mp4'&&!target.subject.startsWith('urn:li:organization:'))return fail('LINKEDIN_PAGE_UNAVAILABLE');
      image={...file.image,digest:file.digest};
    }
  }
  const label=target.verifyLabel?await target.verifyLabel():target.label;
  const now=scope.clock();
  if (target.expiresAtMs<=now) return disabled();
  const row=await insertReview(env.DB,scope,target,label,text,source,variant,now,pin??reddit??image);
  if (!row) return fail('SOCIAL_REVIEW_LIMIT',429);
  return review(env,row,target,scope.clock);
}

async function handleAction(env,scope,action,body) {
  const {provider,clock}=scope;
  const db=env.DB;
  if(action==='pages')return reply(await linkedInPages(env,scope));
  if(action==='preview'&&provider==='linkedin'&&Object.hasOwn(body,'organizationId')){
    if(typeof body.organizationId!=='string'||!/^[1-9]\d{0,18}$/.test(body.organizationId))return invalid();
    scope.organizationId=body.organizationId;
  }
  const load=()=>directTargets[provider](env,scope);
  if (action==='readiness') {
    const target=await load();
    return reply({ready:!!target,targetLabel:target?.label??null});
  }
  if (action==='boards') {
    const target=await load();
    return target?reply(await target.boards(body.bookmark)):disabled();
  }
  if (action==='community') {
    if (keys(body)!=='community') return invalid();
    const target=await load();
    return target?reply(await redditPolicy(target,body.community)):disabled();
  }
  if (action==='preview' || action==='source') return preview(env,scope,await load(),body,action);
  if (!isReceipt(body.id) || action==='check' && keys(body)!=='id' ||
      !['status','check'].includes(action) && (keys(body)!=='confirm,id' || body.confirm!==true)) return invalid();
  const row=await getPublication(db,scope,body.id);
  if (!row) return missing();
  if (provider==='tiktok') return reply(await tiktokAction(env,scope,row,action));
  if (action==='cancel') {
    if (row.state==='review') return invalid();
    if (row.state==='scheduled') await finish(db,row,'scheduled','cancelled',clock());
    return reply(receipt(await getPublication(db,scope,row.id)));
  }
  // Existing results are safe to read again, even after the account has been disconnected.
  if (row.state!=='review') return reply(receipt(row));
  if (row.review_until_ms<=clock()) return expired();
  if(provider==='linkedin'&&row.target_subject.startsWith('urn:li:organization:'))scope.organizationId=row.target_subject.slice(20);
  const target=await load();
  if (!sameGrant(row,target)) return expired();
  if (action==='status') {
    if (provider==='pinterest') await pinRequest(env,row);
    return review(env,row,target,clock);
  }
  const now=clock();
  if (now>=row.review_until_ms) return expired();
  if (action==='schedule') {
    if (env.TAKT_SOCIAL_SCHEDULING_ENABLED!=='true'||!await canSchedule(db,row,now,target.expiresAtMs,env))
      return fail('SOCIAL_SCHEDULE_UNAVAILABLE');
    if (provider==='pinterest') {
      await pinRequest(env,row);
      if ((await target.board(row.board_id)).name!==row.board_name) return fail('PIN_BOARD_INVALID');
    }
    // Board verification and the initial heartbeat read may both take time.
    // claim checks the current window and heartbeat again for every provider.
    if (env.TAKT_SOCIAL_SCHEDULING_ENABLED!=='true') return fail('SOCIAL_SCHEDULE_UNAVAILABLE');
    await claim(db,row,target,clock(),'schedule',null,env);
  } else {
    const submission=provider==='reddit'?await redditRequest(row,target):null;
    await dispatch(db,row,target,clock,env,submission);
  }
  const current=await getPublication(db,scope,row.id);
  if (!current) return missing();
  if (current.state!=='review') return reply(receipt(current));
  if (await conflicts(db,row,clock())) return fail('SOCIAL_DUPLICATE');
  if (clock()>=row.review_until_ms) return expired();
  if (action==='schedule'&&!await canSchedule(db,current,clock(),target.expiresAtMs,env)) return fail('SOCIAL_SCHEDULE_UNAVAILABLE');
  return fail('SOCIAL_SOURCE_CHANGED');
}

export async function handleSocialPublishing(request,env,{transport,clock=Date.now}={}) {
  const url=new URL(request.url);
  const journal=url.pathname===historyPath;
  const match=path.exec(url.pathname);
  if (!match && !journal) return null;
  const [,provider,action]=match??[null,null,'history'];
  if (action==='boards' && provider!=='pinterest' || action==='community' && provider!=='reddit' ||
      action==='source' && !['pinterest','reddit'].includes(provider)) return null;
  if (provider==='reddit' && ['schedule','cancel'].includes(action)) return invalid();
  if (provider==='tiktok' && ['schedule','publish'].includes(action) ||
      provider!=='tiktok' && ['upload','check'].includes(action)) return invalid();
  if(action==='pages'&&provider!=='linkedin')return null;
  const write=!['pages','readiness','status','history','boards'].includes(action);
  if (request.method!==(write?'POST':'GET')) return fail('METHOD_NOT_ALLOWED',405);
  const origin=request.headers.get('Origin');
  if (['cross-site','same-site'].includes(request.headers.get('Sec-Fetch-Site')) || origin && origin!==url.origin ||
      write && (origin!==url.origin || request.headers.get('X-Planner-Request')!=='1')) return fail('CROSS_ORIGIN_REQUEST',403);
  const bookmark=url.searchParams.get('bookmark');
  if (url.hash || (action==='status'?url.searchParams.size!==1:action==='boards'?
      url.search && (url.searchParams.size!==1 || !validPinBookmark(bookmark)):!journal && url.search)) return invalid();
  if (write && !/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(request.headers.get('Content-Type')??'')) return fail('JSON_REQUIRED',415);
  try {
    const owner=trustedRequestOwner(request);
    const providers=Object.keys(directTargets);
    const sites={};
    for (const id of providers) {
      const site=socialSite(env,id);
      sites[id]=site.siteOrigin===url.origin && typeof site.siteId==='string'?site.siteId:null;
    }
    const scope={provider,owner,siteOrigin:url.origin,siteId:sites[provider],transport,clock};
    if (journal) {
      const filter=url.search && await receiptScope(request,env.DB,owner);
      if (url.search && !filter) return invalid();
      const result=await history(env.DB,{...scope,sites},filter);
      const accounts=await Promise.allSettled(providers.map(id=>directTargets[id](env,{...scope,provider:id})));
      const readyProviders=providers.filter((_,i)=>!!accounts[i].value);
      const renewals=await Promise.allSettled(providers.filter((_,i)=>accounts[i].value===null)
        .map(id=>renewablePublisher(id,env,scope)));
      const renewableProviders=renewals.map(item=>item.value).filter(Boolean);
      return reply({...result,...(filter && {scope:filter}),readyProviders,...(renewableProviders.length?{renewableProviders}:{})});
    }
    const limit=provider==='reddit' && action==='preview'?128000:25000;
    const body=write?await boundedJSON(request,limit):{id:url.searchParams.get('id'),bookmark};
    return await handleAction(env,scope,action,body);
  } catch (error) {
    if(error?.message==='LINKEDIN_PAGE_UNAVAILABLE')return fail(error.message);
    if (error instanceof OAuthHttpError) return fail(error.code,error.status);
    if (error?.message==='REDDIT_COMMUNITY_UNAVAILABLE') return fail('REDDIT_COMMUNITY_UNAVAILABLE');
    if (error?.message==='REDDIT_RATE_LIMIT') return fail('REDDIT_RATE_LIMIT',429);
    if (error?.message==='PINTEREST_BOARD_UNAVAILABLE' || error?.code==='PIN_BOARD_INVALID') return fail('PIN_BOARD_INVALID');
    return fail('SOCIAL_UNAVAILABLE',503);
  }
}

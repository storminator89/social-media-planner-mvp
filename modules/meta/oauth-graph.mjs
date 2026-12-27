import {createDeadline} from '../oauth/deadline.mjs';
import {createHTTP} from '../oauth/provider-http.mjs';
import {validateAccessToken} from '../providers/token-cipher.mjs';
import {META_GRAPH_ORIGIN,META_TARGET_LIMIT,failMetaOAuth,isMetaId,isMetaPageName,isMetaUsername,metaAppSecretProof,metaInstagramScopes,metaNow} from './oauth-contract.mjs';

const localGrantLimitMs=30*24*60*60*1000;
const codeResults=new WeakSet();
const discoveredSelections=new WeakSet();
export const isMetaCodeResult=value=>codeResults.has(value);
export const isMetaSelection=value=>discoveredSelections.has(value);
const graphId=value=>Number.isSafeInteger(value)&&value>0?String(value):value;
const isRecord=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);

function expiryMs(value){
  if(!Number.isSafeInteger(value)||value<0||value>Math.floor(Number.MAX_SAFE_INTEGER/1000))failMetaOAuth('META_INVALID_PROVIDER_RESPONSE');
  return value*1000;
}

function checkToken(data,config,type){
  if(!isRecord(data)||data.error||data.is_valid!==true||graphId(data.app_id)!==config.appId||
     (type==='USER'&&data.type!=='USER')||(type==='PAGE'&&data.type!==undefined&&data.type!=='PAGE'))failMetaOAuth('META_TOKEN_MISMATCH');
  return [data.expires_at,data.data_access_expires_at].filter(value=>value!==undefined).map(expiryMs).filter(Boolean);
}

function includesScopes(grant,scopes){
  return Array.isArray(grant.scopes)&&scopes.every(scope=>grant.scopes.includes(scope));
}

function grantsTarget(grant,config){
  if(grant.granular_scopes===undefined)return true;
  if(!Array.isArray(grant.granular_scopes))failMetaOAuth('META_INVALID_PROVIDER_RESPONSE');
  for(const scope of config.scopes){
    const matches=grant.granular_scopes.filter(entry=>entry?.scope===scope);
    if(matches.length>1)failMetaOAuth('META_INVALID_PROVIDER_RESPONSE');
    const targets=matches[0]?.target_ids;
    if(targets===undefined||targets===null)continue;
    const accepted=scope.startsWith('instagram_')&&config.instagramAccountId?[config.pageId,config.instagramAccountId]:[config.pageId];
    if(!Array.isArray(targets)||!targets.some(target=>accepted.includes(graphId(target))))return false;
  }
  return true;
}

function checkGrants(grant,config){
  if(!includesScopes(grant,config.scopes))failMetaOAuth('META_SCOPES_MISSING');
  if(!grantsTarget(grant,config))failMetaOAuth('META_TARGET_MISMATCH');
}

function createGraphReader(transport,appSecret,apiVersion,deadline){
  const request=createHTTP(transport);
  return async function read(path,params,{token,proof=true}={}){
    const url=new URL(META_GRAPH_ORIGIN+`/${apiVersion}${path}`);
    url.search=new URLSearchParams(params);
    const headers={Accept:'application/json','Cache-Control':'no-store'};
    if(token){
      headers.Authorization=`Bearer ${token}`;
      if(proof)url.searchParams.set('appsecret_proof',await deadline.run(metaAppSecretProof(appSecret,token)));
    }
    const {status,body}=await request(url.href,{method:'GET',headers},deadline);
    if(status!==200||!isRecord(body)||Object.hasOwn(body,'error'))failMetaOAuth('META_PROVIDER_REJECTED');
    return body;
  };
}

const canPublishPage=(tasks,commentsEnabled)=>Array.isArray(tasks)&&tasks.includes('CREATE_CONTENT')&&(!commentsEnabled||tasks.includes('MODERATE'));

function nextCursor(result,cursors){
  // Keep the Graph origin and path fixed. The provider only supplies an opaque cursor.
  if(!result.paging?.next)return null;
  const after=result.paging?.cursors?.after;
  if(typeof after!=='string'||!/^[A-Za-z0-9_+=-]{1,512}$/.test(after)||cursors.has(after))failMetaOAuth('META_INVALID_PROVIDER_RESPONSE');
  cursors.add(after);
  return after;
}

async function findPage(read,token,{pageId,commentsEnabled}){
  let after;
  const cursors=new Set();
  for(let page=0;page<10;page++){
    const result=await read('/me/accounts',{fields:'id,tasks',limit:'50',...(after?{after}:{})},{token});
    if(!Array.isArray(result.data)||result.data.length>50)failMetaOAuth('META_INVALID_PROVIDER_RESPONSE');
    const matches=result.data.filter(item=>graphId(item?.id)===pageId);
    if(matches.length>1)failMetaOAuth('META_INVALID_PROVIDER_RESPONSE');
    if(matches.length===1){
      if(!canPublishPage(matches[0].tasks,commentsEnabled))failMetaOAuth('META_PAGE_TASK_MISSING');
      return;
    }
    after=nextCursor(result,cursors);
    if(!after)break;
  }
  failMetaOAuth('META_TARGET_MISMATCH');
}

async function discoverPages(read,session,config,requireInstagram,pinnedPageId=null){
  if(!includesScopes(session.grant,config.scopes))failMetaOAuth('META_SCOPES_MISSING');
  const igScopes=metaInstagramScopes(config.commentsEnabled);
  const tryInstagram=!config.directInstagram&&includesScopes(session.grant,igScopes);
  if(requireInstagram&&!tryInstagram)failMetaOAuth('META_INSTAGRAM_UNAVAILABLE',409);
  const fields=tryInstagram?'id,name,tasks,instagram_business_account{id,username}':'id,name,tasks';
  const targets=[],cursors=new Set(),ids=new Set();
  let after;
  for(let page=0;page<META_TARGET_LIMIT/50;page++){
    const result=await read('/me/accounts',{fields,limit:'50',...(after?{after}:{})},{token:session.userAccessToken});
    if(!Array.isArray(result.data)||result.data.length>50)failMetaOAuth('META_INVALID_PROVIDER_RESPONSE');
    for(const entry of result.data){
      const pageId=graphId(entry?.id);
      if(pinnedPageId&&pageId!==pinnedPageId)continue;
      if(!isMetaId(pageId)||ids.has(pageId)||!isMetaPageName(entry.name)||!canPublishPage(entry.tasks,config.commentsEnabled))continue;
      if(!grantsTarget(session.grant,{...config,pageId}))continue;
      const ig=entry.instagram_business_account;
      const instagramId=graphId(ig?.id);
      const canConnectInstagram=tryInstagram&&isMetaId(instagramId)&&isMetaUsername(ig.username)&&
        grantsTarget(session.grant,{pageId,instagramAccountId:instagramId,scopes:igScopes});
      if(requireInstagram&&!canConnectInstagram)continue;
      ids.add(pageId);
      targets.push(Object.freeze({pageId,pageName:entry.name,instagramAccountId:canConnectInstagram?instagramId:null,
        instagramUsername:canConnectInstagram?ig.username:null}));
    }
    after=nextCursor(result,cursors);
    if(!after)break;
  }
  if(after)failMetaOAuth('META_TARGET_LIMIT');
  if(!targets.length)failMetaOAuth('META_NO_TARGETS');
  return Object.freeze(targets);
}

async function verifyUserToken(read,appToken,config,userAccessToken,expiryLimit,clock){
  const grant=(await read('/debug_token',{input_token:userAccessToken},appToken)).data;
  const userExpiry=checkToken(grant,config,'USER');
  const userId=graphId(grant.user_id);
  if(!isMetaId(userId))failMetaOAuth('META_TOKEN_MISMATCH');
  // A verified token may have no fixed expiry. Bound local use without
  // treating the data access deadline as proof of the token's lifetime.
  const now=metaNow(clock);
  const localLimit=expiryLimit===null && !grant.expires_at ? now+localGrantLimitMs : Infinity;
  const expiresAtMs=Math.min(expiryLimit ?? Infinity,localLimit,...userExpiry);
  if(!Number.isSafeInteger(expiresAtMs)||expiresAtMs<=now)failMetaOAuth('META_TOKEN_EXPIRED');
  return {grant,userId,expiresAtMs,userAccessToken};
}

async function verifyPageGrant(read,appToken,config,session,clock,target=null){
  if(target)config={...config,pageId:target.pageId,instagramAccountId:target.instagramAccountId,
    scopes:[...config.scopes,...(target.instagramAccountId?metaInstagramScopes(config.commentsEnabled):[])]};
  checkGrants(session.grant,config);
  await findPage(read,session.userAccessToken,config);
  const fields=config.instagramAccountId?'id,name,access_token,instagram_business_account{id,username}':'id,name,access_token';
  const page=await read(`/${config.pageId}`,{fields},{token:session.userAccessToken});
  if(graphId(page.id)!==config.pageId||!isMetaPageName(page.name)||target&&target.pageName!==page.name)failMetaOAuth('META_TARGET_MISMATCH');
  const pageAccessToken=validateAccessToken(page.access_token);
  const instagram=page.instagram_business_account;
  if(config.instagramAccountId&&(graphId(instagram?.id)!==config.instagramAccountId||!isMetaUsername(instagram.username)||
      target&&target.instagramUsername!==instagram.username))failMetaOAuth('META_TARGET_MISMATCH');

  const pageGrant=(await read('/debug_token',{input_token:pageAccessToken},appToken)).data;
  const pageExpiry=checkToken(pageGrant,config,'PAGE');
  if(pageGrant.profile_id!==undefined&&graphId(pageGrant.profile_id)!==config.pageId)failMetaOAuth('META_TARGET_MISMATCH');
  const pageIdentity=await read('/me',{fields:'id'},{token:pageAccessToken});
  if(graphId(pageIdentity.id)!==config.pageId)failMetaOAuth('META_TARGET_MISMATCH');
  const expiresAtMs=Math.min(session.expiresAtMs,...pageExpiry);
  if(expiresAtMs<=metaNow(clock))failMetaOAuth('META_TOKEN_EXPIRED');

  const verified={configFingerprint:config.configFingerprint,userId:session.userId,pageId:config.pageId,pageName:page.name,
    instagramAccountId:config.instagramAccountId,instagramUsername:config.instagramAccountId?instagram.username:null,expiresAtMs};
  Object.defineProperties(verified,{userAccessToken:{value:session.userAccessToken},pageAccessToken:{value:pageAccessToken}});
  codeResults.add(verified);
  return Object.freeze(verified);
}

export async function exchangeMetaCode({config,appSecret,transport,clock,code,requireInstagram=false,upgrade=null,onStep=()=>{}}){
  const deadline=createDeadline(12000);
  try{
    const read=createGraphReader(transport,appSecret,config.apiVersion,deadline);
    // Meta documents these OAuth parameters on a fixed server-to-server GET.
    onStep('code');
    const short=await read('/oauth/access_token',{client_id:config.appId,client_secret:appSecret,redirect_uri:config.redirectUri,code});
    if(short.token_type?.toLowerCase?.()!=='bearer')failMetaOAuth('META_INVALID_PROVIDER_RESPONSE');
    const shortToken=validateAccessToken(short.access_token);
    onStep('exchange');
    // Login for Business may already have returned a long-lived user token.
    const alreadyLong=Number.isSafeInteger(short.expires_in)&&short.expires_in>=86400;
    const long=alreadyLong?short:await read('/oauth/access_token',{client_id:config.appId,client_secret:appSecret,grant_type:'fb_exchange_token',fb_exchange_token:shortToken});
    if(long.token_type?.toLowerCase?.()!=='bearer')failMetaOAuth('META_INVALID_PROVIDER_RESPONSE');
    const userAccessToken=validateAccessToken(long.access_token);
    const exchangeTime=metaNow(clock);
    // If the exchange returned the same token, retain its original deadline.
    const lifetime=long.expires_in===undefined && userAccessToken===shortToken ? short.expires_in : long.expires_in;
    const exchangeExpiry=lifetime===undefined?null:expiryMs(lifetime);
    if(exchangeExpiry===0||!Number.isSafeInteger(exchangeTime+exchangeExpiry))failMetaOAuth('META_INVALID_PROVIDER_RESPONSE');
    const expiryLimit=exchangeExpiry===null?null:exchangeTime+exchangeExpiry;
    onStep('verify');

    const appToken={token:`${config.appId}|${appSecret}`,proof:false};
    const session=await verifyUserToken(read,appToken,config,userAccessToken,expiryLimit,clock);
    onStep('page');
    if(upgrade&&(!requireInstagram||!config.discoverPages||!isMetaId(upgrade.pageId)||session.userId!==upgrade.userId))
      failMetaOAuth('META_TOKEN_MISMATCH');
    if(!config.discoverPages)return await verifyPageGrant(read,appToken,config,session,clock);
    const targets=await discoverPages(read,session,config,requireInstagram,upgrade?.pageId);
    if(targets.length===1)return await verifyPageGrant(read,appToken,config,session,clock,targets[0]);
    const selection={configFingerprint:config.configFingerprint,userId:session.userId,expiresAtMs:session.expiresAtMs,targets};
    Object.defineProperty(selection,'userAccessToken',{value:userAccessToken});
    discoveredSelections.add(selection);
    return Object.freeze(selection);
  }finally{deadline.close();}
}

export async function exchangeMetaTarget({config,appSecret,transport,clock,selection}){
  const deadline=createDeadline(12000);
  try{
    const read=createGraphReader(transport,appSecret,config.apiVersion,deadline);
    const appToken={token:`${config.appId}|${appSecret}`,proof:false};
    const session=await verifyUserToken(read,appToken,config,selection.userAccessToken,selection.expiresAtMs,clock);
    if(session.userId!==selection.userId)failMetaOAuth('META_TOKEN_MISMATCH');
    return await verifyPageGrant(read,appToken,config,session,clock,selection.target);
  }finally{deadline.close();}
}

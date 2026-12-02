import {createDeadline,createHTTP} from '../oauth/x/http.mjs';
import {validateAccessToken} from '../providers/token-cipher.mjs';
import {META_GRAPH_ORIGIN,failMetaOAuth,isMetaId,isMetaPageName,isMetaUsername,metaAppSecretProof,metaNow} from './oauth-contract.mjs';

const codeResults=new WeakSet();
export const isMetaCodeResult=value=>codeResults.has(value);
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

function checkGrants(grant,config){
  if(!Array.isArray(grant.scopes)||config.scopes.some(scope=>!grant.scopes.includes(scope)))failMetaOAuth('META_SCOPES_MISSING');
  if(grant.granular_scopes===undefined)return;
  if(!Array.isArray(grant.granular_scopes))failMetaOAuth('META_INVALID_PROVIDER_RESPONSE');
  for(const scope of config.scopes){
    const matches=grant.granular_scopes.filter(entry=>entry?.scope===scope);
    if(matches.length>1)failMetaOAuth('META_INVALID_PROVIDER_RESPONSE');
    const targets=matches[0]?.target_ids;
    if(targets===undefined||targets===null)continue;
    const accepted=scope.startsWith('instagram_')?[config.pageId,config.instagramAccountId]:[config.pageId];
    if(!Array.isArray(targets)||!targets.some(target=>accepted.includes(graphId(target))))failMetaOAuth('META_TARGET_MISMATCH');
  }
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

async function findPage(read,token,{pageId,commentsEnabled}){
  let after;
  const cursors=new Set();
  for(let page=0;page<10;page++){
    const result=await read('/me/accounts',{fields:'id,tasks',limit:'50',...(after?{after}:{})},{token});
    if(!Array.isArray(result.data)||result.data.length>50)failMetaOAuth('META_INVALID_PROVIDER_RESPONSE');
    const matches=result.data.filter(item=>item?.id===pageId);
    if(matches.length>1)failMetaOAuth('META_INVALID_PROVIDER_RESPONSE');
    if(matches.length===1){
      const tasks=matches[0].tasks;
      if(!Array.isArray(tasks)||!tasks.includes('CREATE_CONTENT')||commentsEnabled&&!tasks.includes('MODERATE'))failMetaOAuth('META_PAGE_TASK_MISSING');
      return;
    }
    // Read only the opaque cursor. Never follow a service-provided URL.
    after=result.paging?.cursors?.after;
    if(!result.paging?.next||typeof after!=='string'||!/^[A-Za-z0-9_+=-]{1,512}$/.test(after)||cursors.has(after))break;
    cursors.add(after);
  }
  failMetaOAuth('META_TARGET_MISMATCH');
}

export async function exchangeMetaCode({config,appSecret,transport,clock,code}){
  const deadline=createDeadline(12000);
  try{
    const read=createGraphReader(transport,appSecret,config.apiVersion,deadline);
    // Meta documents these OAuth parameters on a fixed server-to-server GET.
    const short=await read('/oauth/access_token',{client_id:config.appId,client_secret:appSecret,redirect_uri:config.redirectUri,code});
    if(short.token_type?.toLowerCase?.()!=='bearer')failMetaOAuth('META_INVALID_PROVIDER_RESPONSE');
    const shortToken=validateAccessToken(short.access_token);
    const long=await read('/oauth/access_token',{client_id:config.appId,client_secret:appSecret,grant_type:'fb_exchange_token',fb_exchange_token:shortToken});
    if(long.token_type?.toLowerCase?.()!=='bearer')failMetaOAuth('META_INVALID_PROVIDER_RESPONSE');
    const userAccessToken=validateAccessToken(long.access_token);
    const exchangeTime=metaNow(clock);
    const exchangeExpiry=expiryMs(long.expires_in);
    if(!exchangeExpiry||!Number.isSafeInteger(exchangeTime+exchangeExpiry))failMetaOAuth('META_INVALID_PROVIDER_RESPONSE');

    const appToken={token:`${config.appId}|${appSecret}`,proof:false};
    const userGrant=(await read('/debug_token',{input_token:userAccessToken},appToken)).data;
    const userExpiry=checkToken(userGrant,config,'USER');
    const userId=graphId(userGrant.user_id);
    if(!isMetaId(userId))failMetaOAuth('META_TOKEN_MISMATCH');
    checkGrants(userGrant,config);
    await findPage(read,userAccessToken,config);
    const fields=config.instagramAccountId?'id,name,access_token,instagram_business_account{id,username}':'id,name,access_token';
    const page=await read(`/${config.pageId}`,{fields},{token:userAccessToken});
    if(page.id!==config.pageId||!isMetaPageName(page.name))failMetaOAuth('META_TARGET_MISMATCH');
    const pageAccessToken=validateAccessToken(page.access_token);
    const instagram=page.instagram_business_account;
    if(config.instagramAccountId&&(instagram?.id!==config.instagramAccountId||!isMetaUsername(instagram.username)))failMetaOAuth('META_TARGET_MISMATCH');

    const pageGrant=(await read('/debug_token',{input_token:pageAccessToken},appToken)).data;
    const pageExpiry=checkToken(pageGrant,config,'PAGE');
    if(pageGrant.profile_id!==undefined&&graphId(pageGrant.profile_id)!==config.pageId)failMetaOAuth('META_TARGET_MISMATCH');
    const pageIdentity=await read('/me',{fields:'id'},{token:pageAccessToken});
    if(pageIdentity.id!==config.pageId)failMetaOAuth('META_TARGET_MISMATCH');
    const expiresAtMs=Math.min(exchangeTime+exchangeExpiry,...userExpiry,...pageExpiry);
    if(expiresAtMs<=metaNow(clock))failMetaOAuth('META_TOKEN_EXPIRED');

    const verified={configFingerprint:config.configFingerprint,userId,pageId:page.id,pageName:page.name,instagramAccountId:config.instagramAccountId,instagramUsername:config.instagramAccountId?instagram.username:null,expiresAtMs};
    Object.defineProperties(verified,{userAccessToken:{value:userAccessToken},pageAccessToken:{value:pageAccessToken}});
    codeResults.add(verified);
    return Object.freeze(verified);
  }finally{deadline.close();}
}

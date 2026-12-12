import {directInstagramEnabled} from '../instagram/direct-config.mjs';
import {createTokenCipherFromRuntime,dataSnapshot} from '../providers/token-cipher.mjs';

const root='/api/providers/meta/oauth';
export const META_OAUTH_READINESS_PATH=root+'/readiness';
export const META_OAUTH_START_PATH=root+'/start';
export const META_OAUTH_CALLBACK_PATH=root+'/callback';
export const META_OAUTH_DISCONNECT_PATH=root+'/disconnect';
export const META_OAUTH_TARGETS_PATH=root+'/targets';
export const META_OAUTH_TTL_MS=300000;
export const META_TARGET_LIMIT=500;
export const META_GRAPH_ORIGIN='https://graph.facebook.com';

export class MetaOAuthError extends Error {
  constructor(code,status=503){
    super('Die Meta-Kontoverbindung konnte nicht sicher verarbeitet werden.');
    this.code=code;
    this.status=status;
  }
}
export function failMetaOAuth(code,status){throw new MetaOAuthError(code,status);}

export const isMetaId=value=>typeof value==='string'&&/^[1-9][0-9]{0,30}$/.test(value);
export const isMetaUsername=value=>typeof value==='string'&&/^[A-Za-z0-9._]{1,30}$/.test(value);
export const isMetaPageName=value=>typeof value==='string'&&value.trim()===value&&value.length>0&&value.length<=180&&value.isWellFormed()&&!/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/u.test(value);
export const isMetaConnectionId=value=>typeof value==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(value);
export const isMetaOwner=value=>typeof value==='string'&&value.trim()===value&&value.isWellFormed()&&value.length>0&&value.length<=256&&!/[\x00-\x1f\x7f]/u.test(value);
export const isMetaOpaque=value=>typeof value==='string'&&/^[A-Za-z0-9_-]{43}$/.test(value);
export const isMetaCode=value=>typeof value==='string'&&/^[\x21-\x7e]{1,4096}$/.test(value);
// Storage affects delivery only. A binding change must never invalidate an OAuth grant.
export const hasMetaMediaStorage=env=>typeof env.BUCKET?.get==='function';
const isMetaVersion=value=>typeof value==='string'&&/^v(?:25|26|27)\.0$/.test(value);
const isVersionLabel=value=>typeof value==='string'&&/^[A-Za-z0-9._-]{1,128}$/.test(value);
const isAppSecret=value=>typeof value==='string'&&/^[A-Za-z0-9._~-]{16,128}$/.test(value);
const facebookScopes=Object.freeze(['pages_show_list','pages_read_engagement','pages_manage_posts']);
const instagramScopes=Object.freeze(['instagram_basic','instagram_content_publish']);
export const metaInstagramScopes=comments=>[...instagramScopes,...(comments?['instagram_manage_comments']:[])];
const utf8=new TextEncoder();
const hex=bytes=>Array.from(new Uint8Array(bytes),value=>value.toString(16).padStart(2,'0')).join('');
export const metaFingerprint=async value=>hex(await crypto.subtle.digest('SHA-256',utf8.encode(JSON.stringify(value))));

export function metaNow(clock){
  const now=clock();
  if(!Number.isSafeInteger(now)||now<0||now>Number.MAX_SAFE_INTEGER-META_OAUTH_TTL_MS)failMetaOAuth('META_CLOCK_INVALID');
  return now;
}

function exactHttpsOrigin(value){
  if(typeof value!=='string'||value.length>253)return false;
  try{
    const url=new URL(value);
    const host=url.hostname;
    return value===url.origin&&url.protocol==='https:'&&host.includes('.')&&!host.endsWith('.')&&
      !host.endsWith('.local')&&!host.endsWith('.localhost')&&!/^[\d.]+$/.test(host)&&!url.port;
  }catch{return false;}
}

export async function resolveMetaOAuthRuntime(env,siteOrigin){
  const appSecret=env?.TAKT_META_APP_SECRET;
  const keyringSource=env?.TAKT_META_KEYRING_JSON;
  const source=env?.TAKT_META_CONFIGURATION;
  const db=env?.DB;
  if(env?.TAKT_META_ENABLED!=='true'||!db?.prepare||!db?.batch||!isAppSecret(appSecret)||typeof source!=='string'||source.length>4096)return null;
  try{
    const keys=['siteId','siteOrigin','appId','loginConfigId','appConfigVersion','apiVersion','redirectUri','pageId','instagramAccountId'];
    const input=JSON.parse(source);
    const hasTargets=Object.hasOwn(input,'pageId')||Object.hasOwn(input,'instagramAccountId');
    const snapshot=dataSnapshot(input,hasTargets?keys:keys.slice(0,-2),'META_CONFIG_INVALID');
    const config={pageId:null,instagramAccountId:null,...snapshot};
    const discoverPages=config.pageId===null;
    if(!isMetaOwner(config.siteId)||!exactHttpsOrigin(config.siteOrigin)||config.siteOrigin!==siteOrigin||
       config.redirectUri!==siteOrigin+META_OAUTH_CALLBACK_PATH||!isMetaId(config.appId)||!isMetaId(config.loginConfigId)||
       !isVersionLabel(config.appConfigVersion)||!isMetaVersion(config.apiVersion)||(!discoverPages&&!isMetaId(config.pageId))||
       (config.instagramAccountId!==null&&(discoverPages||!isMetaId(config.instagramAccountId))))return null;
    const directInstagram=directInstagramEnabled(env);
    const commentsEnabled=env.TAKT_META_COMMENTS_ENABLED==='true';
    const scopes=Object.freeze([
      ...facebookScopes,...(commentsEnabled?['pages_read_user_content','pages_manage_engagement']:[]),
      ...(config.instagramAccountId?metaInstagramScopes(commentsEnabled):[])
    ]);
    const [contextFingerprint,configFingerprint,cipher]=await Promise.all([
      metaFingerprint(['takt-meta-facebook-login',1,config.siteId,config.siteOrigin,config.redirectUri,config.pageId,config.instagramAccountId]),
      metaFingerprint(['takt-meta-facebook-login',1,...keys.map(key=>config[key]),scopes,...(discoverPages&&directInstagram?['facebook-only']:[])]),
      createTokenCipherFromRuntime({TAKT_TOKEN_KEYRING_JSON:keyringSource},{provider:'meta'})
    ]);
    const runtime={config:Object.freeze({...config,scopes,commentsEnabled,contextFingerprint,configFingerprint,discoverPages,directInstagram}),db,cipher};
    Object.defineProperty(runtime,'appSecret',{value:appSecret});
    return Object.freeze(runtime);
  }catch{return null;}
}

export function metaAuthorizationURL(config,state){
  const url=new URL(`https://www.facebook.com/${config.apiVersion}/dialog/oauth`);
  url.search=new URLSearchParams({client_id:config.appId,config_id:config.loginConfigId,redirect_uri:config.redirectUri,response_type:'code',state});
  return url.href;
}

export async function metaAppSecretProof(appSecret,accessToken){
  const key=await crypto.subtle.importKey('raw',utf8.encode(appSecret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  return hex(await crypto.subtle.sign('HMAC',key,utf8.encode(accessToken)));
}

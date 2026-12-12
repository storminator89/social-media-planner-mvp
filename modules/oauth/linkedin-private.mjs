import {boundedJSON,trustedRequestOwner,OAUTH_HTTP_HEADERS} from './http-primitives.mjs';
import {pageConfiguration,LINKEDIN_CALLBACK_PATH,createLinkedInOfflineConfiguration} from './linkedin-contract.mjs';

const encoder=new TextEncoder();
const keyName=env=>'private-config/linkedin/'+encodeURIComponent(env.TAKT_SITE_ID);
function enabled(env){
  return env.TAKT_LINKEDIN_ENABLED==='true' && env.TAKT_LINKEDIN_SETUP_OWNER &&
    env.TAKT_LINKEDIN_WRAP_KEY && env.TAKT_TOKEN_KEYRING_JSON && env.BUCKET &&
    !env.TAKT_LINKEDIN_CONFIGURATION && !env.TAKT_LINKEDIN_CLIENT_SECRET;
}

async function crypt(env,mode,iv,bytes,context=''){
  const key=await crypto.subtle.importKey('raw',Uint8Array.from(atob(env.TAKT_LINKEDIN_WRAP_KEY),c=>c.charCodeAt(0)),
    'AES-GCM',false,[mode]);
  const additionalData=encoder.encode(context+JSON.stringify(['linkedin-v1',env.TAKT_SITE_ID,env.TAKT_SITE_ORIGIN,env.TAKT_LINKEDIN_SETUP_OWNER]));
  return new Uint8Array(await crypto.subtle[mode]({name:'AES-GCM',iv,additionalData},key,bytes));
}

function configuration(env,clientId){
  return createLinkedInOfflineConfiguration({siteId:env.TAKT_SITE_ID,siteOrigin:env.TAKT_SITE_ORIGIN,
    redirectUri:env.TAKT_SITE_ORIGIN+LINKEDIN_CALLBACK_PATH,accountType:'personal',appConfigVersion:'v1',clientId});
}

// Only an authenticated server-side envelope may supply private setup credentials.
export async function privateLinkedInSettings(env,pages=false){
  if(!enabled(env))return null;
  const item=await env.BUCKET.get(keyName(env)+(pages?'/pages':''));
  if(!item||item.size>2048)return null;
  const bytes=new Uint8Array(await new Response(item.body).arrayBuffer());
  const plain=await crypt(env,'decrypt',bytes.slice(0,12),bytes.slice(12),pages?'pages:':'');
  const {clientId,clientSecret}=JSON.parse(new TextDecoder().decode(plain));
  const cfg=await configuration(env,clientId);
  return {configuration:pages?await pageConfiguration(cfg):cfg,clientSecret};
}

export async function handlePrivateLinkedIn(request,env){
  const url=new URL(request.url);
  const reply=status=>Response.json({saved:status===200},{status,headers:OAUTH_HTTP_HEADERS});
  try{
    if(!enabled(env)||url.origin!==env.TAKT_SITE_ORIGIN||url.protocol!=='https:'||url.search||
       trustedRequestOwner(request)!==env.TAKT_LINKEDIN_SETUP_OWNER)return reply(403);
    if(request.method!=='POST'||request.headers.get('Origin')!==url.origin||
       request.headers.get('X-Planner-Request')!=='1'||request.headers.get('Content-Type')!=='application/json')return reply(403);
    const body=await boundedJSON(request,1024);
    const {clientId,clientSecret}=body;
    if(Object.keys(body).sort().join(',')!=='clientId,clientSecret'||typeof clientId!=='string'||
       !/^[A-Za-z0-9_-]{3,128}$/.test(clientId)||typeof clientSecret!=='string'||
       !/^[!-~]{12,512}$/.test(clientSecret)||clientId===clientSecret)return reply(400);
    const pages=url.pathname.endsWith('/pages-setup');
    const other=await privateLinkedInSettings(env,!pages);
    if(pages&&!other||other?.configuration.clientId===clientId||other?.clientSecret===clientSecret)return reply(400);
    const previous=await privateLinkedInSettings(env,pages);
    const site=pages?previous?.configuration.siteId:env.TAKT_SITE_ID;
    await configuration(env,clientId);
    const active=site&&await env.DB.prepare("SELECT 1 FROM planner_provider_credentials WHERE site_id=? AND provider='linkedin' AND lifecycle='active' LIMIT 1").bind(site).first();
    if(active)return reply(409);
    const iv=crypto.getRandomValues(new Uint8Array(12));
    const cipher=await crypt(env,'encrypt',iv,encoder.encode(JSON.stringify({clientId,clientSecret})),pages?'pages:':'');
    const bytes=new Uint8Array(iv.length+cipher.length);
    bytes.set(iv);bytes.set(cipher,iv.length);
    await env.BUCKET.put(keyName(env)+(pages?'/pages':''),bytes);
    const stored=await privateLinkedInSettings(env,pages);
    return reply(stored?.clientSecret===clientSecret&&stored.configuration.clientId===clientId?200:503);
  }catch{return reply(503);}
}

// One bounded pending review per private site. Its authenticated data binds
// this exact attempt to the short-lived HttpOnly browser cookie.
export async function linkedInReview(env,hash,binding,write){
  const key=keyName(env)+'/review';
  const context='review:'+hash+':'+binding;
  if(write){
    const iv=crypto.getRandomValues(new Uint8Array(12));
    const cipher=await crypt(env,'encrypt',iv,encoder.encode(JSON.stringify(write)),context);
    const bytes=new Uint8Array(12+cipher.length);
    bytes.set(iv);bytes.set(cipher,12);
    await env.BUCKET.put(key,bytes);
    return;
  }
  const item=await env.BUCKET.get(key);
  if(!item||item.size>16384)throw Error('REVIEW_UNAVAILABLE');
  const bytes=new Uint8Array(await new Response(item.body).arrayBuffer());
  const plain=await crypt(env,'decrypt',bytes.slice(0,12),bytes.slice(12),context);
  const pending=JSON.parse(new TextDecoder().decode(plain));
  // Clear only the reviewed version, never a later tab's pending grant.
  pending.clear=async()=>{
    if(item.etag)await env.BUCKET.put(key,new Uint8Array(),{onlyIf:{etagMatches:item.etag}});
  };
  return pending;
}

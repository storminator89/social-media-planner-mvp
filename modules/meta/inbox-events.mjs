import {readRequestBytes} from '../security/request-body.mjs';
import {OAUTH_HTTP_HEADERS,trustedRequestOwner} from '../oauth/http-primitives.mjs';
import {isMetaId} from './oauth-contract.mjs';

const reply=(status,text='')=>new Response(text,{status,headers:OAUTH_HTTP_HEADERS});
const encode=text=>new TextEncoder().encode(text);
export function eventsEnabled(env){
  return env.TAKT_META_ENABLED==='true'&&!!env.TAKT_SITE_ID&&!!env.TAKT_META_APP_SECRET&&
    typeof env.TAKT_META_WEBHOOK_VERIFY_TOKEN==='string'&&env.TAKT_META_WEBHOOK_VERIFY_TOKEN.length>=32;
}

// Only the verification challenge and signed deliveries are public. No message
// text or access token is stored. The browser re-reads through the normal inbox.
export async function receiveInboxEvent(request,env,clock=Date.now){
  const url=new URL(request.url),q=url.searchParams;
  if(!eventsEnabled(env)||url.origin!==env.TAKT_SITE_ORIGIN||url.protocol!=='https:')return reply(404);
  if(request.method==='GET'){
    const challenge=q.get('hub.challenge');
    if(q.get('hub.mode')!=='subscribe'||q.get('hub.verify_token')!==env.TAKT_META_WEBHOOK_VERIFY_TOKEN||
       !challenge||!/^\d{1,80}$/.test(challenge))return reply(403);
    return reply(200,challenge);
  }
  if(request.method!=='POST'||url.search)return reply(405);
  const signature=request.headers.get('x-hub-signature-256');
  if(!signature||!/^sha256=[0-9a-f]{64}$/.test(signature))return reply(403);
  let bytes;
  try{bytes=await readRequestBytes(request,262144,3500)}
  catch(e){return reply(e.status===413?413:400)}
  const key=await crypto.subtle.importKey('raw',encode(env.TAKT_META_APP_SECRET),{name:'HMAC',hash:'SHA-256'},false,['verify']);
  const digest=Uint8Array.from(signature.slice(7).match(/../g),pair=>parseInt(pair,16));
  if(!await crypto.subtle.verify('HMAC',key,digest,bytes))return reply(403);
  let data;
  try{data=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes))}catch{return reply(400)}
  if(!Array.isArray(data?.entry))return reply(400);
  const fb=data.object==='page',provider=fb?'facebook':'instagram';
  if(!fb&&data.object!=='instagram')return reply(200);
  const ids=new Set();
  for(const item of data.entry){
    if(!isMetaId(item?.id)||!Array.isArray(item.changes))continue;
    if(item.changes.some(c=>fb?c?.field==='feed'&&c.value?.item==='comment':c?.field==='comments'))ids.add(item.id);
  }
  if(ids.size>50)return reply(413);
  if(ids.size){
    const version=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',digest)),n=>n.toString(16).padStart(2,'0')).join('');
    const column=fb?'page_id':'instagram_account_id';
    const sql='INSERT INTO inbox_signals (site_id,owner_id,provider,connection_id,version) '+
      'SELECT site_id,owner_id,?,connection_id,? FROM planner_meta_credentials WHERE site_id=? AND '+column+'=? AND expires_at_ms>? '+
      'ON CONFLICT(site_id,owner_id,provider) DO UPDATE SET connection_id=excluded.connection_id,version=excluded.version';
    try{await env.DB.batch([...ids].map(id=>env.DB.prepare(sql).bind(provider,version,env.TAKT_SITE_ID,id,clock())))}
    catch{return reply(503)}
  }
  return reply(200);
}

export async function readInboxSignals(request,env,clock=Date.now){
  if(!eventsEnabled(env)||new URL(request.url).origin!==env.TAKT_SITE_ORIGIN)return reply(404);
  if(request.method!=='GET'||request.headers.get('X-Planner-Request')!=='1')return reply(403);
  const owner=trustedRequestOwner(request);
  const {results}=await env.DB.prepare('SELECT s.provider,s.version FROM inbox_signals s JOIN planner_meta_credentials c '+
    'ON c.site_id=s.site_id AND c.owner_id=s.owner_id AND c.connection_id=s.connection_id '+
    'WHERE s.site_id=? AND s.owner_id=? AND c.expires_at_ms>?').bind(env.TAKT_SITE_ID,owner,clock()).all();
  return Response.json(Object.fromEntries(results.map(r=>[r.provider,r.version])),{headers:OAUTH_HTTP_HEADERS});
}

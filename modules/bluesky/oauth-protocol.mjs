import {createDeadline} from '../oauth/deadline.mjs';
import {createHTTP} from '../oauth/provider-http.mjs';
import {randomBrowserBinding} from '../oauth/http-primitives.mjs';

export const BLUESKY_ISSUER='https://bsky.social';
export const BLUESKY_AUTHORIZE=BLUESKY_ISSUER+'/oauth/authorize';
const par=BLUESKY_ISSUER+'/oauth/par';
const tokenUrl=BLUESKY_ISSUER+'/oauth/token';
const didPattern=/^did:plc:[2-7a-z]{24}$/;
const pdsPattern=/^https:\/\/[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.host\.bsky\.network$/;
const handlePattern=/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const token=value=>typeof value==='string'&&/^[a-zA-Z0-9._~+/-]{1,8192}=*$/.test(value);
const encoder=new TextEncoder();
const encode=bytes=>btoa(String.fromCharCode(...new Uint8Array(bytes))).replaceAll('+','-').replaceAll('/','_').replaceAll('=','');
const encodedJSON=value=>encode(encoder.encode(JSON.stringify(value)));
const hash=async value=>encode(await crypto.subtle.digest('SHA-256',encoder.encode(value)));
const reject=()=>{throw Error('BLUESKY_OAUTH_UNCONFIRMED');};
const algorithm={name:'ECDSA',namedCurve:'P-256'};

export async function newBlueskyProofKey(){
  const pair=await crypto.subtle.generateKey(algorithm,true,['sign','verify']);
  return crypto.subtle.exportKey('jwk',pair.privateKey);
}

async function proof(url,key,nonce,accessToken,now){
  const {kty,crv,x,y}=key;
  const header=encodedJSON({typ:'dpop+jwt',alg:'ES256',jwk:{kty,crv,x,y}});
  const claims={jti:randomBrowserBinding(),iat:Math.floor(now/1000),htm:'POST',htu:url};
  if(nonce)claims.nonce=nonce;
  if(accessToken)claims.ath=await hash(accessToken);
  const input=header+'.'+encodedJSON(claims);
  const signer=await crypto.subtle.importKey('jwk',key,algorithm,false,['sign']);
  const signature=await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},signer,encoder.encode(input));
  return input+'.'+encode(signature);
}

// Reuse the bounded strict JSON reader. PLC serves JSON under its registered
// DID media type, which is accepted only at the fixed PLC origin.
async function request(transport,url,options,deadline){
  let nonce,challenge;
  const send=createHTTP(async req=>{
    const response=await transport(req);
    nonce=response.headers.get('DPoP-Nonce');
    challenge=response.headers.get('WWW-Authenticate');
    if(url.startsWith('https://plc.directory/')&&response.url===url&&!response.redirected&&
       /^application\/did\+ld\+json(;\s*charset=utf-8)?$/i.test(response.headers.get('Content-Type')??'')){
      const headers=new Headers(response.headers);
      headers.set('Content-Type','application/json');
      const normalized=new Response(response.body,{status:response.status,headers});
      Object.defineProperty(normalized,'url',{value:url});
      return normalized;
    }
    return response;
  },{requestCache:false,requestRedirect:'manual'});
  const result=await send(url,options,deadline);
  return {...result,nonce,challenge};
}

async function read(transport,url,deadline){
  const result=await request(transport,url,{method:'GET',headers:{Accept:'application/json','Cache-Control':'no-store'}},deadline);
  if(result.status!==200||result.body.error)reject();
  return result.body;
}

async function checkIssuer(transport,deadline){
  const data=await read(transport,BLUESKY_ISSUER+'/.well-known/oauth-authorization-server',deadline);
  const supports=(key,value)=>Array.isArray(data[key])&&data[key].includes(value);
  if(data.issuer!==BLUESKY_ISSUER||data.authorization_endpoint!==BLUESKY_AUTHORIZE||
     data.token_endpoint!==tokenUrl||data.pushed_authorization_request_endpoint!==par||
     !supports('scopes_supported','atproto')||!supports('code_challenge_methods_supported','S256')||
     !supports('dpop_signing_alg_values_supported','ES256')||!supports('token_endpoint_auth_methods_supported','none')||
     data.authorization_response_iss_parameter_supported!==true||data.require_pushed_authorization_requests!==true)reject();
}

async function identity(transport,did,deadline){
  if(typeof did!=='string'||!didPattern.test(did))reject();
  const doc=await read(transport,'https://plc.directory/'+did,deadline);
  if(doc.id!==did||!Array.isArray(doc.service)||!Array.isArray(doc.alsoKnownAs))reject();
  const services=doc.service.filter(s=>s?.id==='#atproto_pds'||s?.id===did+'#atproto_pds');
  const pds=services[0]?.serviceEndpoint;
  if(services.length!==1||services[0].type!=='AtprotoPersonalDataServer'||typeof pds!=='string'||!pdsPattern.test(pds))reject();
  const [resource,profile]=await Promise.all([
    read(transport,pds+'/.well-known/oauth-protected-resource',deadline),
    read(transport,'https://public.api.bsky.app/xrpc/app.bsky.actor.getProfile?actor='+encodeURIComponent(did),deadline),
    checkIssuer(transport,deadline)
  ]);
  if(resource.resource!==pds||!Array.isArray(resource.authorization_servers)||resource.authorization_servers.length!==1||
     resource.authorization_servers[0]!==BLUESKY_ISSUER)reject();
  const handle=profile.handle;
  if(profile.did!==did||typeof handle!=='string'||handle.length>253||!handlePattern.test(handle)||
     !doc.alsoKnownAs.includes('at://'+handle))reject();
  const resolved=await read(transport,BLUESKY_ISSUER+'/xrpc/com.atproto.identity.resolveHandle?handle='+handle,deadline);
  if(resolved.did!==did)reject();
  return {did,pds,handle};
}

// A retry is permitted solely for an explicit DPoP nonce challenge. Never
// replay a post, token exchange or refresh on transport errors or ambiguous 5xx.
async function signedRequest({transport,clock,deadline,url,key,nonce,accessToken,body,contentType='application/x-www-form-urlencoded'}){
  for(let turn=0;turn<2;turn++){
    const headers={Accept:'application/json','Cache-Control':'no-store','Content-Type':contentType,
      DPoP:await proof(url,key,nonce,accessToken,clock())};
    if(accessToken)headers.Authorization='DPoP '+accessToken;
    const result=await request(transport,url,{method:'POST',headers,body},deadline);
    if(!result.nonce||!/^[\x21\x23-\x2b\x2d-\x5b\x5d-\x7e]{1,1024}$/.test(result.nonce))reject();
    const challenged=accessToken?result.status===401&&/^DPoP\s+.*\berror="use_dpop_nonce"/i.test(result.challenge??''):
      result.status===400&&result.body.error==='use_dpop_nonce';
    if(!challenged)return result;
    nonce=result.nonce;
  }
  reject();
}

export async function pushBlueskyAuthorization({transport,clock,client,state,verifier,key}){
  const deadline=createDeadline(12000);
  try{
    await checkIssuer(transport,deadline);
    const params={client_id:client.client_id,redirect_uri:client.redirect_uris[0],response_type:'code',scope:client.scope,state,
      code_challenge_method:'S256',code_challenge:await hash(verifier)};
    const {status,body,nonce}=await signedRequest({transport,clock,deadline,url:par,key,body:new URLSearchParams(params).toString()});
    if(status!==201||typeof body.request_uri!=='string'||!/^urn:ietf:params:oauth:request_uri:[A-Za-z0-9._~-]{1,512}$/.test(body.request_uri)||
       !Number.isSafeInteger(body.expires_in)||body.expires_in<1||body.error)reject();
    const auth=new URL(BLUESKY_AUTHORIZE);
    auth.search=new URLSearchParams({client_id:client.client_id,request_uri:body.request_uri});
    return {authorizationUrl:auth.href,nonce,expiresAtMs:clock()+Math.min(body.expires_in,300)*1000};
  }finally{deadline.close();}
}

export async function blueskyToken({transport,clock,client,key,nonce,code,verifier,previous}){
  const deadline=createDeadline(16000);
  try{
    const grant=previous?{grant_type:'refresh_token',refresh_token:previous.refreshToken}:
      {grant_type:'authorization_code',code,code_verifier:verifier,redirect_uri:client.redirect_uris[0]};
    const now=clock();
    const result=await signedRequest({transport,clock,deadline,url:tokenUrl,key,nonce,
      body:new URLSearchParams({...grant,client_id:client.client_id}).toString()});
    const {body}=result;
    if(result.status!==200||body.error||body.token_type!=='DPoP'||!token(body.access_token)||
       !Number.isSafeInteger(body.expires_in)||body.expires_in<1||body.expires_in>86400||
       (body.refresh_token!==undefined&&!token(body.refresh_token))||
       typeof body.scope!=='string'||body.scope.split(' ').sort().join(' ')!==client.scope.split(' ').sort().join(' '))reject();
    if(previous&&(body.sub!==previous.did||body.refresh_token===previous.refreshToken))reject();
    const account=await identity(transport,body.sub,deadline);
    if(previous&&(account.handle!==previous.handle||account.pds!==previous.pds))reject();
    const accessExpiresAtMs=now+body.expires_in*1000;
    if(accessExpiresAtMs<=clock())reject();
    return {...account,key,nonce:result.nonce,accessToken:body.access_token,refreshToken:body.refresh_token??null,accessExpiresAtMs};
  }finally{deadline.close();}
}

export async function blueskyRecordRequest({transport,clock,session,endpoint,contentType,body}){
  if(!['com.atproto.repo.uploadBlob','com.atproto.repo.createRecord'].includes(endpoint)||!pdsPattern.test(session.pds))reject();
  const deadline=createDeadline(12000);
  try{
    const result=await signedRequest({transport,clock,deadline,url:session.pds+'/xrpc/'+endpoint,key:session.key,
      nonce:session.resourceNonce,accessToken:session.accessToken,body,contentType});
    session.resourceNonce=result.nonce;
    return {status:result.status,body:result.body};
  }finally{deadline.close();}
}

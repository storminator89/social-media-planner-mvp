import {privateLinkedInSettings} from '../oauth/linkedin-private.mjs';
import {uploadPageVideo} from './linkedin-video.mjs';
import {organizations,organizationPost,pageHeaders} from './linkedin-pages.mjs';
import {readLinkedInRuntimeConfiguration} from '../oauth/runtime-config.mjs';
import {LINKEDIN_USERINFO_ENDPOINT} from '../oauth/linkedin-web-transport.mjs';
import {createDeadline} from '../oauth/deadline.mjs';
import {createHTTP} from '../oauth/provider-http.mjs';
import {CredentialStore} from '../providers/credential-store.mjs';
import {createTokenCipherFromRuntime,textId} from '../providers/token-cipher.mjs';

// LinkedIn's self-service "Share on LinkedIn" product for personal accounts.
const endpoint='https://api.linkedin.com/v2/ugcPosts';
const postUrn=/^urn:li:(?:share|ugcPost):[1-9][0-9]{0,19}$/;
const withheld=()=>Error('LINKEDIN_SEND_BLOCKED');
const unconfirmed=()=>({state:'unconfirmed'});

export function validLinkedInPost(text){
  return typeof text==='string' && text.length<=6000 && !!text.trim() &&
    !/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f\ud800-\udfff]/u.test(text) && Array.from(text).length<=3000;
}

function publicPost(subject,text,asset,alt){
  const media=asset?{shareMediaCategory:'IMAGE',media:[{status:'READY',media:asset,
    ...(alt?{description:{text:alt}}:{})}]}:{shareMediaCategory:'NONE'};
  return JSON.stringify({
    author:'urn:li:person:'+subject,
    lifecycleState:'PUBLISHED',
    specificContent:{'com.linkedin.ugc.ShareContent':{shareCommentary:{text},...media}},
    visibility:{'com.linkedin.ugc.MemberNetworkVisibility':'PUBLIC'}
  });
}

function publishedId(header,body){
  if(typeof header!=='string'||header.length>72||body.error!==undefined||body.serviceErrorCode!==undefined||
     body.success===false||body.status!==undefined&&body.status!==201)return null;
  // Rest.li may encode URN separators. Never accept a URL supplied by the provider.
  const id=header.replaceAll(/%3A/gi,':');
  return postUrn.test(id)&&(body.id===undefined||body.id===id)?id:null;
}

function createdResponse(response,endpoint){
  // Some empty 201s carry text/plain. Remove just this misleading media type
  // after checking the original provenance. readJSON still rejects nonempty
  // bodies without a JSON type, size mismatches and invalid response lengths.
  if(!(response instanceof Response)||response.url!==endpoint||response.redirected!==false||
     response.status!==201||['opaque','opaqueredirect'].includes(response.type)||
     !/^text\/plain(?:\s*;|$)/i.test(response.headers.get('Content-Type')??''))return response;
  const headers=new Headers(response.headers);
  headers.delete('Content-Type');
  const normalized=new Response(response.body,{status:201,headers});
  Object.defineProperty(normalized,'url',{value:endpoint});
  return normalized;
}

export async function publishingRuntime(env,siteOrigin,clock){
  if(env?.TAKT_LINKEDIN_PUBLISHING_ENABLED!=='true')return null;
  const settings=await readLinkedInRuntimeConfiguration(env);
  if(!settings.ready||siteOrigin!==settings.configuration.siteOrigin)return null;
  const {siteId,configFingerprint,contextFingerprint}=settings.configuration;
  const cipher=await createTokenCipherFromRuntime({TAKT_TOKEN_KEYRING_JSON:settings.keyringSource});
  const vault=new CredentialStore(env.DB,{siteId,provider:'linkedin',configFingerprint,contextFingerprint,cipher,clock});
  async function pageStore(owner){
    if(owner!==env.TAKT_LINKEDIN_SETUP_OWNER)return null;
    const app=await privateLinkedInSettings(env,true);
    if(!app||app.configuration.clientId===settings.configuration.clientId)return null;
    return {siteId:app.configuration.siteId,vault:new CredentialStore(env.DB,{...app.configuration,provider:'linkedin',cipher,clock})};
  }
  return {siteId,vault,pageStore};
}

export async function linkedInPublishingReady(env,siteOrigin){
  try{return !!await publishingRuntime(env,siteOrigin,Date.now);}
  catch{return false;}
}

export async function linkedInPages(env,{owner,siteOrigin,transport,clock}){
  const runtime=await publishingRuntime(env,siteOrigin,clock);
  const member=await runtime?.vault.personalPublishingGrant(owner);
  if(!member)throw Error('LINKEDIN_PAGE_UNAVAILABLE');
  const app=await runtime.pageStore(owner);
  if(!app)return {configured:false,connected:false,pages:[]};
  const grant=await app.vault.personalPublishingGrant(owner);
  if(!grant){
    const meta=await app.vault.getMetadata(owner);
    return {configured:true,connected:false,expired:meta.state==='expired',pages:[]};
  }
  return {configured:true,connected:true,pages:await organizations(transport,grant)};
}

export async function linkedInTarget(env,{owner,siteOrigin,transport,clock=Date.now,organizationId=null}){
  if(!textId(owner)||owner.trim()!==owner||typeof transport!=='function'||typeof clock!=='function')return null;
  const runtime=await publishingRuntime(env,siteOrigin,clock);
  if(!runtime)return null;
  const {siteId}=runtime;
  const org=organizationId!==null;
  if(org&&(typeof organizationId!=='string'||!/^[1-9]\d{0,18}$/.test(organizationId)))throw Error('LINKEDIN_PAGE_UNAVAILABLE');
  const member=org?await runtime.vault.personalPublishingGrant(owner):null;
  const app=org?await runtime.pageStore(owner):null;
  if(org&&(!member||!app))throw Error('LINKEDIN_PAGE_UNAVAILABLE');
  const vault=org?app.vault:runtime.vault;
  const initial=await vault.personalPublishingGrant(owner);
  if(!initial||!/^[A-Za-z0-9_-]{1,255}$/.test(initial.subject))return null;
  const {connectionId,revision}=initial;
  const subject=org?'urn:li:organization:'+organizationId:initial.subject;
  const expiresAtMs=org?Math.min(initial.expiresAtMs,member.expiresAtMs):initial.expiresAtMs;
  const label='LinkedIn · …'+subject.slice(-6);

  function checkTime(){
    const now=clock();
    if(!Number.isSafeInteger(now)||now<0||now>=expiresAtMs||env.TAKT_LINKEDIN_PUBLISHING_ENABLED!=='true')throw withheld();
  }
  async function currentHeaders(deadline){
    const grant=await deadline.run(vault.personalPublishingGrant(owner));
    if(!grant||grant.connectionId!==connectionId||grant.revision!==revision||
       grant.expiresAtMs!==initial.expiresAtMs||grant.subject!==initial.subject)throw withheld();
    if(org){
      const active=await deadline.run(runtime.vault.personalPublishingGrant(owner));
      if(active?.subject!==member.subject||active.connectionId!==member.connectionId||active.revision!==member.revision)throw withheld();
    }
    checkTime();
    return {Authorization:grant.authorization(),Accept:'application/json','Cache-Control':'no-store'};
  }

  // This is an explicit preview operation. Listing connections makes no requests.
  async function verifyLabel(){
    if(org){
      const [page]=await organizations(transport,initial,organizationId);
      return 'Unternehmensseite · '+page.name;
    }
    const deadline=createDeadline(8000);
    try{
      const headers=await currentHeaders(deadline);
      const {status,body}=await createHTTP(transport)(LINKEDIN_USERINFO_ENDPOINT,{method:'GET',headers},deadline);
      checkTime();
      if(status!==200||body.error!==undefined||body.sub!==subject)throw withheld();
      const name=body.name??[body.given_name,body.family_name].filter(part=>typeof part==='string').join(' ');
      if(typeof name!=='string'||name.length>255||/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/u.test(name)||
         name.includes(headers.Authorization.slice(7)))throw withheld();
      return name.trim()||label;
    }catch{throw Error('LINKEDIN_PROFILE_UNCONFIRMED');}
    finally{deadline.close();}
  }

  async function upload(image,headers,deadline,stage){
    stage.name='registration';
    const registration=org?await createHTTP(transport)('https://api.linkedin.com/rest/images?action=initializeUpload',{
      method:'POST',headers:{...headers,...pageHeaders,'Content-Type':'application/json'},
      body:JSON.stringify({initializeUploadRequest:{owner:subject}})
    },deadline):await createHTTP(transport)('https://api.linkedin.com/v2/assets?action=registerUpload',{
      method:'POST',headers:{...headers,...(org?pageHeaders:{}),'Content-Type':'application/json','X-Restli-Protocol-Version':'2.0.0'},
      body:JSON.stringify({registerUploadRequest:{owner:'urn:li:person:'+subject,
        recipes:['urn:li:digitalmediaRecipe:feedshare-image'],
        supportedUploadMechanism:['SYNCHRONOUS_UPLOAD'],
        serviceRelationships:[{relationshipType:'OWNER',identifier:'urn:li:userGeneratedContent'}]}})
    },deadline);
    if(![200,201].includes(registration.status)||registration.body.error){
      stage.status=registration.status;
      throw withheld();
    }
    const value=registration.body.value;
    const asset=org?value?.image:value?.asset;
    const url=org?value?.uploadUrl:value?.uploadMechanism?.['com.linkedin.digitalmedia.uploading.MediaUploadHttpRequest']?.uploadUrl;
    if(typeof asset!=='string'||
       !(org?/^urn:li:image:[A-Za-z0-9_-]{1,200}$/:/^urn:li:digitalmediaAsset:[A-Za-z0-9_-]{1,200}$/).test(asset)||typeof url!=='string'||url.length>8192)throw withheld();
    // Never forward the member credential to arbitrary URLs or redirected uploads.
    stage.name='destination';
    const dest=new URL(url);
    const prefix=dest.origin==='https://api.linkedin.com'?'/mediaUpload/':
      dest.origin==='https://www.linkedin.com'?'/dms-uploads/':null;
    const imageId=asset.split(':').pop();
    if(!prefix||dest.username||dest.password||dest.hash)throw withheld();
    // The Images API can also return a signed, versioned DMS path for a Page.
    const pagePath=org&&prefix==='/dms-uploads/'&&
      /^\/dms-uploads\/sp\/v2\/([A-Za-z0-9_-]+)\/uploaded-image\/[A-Za-z0-9._~-]+\/0$/.exec(dest.pathname);
    if(!dest.pathname.startsWith(prefix+imageId+'/')&&pagePath?.[1]!==imageId)throw withheld();
    stage.name='upload';
    const authorization=await currentHeaders(deadline);
    const request=new Request(dest.href,{method:'PUT',redirect:'manual',signal:deadline.signal,
      headers:{...authorization,'Content-Type':image.type},body:image.bytes});
    const result=await deadline.run(transport(request));
    stage.status=result.status;
    await deadline.run(result.body?.cancel());
    if(result.redirected||result.url!==dest.href||![200,201,204].includes(result.status))throw withheld();
    return asset;
  }

  async function send({text,beforeSend,image=null}){
    if(!validLinkedInPost(text)||typeof beforeSend!=='function')throw withheld();
    const video=org&&image?.type==='video/mp4';
    if(image&&(!video&&!['image/jpeg','image/png'].includes(image.type)||!(image.bytes instanceof Uint8Array)||
       !image.bytes.length||image.bytes.length>10000000||typeof image.alt!=='string'))throw withheld();
    if(org)await verifyLabel();
    const destination=org?'https://api.linkedin.com/rest/posts':endpoint;
    const deadline=createDeadline(image?30000:12000);
    let attempted=false,header;
    try{
      let headers=await currentHeaders(deadline),asset;
      if(image){
        if(await beforeSend()!==true)throw withheld();
        const stage={};
        try{
          asset=video?await uploadPageVideo({transport,deadline,currentHeaders,owner:subject,bytes:image.bytes,stage}):
            await upload(image,headers,deadline,stage);
          stage.name='grant';
          stage.status=null;
          headers=await currentHeaders(deadline);
        }catch{
          const status=Number.isInteger(stage.status)&&stage.status>=400&&stage.status<=599?String(stage.status):'';
          return {state:'rejected',reason:stage.name+status};
        }
      }
      // createHTTP constructs a redirect-safe Request, checks origin, enforces
      // the deadline and strictly reads at most 64 KiB, including on errors.
      const post=createHTTP(async request=>{
        if(!image&&await beforeSend()!==true)throw withheld();
        deadline.check();
        checkTime();
        attempted=true;
        const response=await transport(request);
        header=response.headers.get('x-restli-id');
        return createdResponse(response,destination);
      });
      const {status,body}=await post(destination,{method:'POST',
        headers:{...headers,...(org?pageHeaders:{}),'Content-Type':'application/json','X-Restli-Protocol-Version':'2.0.0'},
        body:org?organizationPost(subject,text,asset,video?undefined:image?.alt):publicPost(subject,text,asset,image?.alt)},deadline,{allowEmpty:true});
      if(status===201){
        const remoteId=publishedId(header,body);
        if(remoteId)return {state:'published',remoteId,remoteUrl:'https://www.linkedin.com/feed/update/'+remoteId+'/'};
      }
      if(header===null&&body.id===undefined&&body.success!==true&&(body.status===undefined||body.status===status)&&
         [400,401,403,409,422,429].includes(status)){
        if(!image)return {state:'rejected'};
        const duplicate=status===422&&typeof body.message==='string'&&/duplicate|already exists/i.test(body.message);
        return {state:'rejected',reason:duplicate?'duplicate':'post'+status};
      }
      return unconfirmed();
    }catch{
      // Once the request has left the Worker, never infer failure or retry on timeout.
      if(attempted)return unconfirmed();
      throw withheld();
    }finally{deadline.close();}
  }
  return Object.freeze({siteId,connectionId,revision,subject,label,pageSite:app?.siteId,pageSubject:initial.subject,memberSubject:member?.subject,expiresAtMs,verifyLabel,send});
}

import {createLinkedInConnectionClient,offersLinkedInLogin} from './linkedin-connection.js';
import {createYouTubeConnectionClient,offersYouTubeLogin} from './youtube-connection.js';
import {createXConnectionClient} from './x-connection.js';
import {isProviderSiteOrigin} from './provider-setup.js';

const fallback=()=>({linkedin:{state:'unknown'},youtube:{state:'unknown'},x:{state:'manual'}});

function account(status,offersLogin,time){
  if(status?.stage==='not_configured')return {state:'setup'};
  if(status?.mediaUnavailable)return {state:'storage'};
  if(status?.stage==='expired')return {state:'renew'};
  if(status&&offersLogin(status))return {state:'login'};
  if(status?.stage!=='linked')return {state:'unknown'};
  const {connection,capabilities,blockerCodes,provider}=status;
  if(!connection.revision||!capabilities.accountVerification||
    blockerCodes.some(code=>!['PUBLISHING_DISABLED','PRIVATE_UPLOAD_DISABLED','TOKEN_REFRESH_UNAVAILABLE'].includes(code)))return {state:'unknown'};
  const {expiresAtMs}=connection;
  if(expiresAtMs<=time)return {state:'renew'};
  // A private upload opens YouTube review without granting public visibility.
  const ready=provider==='youtube'?capabilities.privateUpload:capabilities.publishing;
  return {state:ready?'ready':'profile',expiresAtMs};
}

function xAccount(status,time){
  if(status?.stage!=='linked'||status.connection.expiresAtMs<=time||
    status.blockerCodes.some(code=>code!=='PUBLISHING_DISABLED'))return {state:'manual'};
  const {username,expiresAtMs}=status.connection;
  return {state:'profile',...(username?{label:'@'+username}:{}),expiresAtMs};
}

export async function readComposerVideo({fetcher,signal,siteOrigin,now=Date.now,providers,bind,bindLogin}){
  if(signal?.aborted||!isProviderSiteOrigin(siteOrigin))return fallback();
  const clients=[['linkedin',createLinkedInConnectionClient],['youtube',createYouTubeConnectionClient],['x',createXConnectionClient]];
  const [linkedin,youtube,x]=await Promise.all(clients.map(async ([id,create])=>{
    if(providers&&!providers.includes(id))return null;
    try{return await create({fetcher,siteOrigin,now}).load({signal});}
    catch{return null;}
  }));
  const time=now();
  if(signal?.aborted||!Number.isSafeInteger(time)||time<0)return fallback();
  const result={linkedin:account(linkedin,offersLinkedInLogin,time),youtube:account(youtube,offersYouTubeLogin,time),x:xAccount(x,time)};
  bind?.(result.linkedin,linkedin?.connection);
  bind?.(result.youtube,youtube?.connection,youtube?.connection?.channelId,youtube?.capabilities.publishing);
  if(result.linkedin.state==='login'&&!linkedin.blockerCodes.includes('PUBLISHING_DISABLED'))bindLogin?.(result.linkedin);
  if(result.youtube.state==='login'&&!youtube.blockerCodes.includes('PRIVATE_UPLOAD_DISABLED'))bindLogin?.(result.youtube);
  return result;
}

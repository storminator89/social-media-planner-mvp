import {guideAddresses} from '../public/account-guide-addresses.js';
import {LINKEDIN_DISCOVERY_ISSUER} from '../modules/oauth/linkedin-contract.mjs';
import {INSTANCE as MASTODON_INSTANCE} from '../modules/mastodon/oauth.mjs';

// First installation only. The operator supplies registered identifiers and
// confirms each contract separately. No secrets or activation flags belong here.
export function accountContract(id,{origin,siteId}={}){
  const [redirectUri]=guideAddresses(id==='meta'?'facebook':id,origin);
  if(!redirectUri||typeof siteId!=='string'||!/^[A-Za-z0-9_-]{1,100}$/.test(siteId))return null;
  const site={siteId,siteOrigin:origin};
  switch(id){
    case 'linkedin':
      return {TAKT_LINKEDIN_CONFIGURATION:JSON.stringify({...site,clientId:'',redirectUri,
        accountType:'personal',appConfigVersion:'v1',expectedIssuer:LINKEDIN_DISCOVERY_ISSUER,
        reviewedSiteIdentity:false,reviewedNonceContract:false,approvedPersonalAccount:false})};
    case 'youtube':
      return {TAKT_YOUTUBE_CONFIGURATION:JSON.stringify({...site,clientId:'',redirectUri,
        accountType:'channel',channelSelection:'google',appConfigVersion:'v1',reviewedSiteIdentity:false,
        reviewedGoogleWebContract:false,approvedChannelSelection:false,reviewedCloudUploadContract:false})};
    case 'meta':
      return {TAKT_META_CONFIGURATION:JSON.stringify({...site,appId:'',loginConfigId:'',
        appConfigVersion:'1',apiVersion:'v26.0',redirectUri})};
    case 'mastodon':
      return {TAKT_MASTODON_CONFIGURATION:JSON.stringify({...site,instance:MASTODON_INSTANCE})};
    case 'x': {
      const app={siteId,clientId:'',appConfigVersion:'1',offlineAccess:false};
      return {
        TAKT_X_CONFIGURATION:JSON.stringify({...app,siteOrigin:origin,redirectUri}),
        TAKT_X_ACCESS_POLICY:JSON.stringify({...app,ownerId:'',profileAccess:false,storeCredentials:false,apiCostsApproved:false})
      };
    }
    default:return null;
  }
}

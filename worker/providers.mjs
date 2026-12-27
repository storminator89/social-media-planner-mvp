import {error} from './http.mjs';
import {handlePerformance} from '../modules/performance/http.mjs';
import {readInboxSignals} from '../modules/meta/inbox-events.mjs';
import {handleCommunityInbox} from '../modules/social/community-inbox.mjs';
import {handlePrivateLinkedIn} from '../modules/oauth/linkedin-private.mjs';
import {handleHostedPublishing} from '../modules/mastodon/publishing-hosted.mjs';
import {handleHostedMastodon} from '../modules/mastodon/hosted.mjs';
import {handleMetaOAuth} from '../modules/meta/oauth-http.mjs';
import {handleMetaPublication} from '../modules/meta/publication-http.mjs';
import {handleMetaPerformance} from '../modules/meta/performance-http.mjs';
import {handleMetaComments} from '../modules/meta/comments-http.mjs';
import {handleLinkedInComments} from '../modules/social/linkedin-comments.mjs';
import {handleSocialPublishing} from '../modules/social/publishing-http.mjs';
import {handleSocialOAuth} from '../modules/oauth/social-http.mjs';
import {handleXOAuth} from '../modules/oauth/x/http-router.mjs';
import {handleInstagramOAuth} from '../modules/instagram/http-router.mjs';
import {handleYouTube} from '../modules/youtube/http-router.mjs';
import {handleLinkedInOAuth} from '../modules/oauth/http-router.mjs';
import {handleBlueskyOAuth} from '../modules/bluesky/oauth-http.mjs';
import {handleBlueskyPublishing} from '../modules/bluesky/publishing-http.mjs';

// A custom X authorizer selects a different policy than the hosted profile
// flow. Resolve it identically at the start of a login and on the return trip.
export function providerOptions(path,{oauthTransport:transport,clock,xAuthorizeAction}){
  if(path.startsWith('/api/providers/x/'))return {transport,clock,authorizeAction:xAuthorizeAction};
  return {transport,clock};
}

export async function providerRequest(request,env,path,services){
  const {providerStatus,clock}=services;
  const options=providerOptions(path,services);
  switch(path){
    case '/api/providers/status':
      if(request.method!=='GET')return error(405,'METHOD_NOT_ALLOWED','Nur lesender Zugriff ist verfügbar.');
      if(!providerStatus)return error(503,'PROVIDER_STATUS_UNAVAILABLE','Der Verbindungsstatus ist noch nicht verfügbar.');
      return providerStatus(request,env);
    case '/api/providers/performance':
      return handlePerformance(request,env,options);
    case '/api/providers/community/comments':
    case '/api/providers/community/comments/reply':
      return handleCommunityInbox(request,env,options);
    case '/api/providers/meta/inbox-signals':
      return readInboxSignals(request,env,clock);
    case '/api/providers/linkedin/private-setup':
    case '/api/providers/linkedin/pages-setup':
      return handlePrivateLinkedIn(request,env);
  }

  // Route families only select the candidates. Every handler still validates
  // its exact path, method, owner, body and provider credentials.
  switch(path.split('/')[3]){
    case 'bluesky':
      return await handleBlueskyOAuth(request,env,options)??handleBlueskyPublishing(request,env,options);
    case 'mastodon':
      return await handleHostedPublishing(request,env,{clock})??handleHostedMastodon(request,env,{clock});
    case 'meta':
      return await handleMetaOAuth(request,env,options)
        ??await handleMetaPerformance(request,env,options)
        ??await handleMetaComments(request,env,options)
        ??handleMetaPublication(request,env,options);
    case 'linkedin':
      return await handleLinkedInComments(request,env,options)
        ??await handleSocialPublishing(request,env,options)
        ??handleLinkedInOAuth(request,env,options);
    case 'instagram':
      // Direct login gets first refusal over legacy readiness.
      return await handleSocialOAuth(request,env,options)??handleInstagramOAuth(request);
    case 'x':
      return handleXOAuth(request,env,options);
    case 'youtube':
      return handleYouTube(request,env,options);
    default:
      return await handleSocialPublishing(request,env,options)??handleSocialOAuth(request,env,options);
  }
}

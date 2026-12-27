import {providerOptions} from './providers.mjs';
import {SECURITY,error,secure,notFound} from './http.mjs';
import {handleHostedPublishing} from '../modules/mastodon/publishing-hosted.mjs';
import {handleHostedMastodon} from '../modules/mastodon/hosted.mjs';
import {handleBlueskyOAuth} from '../modules/bluesky/oauth-http.mjs';
import {BLUESKY_CALLBACK_PATH,BLUESKY_METADATA_PATH} from '../modules/bluesky/client-metadata.mjs';
import {handleSocialOAuth,SOCIAL_CALLBACKS} from '../modules/oauth/social-http.mjs';
import {handleMetaOAuth,META_OAUTH_CALLBACK_PATH} from '../modules/meta/oauth-http.mjs';
import {handleXOAuth,X_CALLBACK_PATH} from '../modules/oauth/x/http-router.mjs';
import {handleYouTube} from '../modules/youtube/http-router.mjs';
import {YOUTUBE_CALLBACK_PATH} from '../modules/oauth/youtube-contract.mjs';
import {handleLinkedInOAuth} from '../modules/oauth/http-router.mjs';
import {LINKEDIN_CALLBACK_PATH} from '../modules/oauth/linkedin-contract.mjs';

// Pinterest requires its registered callback to serve the destination without
// a second redirect. Only a fixed outcome may enter the response markup.
function pinterestReturn(result,assets){
  const outcome=new URL(result.headers.get('Location')).searchParams.get('pinterest');
  const index=assets['/index.html']?.body;
  if(!index||!['linked','failed','cancelled'].includes(outcome)){
    return error(503,'RETURN_UNAVAILABLE','Verbindungen erneut öffnen.');
  }
  const script='<script src="/pinterest-return.js" data-outcome="'+outcome+'"></script>';
  const body=index.replaceAll('href="./','href="/').replaceAll('src="./','src="/')
    .replace('<head>','<head>'+script);
  const headers=new Headers({...SECURITY,'Content-Type':'text/html; charset=utf-8'});
  if(result.headers.has('Set-Cookie'))headers.set('Set-Cookie',result.headers.get('Set-Cookie'));
  return new Response(body,{headers});
}

const callbacks=new Map([
  [LINKEDIN_CALLBACK_PATH,[handleLinkedInOAuth,'OAUTH_UNAVAILABLE','Die Kontoverbindung ist nicht verfügbar.']],
  [X_CALLBACK_PATH,[handleXOAuth,'X_OAUTH_UNAVAILABLE','Die X-Verbindung ist nicht verfügbar.']],
  [YOUTUBE_CALLBACK_PATH,[handleYouTube,'YOUTUBE_UNAVAILABLE','Die YouTube-Verbindung ist nicht verfügbar.']],
  [META_OAUTH_CALLBACK_PATH,[handleMetaOAuth,'META_UNAVAILABLE','Die Meta-Verbindung ist nicht verfügbar.']]
]);

// Only exact GET callbacks precede the same-origin gate. Their handlers
// independently validate state, configuration and the attempt cookie.
export async function oauthReturn(request,env,path,services){
  if(request.method!=='GET')return null;
  const {assets,oauthTransport:transport,clock}=services;
  if(path==='/api/providers/mastodon/publishing/oauth/callback')return secure(await handleHostedPublishing(request,env,{clock}));
  if(path==='/api/providers/mastodon/oauth/callback')return secure(await handleHostedMastodon(request,env,{clock}));
  if(path===BLUESKY_METADATA_PATH||path===BLUESKY_CALLBACK_PATH){
    return secure(await handleBlueskyOAuth(request,env,{transport,clock}),{publicResource:path===BLUESKY_METADATA_PATH});
  }
  if(SOCIAL_CALLBACKS.includes(path)){
    const result=await handleSocialOAuth(request,env,{transport,clock});
    if(!result)return notFound();
    if(path==='/api/providers/pinterest/oauth/callback'&&result.status===303)return pinterestReturn(result,assets);
    return secure(result);
  }
  const entry=callbacks.get(path);
  if(!entry)return null;
  const [handler,code,message]=entry;
  try{return secure(await handler(request,env,providerOptions(path,services)))}
  catch{return error(503,code,message)}
}

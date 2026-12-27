import {SECURITY,error} from './http.mjs';

// Browsers mark a link from mail, chat or another site as cross-site. Only
// allow a real top-level document in the hosted HTML bundle. A reload has
// different metadata and must not be required for the initial link to work.
const authKeys=new Set(['linkedin','youtube','x','bluesky','threads','tiktok','pinterest','reddit','mastodon','meta','instagram',
  'state','code','access_token','id_token','error','reason','outcome']);
function isAuthQuery(url){
  return [...url.searchParams.keys()].some(key=>authKeys.has(key.toLowerCase()));
}
export function landingDocument(request,url,assets){
  if(request.method!=='GET'||request.headers.get('Sec-Fetch-Mode')!=='navigate'||
     request.headers.get('Sec-Fetch-Dest')!=='document')return false;
  const path=url.pathname==='/'?'/index.html':url.pathname;
  if(!/^\/[a-z0-9-]+\.html$/.test(path)||!Object.hasOwn(assets,path)||
     assets[path].type?.split(';')[0]!=='text/html')return false;
  if(!isAuthQuery(url))return true;
  // Continue to accept only recognized provider results on OAuth landings.
  const rootOAuthResult=url.pathname==='/'&&/^\?(linkedin|youtube|x|bluesky|threads|tiktok|pinterest|reddit)=(linked|cancelled|failed|unconfirmed)$/.test(url.search);
  const linkedInIssue=url.pathname==='/'&&/^\?linkedin=(failed|unconfirmed)&reason=(exchange|client|grant|request|scopes|token|identity|nonce|signature|issuer|audience|time|profile|network|session|storage|verification)$/.test(url.search);
  const metaOAuthResult=url.pathname==='/meta.html'&&/^\?(?:meta=(?:linked|cancelled|failed|choose|permissions|no_targets|no_instagram)|instagram=(?:linked|failed|cancelled))$/.test(url.search);
  return rootOAuthResult||linkedInIssue||metaOAuthResult||['/mastodon.html','/mastodon-publish.html','/linkedin.html'].includes(path);
}

export function signIn(request,url,hostedDocument){
  if(!hostedDocument&&!(url.pathname==='/'&&request.method==='GET')){
    return error(401,'SIGN_IN_REQUIRED','Bitte mit ChatGPT anmelden.');
  }
  const target=hostedDocument&&!isAuthQuery(url)?url.pathname+url.search:'/';
  const href='/signin-with-chatgpt?return_to='+encodeURIComponent(target);
  const html='<!doctype html><html lang="de"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'+
    '<title>Takt · Anmelden</title><main><h1>Dein geschützter Planer</h1>'+
    '<p>Melde dich mit ChatGPT an, um deine Planung zu öffnen.</p>'+
    '<a href="'+href+'" target="_top">Mit ChatGPT anmelden</a>'+
    '<p>Social-Media-Konten werden dadurch nicht verbunden.</p></main></html>';
  return new Response(html,{status:401,headers:{...SECURITY,'Content-Type':'text/html; charset=utf-8'}});
}

export function serveAsset(request,url,assets){
  if(!['GET','HEAD'].includes(request.method))return error(405,'METHOD_NOT_ALLOWED','Methode nicht erlaubt.');
  const path=url.pathname==='/'?'/index.html':url.pathname;
  const asset=Object.hasOwn(assets,path)?assets[path]:null;
  if(!asset)return error(404,'NOT_FOUND','Datei nicht vorhanden.');
  const body=request.method==='HEAD'?null:asset.encoding==='base64'
    ? Uint8Array.from(atob(asset.body),character=>character.charCodeAt(0))
    : asset.body;
  return new Response(body,{headers:{...SECURITY,'Content-Type':asset.type}});
}

// Public client discovery. The API Worker needs no access to the OAuth implementation.
export const BLUESKY_METADATA_PATH='/bluesky-client-metadata.json';
export const BLUESKY_CALLBACK_PATH='/api/providers/bluesky/oauth/callback';
export const BLUESKY_PUBLISH_SCOPE='atproto repo:app.bsky.feed.post?action=create blob:image/*';
const validOrigin=origin=>{
  if(typeof origin!=='string'||origin.length>253)return false;
  try{
    const url=new URL(origin);
    return origin===url.origin&&url.protocol==='https:'&&!url.port&&url.hostname.includes('.')&&
      !url.hostname.endsWith('.localhost')&&!url.hostname.endsWith('.local')&&!url.hostname.endsWith('.')&&!/^[0-9.]+$/.test(url.hostname);
  }catch{return false;}
};

export function blueskyClientMetadata(env){
  const site=env.TAKT_BLUESKY_SITE_ORIGIN??env.TAKT_SITE_ORIGIN;
  const origin=env.TAKT_BLUESKY_CLIENT_ORIGIN??site;
  if(env.TAKT_BLUESKY_OAUTH_ENABLED!=='true'||!validOrigin(site)||!validOrigin(origin))return null;
  const publishing=env.TAKT_BLUESKY_OAUTH_PUBLISHING_ENABLED==='true';
  return {client_id:origin+BLUESKY_METADATA_PATH,client_name:'Takt',application_type:'web',
    redirect_uris:[site+BLUESKY_CALLBACK_PATH],response_types:['code'],grant_types:publishing?['authorization_code','refresh_token']:['authorization_code'],
    scope:publishing?BLUESKY_PUBLISH_SCOPE:'atproto',token_endpoint_auth_method:'none',dpop_bound_access_tokens:true};
}

export function serveBlueskyMetadata(request,env){
  const client=blueskyClientMetadata(env);
  if(request.method!=='GET'||client?.client_id!==request.url){
    return Response.json({error:{code:'NOT_FOUND'}},{status:404,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
  }
  return Response.json(client,{headers:{'Cache-Control':'public, max-age=60','X-Content-Type-Options':'nosniff'}});
}

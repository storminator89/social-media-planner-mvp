import {activeAccount} from '../performance/accounts.mjs';
import {timeline,statusText} from '../performance/readers.mjs';
import {createDeadline,createHTTP} from '../oauth/x/http.mjs';
import {OAUTH_HTTP_HEADERS,trustedRequestOwner} from '../oauth/http-primitives.mjs';
import {metaPostTitle} from '../meta/confirmed-posts.mjs';
import {INSTANCE} from '../mastodon/publishing-oauth.mjs';
import {blueskyRecordLink} from '../bluesky/publishing-provider.mjs';

const send=(data,status=200)=>Response.json(data,{status,headers:OAUTH_HTTP_HEADERS});
const fail=(status,code)=>send({error:{code}},status);
const clean=(value,n=2000)=>typeof value==='string'?value.slice(0,n).toWellFormed():'';
const numeric=id=>typeof id==='string'&&/^[1-9]\d{0,39}$/.test(id);
function comment(id,author,text,time){
  const at=Date.parse(time);
  return {id,author:clean(author,120),text:clean(text),time:Number.isFinite(at)?new Date(at).toISOString():null,canReply:false};
}

// Fetch recent threads across the channel in one call. Verify video ownership
// and public visibility separately before returning any comments to the UI.
async function youtube(account,read){
  const api='https://www.googleapis.com/youtube/v3/';
  const query=new URLSearchParams({part:'snippet',allThreadsRelatedToChannelId:account.subject,
    textFormat:'plainText',order:'time',maxResults:20,
    fields:'nextPageToken,items(snippet(channelId,videoId,topLevelComment(id,snippet(authorDisplayName,textDisplay,publishedAt,videoId))))'});
  const feed=await read(api+'commentThreads?'+query);
  const groups=new Map();
  for(const {snippet:s} of feed.items.slice(0,20)){
    const id=s?.videoId,c=s?.topLevelComment,v=c?.snippet;
    if(s?.channelId!==account.subject||typeof id!=='string'||!/^[-\w]{11}$/.test(id)||
      v?.videoId!==id||typeof c.id!=='string'||!/^[-\w.]{1,160}$/.test(c.id))continue;
    if(!groups.has(id))groups.set(id,new Map());
    groups.get(id).set(c.id,comment(c.id,v.authorDisplayName,v.textDisplay,v.publishedAt));
  }
  const posts=[];
  if(groups.size){
    const params=new URLSearchParams({part:'snippet,status',id:[...groups.keys()].join(','),
      fields:'items(id,snippet(channelId,title),status(privacyStatus))'});
    const videos=await read(api+'videos?'+params);
    for(const video of videos.items){
      const {id,snippet,status}=video;
      if(!groups.has(id)||snippet?.channelId!==account.subject||status?.privacyStatus!=='public')continue;
      posts.push({id,title:metaPostTitle(clean(snippet.title)),comments:[...groups.get(id).values()],
        link:'https://www.youtube.com/watch?v='+id});
      groups.delete(id);
    }
  }
  return {posts,hasMore:!!feed.nextPageToken};
}

async function replies(provider,account,id,read){
  if(provider==='threads'){
    const feed=await read('https://graph.threads.com/v1.0/'+id+'/replies?fields=id,text,username,timestamp&limit=12');
    return {comments:feed.data.slice(0,12).filter(r=>numeric(r.id)).map(r=>comment(r.id,r.username,r.text,r.timestamp)),
      hasMore:!!feed.paging?.next};
  }
  if(provider==='mastodon'){
    const feed=await read(INSTANCE+'/api/v1/statuses/'+id+'/context');
    const direct=feed.descendants.filter(r=>numeric(r.id)&&r.in_reply_to_id===id&&r.visibility==='public'&&!r.reblog);
    return {comments:direct.slice(-12).map(r=>comment(r.id,r.account?.acct,statusText(r.content),r.created_at)),hasMore:direct.length>12};
  }
  const uri='at://'+account.subject+'/app.bsky.feed.post/'+id;
  const query=new URLSearchParams({uri,depth:1,parentHeight:0});
  const {thread}=await read('https://public.api.bsky.app/xrpc/app.bsky.feed.getPostThread?'+query);
  if(thread?.post?.uri!==uri)throw Error('Missing thread');
  const direct=[];
  for(const {post} of thread.replies??[]){
    if(post?.record?.reply?.parent?.uri!==uri||typeof post.uri!=='string')continue;
    const key=post.uri.split('/').at(-1);
    if(!blueskyRecordLink(post.author?.did,key)||post.uri!=='at://'+post.author.did+'/app.bsky.feed.post/'+key)continue;
    direct.push(comment(post.uri,post.author.handle,post.record.text,post.record.createdAt));
  }
  return {comments:direct.slice(0,12),hasMore:direct.length>12};
}

async function recent(provider,account,read,now){
  const from=now-90*86400000;
  const feed=await timeline(provider,account,read,from,now);
  const rows=feed.filter(r=>(r.time??r.recorded_at_ms)>=from&&(r.time??r.recorded_at_ms)<=now&&r.metrics?.comments!==0);
  const posts=[];
  for(let i=0;i<Math.min(8,rows.length);i+=4){
    posts.push(...await Promise.all(rows.slice(i,i+4).map(async row=>{
      const post={id:row.id,title:metaPostTitle(row.text??row.post_text),link:row.link};
      try{return {...post,...await replies(provider,account,row.id,read)}}
      catch{return {...post,comments:null}}
    })));
  }
  return {posts,hasMore:rows.length>8||feed.length>=21};
}

export async function handleCommunityInbox(request,env,{clock=Date.now,transport,loadPerformanceAccount}={}){
  const {origin,searchParams:q}=new URL(request.url);
  if(request.method!=='GET')return fail(405,'METHOD_NOT_ALLOWED');
  if(request.headers.get('X-Planner-Request')!=='1'||request.headers.get('Sec-Fetch-Site')==='cross-site'||
    request.headers.has('Origin')&&request.headers.get('Origin')!==origin||
    env.TAKT_SITE_ORIGIN&&env.TAKT_SITE_ORIGIN!==origin)return fail(403,'CROSS_ORIGIN_REQUEST');
  let owner;
  try{owner=trustedRequestOwner(request)}catch{return fail(401,'SIGN_IN_REQUIRED')}
  const provider=q.get('provider');
  if(q.size!==1||!['youtube','mastodon','bluesky','threads'].includes(provider))return fail(400,'INVALID_REQUEST');
  if(provider==='threads'&&env.TAKT_THREADS_COMMENTS_ENABLED!=='true')return fail(409,'THREADS_READ_DISABLED');
  const scope={owner,siteOrigin:origin,provider,clock,transport,loadPerformanceAccount};
  const deadline=createDeadline(12000);
  try{
    const account=await deadline.run(activeAccount(env,scope));
    if(!account)return fail(409,'CHANNEL_CONNECTION_REQUIRED');
    const http=createHTTP(transport,{requestCache:false,requestRedirect:'manual'});
    const publicFeed=['mastodon','bluesky'].includes(provider);
    const headers={'Cache-Control':'no-store',Accept:'application/json',...(!publicFeed?await deadline.run(account.headers()):{})};
    const read=async url=>{
      const {status,body}=await http(url,{method:'GET',headers},deadline,{publicFeed});
      if(status!==200||body.error||headers.Authorization&&JSON.stringify(body).includes(headers.Authorization.slice(7)))throw Error('Read failed');
      return body;
    };
    const result=await deadline.run(provider==='youtube'?youtube(account,read):recent(provider,account,read,clock()));
    const current=await deadline.run(activeAccount(env,{...scope,expectedTarget:account.id}));
    if(!current||JSON.stringify(current.version)!==JSON.stringify(account.version))return fail(409,'CHANNEL_CONNECTION_REQUIRED');
    return send({...result,provider,canPublish:false,account:account.label});
  }catch{return fail(502,'COMMENTS_UNAVAILABLE')}
  finally{deadline.close()}
}

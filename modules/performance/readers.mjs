import {createHTTP} from '../oauth/provider-http.mjs';
import {blueskyRecordLink} from '../bluesky/publishing-provider.mjs';
import {INSTANCE} from '../mastodon/publishing-oauth.mjs';

const day=86400000;
const positiveId=id=>typeof id==='string'&&/^[1-9][0-9]{0,39}$/.test(id);
const plain=value=>typeof value==='string'?value.slice(0,20000).toWellFormed():'';
function count(value){
  if(typeof value==='string'&&/^\d{1,16}$/.test(value))value=Number(value);
  return Number.isSafeInteger(value)&&value>=0?value:null;
}
function item(id,date,text,link,metrics){
  return {id,recorded_at_ms:date,post_text:plain(text),link,metrics};
}

// Text for feature extraction only. Never render HTML or follow links in a status.
export function statusText(html){
  const source=plain(html).replaceAll('</p>','</p>\n\n').replaceAll('<br />','<br />\n');
  let result='',inTag=false;
  for(const char of source){
    if(char==='<')inTag=true;
    else if(!inTag)result+=char;
    else if(char==='>')inTag=false;
  }
  return result.trim();
}

async function receipts(db,{provider,owner,siteOrigin},account,from,now){
  const {subject,siteId}=account;
  const sources={
    linkedin:['social_publications','post_text',/^urn:li:(?:share|ugcPost):[1-9]\d{0,19}$/],
    reddit:['reddit_publications',"post_title||char(10)||post_text",/^[a-z0-9]{1,20}$/],
    pinterest:['pinterest_publications',"pin_title||char(10)||post_text",/^[1-9]\d{0,39}$/]
  };
  const [table,caption,valid]=sources[provider];
  const {results}=await db.prepare('SELECT remote_id AS id,recorded_at_ms AS time,'+caption+' AS text FROM '+table+
    " WHERE site_origin=? AND site_id=? AND owner_id=? AND provider=? AND target_subject=? AND state='published' "+
    'AND recorded_at_ms BETWEEN ? AND ? ORDER BY recorded_at_ms DESC,id DESC LIMIT 21')
    .bind(siteOrigin,siteId,owner,provider,subject,from,now).all();
  return results.filter(r=>typeof r.id==='string'&&valid.test(r.id));
}

export async function timeline(provider,account,call,from,now){
  const iso=ms=>new Date(ms).toISOString();
  if(provider==='mastodon'){
    if(!positiveId(account.subject))throw Error('Missing user');
    const feed=await call(INSTANCE+'/api/v1/accounts/'+account.subject+'/statuses?limit=21&exclude_replies=true&exclude_reblogs=true');
    return feed.filter(t=>positiveId(t.id)&&t.account?.id===account.subject&&t.visibility==='public'&&!t.reblog&&!t.in_reply_to_id)
      .map(t=>item(t.id,Date.parse(t.created_at),statusText(t.content),INSTANCE+'/'+account.label+'/'+t.id,{
        reactions:count(t.favourites_count),comments:count(t.replies_count),shares:count(t.reblogs_count)}));
  }
  if(provider==='bluesky'){
    const query=new URLSearchParams({actor:account.subject,filter:'posts_no_replies',limit:21});
    const body=await call('https://public.api.bsky.app/xrpc/app.bsky.feed.getAuthorFeed?'+query);
    const prefix='at://'+account.subject+'/app.bsky.feed.post/';
    const posts=[];
    for(const {post,reason} of body.feed){
      if(reason||post.author?.did!==account.subject||!post.uri?.startsWith(prefix)||post.record?.reply)continue;
      const key=post.uri.slice(prefix.length),link=blueskyRecordLink(account.subject,key);
      if(link)posts.push(item(key,Date.parse(post.record.createdAt),post.record.text,link,{
        reactions:count(post.likeCount),comments:count(post.replyCount),shares:count(post.repostCount)}));
    }
    return posts;
  }
  if(provider==='youtube'){
    const base='https://www.googleapis.com/youtube/v3/';
    const channels=await call(base+'channels?part=contentDetails&mine=true');
    const uploads=channels.items.find(t=>t.id===account.subject)?.contentDetails?.relatedPlaylists?.uploads;
    if(typeof uploads!=='string'||!/^[a-zA-Z0-9_-]{1,100}$/.test(uploads))throw Error('Unknown uploads');
    const list=await call(base+'playlistItems?part=contentDetails&maxResults=21&playlistId='+uploads);
    return list.items.map(t=>({id:t.contentDetails?.videoId,time:Date.parse(t.contentDetails?.videoPublishedAt)}))
      .filter(t=>typeof t.id==='string'&&/^[a-zA-Z0-9_-]{11}$/.test(t.id));
  }
  if(provider==='x'){
    if(!positiveId(account.subject))throw Error('Missing user');
    const query=new URLSearchParams({max_results:21,exclude:'retweets,replies',start_time:iso(from),
      'tweet.fields':'author_id,created_at,public_metrics'});
    const body=await call('https://api.x.com/2/users/'+account.subject+'/tweets?'+query);
    if(body.meta?.result_count===0&&!body.errors)return [];
    return body.data.filter(t=>t.author_id===account.subject&&positiveId(t.id)).map(t=>{
      const m=t.public_metrics;
      return item(t.id,Date.parse(t.created_at),t.text,'https://x.com/i/status/'+t.id,{
        reactions:count(m?.like_count),comments:count(m?.reply_count),shares:count(m?.retweet_count)});
    });
  }
  if(provider==='tiktok'){
    const body=await call('https://open.tiktokapis.com/v2/video/list/?fields=id,create_time,title,video_description,like_count,comment_count,share_count,view_count',
      {max_count:20});
    if(body.error?.code!=='ok')throw Error('Video list unavailable');
    return body.data.videos.filter(t=>positiveId(t.id)).map(t=>item(t.id,t.create_time*1000,t.video_description||t.title,
      'https://www.tiktok.com/player/v1/'+t.id,{reactions:count(t.like_count),comments:count(t.comment_count),
        shares:count(t.share_count),views:count(t.view_count)}));
  }
  const query=new URLSearchParams({fields:'id,text,timestamp,permalink',limit:21,since:Math.floor(from/1000),until:Math.floor(now/1000)});
  const body=await call('https://graph.threads.com/v1.0/me/threads?'+query);
  return body.data.filter(t=>positiveId(t.id)).map(t=>({id:t.id,time:Date.parse(t.timestamp),text:t.text,
    link:typeof t.permalink==='string'&&/^https:\/\/www\.threads\.(?:com|net)\/@[\w.]+\/post\/[\w-]+\/?$/.test(t.permalink)?t.permalink:null}));
}

async function readOne(provider,{id,time,text,link},account,call,now){
  if(provider==='reddit'){
    const body=await call('https://oauth.reddit.com/api/info?id=t3_'+id+'&raw_json=1');
    const post=body.data.children.find(c=>c.kind==='t3'&&c.data?.name==='t3_'+id)?.data;
    if(!post||post.author_fullname!=='t2_'+account.subject||post.removed_by_category)return null;
    return item(id,time,text,'https://www.reddit.com/comments/'+id+'/',{
      score:post.hide_score?null:count(post.score),comments:count(post.num_comments)});
  }
  if(provider==='linkedin'){
    const body=await call('https://api.linkedin.com/rest/socialMetadata/'+encodeURIComponent(id));
    if(body.entity!==id)return null;
    const reactions=body.reactionSummaries&&Object.values(body.reactionSummaries).map(r=>count(r?.count));
    return item(id,time,text,'https://www.linkedin.com/feed/update/'+id+'/',{
      reactions:reactions&&reactions.every(Number.isSafeInteger)?count(reactions.reduce((a,b)=>a+b,0)):null,
      comments:count(body.commentSummary?.count??body.commentsSummary?.count)});
  }
  if(provider==='pinterest'){
    const date=ms=>new Date(ms).toISOString().slice(0,10);
    const query=new URLSearchParams({start_date:date(Math.max(time,now-89*day)),end_date:date(now),metric_types:'SAVE,PIN_CLICK,OUTBOUND_CLICK'});
    const body=await call('https://api.pinterest.com/v5/pins/'+id+'/analytics?'+query);
    const metrics=body.all?.summary_metrics;
    return item(id,time,text,'https://www.pinterest.com/pin/'+id+'/',{
      saves:count(metrics?.SAVE),clicks:count(metrics?.PIN_CLICK),outbound:count(metrics?.OUTBOUND_CLICK)});
  }
  if(provider==='threads'){
    const body=await call('https://graph.threads.com/v1.0/'+id+'/insights?metric=likes,replies,reposts,views');
    const read=name=>count(body.data.find(m=>m.name===name)?.values?.[0]?.value);
    return item(id,time,text,link,{reactions:read('likes'),comments:read('replies'),shares:read('reposts'),views:read('views')});
  }
}

// Keep each response within the shared JSON size limit, including long descriptions.
async function videos(batch,account,call){
  const ids=batch.map(r=>r.id);
  const query=new URLSearchParams({part:'snippet,status,statistics',id:ids.join(','),
    fields:'items(id,snippet(channelId,title,description,publishedAt),status(privacyStatus),statistics(likeCount,commentCount,viewCount))'});
  const body=await call('https://www.googleapis.com/youtube/v3/videos?'+query);
  const items=[];
  for(const id of ids){
    const video=body.items.find(v=>v.id===id&&v.snippet?.channelId===account.subject&&v.status?.privacyStatus==='public');
    if(!video)continue;
    const m=video.statistics;
    items.push(item(id,Date.parse(video.snippet.publishedAt),[video.snippet.title,video.snippet.description].filter(Boolean).join('\n'),
      'https://www.youtube.com/watch?v='+id,{reactions:count(m?.likeCount),comments:count(m?.commentCount),views:count(m?.viewCount)}));
  }
  return items;
}

export async function readChannel(db,scope,account,deadline){
  const {provider,clock,transport,days}=scope;
  const now=clock(),from=now-days*day;
  const http=createHTTP(transport,{requestCache:false,requestRedirect:'manual',stringIds:['id']});
  const headers={'Cache-Control':'no-store',Accept:'application/json',...await account.headers?.()};
  async function call(url,body){
    const init=body?{method:'POST',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify(body)}:{method:'GET',headers};
    const response=await http(url,init,deadline,{publicFeed:provider==='bluesky'||provider==='mastodon'});
    if(response.status!==200||response.body.error&&provider!=='tiktok')throw Error('Metrics unavailable');
    const secret=headers.Authorization?.slice(7);
    if(secret&&secret.length>=10&&JSON.stringify(response.body).includes(secret))throw Error('Invalid response');
    return response.body;
  }
  const feed=!['linkedin','reddit','pinterest'].includes(provider);
  const candidates=feed?await timeline(provider,account,call,from,now):await receipts(db,scope,account,from,now);
  const valid=rows=>rows.filter(r=>r&&(r.recorded_at_ms??r.time)>=from&&(r.recorded_at_ms??r.time)<=now);
  const unique=[...new Map(valid(candidates).map(r=>[r.id,r])).values()];
  const rows=[];
  let failed=0;
  if(feed&&provider!=='threads'&&provider!=='youtube')rows.push(...unique.slice(0,20));
  else for(let i=0;i<Math.min(20,unique.length);i+=4){
    const batch=unique.slice(i,i+4);
    if(provider==='youtube'){
      try{rows.push(...await videos(batch,account,call))}
      catch{failed+=batch.length}
      continue;
    }
    const results=await Promise.allSettled(batch.map(r=>readOne(provider,r,account,call,now)));
    for(const result of results){
      if(result.status==='fulfilled'&&result.value)rows.push(result.value);
      else failed++;
    }
  }
  if(failed&&!rows.length)throw Error('Metrics unavailable');
  return {rows:valid(rows).sort((a,b)=>b.recorded_at_ms-a.recorded_at_ms),partial:failed>0,hasMore:unique.length>20};
}

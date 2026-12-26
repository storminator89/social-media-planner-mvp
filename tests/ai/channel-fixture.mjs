import {learningFixture,day} from './learning-fixture.mjs';
import {origin} from './weekly-fixture.mjs';
import {handleAIRequest} from '../../modules/ai/http.mjs';
import {handlePerformance} from '../../modules/performance/http.mjs';

export const now=Date.parse('2026-12-13T21:40:00Z');
const did='did:plc:'+'a'.repeat(24);
const posts=['Papier und Farbe','Offenes Atelier','Was möchtest du drucken?','Welche Farbe passt?'].map((text,i)=>({
  text,n:[1,3,7,9][i],id:String(100+i),date:new Date(now-(i+2)*day).toISOString()
}));
export function respond(req,body){
  const res=Response.json(body);
  Object.defineProperty(res,'url',{value:req.url});
  return res;
}
export async function channelFixture(){
  const f=await learningFixture();
  const {env,brand}=f;
  const sql=env.DB.sql;
  const calls=[],inputs=[];
  let account='42',time=now;
  for(const [i,p] of posts.entries()){
    const common=[p.id.padStart(43,'0'),origin,'demo','alice','test',1];
    const end=[p.text,'published',now,Date.parse(p.date)];
    sql.prepare('INSERT INTO social_publications (id,site_origin,site_id,owner_id,connection_id,connection_revision,provider,target_subject,target_label,post_text,state,review_until_ms,recorded_at_ms,remote_id) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
      .run(...common,'linkedin','urn:li:organization:42','Druckwerkstatt',...end,'urn:li:share:'+p.id);
    sql.prepare('INSERT INTO reddit_publications (id,site_origin,site_id,owner_id,connection_id,connection_revision,provider,target_subject,target_label,post_text,state,review_until_ms,recorded_at_ms,remote_id,post_title,community,nsfw,spoiler,policy_id,post_digest) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
      .run(...common,'reddit','42','Druckwerkstatt',...end,p.id,'Atelier','print',0,0,'a'.repeat(64),'b'.repeat(64));
    sql.prepare('INSERT INTO pinterest_publications (id,site_origin,site_id,owner_id,connection_id,connection_revision,provider,target_subject,target_label,post_text,state,review_until_ms,recorded_at_ms,remote_id,board_id,board_name,pin_title,pin_alt,media_id,media_type,media_size,media_digest,source_alt) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
      .run(...common,'pinterest','42','Druckwerkstatt',...end,p.id,'111','Print','Papier','Blatt','m'+i,'image/png',100,'a'.repeat(64),'Blatt');
  }
  async function loadPerformanceAccount(_env,{provider,owner}){
    if(owner!=='alice'||!account)return null;
    const subject=provider==='bluesky'?did:provider==='linkedin'?'urn:li:organization:'+account:account;
    return {subject,version:[account],label:'@werkstatt',siteId:'demo',
      ...(['mastodon','bluesky'].includes(provider)?{}:{headers:()=>({Authorization:'Bearer fixture-secret-token'})})};
  }
  async function graph(req){
    const u=new URL(req.url),id=decodeURIComponent(u.pathname).match(/\b10\d\b/)?.[0]??u.searchParams.get('id')?.slice(-3);
    const p=posts.find(t=>t.id===id);
    calls.push(req);
    const send=body=>respond(req,body);
    switch(u.hostname){
      case 'public.api.bsky.app':return send({feed:posts.map(({text,n,date},i)=>({post:{author:{did},record:{text,createdAt:date},
        uri:'at://'+did+'/app.bsky.feed.post/'+'a'.repeat(12)+(i+2),likeCount:4,replyCount:n,repostCount:1}}))});
      case 'kanoa.de':return send(posts.map(({text,id,n,date})=>({id,account:{id:'42'},content:'<p>'+text+'</p>',visibility:'public',
        created_at:date,favourites_count:n,replies_count:n,reblogs_count:3})));
      case 'www.googleapis.com':
        if(u.pathname.endsWith('/channels'))return send({items:[{id:'42',contentDetails:{relatedPlaylists:{uploads:'UUabcdef'}}}]});
        if(u.pathname.endsWith('/playlistItems'))return send({items:posts.map(t=>({contentDetails:{videoId:'12345678'+t.id,videoPublishedAt:t.date}}))});
        return send({items:posts.map(v=>({id:'12345678'+v.id,status:{privacyStatus:'public'},
          snippet:{channelId:'42',title:v.text,publishedAt:v.date},statistics:{likeCount:'2',commentCount:String(v.n),viewCount:'300'}}))});
      case 'api.linkedin.com':return send({entity:'urn:li:share:'+id,commentSummary:{count:p.n},reactionSummaries:{LIKE:{count:5},PRAISE:{count:2}}});
      case 'api.pinterest.com':return send({all:{summary_metrics:{SAVE:p.n,PIN_CLICK:2,OUTBOUND_CLICK:1}}});
      case 'oauth.reddit.com':return send({data:{children:[{kind:'t3',data:{name:'t3_'+id,author_fullname:'t2_42',score:4,num_comments:p.n}}]}});
      case 'graph.threads.com':
        if(u.pathname.endsWith('/threads'))return send({data:posts.map(t=>({id:t.id,timestamp:t.date,text:t.text,permalink:'https://bad.example/x'}))});
        return send({data:['likes','replies','reposts','views'].map(name=>({name,values:[{value:p.n}]}))});
      case 'open.tiktokapis.com':return send({error:{code:'ok'},data:{videos:posts.map(t=>({id:t.id,video_description:t.text,
        create_time:Date.parse(t.date)/1000,like_count:2,comment_count:t.n,view_count:532,share_count:3}))}});
      case 'api.x.com':return send({data:posts.map(t=>({author_id:'42',id:t.id,text:t.text,created_at:t.date,
        public_metrics:{like_count:3,reply_count:t.n,retweet_count:1}}))});
      default:throw Error('Unexpected request');
    }
  }
  const clock=()=>time;
  const ai=async req=>{
    inputs.push(JSON.parse((await req.json()).input));
    return Response.json({status:'completed',output:[{type:'message',content:[{type:'output_text',text:'{"text":"Idee"}'}]}]});
  };
  const options={clock,transport:graph,loadPerformanceAccount};
  const route=async req=>await handlePerformance(req,env,options)||
    await handleAIRequest(req,env,{...options,transport:ai,oauthTransport:options.transport});
  const send=(path,body,h={})=>route(new Request(origin+'/api/'+path,{method:body?'POST':'GET',body:JSON.stringify(body),
    headers:{'oai-authenticated-user-id':'alice',Origin:origin,'Content-Type':'application/json','X-Planner-Request':'1',...h}}));
  const read=(provider,h)=>send('providers/performance?provider='+provider+'&days=30',undefined,h);
  const api=(body,path='knowledge/learning')=>send('ai/'+path,body,{'X-Takt-Brand':brand});
  return {...f,route,calls,inputs,read,api,options,advance:()=>{time+=day},setAccount:id=>{account=id}};
}

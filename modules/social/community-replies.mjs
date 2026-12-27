import {createHTTP} from '../oauth/provider-http.mjs';
import {validThreadsPost} from './threads.mjs';
import {INSTANCE} from '../mastodon/publishing-oauth.mjs';
import {blueskyConfiguration,createBlueskyPublisher,blueskyRecordKey,validBlueskyPost} from '../bluesky/publishing-provider.mjs';
import {blueskyOAuthPublishing} from '../bluesky/oauth-http.mjs';

const limits={youtube:2000,threads:500,bluesky:300,mastodon:500,x:280,reddit:2000};
export function validReply(provider,text){
  return typeof text==='string'&&text.trim()&&text.length<=limits[provider]&&text.isWellFormed()&&
    !/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(text)&&
    (provider!=='bluesky'||validBlueskyPost(text))&&(provider!=='threads'||validThreadsPost(text));
}

export async function digest(values){
  const bytes=new TextEncoder().encode(JSON.stringify(values));
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
}

// Only the server builds a writable target. Bind the item visible in the
// browser to the active grant and the version we will re-read before sending.
export function replyTag(scope,account,post,item){
  return digest([scope.siteOrigin,scope.owner,scope.provider,account.id,account.version,post.id,item.id,
    item.text,item.author,item.time,item.reference]);
}

async function prepare(env,scope,account,item,text,id,deadline){
  const {provider,clock,transport,owner,siteOrigin}=scope;
  if(provider==='bluesky'){
    const legacy=blueskyConfiguration(env,owner,siteOrigin);
    const oauth=legacy?null:await blueskyOAuthPublishing(env,{owner,site:siteOrigin,transport,clock});
    const config=legacy??oauth?.config;
    if(!config||config.did!==account.subject||!item.reference)throw Error('Grant changed');
    const api=createBlueskyPublisher(transport,config,oauth);
    const token=await api.signIn();
    if(!token)throw Error('Login failed');
    return async()=>await api.publish(token,{record_key:blueskyRecordKey(clock()),sent_at_ms:clock(),post_text:text},[],item.reference)
      ?'published':'unconfirmed';
  }
  const headers={Accept:'application/json','Cache-Control':'no-store',...await account.headers()};
  if(!headers.Authorization)throw Error('Grant missing');
  const http=createHTTP(transport,{requestCache:false,requestRedirect:'manual'});
  const post=async(url,data,validate,form=false)=>{
    const {status,body}=await http(url,{method:'POST',
      headers:{...headers,'Content-Type':form?'application/x-www-form-urlencoded':'application/json'},
      body:form?new URLSearchParams(data).toString():JSON.stringify(data)},deadline);
    if([400,401,403,404,429].includes(status)&&!body.id&&!body.data?.id)return 'rejected';
    if(provider==='reddit'&&body.json?.errors?.length)return 'rejected';
    return [200,201].includes(status)&&!body.error&&!body.errors&&validate(body)?'published':'unconfirmed';
  };
  const numeric=n=>typeof n==='string'&&/^[1-9]\d{0,39}$/.test(n);
  switch(provider){
    case 'youtube':
      return ()=>post('https://www.googleapis.com/youtube/v3/comments?part=snippet',
        {snippet:{parentId:item.id,textOriginal:text}},
        b=>typeof b.id==='string'&&!!b.id&&b.snippet?.parentId===item.id&&b.snippet.authorChannelId?.value===account.subject);
    case 'threads':
      if(!numeric(account.subject))throw Error('Invalid subject');
      return ()=>post('https://graph.threads.com/v1.0/'+account.subject+'/threads',
        {media_type:'TEXT',reply_to_id:item.id,text,auto_publish_text:'true'},b=>numeric(b.id)&&b.success!==false,true);
    case 'mastodon':{
      const check=await http(INSTANCE+'/api/v1/accounts/verify_credentials',{method:'GET',headers},deadline);
      if(check.status!==200||check.body.id!==account.subject)throw Error('Grant changed');
      headers['Idempotency-Key']=id;
      return ()=>post(INSTANCE+'/api/v1/statuses',{status:text,in_reply_to_id:item.id,visibility:'public'},
        b=>numeric(b.id)&&b.account?.id===account.subject&&b.in_reply_to_id===item.id&&b.visibility==='public',true);
    }
    case 'reddit':
      return ()=>post('https://oauth.reddit.com/api/comment',{api_type:'json',thing_id:item.id,text,raw_json:'1'},
        b=>b.json?.errors?.length===0&&b.json?.data?.things?.some(t=>t.kind==='t1'&&t.data?.parent_id===item.id&&
          /^t1_[a-z0-9]+$/.test(t.data.name)&&t.data.author_fullname==='t2_'+account.subject),true);
    case 'x':
      return ()=>post('https://api.x.com/2/tweets',{text,reply:{in_reply_to_tweet_id:item.id}},b=>numeric(b.data?.id));
    default:throw Error('Unsupported provider');
  }
}

export async function deliverReply(env,scope,account,post,item,text,deadline,stillActive){
  const id=await digest([scope.siteOrigin,scope.owner,scope.provider,account.id,post.id,item.id,text]);
  const query=sql=>env.DB.prepare(sql).bind(id);
  const existing=async()=>{
    const row=await query('SELECT state FROM community_replies WHERE id=?').first();
    return row?{state:row.state==='published'?'published':'unconfirmed'}:null;
  };
  const prior=await existing();
  if(prior)return prior;
  const send=await deadline.run(prepare(env,scope,account,item,text,id,deadline));
  const claim=await env.DB.prepare("INSERT INTO community_replies VALUES (?,'pending',?) ON CONFLICT(id) DO NOTHING")
    .bind(id,scope.clock()).run();
  if(claim.meta?.changes!==1)return await existing()??{state:'unconfirmed'};
  const release=()=>query("DELETE FROM community_replies WHERE id=? AND state='pending'").run();
  try{
    if(!await stillActive())throw Error('Changed grant');
    deadline.check();
  }catch{
    await release();
    return {state:'changed'};
  }
  let state='unconfirmed';
  try{state=await send()}catch{ /* Ambiguous outcome. Retain the claim. */ }
  if(state==='rejected')await release();
  else await env.DB.prepare("UPDATE community_replies SET state=? WHERE id=? AND state='pending'").bind(state,id).run();
  return {state};
}

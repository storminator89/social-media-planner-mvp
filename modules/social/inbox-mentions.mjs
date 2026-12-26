// Take only direct replies to the connected author's own posts. Ignore
// unrelated mentions, protected profiles and unavailable parent tweets.
export async function xMentions(account,read,comment){
  const valid=value=>typeof value==='string'&&/^[1-9]\d{0,19}$/.test(value);
  if(!valid(account.subject))throw Error('Missing X user');
  const query=new URLSearchParams({max_results:20,'tweet.fields':'author_id,created_at,referenced_tweets,in_reply_to_user_id',
    expansions:'referenced_tweets.id,author_id','user.fields':'username,protected'});
  const feed=await read('https://api.x.com/2/users/'+account.subject+'/mentions?'+query);
  if(feed.errors&&!feed.data)throw Error('Mentions unavailable');
  const authors=new Map((feed.includes?.users??[]).filter(u=>u.protected===false).map(u=>[u.id,u.username]));
  const parents=new Map((feed.includes?.tweets??[]).filter(t=>valid(t.id)&&t.author_id===account.subject).map(t=>[t.id,t]));
  const posts=new Map();
  for(const entry of feed.data??[]){
    const id=entry.referenced_tweets?.find(r=>r.type==='replied_to')?.id;
    const parent=parents.get(id);
    if(!parent||!valid(entry.id)||entry.in_reply_to_user_id!==account.subject||!authors.has(entry.author_id))continue;
    if(!posts.has(id))posts.set(id,{id,title:parent.text?.slice(0,160),link:'https://x.com/i/status/'+id,comments:[]});
    posts.get(id).comments.push(comment(entry.id,'@'+authors.get(entry.author_id),entry.text,entry.created_at));
  }
  return {posts:[...posts.values()],hasMore:!!feed.meta?.next_token};
}

export async function redditComments(account,read,comment){
  if(typeof account.subject!=='string'||!/^[a-z0-9]{1,20}$/.test(account.subject))throw Error('Missing Reddit user');
  const listing=await read('https://oauth.reddit.com/api/v1/me');
  if(listing.id!==account.subject||typeof listing.name!=='string'||!/^[-\w]{1,32}$/.test(listing.name))throw Error('Account changed');
  const feed=await read('https://oauth.reddit.com/user/'+listing.name+'/submitted?limit=20&sort=new&raw_json=1');
  const parents=feed.data.children.filter(({kind,data:p})=>kind==='t3'&&p?.author_fullname==='t2_'+account.subject&&
    typeof p.id==='string'&&/^[a-z0-9]{1,20}$/.test(p.id)&&p.subreddit_type==='public'&&p.num_comments>0&&!p.removed_by_category);
  const posts=await Promise.all(parents.slice(0,4).map(async({data:parent})=>{
    const id=parent.id,post={id,title:parent.title?.slice(0,160),link:'https://www.reddit.com/comments/'+id+'/'};
    try{
      const [article,replies]=await read('https://oauth.reddit.com/comments/'+id+'?depth=1&limit=12&sort=new&raw_json=1');
      const p=article.data.children[0]?.data;
      if(p?.name!=='t3_'+id||p.author_fullname!=='t2_'+account.subject||p.subreddit_type!=='public'||p.removed_by_category)
        throw Error('Unavailable');
      const comments=[];
      for(const {kind,data:c} of replies.data.children){
        if(kind!=='t1'||!/^t1_[a-z0-9]{1,20}$/.test(c?.name)||c.parent_id!==p.name||c.link_id!==p.name||
           !c.author||c.author==='[deleted]'||!c.body||['[removed]','[deleted]'].includes(c.body))continue;
        const row=comment(c.name,'u/'+c.author,c.body,new Date(c.created_utc*1000).toISOString());
        if(c.locked||p.locked||p.archived||c.archived)row.blocked=true;
        comments.push(row);
      }
      return {...post,comments,hasMore:p.num_comments>comments.length};
    }catch{return {...post,comments:null}}
  }));
  return {posts,hasMore:!!feed.data.after||parents.length>4};
}

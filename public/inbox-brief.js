// Counts only, scoped to this signed-in account and this tab. The inbox
// already has the comments, so a briefing never polls billable channels.
const providers=new Set(['all','facebook','instagram','linkedin','youtube','threads','bluesky','mastodon','reddit','x']);
const key='takt.inbox.brief.v1';
export function readInboxBrief(scope,now=Date.now()){
  try{
    if(!/^[a-f0-9]{32}$/.test(scope))return null;
    const saved=JSON.parse(sessionStorage.getItem(key));
    if(saved?.scope!==scope||!providers.has(saved.provider)||!Number.isSafeInteger(saved.time)||saved.time>now||now-saved.time>=86400000||
      !Number.isSafeInteger(saved.count)||saved.count<1||saved.count>50000)return null;
    return {count:saved.count,time:saved.time,provider:saved.provider};
  }catch{return null}
}
export function keepInboxBrief(scope,entries,done,now=Date.now(),provider='all'){
  if(!providers.has(provider)||!/^[a-f0-9]{32}$/.test(scope))return;
  const count=new Set(entries.filter(e=>e.signals?.interest&&!done.has(e.key)).map(e=>e.key)).size;
  try{
    const previous=readInboxBrief(scope,now);
    if(!count)sessionStorage.removeItem(key);
    else if(previous?.count!==count||previous.time!==now||previous.provider!==provider)
      sessionStorage.setItem(key,JSON.stringify({scope,time:now,count,provider}));
  }catch{/* An unavailable storage area never blocks a response. */}
}

// Device-only, bounded resolution marks. No profile names, message bodies,
// draft text or provider identifiers are written to browser storage.
const key='takt.inbox.done.v1';
export async function workKey(provider,postId,commentId){
  const payload=new TextEncoder().encode(JSON.stringify([provider,postId,commentId]));
  const hash=await crypto.subtle.digest('SHA-256',payload);
  return Array.from(new Uint8Array(hash,0,16),n=>n.toString(16).padStart(2,'0')).join('');
}
export function completed(){
  try{
    const rows=JSON.parse(localStorage.getItem(key));
    if(Array.isArray(rows))return new Set(rows.filter(id=>typeof id==='string'&&/^[a-f0-9]{32}$/.test(id)).slice(-1024));
  }catch{ /* Storage may be disabled. */ }
  return new Set();
}
export function setCompleted(id,value){
  const done=completed();
  if(value)done.add(id);
  else done.delete(id);
  try{localStorage.setItem(key,JSON.stringify([...done].slice(-1024)));return true}
  catch{return false}
}
export function sortedPosts(reports){
  const date=c=>Date.parse(c.time)||0;
  return reports.flatMap(report=>report.posts.filter(p=>p.comments?.length).map(post=>{
    const comments=[...post.comments].sort((a,b)=>date(b)-date(a));
    return {report,post,comments,at:date(comments[0])};
  })).sort((a,b)=>b.at-a.at);
}

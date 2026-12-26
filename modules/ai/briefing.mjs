import {editorialRecord} from './editorial.mjs';
import {teams} from './team-space.mjs';

const fields=['visits','leads','sales','signups'];
const day=86400000;

// Non-authorizing scope for the counts in sessionStorage. No comment text,
// keys or account names cross the boundary from the inbox to the home page.
export async function briefingScope(env,owner,origin){
  const payload=new TextEncoder().encode(JSON.stringify(['takt-briefing',origin,env.TAKT_SITE_ID??'',owner]));
  const hash=await crypto.subtle.digest('SHA-256',payload);
  return Array.from(new Uint8Array(hash,0,16),n=>n.toString(16).padStart(2,'0')).join('');
}

function summary(report,now){
  const today=new Date(now).toISOString().slice(0,10);
  const from=new Date(now-29*day).toISOString().slice(0,10);
  const totals=new Map(),posts=new Map();
  for(const {post,channel,code} of report.links){
    const row={post,channel,leads:0,sales:0,signups:0,visits:0,entries:0};
    totals.set(code,row);
  }
  for(const row of report.days){
    const target=totals.get(row.code);
    if(!target||row.day>today)continue;
    for(const key of fields)target[key]+=row[key];
    target.entries++;
    if(row.day<from)continue;
    const {post,channel}=target;
    const id=post+'/'+channel;
    const result=posts.get(id)??{post,channel,leads:0,sales:0,signups:0,visits:0};
    for(const key of fields)result[key]+=row[key];
    posts.set(id,result);
  }
  const metrics=[...totals.values()].filter(r=>r.entries);
  const candidates=[...posts.values()].filter(r=>r.leads||r.sales||r.signups)
    .sort((a,b)=>b.sales-a.sales||b.leads-a.leads||b.signups-a.signups||b.visits-a.visits);
  return {metrics,candidates};
}

// One bounded read for the dashboard. No planner mutations, external calls,
// private reporting URLs, shared review text, prompts or raw per-day results.
export async function briefing(context){
  const {env,owner,origin,now,body,json,error}=context;
  if(body!==undefined)return error(405,'READ_ONLY','Nur Lesen möglich.');
  const read=kind=>editorialRecord(env,owner,origin,kind);
  const [results,campaigns,directory,scope]=await Promise.all([
    read('outcomes'),read('campaigns'),teams({...context,json:data=>data}),briefingScope(env,owner,origin)
  ]);
  if(!campaigns||!results||!Array.isArray(directory.items))return error(503,'BRIEFING_UNAVAILABLE','Briefing nicht verfügbar.');
  const {metrics,candidates}=summary(results.profile??{links:[],days:[]},now);
  const items=(campaigns.profile??[]).map(({id,name,metric,target,count,entries})=>{
    const ids=new Set(entries.map(e=>e.id));
    const actual=metrics.filter(m=>ids.has(m.post));
    const measured=metric!=='planned'&&actual.length>0;
    return {id,name,metric,target,count:measured?actual.reduce((n,m)=>n+m[metric],0):count,measured,
      entries:entries.map(e=>({id:e.id}))};
  });
  const clients=directory.items.map(({id,name,pending,changes,approved,role})=>({
    id,name,pending,changes,approved:role==='owner'?approved:0
  })).filter(c=>c.pending||c.changes||c.approved);
  return json({scope,candidates,items,clients});
}

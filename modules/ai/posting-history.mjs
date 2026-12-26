import {timingSamples,recommendTimes} from '../workflows/posting-insights.mjs';

const day=86400000;
const inWindow=(sample,now,days)=>now-sample.at>=day && now-sample.at<=days*day;

// Retain the latest valid counter per publication, including observations
// outside the next 20-post page. Never store text, links or raw provider IDs.
export async function collectHistory(previous,report,goal,now){
  const {posts,days,targetId}=report;
  const compatible=previous?.goal===goal && previous.targetId===targetId && previous.days===days;
  const rows=new Map();
  for(const sample of compatible?previous.history??[]:[]){
    if(inWindow(sample,now,days))rows.set(sample.key,sample);
  }
  for(const [id,sample] of timingSamples(posts,goal,now,days)){
    const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(id));
    const key=btoa(String.fromCharCode(...new Uint8Array(hash)));
    rows.set(key,{...sample,key});
  }
  return [...rows.values()].sort((a,b)=>b.at-a.at).slice(0,120);
}

export function historicalTimes(rule,zone,now){
  const rows=(rule.history??[]).filter(sample=>inWindow(sample,now,rule.days));
  return {...recommendTimes(rows,zone),goal:rule.goal,days:rule.days,updated:rule.updated};
}

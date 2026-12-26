import {editorialRecord,exactFields} from './editorial.mjs';
import {knowledge} from './knowledge.mjs';
import {direction,goals} from '../workflows/strategy.mjs';
import {nextMonday} from '../workflows/ai-week.mjs';
import {dateKeyAt} from '../workflows/workflows.mjs';

const dayMs=86400000;
const day=ms=>new Date(ms).toISOString().slice(0,10);
export function validObjective(value){
  return exactFields(value,['metric','target','adapt'])&&typeof value.metric==='string'&&Object.hasOwn(goals,value.metric)&&
    Number.isSafeInteger(value.target)&&value.target>=1&&value.target<=1000000&&typeof value.adapt==='boolean';
}

function median(values){
  const n=values.length>>1;
  const sorted=values.toSorted((a,b)=>a-b);
  return values.length%2?sorted[n]:(sorted[n]+sorted[n-1])/2;
}

// Compare the first seven observed days of one post with the same window of
// other posts on the same channel. Missing dates are unknown, never zeros.
function themeTest(observations,now){
  const groups=new Map();
  for(const sample of observations.values()){
    const dates=[...sample.values.keys()].sort();
    const first=Date.parse(dates[0]+'T00:00Z');
    if(!Number.isFinite(first)||dates[0]<day(now-90*dayMs)||day(first+6*dayMs)>=day(now))continue;
    const week=Array.from({length:7},(_,i)=>sample.values.get(day(first+i*dayMs)));
    if(week.includes(undefined)||sample.topics.size!==1)continue;
    const group=groups.get(sample.channel)??[];
    group.push({topic:[...sample.topics][0],count:week.reduce((a,b)=>a+b,0)});
    groups.set(sample.channel,group);
  }
  const tests=[];
  for(const [channel,records] of groups){
    for(const topic of new Set(records.map(r=>r.topic))){
      const match=records.filter(r=>r.topic===topic).map(r=>r.count);
      const others=records.filter(r=>r.topic!==topic).map(r=>r.count);
      if(match.length<3||others.length<3)continue;
      const typical=median(match),baseline=median(others);
      if(typical>baseline&&typical>=baseline*1.25)
        tests.push({channel,topic,count:match.length,others:others.length,typical,baseline});
    }
  }
  // Prefer repeated observations, never compare raw scores across networks.
  return tests.sort((a,b)=>Math.min(b.count,b.others)-Math.min(a.count,a.others)||
    b.count+b.others-a.count-a.others||a.topic.localeCompare(b.topic,'de'))[0]??null;
}

export function progressFor({links,days},objective,topics,now){
  const {metric,target}=objective;
  const today=day(now),month=today.slice(0,7);
  const end=new Date(now);end.setUTCMonth(end.getUTCMonth()+1,0);
  const length=end.getUTCDate(),elapsed=Number(today.slice(8));
  const known=new Map(links.map(l=>[l.code,l]));
  const counts=new Map();
  for(const link of links){
    const key=link.post+'/'+link.channel;
    counts.set(key,(counts.get(key)??0)+1);
  }
  const coverage=new Set(),measured=new Set(),observations=new Map();
  let total=0;
  const names=new Map(topics.map(topic=>[topic.trim().toLocaleLowerCase('de'),topic]));
  for(const row of days){
    const link=known.get(row.code);
    if(!link||row.day>today)continue;
    const key=link.post+'/'+link.channel;
    if(row.day.startsWith(month)){
      total+=row[metric];coverage.add(row.day);measured.add(key);
    }
    // Different links on one post have independent measurement windows.
    // Keep their raw totals, but avoid using an ambiguous sample for a test.
    if(counts.get(key)!==1)continue;
    const topic=names.get((link.scope?.theme||link.campaign).trim().toLocaleLowerCase('de'));
    if(!observations.has(key))observations.set(key,{channel:link.channel,topics:new Set(),values:new Map()});
    const sample=observations.get(key);
    sample.topics.add(topic??null);
    sample.values.set(row.day,(sample.values.get(row.day)??0)+row[metric]);
  }
  for(const [key,sample] of observations)if(sample.topics.has(null))observations.delete(key);
  const last=[...coverage].sort().at(-1)??null;
  const recent=last&&last>=day(now-2*dayMs);
  const complete=recent&&coverage.size>=7&&coverage.size===Number(last.slice(8));
  const status=!last?'empty':total>=target?'reached':!complete?'partial':
    total*length<target*Number(last.slice(8))?'behind':'onTrack';
  return {month,elapsed,length,total:last?total:null,remaining:last?Math.max(target-total,0):null,
    last,measured:measured.size,days:coverage.size,status,test:objective.adapt?themeTest(observations,now):null};
}

export async function strategyReport(env,owner,origin,state,now,topics){
  const {objective,brandId}=state.config??{};
  if(!objective)return null;
  let next=nextMonday(now,'UTC');
  const start=state.cycleStart??next;
  try{
    const zone=(await env.DB.prepare('SELECT timezone FROM planner_profiles WHERE owner_id=?').bind(owner).first())?.timezone||'UTC';
    next=nextMonday(now,zone);
    const local=Date.parse(dateKeyAt(now,zone)+'T12:00Z');
    const {profile}=await editorialRecord(env,owner,origin,'outcomes');
    const links=profile?.links??[];
    let eligible=[];
    if(links.length){
      const library=await knowledge(env,owner,origin);
      const ids=[...new Set(links.map(l=>l.post))];
      const {results}=await env.DB.prepare('SELECT id,created_at AS createdAt FROM planner_posts WHERE owner_id=? AND id IN (SELECT value FROM json_each(?))')
        .bind(owner,JSON.stringify(ids)).all();
      const live=new Map(results.map(p=>[p.id,p]));
      eligible=links.filter(link=>{
        const current=live.get(link.post);
        if(!current)return false;
        const binding=library.binding(current);
        if((binding?.brandId??null)!==brandId)return false;
        // An old link may not follow a deleted/recreated or reassigned post.
        if(link.scope)return link.scope.born===current.createdAt&&link.scope.brandId===brandId&&
          link.scope.assignment===(binding?.assignedAt??null);
        return !library.summary().brands.length&&!brandId&&Date.parse(current.createdAt)<=link.created;
      });
    }
    const progress={...progressFor({links:eligible,days:profile?.days??[]},objective,topics,local),zone};
    return {progress,plan:direction(objective,progress,start,next)};
  }catch{
    // Do not turn a failed measurement read into a shortfall or a model instruction.
    return {progress:null,plan:direction(objective,null,start,next)};
  }
}

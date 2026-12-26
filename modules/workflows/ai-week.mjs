import {dateKeyAt,resolveLocalTime,withCivilTimeCache} from './workflows.mjs';

const dayMs=86400000;
const dayAt=stamp=>new Date(stamp).toISOString().slice(0,10);
const stamp=day=>Date.parse(day+'T00:00:00Z');
const localInstant=(local,zone)=>Date.parse(resolveLocalTime(local.slice(0,10),local.slice(11),zone,'reject').instant);

export function nextMonday(now,zone){
  const day=stamp(dateKeyAt(now,zone));
  return dayAt(day+(7-(new Date(day).getUTCDay()+6)%7)*dayMs);
}

// Shared by the preview, the on-open weekly job and the final draft check.
// Only look at times, channels and suggestion tags. Never send other drafts
// to the provider to find gaps in the calendar.
export function freePlanSlots({posts,channels,zone,targets,dates,now=Date.now()}){
  return withCivilTimeCache(()=>{
    const rules=new Map(targets.map(id=>[id,channels.find(c=>c.id===id)]));
    const busy=new Map(targets.map(id=>[id,[]]));
    for(const post of posts){
      const ids=(post.channels??post.variants.map(v=>v.channelId)).filter(id=>busy.has(id));
      if(!ids.length)continue;
      if(post.status==='scheduled'||post.stage==='planned'){
        const at=post.scheduledInstant||post.scheduledAt;
        const t=at?.length===16?localInstant(at,post.timeZone??post.timezone):Date.parse(at);
        if(!Number.isFinite(t))throw Error('Vorhandenen Termin prüfen.');
        for(const id of ids)busy.get(id).push(t);
      }
      if(post.status==='draft'||post.stage==='draft'){
        const tag=post.tags?.find(v=>/^Vorschlag \d{4}-\d\d-\d\d \d\d:\d\d$/.test(v));
        if(!tag)continue;
        try{
          const at=localInstant(tag.slice(10).replace(' ','T'),post.timeZone??post.timezone);
          for(const id of ids)busy.get(id).push(at);
        }catch{/* An invalid suggestion has no usable instant. */}
      }
    }
    return dates.map(local=>{
      let at;
      try{at=localInstant(local,zone)}
      catch{return {local,reason:'Zeitumstellung'}}
      if(at<=now)return {local,reason:'Vergangen'};
      for(const [id,channel] of rules){
        const rule=channel?.postingSchedule;
        if(channel?.enabled===false||rule?.paused)return {local,reason:'Kanal pausiert',id};
        const gap=(rule?.minimumGapMinutes??0)*60000;
        const times=busy.get(id);
        if(times.includes(at))return {local,reason:'Belegt',id};
        if(gap&&times.some(t=>Math.abs(t-at)<gap))return {local,reason:'Mindestabstand',id};
      }
      for(const times of busy.values())times.push(at);
      return {local,reason:null};
    });
  });
}

export function weekDates(start,days,time){
  const first=stamp(start);
  const dates=[];
  for(let i=0;i<7;i++){
    const current=first+i*dayMs;
    if(days.includes(new Date(current).getUTCDay()))dates.push(dayAt(current)+'T'+time);
  }
  return dates;
}

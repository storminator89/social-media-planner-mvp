import {dateKeyAt,resolveLocalTime} from './workflows.mjs';

const minute=60000;
const dayMs=1440*minute;
export const clockTime=value=>typeof value==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(value);
export const shiftDay=(day,by)=>new Date(Date.parse(day+'T00:00Z')+dayMs*by).toISOString().slice(0,10);

// A deadline is a civil time, not an interval of 24 hours. Take the earlier
// occurrence in a fold. In a spring gap move forward by the offset change.
function readyInstant(day,time,zone){
  try{return Date.parse(resolveLocalTime(day,time,zone,'earlier').instant)}
  catch(e){
    if(e.code!=='DST_GAP')throw e;
    const before=Date.parse(resolveLocalTime(shiftDay(day,-1),time,zone,'earlier').instant);
    const after=Date.parse(resolveLocalTime(shiftDay(day,1),time,zone,'earlier').instant);
    const advanced=before+dayMs;
    return advanced<after&&dateKeyAt(advanced,zone)===day?advanced:null;
  }
}

// A slow hourly timer still has a second chance before breakfast. Catch up
// only briefly after an outage. Never backfill days before explicit opt-in.
export function morningWindow({settings,enabledAt,lastDay},now,interval){
  if(!settings||!interval)return null;
  const {zone,days,time}=settings;
  const ahead=(interval+Math.max(20,interval))*minute;
  const today=dateKeyAt(now,zone);
  for(let offset=-1;offset<=8;offset++){
    const day=shiftDay(today,offset);
    if(day<=lastDay||!days.includes(new Date(day+'T12:00Z').getUTCDay()))continue;
    const readyAt=readyInstant(day,time,zone);
    if(readyAt===null||readyAt<=enabledAt||now>=readyAt+180*minute)continue;
    const startsAt=readyAt-ahead;
    return {day,startsAt,readyAt,due:now>=startsAt};
  }
  return null;
}

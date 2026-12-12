import {WorkflowError,resolveLocalTime} from './workflows.mjs';
import {validateScheduleChanges} from './posting-schedules.mjs';

const fail=(code,message)=>{throw new WorkflowError(code,message)};
export const SERIES_LIMIT=100;
const clock=/^(?:[01]\d|2[0-3]):[0-5]\d$/;
const unique=list=>Array.isArray(list)&&new Set(list).size===list.length;

// Iterate *civil dates*, independent of the browser's zone. A slot is one
// appointment for a whole post, including all its individual channel variants.
export function prepareDraftSeries(snapshot,{postIds,start,days,times},now=Date.now()){
  if(!unique(postIds)||!postIds.length||postIds.length>SERIES_LIMIT)
    fail('SERIES_SELECTION','Wähle 1 bis 100 verschiedene Entwürfe.');
  if(!unique(days)||!days.length||days.some(d=>!Number.isInteger(d)||d<1||d>7))
    fail('SERIES_DAYS','Wähle mindestens einen Wochentag.');
  if(!unique(times)||!times.length||times.length>2||times.some(t=>typeof t!=='string'||!clock.test(t)))
    fail('SERIES_CLOCK','Prüfe die Uhrzeiten. Jede Zeit darf nur einmal vorkommen.');
  const cursor=new Date(start+'T00:00:00Z');
  if(typeof start!=='string'||!/^[1-9]\d{3}-\d\d-\d\d$/.test(start)||!Number.isFinite(cursor.getTime())||cursor.toISOString().slice(0,10)!==start)
    fail('SERIES_DATE','Wähle ein gültiges Startdatum.');
  const timezone=snapshot.settings.timezone;
  const next=structuredClone(snapshot),entries=[],skipped={occupied:0,dst:0};
  const byId=new Map(next.posts.map(p=>[p.id,p]));
  const channels=new Map(next.channels.map(c=>[c.id,c]));
  const targets=postIds.map(id=>{
    const post=byId.get(id);
    if(!post||post.stage!=='draft'||post.scheduledAt!==null||post.scheduleBinding!==null||!post.variants.length||
       post.variants.some(v=>v.status!=='draft'||v.format!=='post'||v.scheduledAt!==null||v.publishedAt!==null||v.publishedUrl!==null))
      fail('SERIES_DRAFT','Nur gespeicherte Entwürfe ohne Termin sind möglich.');
    for(const v of post.variants){
      if(!channels.get(v.channelId)?.enabled)fail('SERIES_DISABLED','Ein gewählter Kanal ist deaktiviert.');
      if(!v.body.trim()&&!v.mediaIds.length&&!(v.channelId==='reddit'&&post.title.trim()))
        fail('SERIES_EMPTY','Prüfe den leeren Kanaltext im Editor.');
    }
    return post;
  });
  const calendar=new Map();
  function reserve(post){
    const instant=Date.parse(post.scheduledAt);
    for(const {channelId} of post.variants){
      if(!calendar.has(channelId))calendar.set(channelId,[]);
      const binding=post.scheduleBinding?.refs.find(r=>r.channelId===channelId);
      const gap=Math.max(binding?.minimumGapMinutes||0,channels.get(channelId)?.postingSchedule?.minimumGapMinutes||0);
      calendar.get(channelId).push({instant,gap:gap*60000});
    }
  }
  for(const post of next.posts)if(post.stage==='planned')reserve(post);
  const ordered=[...times].sort();
  // Search at most two years, even for an impossible or saturated cadence.
  for(let n=0;n<732&&entries.length<targets.length;n++,cursor.setUTCDate(cursor.getUTCDate()+1)){
    if(!days.includes(cursor.getUTCDay()||7))continue;
    const date=cursor.toISOString().slice(0,10);
    for(const time of ordered){
      if(entries.length===targets.length)break;
      const post=targets[entries.length];
      let instant;
      try{instant=resolveLocalTime(date,time,timezone).instant}
      catch(e){
        if(!['DST_GAP','DST_AMBIGUOUS'].includes(e.code))throw e;
        skipped.dst++;continue;
      }
      const epoch=Date.parse(instant);
      if(epoch<=now)continue;
      const conflicts=post.variants.some(v=>calendar.get(v.channelId)?.some(slot=>
        Math.floor(slot.instant/60000)===Math.floor(epoch/60000)||Math.abs(slot.instant-epoch)<slot.gap));
      if(conflicts){skipped.occupied++;continue}
      post.stage='planned';
      post.timezone=timezone;
      post.scheduledAt=instant;
      for(const variant of post.variants){
        variant.status='planned';variant.scheduledAt=instant;variant.timezone=timezone;
      }
      reserve(post);
      entries.push({postId:post.id,local:date+'T'+time,instant,timezone});
    }
  }
  if(entries.length!==targets.length)fail('SERIES_FULL','Zu wenige freie Termine. Wähle mehr Tage oder eine andere Uhrzeit.');
  validateScheduleChanges(next,snapshot,new Date(now).toISOString());
  return {next,entries,skipped};
}

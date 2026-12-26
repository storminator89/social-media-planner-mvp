import {findNextPostingSlots} from './workflows/posting-schedules.mjs';
import {freePlanSlots} from './workflows/ai-week.mjs';
import {withCivilTimeCache} from './workflows/workflows.mjs';
import {CHANNELS,zonedInstant} from './model.js';
import {node,action} from './editorial-ui.js';
import {channelIconName,createActionIcon} from './takt-icons.js';

// Use the channel's own zone but keep the approved editorial day in the
// planner. Do not shift untouched dates to a different week or channel.
export function channelAppointments({rows,targets,posts,channels,zone,now=Date.now()}){
  return withCivilTimeCache(()=>{
    const pool=posts.slice();
    const available=new Map(channels.map(c=>[c.id,c]));
    return rows.map(({local,selected})=>{
      const day=local.slice(0,10),times={};
      const found=/^\d{4}-\d\d-\d\d$/.test(day)&&Number.isFinite(Date.parse(day+'T12:00Z'));
      for(const id of targets){
        const configured=!!available.get(id)?.postingSchedule?.slots.length;
        let matched=null;
        if(configured&&found&&available.get(id).enabled!==false){
          const after=new Date(Date.parse(day+'T00:00Z')-24*3600000).toISOString();
          const slots=findNextPostingSlots({posts:pool,channels,revision:0},{
            channelIds:[id],postId:crypto.randomUUID(),after,displayTimezone:zone,limit:64,horizonDays:5
          });
          // Exclude other unscheduled suggestions as well as firm bookings.
          const dates=slots.suggestions.filter(s=>s.local.slice(0,10)===day).map(s=>s.local);
          matched=freePlanSlots({posts:pool,channels,targets:[id],zone,dates,now}).find(s=>!s.reason)?.local;
        }
        const value=matched||local;
        times[id]={value,source:matched?'slot':configured?'unavailable':'original'};
        if(selected&&value)pool.push({status:'draft',channels:[id],timeZone:zone,tags:['Vorschlag '+value.replace('T',' ')]});
      }
      return times;
    });
  });
}

export function channelTimeFields(row,targets,number){
  const area=node('div','rp-appointments');
  for(const id of targets){
    const channel=CHANNELS.find(c=>c.id===id);
    const label=node('label');
    const name=node('span','',channel.name);
    name.prepend(createActionIcon(channelIconName(id)));
    const input=node('input');input.type='datetime-local';
    input.setAttribute('aria-label',channel.name+' · Termin '+number);
    const date=row.appointments[id];
    input.value=date.value;
    const hint=node('small');
    const format=()=>date.value?date.value.slice(11)+' Uhr':'Uhrzeit fehlt';
    const reason=date.source==='slot'?'Posting-Zeit':date.source==='original'?'Bisheriger Termin':'Keine freie Posting-Zeit';
    hint.textContent=reason+' · '+format();
    input.oninput=()=>{date.value=input.value;hint.textContent='Eigener Termin · '+format()};
    label.append(name,input,hint);area.append(label);
  }
  return area;
}

export function timingOptions({networks,channels,bar,rows,posts,zone,onchange,error}){
  const targets=networks.map(c=>c.id);
  const control=node('div','rp-timing');
  const label=node('label');
  const toggle=node('input');toggle.type='checkbox';toggle.name='separate-times';
  const single=targets.length===1;
  label.append(toggle,document.createTextNode(single?'Posting-Zeiten nutzen':'Termine je Kanal'));
  label.hidden=single&&!channels.some(c=>targets.includes(c.id)&&c.postingSchedule?.slots.length);
  const mode=node('div','rp-choice');
  mode.setAttribute('role','group');mode.setAttribute('aria-label','Übernehmen als');
  let scheduled=false;
  for(const [text,icon,calendar] of [['Entwurf','edit',false],['Kalender','calendar',true]]){
    const button=action(text,()=>{
      scheduled=calendar;
      for(const entry of mode.children)entry.setAttribute('aria-pressed',String(entry===button));
      onchange();
    },icon);
    button.setAttribute('aria-pressed',String(!calendar));
    mode.append(button);
  }
  control.append(mode,label);
  bar.insertBefore(control,bar.children[1]);
  const cards=[];
  toggle.onchange=()=>{
    try{
      if(toggle.checked){
        const values=channelAppointments({rows,targets,posts,channels,zone});
        cards.forEach(({row,field},i)=>{
          if(!row.appointments)row.appointments=values[i];
          if(!field.nextElementSibling?.classList.contains('rp-appointments'))
            field.after(channelTimeFields(row,targets,i+1));
        });
      }
      for(const {field,date} of cards){
        date.hidden=toggle.checked;
        const grid=field.nextElementSibling;
        if(grid?.classList.contains('rp-appointments'))grid.hidden=!toggle.checked;
      }
      onchange();
    }catch{toggle.checked=false;error('Bitte Posting-Zeiten und Kanäle prüfen.')}
  };
  return {
    get separate(){return toggle.checked},
    get scheduled(){return scheduled},
    attach(row,date){
      cards.push({row,date,field:date.parentElement});
      date.addEventListener('input',()=>{
        if(row.appointments){
          row.appointments=null;
          date.parentElement.parentElement.querySelector('.rp-appointments')?.remove();
        }
      });
    }
  };
}

export function validateAppointments({rows,targets,posts,channels,zone,now=Date.now()}){
  const dates=rows.filter(r=>r.selected).map(r=>r.local);
  for(const local of dates)zonedInstant(local,zone);
  const blocked=freePlanSlots({posts,channels,zone,targets,dates,now}).find(r=>r.reason);
  if(blocked){
    const name=CHANNELS.find(c=>c.id===blocked.id)?.name;
    throw Error([name,blocked.local.replace('T',' '),blocked.reason].filter(Boolean).join(' · '));
  }
}

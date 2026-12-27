import {CHANNELS} from './model.js';
import {node, action} from './editorial-ui.js';
import {channelIconName, createActionIcon} from './takt-icons.js';
import {channelAppointments} from './plan-proposals.js';
export {channelAppointments,validateAppointments} from './plan-proposals.js';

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

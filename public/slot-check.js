import {CHANNELS,dateKey,zonedInstant,zonedNow,addDays} from './model.js';
import {calendarPosts} from './calendar-model.js';

const pad=n=>String(n).padStart(2,'0');
const local=(day,m)=>day+'T'+pad(Math.floor(m/60))+':'+pad(m%60);
const minuteOf=date=>date.getHours()*60+date.getMinutes();

// Build once per immutable planner render, not once per dial movement.
export function busySlots(posts,zone,excludeId){
  const slots=new Map();
  for(const post of calendarPosts(posts.filter(p=>p.status==='scheduled'&&p.id!==excludeId),zone)){
    if(!post.calendarTime)continue;
    const slot=post.calendarTime.local.slice(0,16);
    if(!slots.has(slot))slots.set(slot,new Set());
    for(const id of post.channels)slots.get(slot).add(id);
  }
  return slots;
}
export function slotCheck({day,minute,zone,channels,slots,now=new Date(),visibleWeek=true}){
  const overlaps=(d,m)=>channels.filter(id=>slots.get(local(d,m))?.has(id));
  let issue='';
  try{
    if(zonedInstant(local(day,minute),zone)<=now)issue='past';
  }catch{issue='dst'}
  const conflicts=overlaps(day,minute);
  if(!issue&&conflicts.length)issue='busy';
  if(!issue)return null;
  const today=zonedNow(zone,now);
  const firstDay=dateKey(today);
  const start=day<firstDay?firstDay:day;
  const limit=visibleWeek?dateKey(addDays(today,6)):null;
  const baseline=local(start,0);
  let candidate=issue==='past'?Math.floor(minuteOf(today)/15)*15+15:Math.floor(minute/15)*15+15;
  for(let n=0;n<7*96;n++,candidate+=15){
    const d=dateKey(addDays(new Date(baseline),Math.floor(candidate/1440))),m=candidate%1440;
    if(limit&&d>limit)break;
    if(overlaps(d,m).length)continue;
    try{
      if(zonedInstant(local(d,m),zone)>now)return {issue,conflicts,next:{day:d,minute:m}};
    }catch{/* skip a missing or ambiguous wall time */}
  }
  return {issue,conflicts,next:null};
}

export function renderSlotHint(node,check,day){
  node.hidden=!check;
  node.replaceChildren();
  if(!check)return;
  const {issue,conflicts,next}=check;
  const title=issue==='past'?'Termin liegt in der Vergangenheit':issue==='dst'?'Zeitumstellung · Uhrzeit prüfen':
    conflicts.map(id=>CHANNELS.find(channel=>channel.id===id)?.name||id).join(', ')+' · bereits belegt';
  const label=document.createElement('span');
  label.textContent=title;
  node.append(label);
  if(!next)return;
  const button=document.createElement('button');
  button.type='button';
  button.dataset.slotNext='';
  const date=next.day===day?'':next.day.slice(8)+'.'+next.day.slice(5,7)+'. · ';
  button.textContent=date+local(next.day,next.minute).slice(11)+' wählen';
  node.append(button);
}

// Work through the editor's normal change handlers so its preview, recovery
// and validation see exactly the same input as when the user types a date.
export function editorSlotCheck({posts,editing,locked}){
  const dialog=document.querySelector('#composer');
  const field=id=>dialog.querySelector('#post-'+id);
  const hint=dialog.querySelector('.slot-advice');
  let timer,cache;
  function refresh(){
    if(!dialog.open||locked()||!field('date').value||!field('time').value||field('date').readOnly||field('time').readOnly){
      hint.hidden=true;return;
    }
    const day=field('date').value,zone=field('zone').value;
    const [hour,m]=field('time').value.split(':').map(Number);
    const channels=Array.from(dialog.querySelectorAll('#composer-channels input:checked'),item=>item.value);
    const source=posts(),id=editing();
    if(cache?.source!==source||cache.zone!==zone||cache.id!==id){
      cache={source,zone,id,slots:busySlots(source,zone,id)};
    }
    const advice=slotCheck({day,minute:hour*60+m,zone,channels,slots:cache.slots,visibleWeek:false});
    renderSlotHint(hint,advice,day);
    return advice;
  }
  hint.onclick=e=>{
    if(!e.target.closest('[data-slot-next]'))return;
    const next=refresh()?.next;
    if(!next)return;
    field('date').value=next.day;
    field('time').value=local(next.day,next.minute).slice(11);
    for(const input of [field('date'),field('time')]){
      input.dispatchEvent(new Event('input',{bubbles:true}));
      input.dispatchEvent(new Event('change',{bubbles:true}));
    }
    refresh();
    field('time').focus();
  };
  function update(){
    clearTimeout(timer);
    timer=setTimeout(refresh,120);
  }
  dialog.addEventListener('input',e=>{
    if(e.target.matches('#post-time,#post-date,#post-zone,#composer-channels input'))update();
  });
  dialog.addEventListener('change',update);
  new MutationObserver(update).observe(dialog,{attributes:true,attributeFilter:['open']});
  new MutationObserver(update).observe(dialog.querySelector('#schedule-binding-status'),{childList:true});
}

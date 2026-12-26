import {appointmentDeliveries,journalRows,publicationRecordHref} from './publication-journal.js';
import {scheduleLocalTime} from './workflows/posting-schedules.mjs';
import {actionIcon,channelIconName} from './takt-icons.js';
import {effectiveText} from './variants.js';

const states={
  published:['published','Veröffentlicht','check-circle'],
  rejected:['failed','Abgelehnt','alert'],blocked:['failed','Blockiert','alert'],expired:['failed','Frist abgelaufen','clock'],
  unconfirmed:['pending','Unbestätigt','help'],processing:['pending','In Verarbeitung','clock'],
  uploaded:['other','Hochgeladen','video'],inbox:['other','Im TikTok-Postfach','inbox'],cancelled:['other','Storniert','x']
};
const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

// Only presentation data. Never feed these rows back into editing, export or scheduling.
export function calendarActivity(plan,snapshot,planned,{zone,channel,query,tag,status='all'}){
  if(!snapshot||snapshot.plannerState!==plan||status==='review')return planned;
  const {visible}=journalRows(plan,{...snapshot,channel,query,tag,dueAvailable:false});
  const events=[],delivered=appointmentDeliveries(visible);
  for(const row of visible){
    if(!Object.hasOwn(states,row.state)||!row.recordedAt)continue;
    const [kind,label,icon]=states[row.state];
    const matches=row.sourceMatches===true&&row.post?.channels.includes(row.channelId);
    if(status!=='all'&&kind!==status)continue;
    const local=scheduleLocalTime(row.recordedAt,zone);
    const title=matches?effectiveText(row.post,row.channelId)?.trim().split('\n')[0]||row.title:
      row.source==='manual'?row.title:row.targetLabel||row.channelName;
    events.push({status:'activity',channels:[row.channelId],calendarTime:{instant:row.recordedAt,local},
      activity:{kind,label:row.source==='manual'?'Manuell bestätigt':label,icon,title:title?.slice(0,140),
        channel:row.channelName,href:publicationRecordHref(row),previous:row.sourceMatches===false}});
  }
  if(!visible.length&&(!channel||channel==='all'))return planned;
  const remaining=[];
  for(const post of planned){
    const instant=Date.parse(post.calendarTime?.instant);
    const targets=post.channels.filter(id=>!channel||channel==='all'||id===channel);
    const pending=targets.filter(id=>!delivered(post.id,id,instant));
    if(!pending.length&&targets.length)continue;
    if(pending.length===post.channels.length||!pending.length){remaining.push(post);continue}
    // Only the card is narrowed. Editing, dragging, exporting and validation
    // must continue to refer to the complete, unchanged stored post.
    const text=pending.length===1 ? effectiveText(post,pending[0]) : post.text;
    const title=text?.trim().split('\n',1)[0] || post.title || 'Medienbeitrag';
    remaining.push({...post,calendarChannels:pending,calendarText:text??'',calendarTitle:title.slice(0,100)});
  }
  return [...remaining,...events].sort((a,b)=>a.calendarTime.instant.localeCompare(b.calendarTime.instant));
}

export function renderActivity(entry,mode='card'){
  const {kind,label,icon,title,channel,href,previous}=entry.activity;
  const time=entry.calendarTime.local.slice(11,16);
  const caption=[time,channel,label,title,previous?'Frühere Fassung':''].filter(Boolean).join(' · ');
  const action=href?`a href="${escape(href)}"`:'button type="button" data-calendar-journal';
  return `<${action} class="calendar-activity activity-${mode} activity-${kind}" title="${escape(caption)}" aria-label="${escape(caption)}">
    <span class="activity-time">${actionIcon(channelIconName(entry.channels[0]))}${escape(time)} <bdi>${escape(channel)}</bdi></span>
    <strong>${escape(title)}</strong>
    <span class="activity-state">${actionIcon(icon)}${escape(label)}${previous?' · Frühere Fassung':''}</span>
  </${href?'a':'button'}>`;
}

export function activitySummary(entries,snapshot,canShift=false){
  const counts=new Map();
  for(const entry of entries){
    const kind=entry.activity?.kind??'plan';
    counts.set(kind,(counts.get(kind)||0)+1);
  }
  const names={plan:counts.get('plan')===1?'Termin':'Termine',published:'Veröffentlicht',failed:'Fehlgeschlagen',pending:'Offen',other:'Sonstige'};
  const totals=Object.entries(names).filter(([id])=>counts.has(id)).map(([id,name])=>
    `<span class="activity-${id}"><b>${counts.get(id)}</b> ${name}</span>`).join('');
  const note=snapshot?.errors?.length||snapshot?.historyPartial||snapshot?.schedule?.hasMore?'Verlauf unvollständig':!snapshot?'Verlauf lädt …':'';
  return `<div class="activity-summary">${totals}${note?`<span role="status">${note}</span>`:''}
    <div class="activity-tools">
      ${canShift?`<button class="button quiet" type="button" data-action="date-shift" title="Termine verschieben">${actionIcon('calendar')}Termine verschieben</button>`:''}
      <button class="button quiet" type="button" data-calendar-journal>${actionIcon('list')}Verlauf</button></div></div>`;
}

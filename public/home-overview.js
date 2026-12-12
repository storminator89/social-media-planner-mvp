import {calendarPosts,planningStatus} from './calendar-model.js';
import {inspectScheduleBinding} from './workflows/posting-schedules.mjs';
import {displayTitle} from './model.js';
import {actionIcon} from './takt-icons.js';

// Read-only projection of confirmed planner data. No publication/status API calls.
export function homeOverview(state,now=new Date()){
 const upcoming=[],overdue=[],review=[];
 for(const post of calendarPosts(state.posts.filter(p=>p.status==='scheduled'),state.settings.timezone)){
  const needsReview=!!post.scheduleBinding&&inspectScheduleBinding(post,state.channels).state==='needs_review';
  const status=planningStatus(post,{needsReview,now});
  const item={...post,planningStatus:status};
  if(!post.calendarTime)review.push({...item,planningStatus:{kind:'review',label:'Termin prüfen'}});
  else (status.kind==='review'?review:status.kind==='past'?overdue:upcoming).push(item);
 }
 overdue.reverse();
 const drafts=state.posts.filter(p=>p.status==='draft').slice().sort((a,b)=>(b.updatedAt||'').localeCompare(a.updatedAt||'')||a.id.localeCompare(b.id));
 return {upcoming,overdue,review,drafts};
}
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function homeDeleteButton(id,title){
 const label=esc('„'+title+'“ aus Takt löschen');
 return `<button type="button" class="icon-button home-delete" data-home-delete="${esc(id)}" aria-label="${label}" title="Aus Takt löschen">${actionIcon('trash')}</button>`;
}

export function renderHomeOverview(state,now=new Date(),{available=true,expanded=new Set(),icon=actionIcon}={}){
 if(!available)return '<p class="home-unavailable" role="status">Planung nicht verfügbar. Lade die Seite erneut.</p>';
 const model=homeOverview(state,now),zone=state.settings.timezone;
 const [next,...upcoming]=model.upcoming;
 const channels=new Map(state.channels.map(channel=>[channel.id,channel.name]));
 const formatter=new Intl.DateTimeFormat('de-DE',{timeZone:zone,weekday:'short',day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'});
 const channelNames=post=>(post.channels||[]).map(id=>channels.get(id)||id).join(' · ');
 const postTitle=post=>post.title?.trim()||displayTitle(post);
 const row=post=>{
  const draft=post.status==='draft',instant=draft?post.updatedAt:post.calendarTime?.instant;
  const time=instant&&Number.isFinite(Date.parse(instant))
   ?`<time datetime="${esc(instant)}">${draft?'Bearbeitet ':''}${esc(formatter.format(new Date(instant)))}</time>`
   :draft?'Ohne Änderungsdatum':'Zeitangabe prüfen';
  const targets=channelNames(post),status=post.planningStatus;
  return `<li><button type="button" class="home-post" data-post-id="${esc(post.id)}">
    <span class="home-post-copy"><strong>${esc(postTitle(post))}</strong><small>${time}${targets?` <span>${esc(targets)}</span>`:''}</small></span>
    ${['past','review'].includes(status?.kind)?`<span class="home-post-status">${esc(status.label)}</span>`:icon('chevron-right')}
  </button>${status?.kind==='past'?homeDeleteButton(post.id,postTitle(post)):''}</li>`;
 };
 const section=({key,title,symbol,posts,view,link})=>{
  if(!posts.length)return '';
  const open=expanded.has(key),shown=open?posts:posts.slice(0,3);
  return `<section class="home-section home-section-${key}" aria-labelledby="home-${key}">
    <div class="home-section-head">
      <span class="home-section-icon" aria-hidden="true">${icon(symbol)}</span>
      <h2 id="home-${key}">${title}</h2>
      ${shown.length<posts.length?`<span class="home-count">${shown.length} von ${posts.length}</span>`:''}
    </div>
    <ul class="home-posts" id="home-posts-${key}">${shown.map(row).join('')}</ul>
    ${posts.length>3||view?`<div class="home-section-actions">
      ${posts.length>3?`<button type="button" class="button quiet home-expand" data-home-expand="${key}" aria-controls="home-posts-${key}" aria-expanded="${open}">${open?'Weniger anzeigen':`Alle ${posts.length} anzeigen`}</button>`:''}
      ${view?`<button type="button" class="button quiet" data-home-view="${view}">${link}${icon('chevron-right')}</button>`:''}
    </div>`:''}
  </section>`;
 };
 let feature='<div class="home-feature-content"><h2 id="home-next-post">Kein Termin geplant</h2></div><div class="home-feature-clock" aria-hidden="true"></div>';
 if(next){
  const instant=next.calendarTime.instant,date=new Date(instant),targets=channelNames(next);
  const day=new Intl.DateTimeFormat('de-DE',{timeZone:zone,dateStyle:'full'}).format(date);
  const clock=new Intl.DateTimeFormat('de-DE',{timeZone:zone,timeStyle:'short',hourCycle:'h23'}).format(date);
  feature=`<div class="home-feature-content">
    <p class="home-feature-label">${icon('calendar')}Nächster Termin</p>
    <h2 id="home-next-post">${esc(postTitle(next))}</h2>
    ${targets?`<p class="home-feature-channels">${esc(targets)}</p>`:''}
  </div>
  <div class="home-feature-clock">
    <time datetime="${esc(instant)}"><strong>${esc(clock)}</strong> <span>${esc(day)}</span></time>
    <span class="home-feature-zone">${esc(zone)}</span>
  </div>`;
 }
 const sections=[
  section({key:'review',title:'Termine prüfen',symbol:'clock',posts:model.review}),
  section({key:'upcoming',title:'Weitere Termine',symbol:'calendar',posts:upcoming}),
  section({key:'drafts',title:'Entwürfe',symbol:'file',posts:model.drafts,view:'drafts',link:'Entwürfe öffnen'}),
  section({key:'overdue',title:'Vergangene Termine',symbol:'clock',posts:model.overdue})
 ].join('');
 return `<div class="home-overview">
   <section class="home-feature${next?'':' home-feature-empty'}" aria-labelledby="home-next-post">
     ${feature}
     <div class="home-feature-actions">
       ${next?`<button type="button" class="button primary" data-post-id="${esc(next.id)}">Beitrag öffnen${icon('chevron-right')}</button>`:''}
       <button type="button" class="button ${next?'quiet':'subtle'}" data-home-view="calendar">${next?'Kalender':'Kalender öffnen'}${icon('chevron-right')}</button>
     </div>
   </section>
   <section id="home-actions" aria-labelledby="home-actions-title" hidden></section>
   ${sections?`<div class="home-sections">${sections}</div>`:''}
   <div class="home-shortcuts" role="group" aria-label="Schnellzugriff">
     <button type="button" class="button quiet" data-view="backlog">Inhaltsübersicht</button>
     <button type="button" class="button quiet" data-action="new-idea">${icon('plus')}Neue Idee</button>
   </div>
 </div>`;
}

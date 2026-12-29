import {escapeText as esc} from './html.js';
import {launchpad} from './launchpad.js';
import {calendarPosts,planningStatus} from './calendar-model.js';
import {inspectScheduleBinding} from './workflows/posting-schedules.mjs';
import {addDays, dateKey, displayTitle, zonedNow} from './model.js';
import {actionIcon,channelIconName} from './takt-icons.js';
import {proposalTime} from './plan-proposals.js';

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
export function homeDeleteButton(id,title){
 const label=esc('„'+title+'“ aus Takt löschen');
 return `<button type="button" class="icon-button home-delete" data-home-delete="${esc(id)}" aria-label="${label}" title="Aus Takt löschen">${actionIcon('trash')}</button>`;
}

// Seven civil days, starting in the planner's zone rather than the browser's.
// The marks represent scheduled items only, never publishing confirmations.
function nextWeek(model, zone, now) {
 const today=zonedNow(zone,now);
 const days=Array.from({length:7},(_,i)=>addDays(today,i));
 const names=new Intl.DateTimeFormat('de-DE',{weekday:'short'});
 const labels=new Intl.DateTimeFormat('de-DE',{dateStyle:'full'});
 const dates=new Intl.DateTimeFormat('de-DE',{day:'numeric',month:'short'});
 const counts=new Map();
 for(const post of [...model.upcoming,...model.review]){
  const key=post.calendarTime?.local.slice(0,10);
  if(key&&Date.parse(post.calendarTime.instant)>now.getTime())counts.set(key,(counts.get(key)||0)+1);
 }
 return `<div class="home-week" role="group" aria-label="Nächste sieben Tage">
   <div class="home-week-days">${days.map((day,index)=>{
     const key=dateKey(day),count=counts.get(key)||0;
     const title=labels.format(day)+(count?` · ${count} ${count===1?'Termin':'Termine'}`:'');
     return `<div class="rail-day" data-calendar-day="${key}">
       <button type="button" class="home-week-day" data-pick-day="${key}" data-short-date="${esc(dates.format(day))}" aria-label="${esc(title)} wählen" aria-pressed="false">
         <span>${index?esc(names.format(day).replace('.','')):'Heute'}</span><strong>${day.getDate()}</strong>
         <span class="home-week-marks" aria-hidden="true">${'<i></i>'.repeat(Math.min(3,count))}</span>
       </button>
       <button type="button" class="rail-open" data-open-day="${key}"${index?'':' aria-current="date"'} aria-label="${esc(title)} öffnen" title="${esc(title)} öffnen">${actionIcon('calendar')}</button>
     </div>`;
   }).join('')}</div>
 </div>`;
}

export function renderHomeOverview(state,now=new Date(),{available=true,expanded=new Set(),icon=actionIcon,series="",weekAction=""}={}){
 if(!available)return '<p class="home-unavailable" role="status">Planung nicht verfügbar. Lade die Seite erneut.</p>';
 const model=homeOverview(state,now),zone=state.settings.timezone;
 const [next,...upcoming]=model.upcoming;
 const channels=new Map(state.channels.map(channel=>[channel.id,channel.name]));
 const formatter=new Intl.DateTimeFormat('de-DE',{timeZone:zone,weekday:'short',day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'});
 const channelNames=post=>(post.channels||[]).map(id=>channels.get(id)||id).join(' · ');
 const postTitle=post=>post.title?.trim()||displayTitle(post);
 const thumbnail=post=>{
  const first=(post.channelMediaItems?.[post.channels?.[0]]||post.mediaItems)?.[0];
  const url=first?.url;
  const local=typeof url==='string'&&/^\/api\/planner\/media\/[A-Za-z0-9_-]+$/.test(url);
  const video=['video/mp4','video/webm'].includes(first?.type);
  if(!local)return `<span class="deck-thumb" aria-hidden="true">${icon(video?'video':'file')}</span>`;
  return video?`<span class="deck-thumb" data-poster-src="${esc(url)}" aria-label="Video" role="img">${icon('play')}</span>`
   :`<span class="deck-thumb"><img src="${esc(url)}" alt="" loading="lazy"></span>`;
 };
 const row=(post,index)=>{
  const draft=post.status==='draft',instant=draft?post.updatedAt:post.calendarTime?.instant;
  const time=instant&&Number.isFinite(Date.parse(instant))
   ?`<time datetime="${esc(instant)}">${draft?'Bearbeitet ':''}${esc(formatter.format(new Date(instant)))}</time>`
   :draft?'Ohne Änderungsdatum':'Zeitangabe prüfen';
  const targets=channelNames(post),status=post.planningStatus;
  if(draft)return `<li class="launch-draft">
    <button type="button" class="home-post" draggable="true" data-plan-draft="${esc(post.id)}" data-watch="${esc(post.id)}" aria-haspopup="dialog" title="Vorschau öffnen oder auf einen Tag ziehen">
      ${thumbnail(post)}
      <span class="home-post-copy"><strong>${esc(postTitle(post))}</strong><small>${time}</small></span>
      <span class="deck-networks"><b class="sr-only">${esc(targets)}</b>${(post.channels||[]).slice(0,4).map(id=>`<span data-network="${esc(id)}" title="${esc(channels.get(id)||id)}">${icon(channelIconName(id))}</span>`).join('')}</span>
    </button>
    <div class="draft-controls">
      <button type="button" class="draft-continue-link" data-post-id="${esc(post.id)}">${!next&&!index?'Weiterarbeiten':'Bearbeiten'}</button>
      <button type="button" data-fit-draft="${esc(post.id)}">${icon('calendar')}<span>Planen</span></button>
    </div>
  </li>`;
  return `<li><button type="button" class="home-post" data-post-id="${esc(post.id)}">
    ${thumbnail(post)}<span class="home-post-copy"><strong>${esc(postTitle(post))}</strong><small>${time}${targets?` <span>${esc(targets)}</span>`:''}</small></span>
    <span class="deck-networks" aria-hidden="true">${(post.channels||[]).slice(0,3).map(id=>`<span data-network="${esc(id)}">${icon(channelIconName(id))}</span>`).join('')}</span>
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
      ${key==='drafts'?series:''}
    </div>
    <ul class="home-posts" id="home-posts-${key}">${shown.map(row).join('')}</ul>
    ${posts.length>3||view?`<div class="home-section-actions">
      ${posts.length>3?`<button type="button" class="button quiet home-expand" data-home-expand="${key}" aria-controls="home-posts-${key}" aria-expanded="${open}">${open?'Weniger anzeigen':`Alle ${posts.length} anzeigen`}</button>`:''}
      ${view?`<button type="button" class="button quiet" data-home-view="${view}">${link}</button>`:''}
      ${key==='drafts'&&!next&&weekAction&&posts.some(post=>Date.parse(proposalTime(post,zone)?.instant)>now.getTime())?weekAction:''}
    </div>`:''}
  </section>`;
 };
 const targets=(next?.channels||[]).map(id=>`<span>${icon(channelIconName(id))}${esc(channels.get(id)||id)}</span>`).join('');
 const instant=next?.calendarTime.instant;
 const day=next&&new Intl.DateTimeFormat('de-DE',{timeZone:zone,dateStyle:'full'}).format(new Date(instant));
 const clock=next&&new Intl.DateTimeFormat('de-DE',{timeZone:zone,timeStyle:'short',hourCycle:'h23'}).format(new Date(instant));
 const feature=`<div class="deck-copy">
    <p class="deck-eyebrow">${icon('calendar')+(next?'Nächster Termin':'Deine Planung')}</p>
    <h2 id="home-next-post">${next?esc(postTitle(next)):'Kein Termin geplant'}</h2>
    ${next?`<div class="deck-time"><time datetime="${esc(instant)}"><strong>${esc(clock)}</strong> <span>${esc(zone)}</span> <span>${esc(day)}</span></time></div>`:'<div class="home-feature-clock" aria-hidden="true" hidden></div>'}
    ${targets?`<p class="deck-targets">${targets}</p>`:''}
  </div>`;
 const counts=[['calendar','Geplant',model.upcoming.length],['drafts','Entwürfe',model.drafts.length],['ideas','Ideen',state.posts.filter(p=>p.status==='idea').length]];
 const sections=[
  section({key:'review',title:'Termine prüfen',symbol:'clock',posts:model.review}),
  section({key:'drafts',title:'Entwürfe',symbol:'file',posts:model.drafts,view:'drafts',link:'Entwürfe öffnen'}),
  section({key:'upcoming',title:'Weitere Termine',symbol:'calendar',posts:upcoming}),
  section({key:'overdue',title:'Vergangene Termine',symbol:'clock',posts:model.overdue})
 ].join('');
 return `<div class="home-overview">
   ${launchpad(nextWeek(model,zone,now),zone)}
   <div class="landing-body${!state.posts.length?' first-run':''}">
   ${state.posts.length?'':`<section class="first-steps" aria-label="Erste Schritte">
     <button type="button" data-action="settings"><span>${icon('clock')}</span><span>Zeitzone<strong>${esc(zone)}</strong></span>${icon('chevron-right')}</button>
     <button type="button" data-setup-set><span>${icon('layers')}</span><span>Kanäle &amp; Signatur<strong data-set-title>Kanalset anlegen</strong></span>${icon('chevron-right')}</button>
     <button type="button" data-home-view="connections"><span>${icon('link')}</span><span>Verbindungen<strong>Konten verwalten</strong></span>${icon('chevron-right')}</button>
   </section>`}
   <section id="daily-home" aria-labelledby="daily-title">
     <header class="daily-heading">
       <h2 id="daily-title" tabindex="-1">Dein Briefing</h2>
       <time datetime="${dateKey(zonedNow(zone,now))}">${esc(new Intl.DateTimeFormat('de-DE',{timeZone:zone,weekday:'long',day:'numeric',month:'long'}).format(now))}</time>
     </header>
     <section id="morning-home" aria-label="Morgenbriefing" hidden></section>
     <section id="weekly-home" aria-label="KI-Wochenplan" hidden></section>
     <div id="daily-tasks" hidden></div>
     <section id="radar-home" aria-label="Autopilot und Content Radar" hidden></section>
   </section>
   ${next||!model.drafts.length?`<section class="deck-hero" aria-labelledby="home-next-post">
     ${feature}
     <div class="deck-actions">
       ${next?weekAction:''}
       ${next?`<button type="button" class="button primary" data-post-id="${esc(next.id)}">Beitrag öffnen</button>`:''}
       <button type="button" class="button subtle" ${next?`data-home-date="${esc(next.calendarTime.local.slice(0,10))}" `:''}data-home-view="calendar">${next?'Kalender':'Kalender öffnen'}</button>
     </div>
   </section>`:''}
   <section class="deck-week" aria-label="Übersicht">

     <div class="deck-metrics">${counts.map(([view,label,value])=>`<button type="button" ${view==='calendar'&&next?`data-home-date="${esc(next.calendarTime.local.slice(0,10))}" `:''}data-home-view="${view}"><strong>${value}</strong>${label}</button>`).join('')}</div>
   </section>
   <div class="deck-feed">
     <section id="delivery-watch" aria-label="Terminversand" hidden></section>
     <section id="home-actions" aria-labelledby="home-actions-title" hidden></section>
     ${sections?`<div class="home-sections">${sections}</div>`:''}
   </div>
   <div class="deck-launch" role="group" aria-label="Schnellzugriff">

     <button type="button" data-action="new-idea"><span>${icon('edit')}</span>Neue Idee</button>
     <a href="./studio.html"><span>${icon('video')}</span>Short erstellen</a>
     <button type="button" data-home-view="media"><span>${icon('folder')}</span>Medien</button>
     <button type="button" data-home-view="connections"><span>${icon('link')}</span>Verbindungen</button>
   </div>
   </div>
 </div>`;
}

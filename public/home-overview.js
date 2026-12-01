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
export function renderHomeOverview(state,now=new Date(),{available=true,expanded=new Set(),icon=actionIcon}={}){
 if(!available)return '<p class="home-unavailable" role="status">Planung nicht verfügbar. Lade die Seite erneut.</p>';
 const model=homeOverview(state,now),zone=state.settings.timezone;
 const formatter=new Intl.DateTimeFormat('de-DE',{timeZone:zone,weekday:'short',day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'});
 const today=new Intl.DateTimeFormat('de-DE',{timeZone:zone,dateStyle:'full'}).format(now);
 const channelNames=post=>(post.channels||[]).map(id=>state.channels.find(c=>c.id===id)?.name||id).join(' · ');
 const row=post=>{
  const draft=post.status==='draft',instant=draft?post.updatedAt:post.calendarTime?.instant;
  const time=instant&&Number.isFinite(Date.parse(instant))
   ?`<time datetime="${esc(instant)}">${draft?'Bearbeitet ':''}${esc(formatter.format(new Date(instant)))}</time>`
   :draft?'Ohne Änderungsdatum':'Zeitangabe prüfen';
  const channels=channelNames(post);
  return `<li><button type="button" class="home-post" data-post-id="${esc(post.id)}">
    <span class="home-post-copy"><strong>${esc((draft&&post.title?.trim())||displayTitle(post))}</strong><small>${time}${channels?` <span>${esc(channels)}</span>`:''}</small></span>
    ${draft?icon('chevron-right'):`<span class="home-post-status ${post.planningStatus.kind}">${esc(post.planningStatus.label)}</span>`}
  </button></li>`;
 };
 const section=({key,title,symbol,empty,view,link,illustrated=false})=>{
  const all=model[key],shown=expanded.has(key)?all:all.slice(0,5);
  return `<section class="home-section home-section-${key}" aria-labelledby="home-${key}">
    <div class="home-section-head">
      <span class="home-section-icon" aria-hidden="true">${icon(symbol)}</span>
      <h2 id="home-${key}">${title}</h2>
      ${all.length?`<span class="home-count">${shown.length<all.length?`${shown.length} von ${all.length}`:all.length}</span>`:''}
    </div>
    ${all.length?`<ul class="home-posts" id="home-posts-${key}">${shown.map(row).join('')}</ul>`:`<p class="home-empty">${empty}${illustrated?'<span class="takt-art takt-art--flow home-empty-art" aria-hidden="true"></span>':''}</p>`}
    ${all.length>5||view?`<div class="home-section-actions">
      ${all.length>5?`<button type="button" class="button quiet home-expand" data-home-expand="${key}" aria-controls="home-posts-${key}" aria-expanded="${expanded.has(key)}">${expanded.has(key)?'Weniger anzeigen':`Alle ${all.length} anzeigen`}</button>`:''}
      ${view?`<button type="button" class="button quiet home-link" data-home-view="${view}">${link}${icon('chevron-right')}</button>`:''}
    </div>`:''}
  </section>`;
 };
 return `<div class="home-overview">
   <div class="home-toolbar">
     <p><strong>${esc(today)}</strong><span>${esc(zone)}</span></p>
     <div class="home-toolbar-actions"><button type="button" class="button quiet" data-view="backlog">Inhaltsübersicht</button><button type="button" class="button subtle" data-action="new-idea">${icon('plus')}Neue Idee</button></div>
   </div>
   <div class="home-columns">
     <div>
       ${section({key:'upcoming',title:'Nächste Termine',symbol:'calendar',empty:'Keine Termine geplant.',view:'calendar',link:'Kalender öffnen',illustrated:true})}
       ${model.review.length?section({key:'review',title:'Termine prüfen',symbol:'clock'}):''}
     </div>
     <div>
       ${section({key:'drafts',title:'Entwürfe',symbol:'file',empty:'Keine Entwürfe.',view:'drafts',link:'Entwürfe öffnen'})}
       ${model.overdue.length?section({key:'overdue',title:'Vergangene Termine',symbol:'clock'}):''}
     </div>
   </div>
 </div>`;
}

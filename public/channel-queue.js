import {calendarPosts,planningStatus} from './calendar-model.js';
import {filterPosts,dateKey,displayTitle} from './model.js';
import {effectiveText} from './variants.js';
import {inspectScheduleBinding} from './workflows/posting-schedules.mjs';
import {actionIcon} from './takt-icons.js';

export const QUEUE_STATUSES=Object.freeze({planned:'Kommend',review:'Termin prüfen',draft:'Entwürfe',past:'Vergangen',all:'Alle Termine'});
const statusIcons={planned:'calendar',review:'alert',draft:'file',past:'clock',all:'list'};
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const emptyMessages={
  planned:'Keine kommenden Beiträge.',
  review:'Keine Termine zur Prüfung.',
  draft:'Keine Entwürfe.',
  past:'Keine vergangenen Termine.',
  all:'Keine geplanten Beiträge.'
};
const postCount=count=>`${count} ${count===1?'Beitrag':'Beiträge'}`;

// A civil display day, not a source-zone timestamp or a new posting time.
export function queueCalendarDay(value){
  if(typeof value!=='string'||!/^[1-9]\d{3}-\d{2}-\d{2}$/.test(value))return null;
  const day=new Date(`${value}T12:00`);
  return Number.isFinite(day.getTime())&&dateKey(day)===value?day:null;
}

// Drafts are sorted by edit time. Confirmed planning stays in chronological order.
export function channelQueue(state,{channel='all',query='',tag='',status='planned',now=new Date()}={}){
  if(!Object.hasOwn(QUEUE_STATUSES,status))throw Error('Ungültiger Queue-Filter.');
  const zone=state.settings.timezone;
  const rows=calendarPosts(filterPosts(state.posts,{channel,query,tag,status:'scheduled'}),zone).map(post=>({
    ...post,planningStatus:planningStatus(post,{now,needsReview:!!post.scheduleBinding&&inspectScheduleBinding(post,state.channels).state==='needs_review'})
  }));
  const drafts=filterPosts(state.posts,{channel,query,tag,status:'draft'});
  const counts={planned:0,review:0,draft:drafts.length,past:0,all:rows.length};
  for(const post of rows)counts[post.planningStatus.kind]++;
  return {
    channelName:channel==='all'?'Alle Planungsziele':state.channels.find(c=>c.id===channel)?.name||'Unbekanntes Planungsziel',
    zone,rows:status==='draft'
      ?drafts.sort((a,b)=>(b.updatedAt??'').localeCompare(a.updatedAt??'')||a.id.localeCompare(b.id))
      :rows.filter(post=>status==='all'||post.planningStatus.kind===status),
    counts,
    draftCount:filterPosts(state.posts,{channel,status:'draft'}).length
  };
}

function renderStatusFilters(status,counts){
  return `<fieldset class="queue-status-filters">
    <legend class="sr-only">Planungsstatus</legend>
    <div class="queue-status-tiles">
      ${Object.entries(QUEUE_STATUSES).map(([key,label])=>{
        const selected=status===key;
        // The active input also anchors focus after a dialog or calendar jump.
        return `<label class="queue-status-tile">
          <input type="radio" name="queue-status" id="${selected?'queue-status':'queue-status-'+key}" value="${key}"${selected?' checked':''} aria-label="${label}, ${postCount(counts[key])}">
          <span class="queue-status-label" aria-hidden="true">
            <span class="queue-status-title">${actionIcon(statusIcons[key])}<span>${label}</span></span>
            <span class="queue-status-count">${counts[key]}</span>
          </span>
        </label>`;
      }).join('')}
    </div>
  </fieldset>`;
}

function renderDraftRows(rows,channels,channel){
  const channelNames=new Map(channels.map(item=>[item.id,item.name]));
  return `<ul class="queue-draft-list" role="list">${rows.map(post=>{
    const text=effectiveText(post,channel).trim();
    const explicitTitle=post.title?.trim();
    const title=explicitTitle||displayTitle({...post,text});
    const preview=explicitTitle&&text!==title?text:'';
    const names=post.channels.map(id=>channelNames.get(id)??id).join(' · ')||'Ohne Kanal';
    const media=(post.channelMediaItems?.[channel]??post.mediaItems??[]).find(item=>
      item.type.startsWith('image/')&&/^[A-Za-z0-9_-]+$/.test(item.id??'')&&item.url===`/api/planner/media/${item.id}`
    );
    const tags=post.tags??[];
    return `<li class="queue-draft-row">
      <div class="queue-draft-content">
        ${media?`<img class="queue-draft-thumbnail" src="${esc(media.url)}" alt="" loading="lazy" decoding="async">`:''}
        <div class="queue-draft-copy"><strong>${esc(title)}</strong>
          ${preview?`<p>${esc(preview)}</p>`:''}
          <div class="queue-draft-context"><span>${esc(names)}</span>
            ${tags.length?`<ul class="queue-draft-labels" aria-label="Labels">${tags.map(tag=>`<li>${esc(tag)}</li>`).join('')}</ul>`:''}
          </div>
        </div>
      </div>
      <div class="queue-draft-actions">
        <button type="button" class="button quiet" data-post-id="${esc(post.id)}" aria-label="${esc(`Entwurf bearbeiten: ${title}`)}">${actionIcon('edit')}Bearbeiten</button>
        <button type="button" class="button primary queue-draft-plan" data-queue-plan-draft="${esc(post.id)}" aria-label="${esc(`Termin wählen: ${title}`)}">${actionIcon('calendar')}Termin wählen</button>
      </div>
    </li>`;
  }).join('')}</ul>`;
}

export function renderChannelQueue(state,{channel='all',query='',tag='',status='planned',now=new Date(),available=true,renderAgenda,actionsExpanded=false}={}){
  if(!available)return '<p class="queue-unavailable" role="status">Planung nicht verfügbar. Bitte lade die Seite neu.</p>';
  const {channelName,zone,rows,counts}=channelQueue(state,{channel,query,tag,status,now});
  const filtered=!!query||!!tag;
  const draftView=status==='draft';
  const suggestionsPaused=channel!=='all'&&state.channels.some(item=>item.id===channel&&item.postingSchedule?.paused===true);
  const canSwap=!draftView&&channel!=='all'&&rows.filter(post=>queueSwapEligible(state,post,channel,now)).length>=2;
  const draftManager=`<button type="button" class="button subtle queue-draft-shortcut" data-action="queue-drafts">${actionIcon('file')}Entwürfe verwalten</button>`;
  const context=[channel!=='all'?esc(channelName):'',draftView?'':esc(zone)].filter(Boolean).join(' · ');
  const empty=filtered||(draftView&&channel!=='all')?(draftView?'Keine passenden Entwürfe.':'Keine passenden Beiträge.'):emptyMessages[status];
  return `<section class="channel-queue${draftView?' channel-queue-drafts':''}" aria-label="Planung">
    <header class="channel-queue-controls">
      ${renderStatusFilters(status,counts)}
      <div class="channel-queue-tools">${draftView?draftManager:`
        <details class="ui-disclosure channel-queue-actions" data-ui-actions="queue" ${actionsExpanded?'open':''}><summary>${actionIcon('more')}Aktionen${actionIcon('chevron-down')}</summary><div class="ui-disclosure-body">
          ${canSwap?`<button type="button" class="button subtle" data-action="queue-swap">${actionIcon('refresh')}Termine tauschen</button>`:''}
          ${rows.length?`<button type="button" class="button subtle" data-action="return-drafts">${actionIcon('undo')}Als Entwürfe speichern</button>`:''}
          ${queueReflowAvailable(state,channel,now)?`<button type="button" class="button subtle" data-action="queue-reflow" aria-label="Gesamte Kanal-Queue neu einplanen">${actionIcon('calendar')}Neu einplanen</button>`:''}
          <button type="button" class="button subtle" data-action="queue-times">${actionIcon('clock')}Posting-Zeiten</button>
          ${draftManager}
        </div></details>`}
      </div>
    </header>
    ${context||suggestionsPaused||filtered?`<div class="queue-context">
      ${context?`<p>${context}</p>`:''}
      ${suggestionsPaused?`<span class="queue-paused" role="status">${actionIcon('pause')}Vorschläge pausiert</span>`:''}
      ${filtered?`<span class="sr-only" role="status">${postCount(rows.length)}</span><button type="button" class="button quiet" data-action="queue-clear">${actionIcon('x')}Suche &amp; Labels zurücksetzen</button>`:''}
    </div>`:''}
    ${rows.length?(draftView?renderDraftRows(rows,state.channels,channel):renderAgenda(rows)):`<div class="queue-empty">${actionIcon(draftView?'file':'calendar')}<p>${empty}</p></div>`}
  </section>`;
}

// Availability only. The canonical adapter validates the complete affected prefix.
export function queuePriorityAvailable(state,post,channel,now=Date.now()){
  if(channel==='all'||post?.status!=='scheduled'||post.channels.length!==1||post.channels[0]!==channel||!post.scheduleBinding||!post.scheduledInstant||Date.parse(post.scheduledInstant)<=now)return false;
  if(!Number.isFinite(Date.parse(post.scheduledInstant))||inspectScheduleBinding(post,state.channels).state!=='current')return false;
  return state.posts.some(other=>other.id!==post.id&&other.scheduleBinding&&other.channels.includes(channel)&&Date.parse(other.scheduledInstant)>now&&Date.parse(other.scheduledInstant)<Date.parse(post.scheduledInstant));
}

// Availability is intentionally independent of search/labels and review status.
// The canonical workflow validates every future bound row, including hidden ones.
export function queueReflowAvailable(state,channel,now=new Date()){
  return channel!=='all'&&state.posts.some(post=>post.status==='scheduled'&&post.scheduleBinding&&post.channels.includes(channel)&&Number.isFinite(Date.parse(post.scheduledInstant))&&Date.parse(post.scheduledInstant)>Number(now));
}

export function queueSwapEligible(state,post,channel,now=Date.now()){
  const target=state.channels.find(item=>item.id===channel);
  return !!(channel!=='all'&&target?.enabled===true&&!target.postingSchedule?.paused&&post?.status==='scheduled'&&post.channels?.length===1&&post.channels[0]===channel&&post.scheduleBinding&&Number.isFinite(Date.parse(post.scheduledInstant))&&Date.parse(post.scheduledInstant)>Number(now)&&inspectScheduleBinding(post,state.channels).state==='current');
}

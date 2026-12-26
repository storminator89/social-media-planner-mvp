import {calendarPosts,planningStatus} from './calendar-model.js';
import {filterPosts,dateKey,displayTitle} from './model.js';
import {effectiveText} from './variants.js';
import {inspectScheduleBinding} from './workflows/posting-schedules.mjs';
import {actionIcon} from './takt-icons.js';
import {queueDestinationMatch} from './queue-delivery.js';

export const QUEUE_STATUSES=Object.freeze({planned:'Kommend',review:'Termin prüfen',draft:'Entwürfe',past:'Vergangen',all:'Alle Termine'});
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
export function channelQueue(state,{channel='all',query='',tag='',status='planned',now=new Date(),journal}={}){
  if(!Object.hasOwn(QUEUE_STATUSES,status))throw Error('Ungültiger Queue-Filter.');
  const zone=state.settings.timezone;
  const matchesDestination=journal?.plannerState===state?queueDestinationMatch(journal,channel,query):null;
  const filters={channel,query,tag,matchesDestination};
  const rows=calendarPosts(filterPosts(state.posts,{...filters,status:'scheduled'}),zone).map(post=>({
    ...post,planningStatus:planningStatus(post,{now,needsReview:!!post.scheduleBinding&&inspectScheduleBinding(post,state.channels).state==='needs_review'})
  }));
  const drafts=filterPosts(state.posts,{...filters,status:'draft'});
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
  return `<select class="queue-filter-select" name="queue-status" id="queue-status" aria-label="Planungsstatus">
    ${Object.entries(QUEUE_STATUSES).map(([key,label])=>`<option value="${key}"${status===key?' selected':''}>${label} · ${counts[key]}</option>`).join('')}
  </select>`;
}

export function renderQueueDeliveryGroup(post,content){
  return content?`<div class="queue-delivery-actions" role="group" aria-label="Versandkanäle" data-queue-delivery-post="${esc(post.id)}">${content}</div>`:'';
}

function renderDraftRows(rows,channels,channel,renderDelivery){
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
    const delivery=renderQueueDeliveryGroup(post,renderDelivery(post));
    return `<li class="queue-draft-row">
      <div class="queue-draft-content">
        ${media?`<img class="queue-draft-thumbnail" src="${esc(media.url)}" alt="" loading="lazy" decoding="async">`:''}
        <div class="queue-draft-copy">
          <button type="button" class="queue-post-title" data-post-id="${esc(post.id)}" aria-label="${esc(`${title} bearbeiten`)}"><span>${esc(title)}</span>${actionIcon('edit')}</button>
          ${preview?`<p>${esc(preview)}</p>`:''}
          <div class="queue-draft-context">${delivery?'':`<span>${esc(names)}</span>`}
            ${tags.length?`<ul class="queue-draft-labels" aria-label="Labels">${tags.map(tag=>`<li>${esc(tag)}</li>`).join('')}</ul>`:''}
          </div>
        </div>
      </div>
      <div class="queue-draft-actions">
        <button type="button" class="button primary queue-draft-plan" data-queue-plan-draft="${esc(post.id)}" aria-label="${esc(`Termin wählen: ${title}`)}">${actionIcon('calendar')}Termin wählen</button>
      </div>
      ${delivery}
    </li>`;
  }).join('')}</ul>`;
}

export function renderChannelQueue(state,{channel='all',query='',tag='',status='planned',now=new Date(),available=true,journal,
  renderAgenda,renderDelivery=()=>'',actionsExpanded=false,modeControls=''}={}){
  if(!available)return '<p class="queue-unavailable" role="status">Planung nicht verfügbar. Bitte lade die Seite neu.</p>';
  const {channelName,zone,rows,counts}=channelQueue(state,{channel,query,tag,status,now,journal});
  const filtered=!!query||!!tag;
  const draftView=status==='draft';
  const suggestionsPaused=channel!=='all'&&state.channels.some(item=>item.id===channel&&item.postingSchedule?.paused===true);
  const canSwap=!draftView&&channel!=='all'&&rows.filter(post=>queueSwapEligible(state,post,channel,now)).length>=2;
  const draftManager=`<button type="button" class="button subtle" data-action="queue-drafts">${actionIcon('file')}Entwürfe verwalten</button>`;
  const fillSlots=counts.draft?`<button type="button" class="button subtle" data-action="fill-draft-slots">${actionIcon('calendar')}Freie Termine füllen</button>`:'';
  const offerTimes=status==='planned'&&!rows.length&&!filtered&&!counts.draft;
  const timesAction=`<button type="button" class="button subtle" data-action="queue-times">${actionIcon('clock')}Posting-Zeiten</button>`;
  const clearFilters=filtered?`<button type="button" class="button ${rows.length?'subtle':'primary'}" data-action="queue-clear">${actionIcon('x')}Suche &amp; Labels zurücksetzen</button>`:'';
  const context=[channel!=='all'?esc(channelName):'',draftView?'':esc(zone)].filter(Boolean).join(' · ');
  const empty=filtered||(draftView&&channel!=='all')?(draftView?'Keine passenden Entwürfe.':'Keine passenden Beiträge.'):emptyMessages[status];
  return `<section class="channel-queue${draftView?' channel-queue-drafts':''}" aria-label="Planung">
    <header class="queue-toolbar channel-queue-controls">
      ${modeControls}
      <div class="queue-toolbar-actions">
        ${context?`<span class="queue-context">${context}</span>`:''}
        ${renderStatusFilters(status,counts)}
        ${rows.length?fillSlots:''}
        <details class="ui-disclosure channel-queue-actions" data-ui-actions="queue" ${actionsExpanded?'open':''}><summary>Aktionen${actionIcon('chevron-down')}</summary><div class="ui-disclosure-body">
          ${canSwap?`<button type="button" class="button subtle" data-action="queue-swap">${actionIcon('refresh')}Termine tauschen</button>`:''}
          ${!draftView&&rows.length?`<button type="button" class="button subtle" data-action="return-drafts">${actionIcon('undo')}Als Entwürfe speichern</button>`:''}
          ${!draftView&&queueReflowAvailable(state,channel,now)?`<button type="button" class="button subtle" data-action="queue-reflow" aria-label="Gesamte Kanal-Queue neu einplanen">${actionIcon('calendar')}Neu einplanen</button>`:''}
          ${!draftView&&!offerTimes?timesAction:''}
          ${draftManager}
          ${rows.length?clearFilters:''}
        </div></details>
      </div>
    </header>
    ${suggestionsPaused?`<p class="queue-paused" role="status">${actionIcon('pause')}Vorschläge pausiert</p>`:''}
    ${filtered?`<span class="sr-only" role="status">${postCount(rows.length)}</span>`:''}
    ${rows.length?(draftView?renderDraftRows(rows,state.channels,channel,renderDelivery):renderAgenda(rows,{renderDelivery})):`<div class="queue-empty">${actionIcon(draftView?'file':'calendar')}<p>${empty}</p>${offerTimes?timesAction:fillSlots}${clearFilters}</div>`}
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

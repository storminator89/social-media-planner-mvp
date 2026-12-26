import {LIMITS as plannerLimits} from './data-client/domain.mjs';
import {addDays, dateKey, zonedNow} from './model.js';
import {scheduleLocalTime} from './workflows/posting-schedules.mjs';
import {publicationRecords, publicationRecordHref} from './publication-journal.js';
import {manualPublicationURL} from './manual-publication.js';
import {draftProjection} from './draft-viewer.js';
import {actionIcon as icon, channelIconName} from './takt-icons.js';

const escape = value => String(value ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pageSize = 3;

// Match only one confirmed variant. A link, a successful upload or the current
// contents of a changed post alone are never evidence of what was published.
function variant(plan, receipt, post) {
  if (receipt.state !== 'published' || receipt.source === 'manual' || receipt.sourceMatches !== true ||
      !post || !['scheduled','draft'].includes(post.status) || !post.channels.includes(receipt.channelId)) return null;
  const channel=plan.channels.find(c=>c.id===receipt.channelId);
  if (!channel || channel.enabled===false || (channel.platform??channel.id)!==receipt.provider) return null;
  try {
    const {text,media,missing}=draftProjection(post,receipt.channelId);
    return missing || (!text?.trim() && !media.length) ? null : {text,media};
  } catch {
    // A bad or no longer available attachment must not break the rest of Home.
    return null;
  }
}

export function reusePublication(plan,recap,row) {
  if (!recap || recap.plan!==plan || !recap.items.includes(row) || !row.preview || plan.posts.length>=plannerLimits.posts) return null;
  const post=plan.posts.find(p=>p.id===row.receipt.postId);
  const current=variant(plan,row.receipt,post);
  if(!current || current.text!==row.preview.text || JSON.stringify(current.media)!==JSON.stringify(row.preview.media))return null;
  // Whitelist the editable content. No identity, approval, destination account,
  // other channel variants, workspace or old date may follow this draft.
  return {channels:[row.receipt.channelId],timeZone:plan.settings.timezone,
    seed:{text:current.text},reuse:{mediaItems:structuredClone(current.media),tags:[...(post.tags??[])],title:post.title??''}};
}

export function publicationWeek(plan,journal,now) {
  if(journal?.phase!=='ready' || journal.plannerState!==plan || !Number.isFinite(now))return null;
  const zone=plan.settings.timezone;
  const today=zonedNow(zone,new Date(now));
  today.setHours(12,0,0,0);
  const weekday=new Intl.DateTimeFormat('de-DE',{weekday:'short'});
  const date=new Intl.DateTimeFormat('de-DE',{weekday:'long',day:'numeric',month:'long'});
  const days=Array.from({length:7},(_,i)=>{
    const day=addDays(today,i-6);
    return {key:dateKey(day),name:i===6?'Heute':weekday.format(day).replace('.',''),label:date.format(day),count:0};
  });
  const posts=new Map(plan.posts.map(p=>[p.id,p]));
  const channels=new Map(plan.channels.map(c=>[c.id,c]));
  const items=[];
  for(const receipt of publicationRecords(journal)){
    const {state,channelId,recordedAt,postId,source,targetLabel,sourceMatches}=receipt;
    const channel=channels.get(channelId);
    if(state!=='published' || !channel || channel.enabled===false || !Number.isFinite(Date.parse(recordedAt)) || Date.parse(recordedAt)>now)continue;
    const local=scheduleLocalTime(recordedAt,zone);
    const day=days.find(d=>d.key===local.slice(0,10));
    if(!day)continue;
    const post=posts.get(postId);
    const preview=variant(plan,receipt,post);
    const manual=source==='manual';
    let original=null;
    if(manual && receipt.url){
      try{original=manualPublicationURL(receipt.url)}catch{/* Show the record without an unsafe link. */}
    }
    const title=(preview && (post.title?.trim() || preview.text?.trim().split('\n',1)[0] || preview.media[0]?.name)) ||
      targetLabel || (manual?'Manuelle Veröffentlichung':'Veröffentlichung');
    items.push({day:day.key,time:local.slice(11,16),channel,receipt,preview,
      title,manual,original,href:publicationRecordHref(receipt),previous:sourceMatches===false});
    day.count++;
  }
  items.sort((a,b)=>Date.parse(b.receipt.recordedAt)-Date.parse(a.receipt.recordedAt));
  return items.length?{plan,days,items}:null;
}

function thumbnail(media) {
  const first=media?.[0];
  if(!first)return '';
  return first.type.startsWith('video/')?
    `<span class="recap-thumb" data-poster-src="${escape(first.url)}">${icon('play')}</span>`:
    `<img class="recap-thumb" src="${escape(first.url)}" alt="" loading="lazy">`;
}

function card(item,index,today,limitReached) {
  const {channel,receipt,day,time,title,preview,original,href,previous,manual}=item;
  const label=day===today?'Heute':day.slice(8)+'.'+day.slice(5,7)+'.';
  const date=label+' · '+time;
  const target=receipt.targetLabel!==title?receipt.targetLabel:null;
  const details=[channel.name,target,manual?'Manuell bestätigt':'',previous?'Frühere Fassung':''].filter(Boolean).join(' · ');
  const badge=`<span class="recap-mark" data-network="${escape(channel.platform??channel.id)}">${icon(channelIconName(channel.platform??channel.id))}</span>`;
  const heading=`<span class="recap-face">${thumbnail(preview?.media)}${badge}</span>
    <span class="recap-caption"><strong>${escape(title.slice(0,160))}</strong><span>${escape(details)}</span></span>
    <time datetime="${escape(receipt.recordedAt)}">${escape(date)}</time>`;
  const link=href?`<a href="${escape(href)}">${icon('eye')}Beleg</a>`:original?
    `<a href="${escape(original)}" target="_blank" rel="noopener noreferrer">${icon('link')}Original</a>`:
    `<button type="button" data-home-journal>${icon('list')}Verlauf</button>`;
  const actions=`<div class="recap-buttons">${link}
    <button type="button" data-open-day="${day}">${icon('calendar')}Kalender</button>
    ${preview?`<button type="button" data-reuse-publication="${index}"${limitReached?' disabled':''}>${icon('copy')}${limitReached?'Beitragslimit erreicht':'Als Entwurf öffnen'}</button>`:''}
  </div>`;
  if(!preview)return `<li><div class="recap-row">${heading}</div>${actions}</li>`;
  return `<li><details name="recap-preview">
    <summary class="recap-row">${heading}${icon('chevron-down')}</summary>
    <div class="recap-content">
      ${preview.media.length?`<div class="recap-assets" tabindex="0" role="group" aria-label="Medien">${preview.media.map(m=>m.type.startsWith('video/')?
        `<video controls playsinline preload="none" src="${escape(m.url)}" aria-label="${escape(m.alt||m.name)}"></video>`:
        `<img loading="lazy" src="${escape(m.url)}" alt="${escape(m.alt||m.name)}">`).join('')}</div>`:''}
      ${preview.text?`<p tabindex="0">${escape(preview.text)}</p>`:''}
    </div>${actions}
  </details></li>`;
}

export function renderPublicationWeek(recap,selected='',expanded=false) {
  if(!recap)return '';
  const {days,items,plan}=recap;
  const rows=items.map((item,index)=>({item,index})).filter(({item})=>!selected||item.day===selected);
  const shown=expanded?rows:rows.slice(0,pageSize);
  return `<section class="recap" aria-labelledby="recap-label">
    <div class="recap-overview">
      <h3 id="recap-label">${icon('check-circle')}Veröffentlicht</h3>
      <button type="button" class="recap-total" data-recap-day="" aria-pressed="${!selected}"><strong>${items.length}</strong> in 7 Tagen</button>
      <div class="recap-days" role="group" aria-label="Veröffentlichungen nach Tag">
        ${days.map(({key,name,label,count})=>`<button type="button" data-recap-day="${key}" aria-label="${escape(label)} · ${count} ${count===1?'Veröffentlichung':'Veröffentlichungen'}" aria-pressed="${selected===key}"${count?'':' disabled'}>
          <span>${escape(name)}</span><b>${count||'–'}</b></button>`).join('')}
      </div>
    </div>
    <div class="recap-feed">
      <span class="sr-only" role="status">${shown.length} von ${rows.length} Veröffentlichungen</span>
      <ul id="recap-list">${shown.map(({item,index})=>card(item,index,days[6].key,plan.posts.length>=plannerLimits.posts)).join('')}</ul>
      ${rows.length>pageSize?`<button type="button" data-recap-more aria-expanded="${expanded}" aria-controls="recap-list">${expanded?'Weniger anzeigen':'Alle '+rows.length+' anzeigen'} ${icon(expanded?'chevron-up':'chevron-down')}</button>`:''}
    </div>
  </section>`;
}

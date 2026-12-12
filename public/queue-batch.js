import {actionIcon} from './takt-icons.js';
import {createBatchSession} from './queue-batch-session.js';
import {previewMetaSlot,approveMetaSlot} from './queue-batch-meta.js';
import {previewSocialSlot,approveSocialSlot} from './queue-batch-social.js';

const names={facebook:'Facebook',instagram:'Instagram',linkedin:'LinkedIn',threads:'Threads'};
const meta=item=>item.provider==='facebook'||item.provider==='instagram';
const esc=value=>String(value??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[ch]);
const states={
  loading:'Wird geprüft …',ready:'',saving:'Wird geplant …',skipped:'Abgewählt',
  scheduled:'Versand geplant',blocked:'Termin nicht freigegeben',unconfirmed:'Ausgang offen'
};

export function batchShortcut(items){
  if(items.length<2)return '';
  return `<button type="button" class="batch-shortcut" data-queue-batch="${esc(items[0].postId)}" data-revision="${items[0].revision}" aria-haspopup="dialog" aria-controls="batch-schedule">
    ${actionIcon('layers')}<span>${items.length} Kanäle gemeinsam prüfen</span>${actionIcon('chevron-right')}</button>`;
}

function mediaPreview(media){
  if(!media)return '';
  const src=esc(media.url);
  const preview=media.type==='video/mp4'
    ?`<video controls playsinline preload="metadata" src="${src}" aria-label="${esc(media.name)}"></video>`
    :`<img alt="${esc(media.alt)}" src="${src}">`;
  return `<details class="batch-media"><summary>${actionIcon(media.type==='video/mp4'?'video':'image')}<bdi>${esc(media.name)}</bdi>${actionIcon('chevron-down')}</summary>${preview}</details>`;
}

function textPreview(text){
  if(!text)return '';
  const copy=`<p class="batch-copy" dir="auto">${esc(text)}</p>`;
  if(text.length<=220&&text.split('\n').length<=4)return copy;
  const excerpt=[...text.trim().replace(/\s+/gu,' ')].slice(0,86).join('');
  return `<details class="batch-long"><summary><bdi>${esc(excerpt)}…</bdi><span>Beitragstext</span>${actionIcon('chevron-down')}</summary>${copy}</details>`;
}

function previewRow({provider,media,text}){
  return `<li data-batch-row="${provider}" data-state="loading">
    <label class="batch-account">${actionIcon(provider)}
      <span><strong>${names[provider]}</strong><bdi data-target></bdi></span>
      <input type="checkbox" data-batch-choice="${provider}" disabled>
    </label>
    <div class="batch-preview">
      ${textPreview(text)}
      ${mediaPreview(media)}
    </div>
    <div class="batch-outcome"><span data-message></span><a hidden>Beleg öffnen ${actionIcon('chevron-right')}</a></div>
  </li>`;
}

function appointment({scheduledAt,timezone}){
  const time=new Date(scheduledAt);
  const format=options=>new Intl.DateTimeFormat('de-DE',{timeZone:timezone,...options}).format(time);
  return `<time datetime="${esc(scheduledAt)}" title="${esc(timezone)}">${actionIcon('calendar')}
    <span>${esc(format({day:'numeric',month:'short',year:'numeric'}))} · ${esc(format({hour:'2-digit',minute:'2-digit',timeZoneName:'short'}))}</span></time>`;
}

export function openBatchSchedule(dialog,items,{current,onClose}){
  if(dialog.open||items.length<2||!current())return;
  dialog.innerHTML=`<header>
    <div><h2 id="batch-title" tabindex="-1" autofocus>Terminfreigabe</h2>${appointment(items[0])}</div>
    <button type="button" id="batch-close" class="icon-button" aria-label="Schließen">${actionIcon('x')}</button>
  </header>
  <ul role="list" aria-label="Kanäle">${items.map(previewRow).join('')}</ul>
  <footer><span id="batch-count" role="status" aria-live="polite"></span>
    <button type="button" id="batch-approve" class="button primary" disabled>${actionIcon('calendar')}<span>Termin freigeben</span></button>
    <button type="button" id="batch-finish" class="button subtle" hidden>${actionIcon('check')}Zur Queue</button>
  </footer>`;
  const find=selector=>dialog.querySelector(selector);
  const close=find('#batch-close'),confirm=find('#batch-approve'),finish=find('#batch-finish');
  const controls=[...dialog.querySelectorAll('[data-batch-row]')].map(row=>({
    row,box:row.querySelector('input'),label:row.querySelector('[data-target]'),
    message:row.querySelector('[data-message]'),link:row.querySelector('a')
  }));
  let saving=false,committed=false;
  const session=createBatchSession(items,{
    current,preview:(item,options)=>(meta(item)?previewMetaSlot:previewSocialSlot)(item,options),
    approve:(item,review,options)=>(meta(item)?approveMetaSlot:approveSocialSlot)(item,review,options),
    onChange({phase,rows}){
      const done=phase==='done';
      saving=phase==='saving';
      const selected=rows.filter(row=>row.selected).length;
      const scheduled=rows.filter(row=>row.state==='scheduled').length;
      const unknown=rows.filter(row=>row.state==='unconfirmed').length;
      const summary=unknown?scheduled+' von '+selected+' bestätigt · '+unknown+' offen':scheduled+' von '+selected+' geplant';
      const checked=rows.filter(row=>row.state!=='loading').length;
      for(const [index,{state,targetLabel,selected,message,href}] of rows.entries()){
        const {row,box,label,message:note,link}=controls[index];
        row.dataset.state=state;
        if(saving||state==='blocked')row.querySelector('video')?.pause();
        box.disabled=phase!=='ready'||state!=='ready';
        box.checked=selected;
        box.hidden=done||saving||state==='blocked';
        label.textContent=targetLabel||'';
        note.textContent=message||states[state];
        link.hidden=!done||!href;
        if(!link.hidden)link.href=href;
      }
      close.disabled=saving;
      confirm.disabled=phase!=='ready'||selected===0;
      confirm.hidden=done;
      finish.hidden=!done;
      find('#batch-count').textContent=phase==='loading'?checked+' von '+rows.length+' geprüft':
        done?summary:saving?'Freigabe läuft …':
        selected?selected+' von '+rows.length+' ausgewählt':'Keine Auswahl';
      if(done&&!committed){
        committed=true;
        finish.focus({preventScroll:true});
        find('ul').scrollTop=0;
      }
    }
  });
  const listeners=new AbortController();
  const options={signal:listeners.signal};
  for(const video of dialog.querySelectorAll('video')){
    const details=video.closest('details');
    details.addEventListener('toggle',()=>{if(!details.open)video.pause();},options);
  }
  for(const {box} of controls)box.addEventListener('change',()=>session.choose(box.dataset.batchChoice,box.checked),options);
  const leave=()=>{if(!saving)dialog.close();};
  close.addEventListener('click',leave,options);
  finish.addEventListener('click',leave,options);
  dialog.addEventListener('cancel',event=>{if(saving)event.preventDefault();},options);
  dialog.addEventListener('close',()=>{
    listeners.abort();
    session.close();
    dialog.replaceChildren();
    onClose(committed);
  },{once:true});
  window.addEventListener('focus',session.recheck,options);
  confirm.addEventListener('click',()=>{
    if(saving||confirm.disabled||document.hidden||!dialog.open)return;
    void session.confirm();
  },options);
  dialog.showModal();
  void session.start();
}

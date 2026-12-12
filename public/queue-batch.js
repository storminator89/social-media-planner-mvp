import {actionIcon} from './takt-icons.js';
import {createBatchSession,validBatchItems} from './queue-batch-session.js';
import {previewMetaSlot,approveMetaSlot,previewMetaNow,publishMetaNow} from './queue-batch-meta.js';
import {previewSocialSlot,approveSocialSlot,previewSocialNow,publishSocialNow} from './queue-batch-social.js';
import {readBatchBoards,previewPinSlot,approvePinSlot,previewPinNow,publishPinNow} from './queue-batch-pinterest.js';

const names={facebook:'Facebook',instagram:'Instagram',linkedin:'LinkedIn · Persönliches Profil',threads:'Threads',pinterest:'Pinterest'};
const meta=item=>item.provider==='facebook'||item.provider==='instagram';
const esc=value=>String(value??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[ch]);
const states={
  loading:'Wird geprüft …',choose:'',ready:'',saving:'Wird geplant …',skipped:'Abgewählt',
  scheduled:'Versand geplant',blocked:'Termin nicht freigegeben',unconfirmed:'Ausgang offen',
  published:'Veröffentlicht',processing:'In Verarbeitung · Noch nicht veröffentlicht'
};

export function batchShortcut(items){
  if(!validBatchItems(items,'schedule'))return '';
  return `<button type="button" class="batch-shortcut" data-queue-batch="${esc(items[0].postId)}" data-revision="${items[0].revision}" aria-haspopup="dialog" aria-controls="batch-schedule">
    ${actionIcon('layers')}<span>${items.length} Kanäle gemeinsam prüfen</span>${actionIcon('chevron-right')}</button>`;
}

export function immediateShortcut(items){
  if(!validBatchItems(items,'immediate'))return '';
  return `<button type="button" class="batch-shortcut" data-queue-now="${esc(items[0].postId)}" data-revision="${items[0].revision}" aria-haspopup="dialog" aria-controls="batch-schedule">
    ${actionIcon('send')}<span>Sofortversand für ${items.length} Kanäle prüfen</span>${actionIcon('chevron-right')}</button>`;
}

function resultSummary(rows,selected,immediate){
  const count=state=>rows.filter(row=>row.state===state&&row.selected).length;
  const unknown=count('unconfirmed');
  if(!immediate){
    const scheduled=count('scheduled');
    return unknown?scheduled+' von '+selected+' bestätigt · '+unknown+' offen':scheduled+' von '+selected+' geplant';
  }
  const processing=count('processing'),blocked=count('blocked');
  return [count('published')+' von '+selected+' veröffentlicht',processing&&processing+' in Verarbeitung',
    unknown&&unknown+' offen',blocked&&blocked+' blockiert'].filter(Boolean).join(' · ');
}

function mediaPreview(media,showAlt){
  if(!media)return '';
  const src=esc(media.url);
  const preview=media.type==='video/mp4'
    ?`<video controls playsinline preload="metadata" src="${src}" aria-label="${esc(media.name)}"></video>`
    :`<img alt="${esc(media.alt)}" src="${src}">`;
  const alt=showAlt&&media.alt?`<p class="batch-alt"><strong>Alt-Text</strong> <bdi>${esc(media.alt)}</bdi></p>`:'';
  return `<details class="batch-media"><summary>${actionIcon(media.type==='video/mp4'?'video':'image')}<bdi>${esc(media.name)}</bdi>${actionIcon('chevron-down')}</summary>${preview}${alt}</details>`;
}

function textPreview(text){
  if(!text)return '';
  const copy=`<p class="batch-copy" dir="auto">${esc(text)}</p>`;
  if(text.length<=220&&text.split('\n').length<=4)return copy;
  const excerpt=[...text.trim().replace(/\s+/gu,' ')].slice(0,86).join('');
  return `<details class="batch-long"><summary><bdi>${esc(excerpt)}…</bdi><span>Beitragstext</span>${actionIcon('chevron-down')}</summary>${copy}</details>`;
}

function boardPicker(){
  return `<div class="batch-pin" hidden>
    <select id="batch-pin-board" aria-label="Öffentliche Pinnwand"><option value="">Pinnwand wählen</option></select>
    <button id="batch-pin-more" type="button" class="button subtle" hidden>${actionIcon('plus')}<span>Mehr laden</span></button>
  </div>`;
}

function showBoards(dialog,picker,phase,state){
  const select=dialog.querySelector('#batch-pin-board');
  const more=dialog.querySelector('#batch-pin-more');
  const {boards,boardId,hasMore,loading,error}=picker;
  const active=phase==='ready'&&!error;
  select.parentElement.hidden=!active;
  if(!active)return;
  // Keep the focused native select in place as slower previews finish.
  if(select.options.length!==boards.length+1){
    const counts=new Map();
    for(const {name} of boards)counts.set(name,(counts.get(name)??0)+1);
    select.options.length=1;
    for(const {name,id} of boards)select.add(new Option(counts.get(name)>1?name+' · '+id:name,id));
  }
  select.value=boardId;
  select.disabled=loading||!boards.length;
  select.title=select.selectedOptions[0]?.textContent??'';
  more.hidden=!hasMore;
  more.disabled=loading||state==='loading';
  more.querySelector('span').textContent=loading?'Lädt …':'Mehr laden';
}

function previewRow({provider,media,text,title}){
  const pin=provider==='pinterest';
  return `<li data-batch-row="${provider}" data-state="loading">
    <label class="batch-account">${actionIcon(provider)}
      <span><strong>${names[provider]}</strong><bdi data-target></bdi>${pin?'<bdi data-board-name hidden></bdi>':''}</span>
      <input type="checkbox" data-batch-choice="${provider}" disabled>
    </label>
    ${pin?boardPicker():''}
    <div class="batch-preview">
      ${pin&&title?`<strong class="batch-pin-title" dir="auto">${esc(title)}</strong>`:''}
      ${textPreview(text)}
      ${mediaPreview(media,pin)}
    </div>
    <div class="batch-outcome"><span data-message role="status"></span><a hidden>Beleg öffnen ${actionIcon('chevron-right')}</a></div>
  </li>`;
}

function appointment({scheduledAt,timezone}){
  const time=new Date(scheduledAt);
  const format=options=>new Intl.DateTimeFormat('de-DE',{timeZone:timezone,...options}).format(time);
  return `<time datetime="${esc(scheduledAt)}" title="${esc(timezone)}">${actionIcon('calendar')}
    <span>${esc(format({day:'numeric',month:'short',year:'numeric'}))} · ${esc(format({hour:'2-digit',minute:'2-digit',timeZoneName:'short'}))}</span></time>`;
}

export function openBatchSchedule(dialog,items,options){
  openBatch(dialog,items,'schedule',options);
}

export function openBatchImmediate(dialog,items,options){
  openBatch(dialog,items,'immediate',options);
}

function openBatch(dialog,items,mode,{current,onClose}){
  if(dialog.open||!validBatchItems(items,mode)||!current())return;
  const immediate=mode==='immediate';
  const preview=immediate?{meta:previewMetaNow,pin:previewPinNow,social:previewSocialNow}:
    {meta:previewMetaSlot,pin:previewPinSlot,social:previewSocialSlot};
  const approve=immediate?{meta:publishMetaNow,pin:publishPinNow,social:publishSocialNow}:
    {meta:approveMetaSlot,pin:approvePinSlot,social:approveSocialSlot};
  const adapter=item=>meta(item)?'meta':item.provider==='pinterest'?'pin':'social';
  // Keep the channel that can require an extra choice above the fold on phones.
  const order=['pinterest','facebook','instagram','linkedin','threads'];
  items=items.slice().sort((a,b)=>order.indexOf(a.provider)-order.indexOf(b.provider));
  dialog.innerHTML=`<header>
    <div><h2 id="batch-title" tabindex="-1" autofocus>${immediate?'Sofortversand':'Terminfreigabe'}</h2>${immediate?'':appointment(items[0])}</div>
    <button type="button" id="batch-close" class="icon-button" aria-label="Schließen">${actionIcon('x')}</button>
  </header>
  <ul role="list" aria-label="Kanäle">${items.map(previewRow).join('')}</ul>
  <footer>
    ${immediate&&items.some(item=>item.provider==='instagram')?`<p id="batch-instagram-note" hidden>${actionIcon('instagram')}<span>Bestätige die Veröffentlichung auf Instagram nach der Verarbeitung im Beleg.</span></p>`:''}
    <span id="batch-count" role="status" aria-live="polite"></span>
    <button type="button" id="batch-approve" class="button primary" disabled>${actionIcon(immediate?'send':'calendar')}<span>${immediate?'Jetzt veröffentlichen':'Termin freigeben'}</span></button>
    <button type="button" id="batch-finish" class="button subtle" hidden>${actionIcon('check')}Zur Queue</button>
  </footer>`;
  const find=selector=>dialog.querySelector(selector);
  const close=find('#batch-close'),confirm=find('#batch-approve'),finish=find('#batch-finish');
  const instagramNote=find('#batch-instagram-note');
  const controls=[...dialog.querySelectorAll('[data-batch-row]')].map(row=>({
    row,box:row.querySelector('input'),label:row.querySelector('[data-target]'),
    message:row.querySelector('[data-message]'),link:row.querySelector('a')
  }));
  let saving=false,committed=false,version=0,press=null;
  const session=createBatchSession(items,{
    mode,current,readBoards:readBatchBoards,
    preview:(item,options)=>preview[adapter(item)](item,options),
    approve:(item,review,options)=>approve[adapter(item)](item,review,options),
    onChange({phase,rows,picker}){
      ++version;
      const done=phase==='done';
      saving=phase==='saving';
      const selected=rows.filter(row=>row.selected).length;
      const checked=rows.filter(row=>row.state!=='loading').length;
      if(instagramNote){
        instagramNote.hidden=phase!=='ready'||!rows.some(row=>row.provider==='instagram'&&row.selected);
        if(instagramNote.hidden)confirm.removeAttribute('aria-describedby');
        else confirm.setAttribute('aria-describedby',instagramNote.id);
      }
      for(const [index,{provider,state,targetLabel,selected,message,href,boardName}] of rows.entries()){
        const {row,box,label,message:note,link}=controls[index];
        row.dataset.state=state;
        if(saving||state==='blocked')row.querySelector('video')?.pause();
        box.disabled=phase!=='ready'||state!=='ready';
        box.checked=selected;
        box.hidden=done||saving||state==='blocked';
        label.textContent=targetLabel||'';
        if(provider==='pinterest'){
          showBoards(dialog,picker,phase,state);
          label.textContent=targetLabel||picker.targetLabel;
          const destination=row.querySelector('[data-board-name]');
          destination.hidden=!boardName||!(done||saving);
          destination.textContent=boardName||'';
        }
        const status=immediate&&state==='saving'?'Wird gesendet …':states[state];
        note.textContent=message&&state==='published'?status+' · '+message:message||status;
        link.hidden=!done||!href;
        if(!link.hidden){
          link.href=href;
          if(state==='processing')link.innerHTML='Im Beleg fortfahren '+actionIcon('chevron-right');
        }
      }
      close.disabled=saving;
      const checking=checked<rows.length||picker?.loading;
      confirm.disabled=phase!=='ready'||checking||selected===0;
      confirm.hidden=done;
      finish.hidden=!done;
      find('#batch-count').textContent=phase==='loading'?checked+' von '+rows.length+' geprüft':
        done?resultSummary(rows,selected,immediate):saving?(immediate?'Versand läuft …':'Freigabe läuft …'):checking?'Pinnwand wird geprüft …':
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
  find('#batch-pin-board')?.addEventListener('change',event=>void session.selectBoard(event.target.value),options);
  find('#batch-pin-more')?.addEventListener('click',()=>void session.moreBoards(),options);
  for(const video of dialog.querySelectorAll('video')){
    const details=video.closest('details');
    details.addEventListener('toggle',()=>{if(!details.open)video.pause();},options);
  }
  for(const [index,{box}] of controls.entries())box.addEventListener('change',()=>session.choose(items[index].provider,box.checked),options);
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
  if(immediate){
    // A review can expire while the button is held. A different selection
    // needs a new gesture, even if some channels are still ready to send.
    confirm.addEventListener('pointerdown',event=>{
      if(event.isTrusted)press=event.isPrimary&&event.button===0?version:-1;
    },options);
    confirm.addEventListener('pointercancel',()=>{press=null;},options);
    confirm.addEventListener('keydown',event=>{
      if(!event.isTrusted||!['Enter',' '].includes(event.key))return;
      if(event.key===' '&&event.repeat)return;
      press=event.repeat||event.isComposing?-1:version;
    },options);
    confirm.addEventListener('blur',()=>{press=null;},options);
  }
  confirm.addEventListener('click',event=>{
    if(immediate){
      const held=press;
      press=null;
      // Assistive technology may deliver a trusted click without a keydown.
      if(!event.isTrusted||event.defaultPrevented||event.button!==0||
        (held===null?event.detail>0:held!==version))return;
    }
    if(saving||confirm.disabled||document.hidden||!dialog.open)return;
    void session.confirm();
  },options);
  dialog.showModal();
  void session.start();
}

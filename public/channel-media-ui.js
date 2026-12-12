import {prepareChannelMedia,channelMediaMatches,validateChannelMediaSelection,channelMediaRecovery,decodeChannelVideo} from './channel-media.js';
import {decodeSavedImage} from './saved-images.js';
import {actionIcon,channelIconName} from './takt-icons.js';

const esc=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const isVideo=item=>item?.type.startsWith('video/');
const summary=items=>!items.length?'Ohne Medien':isVideo(items[0])?'Video':items.length===1?'1 Bild':items.length+' Bilder';
const disabled=condition=>condition?'disabled':'';
const changed='Entwurf geändert. Eingabe kopieren und erneut öffnen.';

function mediaRow(item,index,items,name,locked) {
  const video=isVideo(item);
  const title=video?'Video':'Bild '+(index+1);
  const control=(action,icon,label,off=false)=>`<button type="button" class="icon-button" data-channel-media-action="${action}" data-index="${index}" aria-label="${title} für ${esc(name)} ${label}" title="${label}" ${disabled(locked||off)}>${actionIcon(icon)}</button>`;
  const preview=video
    ? `<video src="${esc(item.url)}" muted controls playsinline preload="metadata" aria-label="${esc(item.alt||item.name)}"></video>`
    : `<img src="${esc(item.url)}" alt="${esc(item.alt)}">`;
  const order=items.length>1 ? control('left','chevron-up','nach vorne',index===0)+control('right','chevron-down','nach hinten',index===items.length-1) : '';
  return `<li class="${video?'channel-media-film':'channel-media-photo'}">${preview}
    <div><strong>${video?'':(index+1)+'. '}${esc(item.name)}</strong><span>${esc(item.alt)}</span></div>
    <div class="channel-media-row-actions">${order}${control('remove','trash','entfernen')}</div></li>`;
}

function picker(video,items,available,locked) {
  const kind=video?'video':'image',label=video?'Video':'Bild';
  const options=available.filter(item=>isVideo(item)===video);
  const full=!video && items.length>=10;
  const off=disabled(locked||full||!options.length);
  const replaces=items.length && (video||isVideo(items[0]));
  const action=replaces?'Durch '+label+' ersetzen':label+' hinzufügen';
  const hint=full?'10 Bilder ausgewählt':options.length?label+' auswählen':video?'Keine weiteren Videos':'Keine weiteren Bilder';
  return `<div class="channel-media-add">
    ${actionIcon(video?'video':'image')}
    <select id="channel-media-${kind}" aria-label="Gespeichertes ${label}" ${off}>
      <option value="">${hint}</option>
      ${options.map(item=>`<option value="${esc(item.id)}">${esc(item.name)} · ${esc(item.alt.slice(0,70))}</option>`).join('')}
    </select>
    <button type="button" class="button subtle" data-channel-media-action="${video?'add-video':'add'}" ${off}>${actionIcon(replaces?'refresh':'plus')}${action}</button>
  </div>`;
}

export function createChannelMediaUI({dialog,getContext,channels,save,onSaved,onFailure=()=>{},decode=decodeSavedImage,decodeVideo=decodeChannelVideo}) {
  const content=dialog.querySelector('[data-channel-media-content]');
  let preview=null,selection=null,target=null,pending=false,fenced=false,error='',discard=false,copying=false,abort=null,returnFocus=null;
  const dirty=()=>!!preview&&JSON.stringify(selection)!==JSON.stringify(preview.channelMediaItems);
  const channelName=id=>channels.find(channel=>channel.id===id)?.name||id;
  function focus(key,index) {
    const buttons=[...content.querySelectorAll('[data-channel-media-action]')].filter(button=>!button.disabled);
    const matches=(button,action)=>button.dataset.channelMediaAction===action &&
      (index===undefined||button.dataset.index===String(index));
    let next=buttons.find(button=>matches(button,key));
    if (!next && index!==undefined) {
      // Preserve focus on the moved item when a direction becomes disabled.
      const alternative=key==='left'?'right':'left';
      next=buttons.find(button=>matches(button,alternative))||buttons.find(button=>matches(button,'remove'));
    }
    if (key==='add'||key==='add-video') {
      const field=content.querySelector(key==='add'?'#channel-media-image':'#channel-media-video');
      next=field && !field.disabled ? field : buttons.filter(button=>matches(button,'remove')).at(-1);
    }
    if (!next && key==='remove') {
      next=['#channel-media-image','#channel-media-video'].map(id=>content.querySelector(id)).find(field=>field&&!field.disabled);
    }
    if (!next) next=content.querySelector('#channel-media-target');
    if (!next || next.disabled) next=buttons.find(button=>button.dataset.channelMediaAction==='cancel');
    next?.focus();
  }

  function render(focusAction,index) {
    if (!preview) return;
    const items=selection[target],busy=pending||!!abort,locked=busy||fenced||discard;
    const available=[...preview.catalog.values()].filter(item=>!items.some(current=>current.id===item.id));
    const name=channelName(target);
    const options=preview.post.channels.map(id=>`<option value="${esc(id)}" ${id===target?'selected':''}>${esc(channelName(id))} · ${summary(selection[id])}</option>`);
    const all=items.length?'Auf allen Kanälen ersetzen':'Medien auf allen Kanälen entfernen';
    const body=copying?`<label for="channel-media-copy">Kopierbare Kanalmedien</label>
      <textarea id="channel-media-copy" readonly>${esc(JSON.stringify(channelMediaRecovery(preview,selection),null,2))}</textarea>
      <button type="button" class="button subtle" data-channel-media-action="back">${actionIcon('arrow-left')}Zurück</button>`:
      `<div class="channel-media-current">${actionIcon(channelIconName(target))}
        <select id="channel-media-target" aria-label="Kanal" ${disabled(busy||discard)}>${options.join('')}</select>
      </div>
      <ol class="channel-media-list" aria-label="Medien für ${esc(name)}">${items.map((item,index)=>mediaRow(item,index,items,name,locked)).join('')}</ol>
      ${picker(false,items,available,locked)}
      ${picker(true,items,available,locked)}
      <button type="button" class="button quiet" data-channel-media-action="all" ${disabled(locked)}>${actionIcon('layers')}${all}</button>`;
    const notice=discard?`<section class="channel-media-discard"><strong>Änderungen verwerfen?</strong><div>
      <button type="button" class="button subtle" data-channel-media-action="keep">Weiter bearbeiten</button>
      <button type="button" class="button danger" data-channel-media-action="discard">Verwerfen</button>
    </div></section>`:'';
    content.setAttribute('aria-busy',String(busy));
    content.innerHTML=`${notice}${body}
      ${error?`<p class="form-errors" role="alert">${esc(error)}</p>`:''}
      ${abort?'<p role="status">Vorschau wird geladen …</p>':''}
      <div class="channel-media-footer">
        <button type="button" class="icon-button" data-channel-media-action="copy" aria-label="Eingabe kopieren" title="Eingabe kopieren" ${disabled(busy||discard||copying)}>${actionIcon('copy')}</button>
        <button type="button" class="button subtle" data-channel-media-action="cancel" ${disabled(pending||discard)}>Abbrechen</button>
        <button type="button" class="button primary" data-channel-media-action="save" ${disabled(locked||!dirty())}>${actionIcon('check')}${pending?'Speichern …':'Medien speichern'}</button>
      </div>`;
    if (focusAction) focus(focusAction,index);
  }

  function close({force=false}={}) {
    if (pending) return false;
    abort?.abort();
    abort=null;
    if (!force && dirty()) {
      discard=true;
      render('keep');
      return false;
    }
    preview=null;
    selection=null;
    target=null;
    dialog.close();
    content.innerHTML='';
    if (returnFocus?.isConnected) returnFocus.focus();
    return true;
  }

  function open(channelId) {
    if (dialog.open||pending) return false;
    let next;
    try { next=prepareChannelMedia(getContext()); } catch { return false; }
    // Only the generic entry point may default to the first saved channel.
    const channel=channelId===undefined?next.post.channels[0]:channelId;
    if (!next.post.channels.includes(channel)) return false;
    preview=next;
    selection=structuredClone(preview.channelMediaItems);
    target=channel;
    fenced=false;
    error='';
    discard=false;
    copying=false;
    returnFocus=document.activeElement;
    render();
    dialog.showModal();
    content.querySelector('#channel-media-target')?.focus();
    return true;
  }

  async function add(video) {
    if (pending||abort||fenced||discard||!preview) return;
    const field=content.querySelector(video?'#channel-media-video':'#channel-media-image');
    const media=preview.catalog.get(field.value);
    const channel=target,items=selection[channel];
    if (!media || isVideo(media)!==video || items.some(item=>item.id===media.id)) {
      field.focus();
      return;
    }
    // A replacement is staged only after a successful decode and revalidation.
    const next=video||isVideo(items[0])?[media]:[...items,media];
    const controller=abort=new AbortController();
    error='';
    render();
    try {
      if (!channelMediaMatches(preview,getContext())) throw Error(changed);
      const candidate=validateChannelMediaSelection(preview,{...selection,[channel]:next});
      await (video?decodeVideo:decode)(structuredClone(media),{signal:controller.signal});
      if (controller.signal.aborted) return;
      if (!channelMediaMatches(preview,getContext()) || target!==channel) throw Error(changed);
      selection=candidate;
    } catch (e) {
      if (!controller.signal.aborted) error=e.message||'Medium nicht übernommen.';
    } finally {
      if (abort===controller) {
        abort=null;
        render(video?'add-video':'add');
      }
    }
  }

  async function commit() {
    if (pending||abort||fenced||discard||!preview||!dirty()) return;
    const context=getContext();
    if (!channelMediaMatches(preview,context)) { error=changed; render('copy'); return; }
    let map;
    try { map=validateChannelMediaSelection(preview,selection); }
    catch (e) { error=e.message; render('copy'); return; }
    pending=true;
    fenced=true;
    error='';
    render();
    let saved;
    const submitted=preview,submittedTarget=target;
    try { saved=await save(context.state,{postId:submitted.postId,channelMediaItems:map}); }
    catch (e) {
      pending=false;
      error=e.message||'Speicherung unklar. Neu laden und gespeicherte Medien prüfen.';
      onFailure(e);
      render('copy');
      return;
    }
    pending=false;
    close({force:true});
    onSaved(saved,submitted,submittedTarget);
  }

  content.addEventListener('change',event=>{
    if (event.target.id!=='channel-media-target'||!preview?.post.channels.includes(event.target.value)||pending||abort||discard) return;
    target=event.target.value;
    error='';
    render();
    content.querySelector('#channel-media-target').focus();
  });
  content.addEventListener('click',event=>{
    const button=event.target.closest('[data-channel-media-action]');
    if (!button||button.disabled||!preview||pending) return;
    const action=button.dataset.channelMediaAction,index=Number(button.dataset.index);
    if (action==='cancel') { close(); return; }
    if (action==='keep') { discard=false; render('cancel'); return; }
    if (action==='discard' && discard) { close({force:true}); return; }
    if (abort||discard) return;
    if (action==='copy') {
      copying=true;
      render();
      const area=content.querySelector('#channel-media-copy');
      area.focus();
      area.select();
      return;
    }
    if (action==='back') { copying=false; render('copy'); return; }
    if (fenced) return;
    if (action==='save') { void commit(); return; }
    if (action==='add'||action==='add-video') { void add(action==='add-video'); return; }
    const items=selection[target];
    let row;
    if (action==='all') selection=Object.fromEntries(preview.post.channels.map(id=>[id,structuredClone(items)]));
    else if (!Number.isInteger(index)||index<0||index>=items.length) return;
    else if (action==='remove') {
      items.splice(index,1);
      row=Math.min(index,items.length-1);
    } else if (action==='left'||action==='right') {
      row=index+(action==='left'?-1:1);
      if (row<0||row>=items.length) return;
      [items[index],items[row]]=[items[row],items[index]];
    }
    error='';
    render(action,row);
  });
  dialog.addEventListener('cancel',event=>{event.preventDefault();close();});
  return {open,close,get pending(){return pending;},get hasUnsavedInput(){return pending||!!abort||dirty();},get isOpen(){return dialog.open;}};
}

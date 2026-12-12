import {CHANNELS,displayTitle,effectiveMediaItems} from './model.js';
import {actionIcon as icon,channelIconName} from './takt-icons.js';
import {effectiveText} from './variants.js';

const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const local=/^\/api\/planner\/media\/[A-Za-z0-9_-]+$/;
const button=(action,label,glyph)=>`<button type="button" data-viewer="${action}" title="${label}" aria-label="${label}">${icon(glyph)}</button>`;

export function draftProjection(post,channel){
  const media=effectiveMediaItems(post,channel);
  return {
    text:channel?effectiveText(post,channel):post.text,
    media:media.filter(file=>local.test(file.url)&&['image/webp','image/jpeg','image/png','video/mp4','video/webm'].includes(file.type)),
    missing:media.some(file=>!local.test(file.url))
  };
}

// Grouping by label can show a draft multiple times. Only walk the visible
// order once, and skip stale cards when the planner has since changed.
export function draftSequence(posts,ids){
  const matching=new Map(posts.filter(post=>post.status==='draft').map(post=>[post.id,post]));
  return Array.from(new Set(ids),id=>matching.get(id)).filter(Boolean);
}

export function installDraftViewer(root,{drafts,edit,initialChannel=()=>null}){
  const dialog=document.createElement('dialog');
  dialog.className='screening';
  dialog.setAttribute('aria-label','Entwurf ansehen');
  dialog.innerHTML=`<div class="screening-wrap">
    <header>
      <span class="screening-sequence">${button('previous','Vorheriger Entwurf','chevron-left')}<span aria-live="polite"></span>${button('next','Nächster Entwurf','chevron-right')}</span>
      ${button('close','Vorschau schließen','x')}
    </header>
    <div class="screening-main">
      <div class="screening-stage"></div>
      <div class="screening-info">
        <h2></h2>
        <div class="screening-channels" role="group" aria-label="Kanaltext anzeigen"></div>
        <div class="screening-copy" tabindex="0" aria-label="Beitragstext"></div>
        <footer>
          <button type="button" data-viewer="edit">${icon('edit')} Bearbeiten</button>
          <button type="button" data-viewer="plan">${icon('calendar')} Planen</button>
        </footer>
      </div>
    </div>
  </div>`;
  document.body.append(dialog);
  const find=s=>dialog.querySelector(s),media=find('.screening-stage');
  let list=[],index=0,channel=null,frame=0,explicit=false;
  function empty(){
    const video=media.querySelector('video');
    if(video){video.pause();video.removeAttribute('src');video.load()}
    media.replaceChildren();
  }
  function showMedia(projection){
    const item=projection.media[frame];
    if(item&&media.querySelector('video')?.getAttribute('src')===item.url)return;
    empty();
    media.hidden=!item;
    if(!item)return;
    const label=esc(item.alt||item.name);
    media.innerHTML=(item.type.startsWith('video/')?
      `<video src="${esc(item.url)}" controls preload="metadata" playsinline aria-label="${label}"></video>`:
      `<img src="${esc(item.url)}" alt="${label}">`)+
      (projection.media.length>1?`<div class="screening-strip">${projection.media.map((file,i)=>`<button type="button" data-photo="${i}" aria-label="Bild ${i+1}" aria-pressed="${i===frame}"><img src="${esc(file.url)}" alt=""></button>`).join('')}</div>`:'');
    media.firstElementChild.addEventListener('error',()=>{
      const note=document.createElement('span');
      note.textContent='Medium nicht verfügbar';
      media.firstElementChild.replaceWith(note);
    },{once:true});
  }
  function show(){
    const post=list[index];
    find('.screening-sequence>span').textContent=`${index+1} / ${list.length}`;
    find('[data-viewer=previous]').disabled=index===0;
    find('[data-viewer=next]').disabled=index===list.length-1;
    const tabs=find('.screening-channels');
    tabs.innerHTML=post.channels.map(id=>`<button type="button" data-network-choice="${esc(id)}" aria-pressed="${id===channel}">${icon(channelIconName(id))}${esc(CHANNELS.find(c=>c.id===id)?.name||id)}</button>`).join('');
    tabs.hidden=!post.channels.length;
    const selected=draftProjection(post,channel);
    const heading=post.title?.trim();
    find('h2').textContent=heading||'';
    find('h2').hidden=!heading;
    const body=find('.screening-copy');
    body.textContent=selected.text||(!selected.media.length?displayTitle(post):'');
    if(selected.missing)body.textContent+='\n\nMedien im Editor prüfen.';
    body.scrollTop=0;
    showMedia(selected);
    find('.screening-main').scrollTop=0;
  }
  function select(i){
    if(i<0||i>=list.length)return;
    index=i;frame=0;
    const preferred=initialChannel();
    explicit=list[i].channels.includes(preferred);
    channel=explicit?preferred:list[i].channels[0]||null;
    show();
  }
  root.addEventListener('click',event=>{
    const trigger=event.target.closest('[data-watch]');
    if(!trigger||document.querySelector('dialog[open]'))return;
    list=drafts();
    const i=list.findIndex(p=>p.id===trigger.dataset.watch);
    if(i<0)return;
    select(i);
    dialog.showModal();
    find('[data-viewer=close]').focus({preventScroll:true});
  });
  dialog.addEventListener('keydown',event=>{
    if(event.target.closest('video')||event.altKey||event.metaKey||event.ctrlKey)return;
    if(event.key==='ArrowRight'||event.key==='ArrowLeft'){
      event.preventDefault();
      select(index+(event.key==='ArrowRight'?1:-1));
      find('[data-viewer=close]').focus({preventScroll:true});
    }
  });
  dialog.addEventListener('click',event=>{
    if(event.target===dialog){dialog.close();return}
    const b=event.target.closest('button');
    if(!b)return;
    const {viewer,networkChoice,photo}=b.dataset;
    if(viewer==='close')dialog.close();
    if(viewer==='previous'||viewer==='next')select(index+(viewer==='next'?1:-1));
    if(networkChoice){
      channel=networkChoice;frame=0;explicit=true;show();
      find('[data-network-choice][aria-pressed=true]').focus({preventScroll:true});
    }
    if(photo!==undefined){
      frame=Number(photo);
      showMedia(draftProjection(list[index],channel));
      find('[data-photo][aria-pressed=true]').focus({preventScroll:true});
    }
    if(viewer==='edit'||viewer==='plan'){
      const id=list[index].id;
      dialog.close();
      if(drafts().some(p=>p.id===id))edit(id,viewer==='plan',explicit?channel:null);
    }
  });
  dialog.addEventListener('close',()=>{empty();list=[];find('.screening-copy').textContent=''});
}

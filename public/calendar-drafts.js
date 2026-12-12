import {dateKey,zonedNow,displayTitle} from './model.js';
import {actionIcon} from './takt-icons.js';
import {queueCalendarDay} from './channel-queue.js';

const type='application/x-takt-draft';
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

export function draftShelf(posts,cover,series=''){
  const drafts=posts.filter(p=>p.status==='draft').sort((a,b)=>(b.updatedAt||'').localeCompare(a.updatedAt||''));
  if(!drafts.length)return '';
  return `<section class="draft-shelf" aria-label="Entwürfe einplanen">
    <header><button class="deck-title" type="button" data-home-view="drafts">Entwürfe (${drafts.length}) ${actionIcon('arrow-right')}</button>${series}</header>
    <div>${drafts.slice(0,3).map(post=>{
      const title=esc(post.title?.trim()||displayTitle(post));
      return `<button type="button" class="shelf-item" draggable="true" data-plan-draft="${esc(post.id)}"
        aria-label="Entwurf einplanen · ${title}" title="Zum Bearbeiten öffnen oder auf einen Tag ziehen">
        ${cover(post,'agenda-cover')||`<span class="deck-thumb">${actionIcon('file')}</span>`}
        <strong>${title}</strong>${actionIcon('calendar')}
      </button>`;
    }).join('')}</div>
  </section>`;
}

// Dragging pre-fills the regular editor. No planner mutations or publish calls.
export function connectDraftShelf(root,{context,open}){
  let drag,hover;
  const clear=()=>{hover?.classList.remove('calendar-drop-target');hover=null};
  const reset=()=>{clear();drag=null};
  const draftId=source=>source.dataset.planDraft||source.dataset.fitDraft;
  const current=source=>{
    if(!source?.isConnected||!root.contains(source))return null;
    const ctx=context();
    if(!ctx||!ctx.posts.some(p=>p.id===draftId(source)&&p.status==='draft'))return null;
    return ctx;
  };
  function edit(source,ctx,day,hour){
    const today=zonedNow(ctx.zone);
    if(!day||day<dateKey(today))return open(draftId(source));
    const time=hour||(day===dateKey(today)&&today.getHours()>=10?
      today.getHours()===23?'':String(today.getHours()+1).padStart(2,'0')+':00':'10:00');
    open(draftId(source),day,false,{timeZone:ctx.zone,appointment:{local:day+'T'+time}});
  }
  root.addEventListener('click',event=>{
    const source=event.target.closest('[data-plan-draft],[data-fit-draft]'),ctx=current(source);
    if(!ctx)return;
    if(ctx.range==='home'){
      if(source.dataset.fitDraft&&ctx.slot)edit(source,ctx,ctx.slot.day,ctx.slot.clock);
      return;
    }
    edit(source,ctx,ctx.range==='day'?ctx.day:null);
  });
  root.addEventListener('dragstart',event=>{
    reset();
    const source=event.target.closest('[data-plan-draft]'),ctx=current(source);
    if(!ctx||!event.dataTransfer)return;
    drag={source,posts:ctx.posts,token:crypto.randomUUID()};
    event.dataTransfer.clearData();
    event.dataTransfer.setData(type,drag.token);
    event.dataTransfer.effectAllowed='copy';
  });
  function target(event){
    if(!drag||!event.dataTransfer?.types.includes(type))return;
    const ctx=current(drag.source);
    const el=event.target.closest('[data-calendar-day]');
    if(!ctx||ctx.posts!==drag.posts||!el||!root.contains(el))return;
    const {calendarDay:day,calendarTime:hour}=el.dataset;
    if(!queueCalendarDay(day)||day<dateKey(zonedNow(ctx.zone)))return;
    if(hour!==undefined&&!/^([01]\d|2[0-3]):00$/.test(hour))return;
    return {el,ctx,day,hour};
  }
  root.addEventListener('dragover',event=>{
    const dest=target(event);
    clear();
    if(!dest)return;
    event.preventDefault();
    event.dataTransfer.dropEffect='copy';
    hover=dest.el;
    hover.classList.add('calendar-drop-target');
  });
  root.addEventListener('dragleave',clear);
  root.addEventListener('drop',event=>{
    const dest=target(event),active=drag;
    reset();
    if(!dest||event.dataTransfer.getData(type)!==active.token)return;
    event.preventDefault();
    edit(active.source,dest.ctx,dest.day,dest.hour||dest.ctx.slot?.clock);
  });
  root.addEventListener('dragend',reset);
}

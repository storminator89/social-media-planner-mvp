import {actionIcon} from './takt-icons.js';

// The gallery follows the current filter and sort order. Image reuse still goes
// through the editor's existing validation and alternative-text flow.
export function showGalleryPreview({items, selected, dialog, showInfo, plan}){
  let index=items.findIndex(item=>item.id===selected);
  if(index<0)return;
  showInfo('Medienvorschau',`<section class="gallery-viewer">
    <div class="gallery-frame"></div>
    <div class="gallery-controls">
      <div role="group" aria-label="In der Galerie blättern"${items.length===1?' hidden':''}>
        <button type="button" class="icon-button" data-previous aria-label="Vorherige Datei">${actionIcon('chevron-left')}</button>
        <span role="status" data-position></span>
        <button type="button" class="icon-button" data-next aria-label="Nächste Datei">${actionIcon('chevron-right')}</button>
      </div>
      <button type="button" class="button primary" data-gallery-plan>${actionIcon('plus')}Beitrag planen</button>
    </div>
    <p data-gallery-alt></p>
  </section>`);
  const viewer=dialog.querySelector('.gallery-viewer');
  const frame=viewer.querySelector('.gallery-frame');
  const attach=viewer.querySelector('[data-gallery-plan]');
  const note=viewer.querySelector('[data-gallery-alt]');
  const current=viewer.querySelector('[data-position]');
  const lifetime=new AbortController();
  const options={signal:lifetime.signal};
  function stop(){
    const video=frame.querySelector('video');
    if(video){video.pause();video.removeAttribute('src');video.load()}
  }
  function display(step){
    stop();
    index=(index+step+items.length)%items.length;
    const {media,kind,canPlan}=items[index];
    frame.style.setProperty('--slide',step*15+'px');
    const image=kind==='image';
    const element=document.createElement(image?'img':'video');
    if(image)element.alt=media.alt;
    else{
      element.controls=true;
      element.playsInline=true;
      element.preload='metadata';
      element.setAttribute('aria-label',media.alt||media.name);
    }
    element.onerror=()=>{
      if(frame.contains(element)&&element.hasAttribute('src')){
        frame.textContent='Vorschau nicht verfügbar.';
        attach.disabled=true;
      }
    };
    element.src=media.url;
    frame.replaceChildren(element);
    dialog.querySelector('#info-title').textContent=media.name;
    current.textContent=(index+1)+' / '+items.length;
    attach.hidden=!canPlan;
    attach.disabled=false;
    note.textContent=media.alt;
    note.hidden=!media.alt;
    if(document.activeElement===attach&&!canPlan)viewer.querySelector('[data-next]').focus();
  }
  // Do not steal native video scrubbing, vertical scrolling or pinch zoom.
  let start;
  frame.onpointerdown=e=>{
    start=null;
    if(e.pointerType!=='touch'||!e.isPrimary||items.length<2||e.target.closest('video'))return;
    start={id:e.pointerId,x:e.clientX,y:e.clientY};
  };
  frame.onpointercancel=()=>{start=null};
  frame.onpointerup=e=>{
    if(start?.id!==e.pointerId)return;
    const dx=e.clientX-start.x,dy=e.clientY-start.y;
    start=null;
    if(Math.abs(dx)>=45&&Math.abs(dx)>Math.abs(dy)*1.6)display(dx<0?1:-1);
  };
  viewer.querySelector('[data-previous]').onclick=()=>display(-1);
  viewer.querySelector('[data-next]').onclick=()=>display(1);
  attach.onclick=()=>{
    if(!viewer.isConnected||!items[index].canPlan)return;
    dialog.close();
    plan(items[index].id);
  };
  dialog.addEventListener('keydown',event=>{
    if(event.altKey||event.metaKey||event.ctrlKey||event.target.closest('video')||!viewer.isConnected||items.length<2)return;
    if(!['ArrowLeft','ArrowRight'].includes(event.key))return;
    event.preventDefault();
    event.stopPropagation();
    display(event.key==='ArrowLeft'?-1:1);
  },options);
  dialog.addEventListener('close',()=>{
    lifetime.abort();
    stop();
    viewer.remove();
  },{once:true});
  display(0);
}

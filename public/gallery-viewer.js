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
      <button type="button" class="button primary" data-plan-image>${actionIcon('plus')}Beitrag planen</button>
    </div>
    <p data-gallery-alt></p>
  </section>`);
  const viewer=dialog.querySelector('.gallery-viewer');
  const frame=viewer.querySelector('.gallery-frame');
  const attach=viewer.querySelector('[data-plan-image]');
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
    const {media,kind}=items[index];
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
    attach.hidden=!image;
    attach.disabled=false;
    note.textContent=media.alt;
    note.hidden=!media.alt;
    if(document.activeElement===attach&&!image)viewer.querySelector('[data-next]').focus();
  }
  viewer.querySelector('[data-previous]').onclick=()=>display(-1);
  viewer.querySelector('[data-next]').onclick=()=>display(1);
  attach.onclick=()=>{
    if(!viewer.isConnected||items[index].kind!=='image')return;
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

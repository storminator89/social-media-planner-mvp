import {actionIcon as icon} from './takt-icons.js';

const number=new Intl.NumberFormat('de-DE',{maximumFractionDigits:1});
function bytes(size){
  const n=size/1048576;
  return n>=1024?number.format(n/1024)+' GiB':n>0&&n<.1?number.format(Math.max(1,Math.ceil(size/1024)))+' KiB':number.format(n)+' MiB';
}

// Keep the summary short even on small screens. All values are server-owned
// sizes, including unattached uploads and files referenced only by the archive.
export function storageSummary(usage,area){
  if(!usage?.limits)return '';
  const meters=[['posts','Aktive Beiträge'],['variants','Kanalvarianten'],['planBytes','Planungsdaten'],['mediaCount','Dateien'],['mediaTotalBytes','Medienspeicher']];
  const rows=meters.map(([key,label])=>{
    const value=usage[key],max=usage.limits[key];
    if(!Number.isSafeInteger(value)||value<0||!Number.isSafeInteger(max)||max<1)return null;
    const format=key.endsWith('Bytes')?bytes:n=>number.format(n);
    return {key,label,value,max,text:format(value)+' von '+format(max),ratio:value/max};
  }).filter(Boolean);
  if(!rows.length)return '';
  const fullest=rows.reduce((a,b)=>a.ratio>b.ratio?a:b);
  const primary=fullest.ratio>=.85?fullest:rows.find(row=>row.key===(area==='media'?'mediaTotalBytes':'posts'))??fullest;
  return `<details class="takt-storage">
    <summary>${icon(fullest.ratio>=.85?'alert':area==='media'?'folder':'layers')}<span>${primary.label}</span>
      <strong>${primary.text}</strong>${icon('chevron-down')}</summary>
    <div class="takt-storage-grid">${rows.map(({label,text,value,max,ratio})=>`
      <label class="${ratio>=.85?'near-limit':''}">${label}<strong>${text}</strong>
      <progress aria-label="${label}" value="${value}" max="${max}"></progress></label>`).join('')}</div>
    <p>Das Archiv zählt nicht zur aktiven Planung. Seine Dateien bleiben in der Mediathek.</p>
  </details>`;
}

export function createArchiveBrowser(){
  let current=null,pending=null,timer;
  function cancel(){
    pending?.abort();
    pending=null;
    clearTimeout(timer);
  }
  function hide(){cancel();current=null;}
  function show({store,state,channel,query,tag,root,onPage,onError}){
    const key=JSON.stringify([channel,query,tag]);
    if(current?.state!==state||current.key!==key){
      hide();
      current={state,key,offset:0};
    }
    const here=current;
    if(here.page){onPage(here.page);return;}
    root.innerHTML='<p class="archive-empty" role="status">Archiv wird geladen …</p>';
    if(pending)return;
    const ctrl=pending=new AbortController();
    const load=async()=>{
      try{
        const page=await store.readArchive({query,channel,tag,offset:here.offset,signal:ctrl.signal});
        if(current!==here||ctrl.signal.aborted)return;
        here.page=page;
        onPage(page);
        if(here.focus)root.querySelector('[data-archive-page]:not([disabled])')?.focus({preventScroll:true});
      }catch(error){
        if(!ctrl.signal.aborted&&here===current)onError(error);
      }finally{if(pending===ctrl)pending=null;}
    };
    if(query)timer=setTimeout(load,160);
    else void load();
  }
  function turn(direction){
    if(!current?.page)return false;
    const {offset,limit,total}=current.page;
    const next=offset+(direction==='next'?limit:-limit);
    if(next<0||next>=total)return false;
    cancel();
    current={key:current.key,state:current.state,offset:next,focus:true};
    return true;
  }
  return {show,hide,turn,get page(){return current?.page;}};
}

export function archiveNavigation({total,offset,limit}){
  if(!total)return '';
  const first=offset+1,last=Math.min(total,offset+limit);
  return `<nav class="archive-pager" aria-label="Archivseiten">
    <span role="status">${total===1?'1 Beitrag':first+'–'+last+' von '+number.format(total)+' Beiträgen'}</span>
    ${total>limit?`<button type="button" class="icon-button" aria-label="Vorherige Archivseite" data-archive-page="previous" ${offset===0?'disabled':''}>${icon('chevron-left')}</button>
      <button type="button" class="icon-button" aria-label="Nächste Archivseite" data-archive-page="next" ${last===total?'disabled':''}>${icon('chevron-right')}</button>`:''}</nav>`;
}

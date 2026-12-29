import {actionIcon as icon,channelIconName} from './takt-icons.js';
import {CHANNELS} from './data-client/planner-targets.mjs';

const names=new Map(CHANNELS.map(c=>[c.id,c.name]));
const count=n=>Number.isSafeInteger(n)&&n>=0;
const time=n=>count(n)&&n<8640000000000000;
const key='takt.delivery.alerts.v1';

export function deliverySummary(data,zone){
  if(typeof data?.incomplete!=='boolean'||!time(data.checkedAt)||!Array.isArray(data.channels))throw Error('Status fehlt');
  const when=new Intl.DateTimeFormat('de-DE',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit',timeZone:zone});
  const rows=data.channels.map(({provider,pending,disabled,offline,late,next,seen})=>{
    if(!['facebook','instagram','linkedin','threads','pinterest'].includes(provider)||!pending||
       ![pending,disabled,offline,late].every(count)||pending<disabled+offline+late||
       !time(next)||!(seen===null||time(seen)&&seen<=data.checkedAt))throw Error('Unvollständiger Versandstatus');
    const risk=offline+disabled+late;
    const label=disabled?'Automatik deaktiviert':offline?'Zeitdienst nicht erreichbar':late?'Bestätigung überfällig':'Freigegeben';
    const detail=offline&&seen!==null?'Letzter Lauf '+when.format(seen):'Termin '+when.format(next);
    return {provider,pending,risk,label,detail};
  });
  rows.sort((a,b)=>b.risk-a.risk);
  const total=rows.reduce((n,r)=>n+r.pending,0),risk=rows.reduce((n,r)=>n+r.risk,0);
  return {rows,risk,total,incomplete:data.incomplete};
}

export function deliveryMarkup(summary,notify,canNotify,canManage=false){
  const {rows,risk,total,incomplete}=summary;
  if(!total&&!incomplete)return '';
  const title=risk?(risk===1?'1 Versand prüfen':risk+' Aufträge prüfen'):
    incomplete?'Terminstatus unvollständig':total===1?'1 Termin freigegeben':total+' Termine freigegeben';
  return `<div class="dispatch-watch${risk||incomplete?' needs-review':''}">
    <details${risk?' open':''}>
      <summary>${icon(risk||incomplete?'alert':'clock')}<strong>${title}</strong>${icon('chevron-down')}</summary>
      <ul>${rows.map(r=>`<li>${icon(channelIconName(r.provider))}<strong>${names.get(r.provider)}</strong>
        <span>${r.label}</span><small>${r.detail}</small></li>`).join('')}</ul>
      ${incomplete?'<p role="status">Ein Teil der Aufträge konnte nicht geprüft werden.</p>':''}
      ${canManage?`<button type="button" class="button quiet" data-watch-settings>${icon('bell')}Versandwarnungen</button>`:''}
      ${canNotify&&(!canManage||notify)?`<button type="button" class="button quiet" data-watch-alerts aria-pressed="${notify}">${icon('inbox')}${notify?'Hinweise bei geöffneter Übersicht ausschalten':'Bei Problemen im Browser melden'}</button>`:''}
    </details>
    <div><button type="button" class="button quiet" data-watch-journal>Verlauf ${icon('chevron-right')}</button>
      <button type="button" class="icon-button" data-watch-refresh aria-label="Terminstatus aktualisieren">${icon('refresh')}</button></div>
    </div>`;
}

export function createDeliveryWatch(openJournal,openAlerts){
  let root,zone,active,interval,prior='',last;
  function enabled(){
    try{return localStorage.getItem(key)==='yes'&&window.Notification?.permission==='granted';}catch{return false;}
  }
  function draw(summary,preserve){
    const focus=root.contains(document.activeElement)?document.activeElement:null;
    const opened=root.querySelector('details')?.open;
    const html=deliveryMarkup(summary,enabled(),!!window.Notification&&Notification.permission!=='denied',!!openAlerts);
    root.hidden=!html;
    root.innerHTML=html;
    if(preserve&&opened!==undefined&&html)root.querySelector('details').open=opened;
    if(focus)for(const attr of ['data-watch-alerts','data-watch-settings','data-watch-journal','data-watch-refresh']){
      if(focus.hasAttribute(attr))root.querySelector('['+attr+']')?.focus({preventScroll:true});
    }
  }
  async function check(){
    if(!root||active)return;
    const request=active=new AbortController();
    const timer=setTimeout(()=>request.abort(),10000);
    try{
      const response=await fetch('/api/planner/delivery-health',{cache:'no-store',credentials:'same-origin',redirect:'error',signal:request.signal});
      if(!response.ok)throw Error();
      const summary=deliverySummary(await response.json(),zone);
      if(active!==request)return;
      const signature=summary.rows.filter(r=>r.risk).map(r=>[r.provider,r.risk,r.label].join('/')).join('|');
      if(signature&&signature!==prior&&enabled()){
        try{new Notification('Takt · Terminversand prüfen',{tag:'takt-delivery'});}catch{/* The dashboard stays available. */}
      }
      draw(summary,signature===prior);
      prior=signature;
      last=summary;
    }catch{
      if(active===request){
        last={rows:[],risk:0,total:0,incomplete:true};
        draw(last,false);
      }
    }finally{clearTimeout(timer);if(active===request)active=null;}
  }
  async function click(event){
    const button=event.target.closest('button');
    if(!button)return;
    if(button.hasAttribute('data-watch-journal'))openJournal();
    if(button.hasAttribute('data-watch-settings'))openAlerts?.();
    if(button.hasAttribute('data-watch-refresh'))void check();
    if(button.hasAttribute('data-watch-alerts')){
      try{
        if(enabled())localStorage.removeItem(key);
        else if(await Notification.requestPermission()==='granted')localStorage.setItem(key,'yes');
      }catch{/* No access to preferences. */}
      if(root&&last)draw(last,true);
    }
  }
  function hide(){
    active?.abort();active=null;
    clearInterval(interval);
    root?.removeEventListener('click',click);
    document.removeEventListener('visibilitychange',onVisible);
    root=null;last=null;
  }
  function onVisible(){if(!document.hidden)void check();}
  function show(node,plan){
    hide();
    if(!node||!plan.posts.some(p=>p.status==='scheduled'))return;
    root=node;zone=plan.settings.timezone;
    root.addEventListener('click',click);
    document.addEventListener('visibilitychange',onVisible);
    interval=setInterval(onVisible,60000);
    void check();
  }
  return {show,hide};
}

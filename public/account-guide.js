import {CHANNELS} from './data-client/planner-targets.mjs';
import {actionIcon,channelIconName} from './takt-icons.js';
import {guideAddresses,guideOrigin} from './account-guide-addresses.js';
import {guideContent} from './account-guide-content.js';
import {guideStatus} from './account-guide-status.js';
import {createGuideCopy} from './account-guide-copy.js';

const names=new Map(CHANNELS.map(({id,name})=>[id,name]));
const labels={
  loading:'Wird geprüft',unknown:'Prüfen',setup:'Einrichten',storage:'Speicher fehlt',
  profile:'Nur Profil',login:'Anmelden',choose:'Seite wählen',afterFacebook:'Warten',renew:'Erneuern',ready:'Verbunden',manual:'X-Editor'
};
const descriptions={
  loading:'Kontostatus wird geprüft …',unknown:'Status aktualisieren und die Verbindung prüfen.',
  setup:'Anbieter-App und Servereinstellungen prüfen.',storage:'Medienspeicher auf dem Server prüfen.',
  profile:'Zugriff für Beiträge freigeben.',login:'Beim Anbieter anmelden und Zugriff erlauben.',
  afterFacebook:'Instagram nach dem geplanten Facebook-Versand hinzufügen.',
  choose:'Eine freigegebene Facebook-Seite auswählen.',renew:'Kontozugriff erneuern.',
  ready:'Konto für Beiträge freigegeben.',manual:'Text im X-Editor öffnen und dort veröffentlichen.'
};
const esc=value=>String(value).replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[char]);

export function accountGuideButton(origin) {
  if(!guideOrigin(origin))return '';
  return `<button type="button" class="button subtle" data-account-guide aria-haspopup="dialog" aria-controls="account-guide" aria-label="Konten einrichten" title="Konten einrichten">${actionIcon('settings')}<span>Konten einrichten</span></button>`;
}

function badge(state) {
  const icon=state==='ready'?'check-circle':state==='loading'?'clock':
    ['renew','unknown','storage'].includes(state)?'alert':null;
  return (icon?actionIcon(icon):'')+esc(labels[state]??labels.unknown);
}

function providerRow(id,state) {
  return `<button type="button" data-guide-provider="${id}" data-guide-state="${state}" aria-controls="guide-panel">
    <span class="guide-brand">${actionIcon(channelIconName(id))}</span>
    <strong>${esc(names.get(id))}</strong><span class="guide-badge">${badge(state)}</span>
    ${actionIcon('chevron-right')}</button>`;
}

function addressRow(id,url,index) {
  const caption=id==='mastodon'?(index===0?'Profil':'Schreibzugriff'):
    id==='x'?'Rückkehradresse für das optionale Profil':'Rückkehradresse';
  return `<div class="guide-url">
    <label for="guide-url-${index}">${caption}</label>
    <div><textarea id="guide-url-${index}" data-guide-address="${index}" readonly rows="2"
      spellcheck="false" autocomplete="off" dir="ltr">${esc(url)}</textarea>
      <button type="button" class="icon-button" data-guide-copy="${index}" aria-label="${caption} · Adresse kopieren"
        title="Adresse kopieren">${actionIcon('copy')}</button></div>
    <span role="status" data-guide-feedback="${index}"></span></div>`;
}

function routePicker(selected) {
  return `<div class="guide-route" role="group" aria-label="Anmeldeweg für die Einrichtung">
    ${['direct','facebook'].map(route=>`<button type="button" data-guide-route="${route}"
      aria-pressed="${selected===route}">${actionIcon(route==='direct'?'instagram':'facebook')}
      ${route==='direct'?'Direkt':'Über Facebook'}</button>`).join('')}</div>`;
}

export function guideDetails(id,origin,route='direct') {
  const addresses=guideAddresses(id,origin,route),content=guideContent(id,route);
  if(!content||!addresses.length)return '';
  const {account,delivery,keys,help}=content;
  return `<div class="guide-detail" data-guide-detail="${id}">
    <div class="guide-heading">
      <span class="guide-brand">${actionIcon(channelIconName(id))}</span>
      <h3 id="guide-name" tabindex="-1">${esc(names.get(id))}</h3>
      <span class="guide-badge" data-guide-badge></span>
    </div>
    ${id==='instagram'?routePicker(route):''}
    <p class="guide-next" data-guide-next role="status"></p>
    <dl class="guide-facts"><div><dt>Konto</dt><dd>${esc(account)}</dd></div>
      <div><dt>Beiträge</dt><dd>${esc(delivery)}</dd></div></dl>
    <details data-guide-technical>
      <summary>${actionIcon('settings')}${id==='mastodon'?'Rückkehradressen':'Rückkehradresse'} &amp; Server${actionIcon('chevron-down')}</summary>
      ${addresses.map((url,i)=>addressRow(id,url,i)).join('')}
      <p>${id==='x'?'Nur für das optionale X-Profil. API-Kosten möglich.':'Variablen für den Betreiber. Zugangsdaten nur auf dem Server hinterlegen.'}</p>
      <ul>${keys.map(key=>`<li><code>${esc(key)}</code></li>`).join('')}</ul>
    </details>
  </div>
  <div class="guide-bottom">
    <a class="button subtle" href="${esc(help)}" target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer">${actionIcon('help')}Anleitung<span class="sr-only"> (neuer Tab)</span></a>
    <button class="button primary" type="button" data-guide-account>Zum Konto${actionIcon('arrow-right')}</button>
  </div>`;
}

function nextAction(id,{state,route,profileState},choice) {
  if (id==='instagram' && route!=='unknown' && choice!==route)
    return 'Alternative Einrichtung. Aktiv ist '+(route==='direct'?'der direkte Instagram-Login.':'die Anmeldung über Facebook.');
  if (id==='x') return 'Optionaler Profilzugriff · '+(labels[profileState]??labels.unknown);
  if (state==='profile' && id==='mastodon')return 'Schreibzugriff separat freigeben.';
  if (state==='ready' && id==='tiktok')return 'Upload ins TikTok-Postfach freigegeben.';
  if (state==='ready' && id==='youtube')return 'Video-Upload freigegeben.';
  return descriptions[state]??descriptions.unknown;
}

export function createAccountGuide({dialog,siteOrigin,read,active,onAccount,onRefresh,onClose,now=Date.now}) {
  if(!guideOrigin(siteOrigin)||!dialog?.showModal)return null;
  const doc=dialog.ownerDocument;
  const copy=createGuideCopy({dialog,siteOrigin});
  let selected='instagram',route=null,showDetails=false,disposed=false;
  const find=selector=>dialog.querySelector(selector);
  const available=()=>!disposed&&active()&&!doc.hidden;
  const view=(id,options)=>guideStatus(id,options,now());
  const currentRoute=status=>route??(status.route==='facebook'?'facebook':'direct');
  const row=id=>find('[data-guide-provider="'+id+'"]');
  function detailStatus(status,choice){
    const indicator=find('[data-guide-badge]');
    const alternate=selected==='instagram' && status.route!=='unknown' && status.route!==choice;
    indicator.hidden=alternate;
    if(indicator.dataset.guideState!==status.state){
      indicator.dataset.guideState=status.state;
      indicator.innerHTML=badge(status.state);
    }
    const note=find('[data-guide-next]'),message=nextAction(selected,status,choice);
    if(note.textContent!==message)note.textContent=message;
  }
  function detail(status){
    const choice=currentRoute(status),panel=find('#guide-panel');
    const focused=panel.contains(doc.activeElement);
    const details=find('[data-guide-technical]')?.open;
    const same=panel.dataset.for===selected;
    copy.invalidate();
    panel.innerHTML=guideDetails(selected,siteOrigin,choice);
    panel.dataset.for=selected;
    panel.dataset.route=choice;
    if(same&&details)find('[data-guide-technical]').open=true;
    detailStatus(status,choice);
    if(focused) find('#guide-name').focus({preventScroll:true});
  }
  function sync(){
    if(!dialog.open||disposed)return;
    const options=read();
    for(const id of names.keys()){
      const status=view(id,options),button=row(id);
      if(button.dataset.guideState!==status.state){
        button.dataset.guideState=status.state;
        button.querySelector('.guide-badge').innerHTML=badge(status.state);
      }
      button.setAttribute('aria-pressed',String(selected===id));
      if(selected===id){
        const panel=find('#guide-panel');
        if(panel.dataset.for!==id||panel.dataset.route!==currentRoute(status))detail(status);
        else detailStatus(status,currentRoute(status));
      }
    }
    find('[data-guide-refresh]').setAttribute('aria-disabled',String(options.phase==='loading'));
    dialog.toggleAttribute('data-detail',showDetails);
  }
  function show(){
    if(!available()||dialog.open||doc.querySelector('dialog[open]'))return;
    selected='instagram';route=null;showDetails=false;
    const options=read();
    dialog.innerHTML=`<header>
      <button type="button" class="icon-button" data-guide-back aria-label="Zurück zu allen Konten">${actionIcon('arrow-left')}</button>
      <h2 id="account-guide-title">Konten einrichten</h2>
      <button type="button" class="icon-button" data-guide-refresh aria-label="Status aktualisieren" title="Status aktualisieren">${actionIcon('refresh')}</button>
      <button type="button" class="icon-button" data-guide-close aria-label="Schließen">${actionIcon('x')}</button>
    </header>
    <div class="guide-body">
      <div class="guide-list" role="group" aria-label="Kanäle">${[...names.keys()].map(id=>providerRow(id,view(id,options).state)).join('')}</div>
      <section id="guide-panel" aria-labelledby="guide-name"></section>
    </div>`;
    dialog.showModal();
    sync();
    row(selected).focus({preventScroll:true});
  }
  function close(restore=true){
    copy.invalidate();
    if(!dialog.open)return;
    dialog.close();
    if(restore&&available())onClose();
  }
  function click(event){
    if(!available()||!dialog.open)return;
    const button=event.target.closest('button');
    if(!button||!dialog.contains(button))return;
    const data=button.dataset;
    if('guideClose' in data)return close();
    if('guideBack' in data){
      copy.invalidate();showDetails=false;
      dialog.removeAttribute('data-detail');
      row(selected).focus();
      return;
    }
    if('guideRefresh' in data){
      if(button.getAttribute('aria-disabled')!=='true')void onRefresh();
      return;
    }
    if(names.has(data.guideProvider)){
      selected=data.guideProvider;route=null;showDetails=true;
      sync();
      find('.guide-detail').scrollTop=0;
      find('#guide-name').focus({preventScroll:true});
      return;
    }
    if(selected==='instagram'&&['direct','facebook'].includes(data.guideRoute)){
      route=data.guideRoute;
      sync();
      find('[data-guide-route="'+route+'"]').focus({preventScroll:true});
      return;
    }
    if('guideCopy' in data && /^[01]$/.test(data.guideCopy)){
      void copy.copy(selected,currentRoute(view(selected,read())),Number(data.guideCopy));
      return;
    }
    if('guideAccount' in data){
      close(false);
      onAccount(selected);
    }
  }
  function cancel(event){event.preventDefault();close();}
  dialog.addEventListener('click',click);
  dialog.addEventListener('cancel',cancel);
  return {show,sync,hide:()=>close(false),destroy(){
    disposed=true;
    close(false);
    dialog.removeEventListener('click',click);
    dialog.removeEventListener('cancel',cancel);
  }};
}

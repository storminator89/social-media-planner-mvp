import {actionIcon} from './takt-icons.js';
import {canStartMastodonProfile} from './mastodon-account.js';

// Count visible account rows, not publishing destinations. One Meta login may
// cover a Page and its Instagram account. A profile alone grants no write access.
const filters=[
  ['all','Alle','layers'],
  ['linked','Verbunden','check-circle'],
  ['login','Anmelden','link'],
  ['setup','Einrichten','settings'],
  ['manual','Manuell','edit'],
  ['attention','Prüfen','alert']
];

export const filterIds=Object.freeze(filters.map(([id])=>id));
export const filterSelector=id=>'[data-connection-filter="'+id+'"]';

export function connectionGroup(phase,stage,login=stage==='ready'){
  if(!phase||['idle','loading'].includes(phase))return 'loading';
  if(!['ready','starting'].includes(phase))return 'attention';
  if(stage==='linked')return 'linked';
  if(stage==='expired')return 'attention';
  if(login)return 'login';
  if(['not_configured','disconnected','not_connected'].includes(stage))return 'setup';
  return 'attention';
}

export function mastodonGroup(profile,login){
  if(login?.error)return 'attention';
  if(profile?.phase==='ready'){
    const stage=profile.state?.phase;
    if(stage==='linked'&&['blocked','error'].includes(login?.publishing?.phase))return 'attention';
    if(canStartMastodonProfile(profile))return 'login';
  }
  return connectionGroup(profile?.phase,profile?.state?.phase,false);
}

export function socialGroup(snapshot,id){
  const stage=snapshot?.accounts?.[id]?.stage;
  return connectionGroup(snapshot?.phase,stage);
}

export function connectionList(cards,filter,hosted,loading){
  const selected=hosted&&filterIds.includes(filter)?filter:'all';
  const rows=cards.filter(row=>row.html);
  // Linked profiles can still offer Instagram access or Mastodon write consent.
  const visible=id=>id==='all'?rows:rows.filter(row=>row.group===id||id==='login'&&row.alsoLogin||
    id==='attention'&&row.alsoAttention);
  const current=visible(selected);
  const buttons=hosted?filters.map(([id,label,icon])=>{
    const count=visible(id).length;
    const hide=!count&&id!=='all'&&id!=='linked'&&selected!==id;
    return `<button type="button" data-connection-filter="${id}" aria-pressed="${selected===id}"${hide?' hidden':''}${id==='attention'&&count?' class="needs-check"':''}>${actionIcon(icon)}${label}<span>${count}</span></button>`;
  }).join(''):'';
  const pending=loading||rows.some(row=>row.group==='loading');
  const message=pending?'Konten werden geprüft …':
    ({setup:'Keine Einrichtung offen.',manual:'Keine manuellen Kanäle.',attention:'Keine offenen Prüfungen.',linked:'Noch kein Konto verbunden.',login:'Keine neue Anmeldung verfügbar.'})[selected];
  const connect=selected==='linked'&&!pending;
  const empty=`<div class="connection-empty"><span role="status">${message}</span>
    <button type="button" class="button ${connect?'primary':'subtle'}" data-connection-reset>${connect?actionIcon('link')+'Konto auswählen':actionIcon('layers')+'Alle anzeigen'}</button></div>`;
  // Only identify sections when there is more than one group to distinguish.
  const section=(items,kind,title)=>items.length?
    `<div class="connection-${kind}" role="group" aria-label="${title}">
      ${items.length===current.length?'':`<div class="account-group-title" aria-hidden="true">${title}</div>`}
      ${items.map(row=>row.html).join('')}</div>`:'';
  const catalog=current.filter(row=>row.group!=='linked'&&row.group!=='manual');
  const manual=current.filter(row=>row.group==='manual');
  const groups=section(catalog,'catalog',current.some(row=>row.group==='linked')?'Weitere Kanäle':'Kontoverbindungen')+section(manual,'manual','Manuelle Übergabe');
  const content=hosted?
    section(current.filter(row=>row.group==='linked'),'active','Verbundene Konten')+
    (groups?'<div class="connection-directory">'+groups+'</div>':''):
    section(current,'catalog','Kanäle');
  return {
    filters:hosted?`<div class="connection-filters" role="group" aria-label="Verbindungen filtern">${buttons}</div>`:'',
    content:content||empty
  };
}

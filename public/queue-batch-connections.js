import {actionIcon} from './takt-icons.js';
import {isInstagramUpgrade} from './queue-login-meta.js';

const names={facebook:'Facebook',instagram:'Instagram',linkedin:'LinkedIn',threads:'Threads',pinterest:'Pinterest'};
const messages={
  cancelled:'Anmeldung abgebrochen.',
  failed:'Anmeldung fehlgeschlagen. Bitte erneut versuchen.',
  permissions:'Die Freigabe fehlt. Bitte prüfe die Berechtigungen.',
  no_targets:'Keine passende Facebook-Seite gefunden.',
  no_instagram:'Kein passendes Instagram-Konto für diese Seite gefunden.'
};

function missingAccounts(rows) {
  if (!Array.isArray(rows) || rows.length<2 || rows.length>5) return 0;
  const first=rows[0];
  if (typeof first?.postId!=='string' || !/^[A-Za-z0-9_-]{1,100}$/.test(first.postId) ||
      !Number.isSafeInteger(first.revision) || first.revision<0 ||
      typeof first.timezone!=='string' || !first.timezone || typeof first.scheduledAt!=='string' ||
      !Number.isFinite(Date.parse(first.scheduledAt)) || new Date(first.scheduledAt).toISOString()!==first.scheduledAt) return 0;
  const seen=new Set();
  let missing=0;
  for (const row of rows) {
    if (!row || typeof row.provider!=='string' || !Object.hasOwn(names,row.provider) ||
        row.channelId!==row.provider || seen.has(row.provider) || row.postId!==first.postId ||
        row.revision!==first.revision || row.scheduledAt!==first.scheduledAt || row.timezone!==first.timezone) return 0;
    seen.add(row.provider);
    if (row.route==='linked') continue;
    if (row.route!=='start' && !(row.provider==='instagram' &&
        (row.route==='instagram' || isInstagramUpgrade(row.route)))) return 0;
    ++missing;
  }
  return missing;
}

export function batchConnectionsButton(rows) {
  const missing=missingAccounts(rows);
  if (!missing) return '';
  return `<button type="button" class="batch-shortcut" data-queue-accounts="${rows[0].postId}" data-revision="${rows[0].revision}" aria-haspopup="dialog" aria-controls="batch-connections">
    ${actionIcon('link')}<span>${missing===1?'1 Konto':missing+' Konten'} verbinden</span>${actionIcon('chevron-right')}</button>`;
}

function account({provider,route}) {
  const linked=route==='linked';
  const via=provider==='instagram' && route!=='instagram';
  const label=provider!=='instagram'?'Verbinden':!via?'Mit Instagram verbinden':
    route==='start'?'Über Facebook verbinden':'Über Facebook hinzufügen';
  const accessible=provider!=='instagram'?names[provider]+' verbinden':via?'Instagram '+label:label;
  return `<li data-batch-account="${provider}">
    ${actionIcon(provider)}<strong>${names[provider]}</strong>
    ${linked?`<span>${actionIcon('circle-check')}Verbunden</span>`:
      `<button type="button" class="button subtle" data-batch-connect="${provider}" aria-label="${accessible}">
        ${actionIcon(via?'facebook':'link')}<span>${label}</span></button>`}
  </li>`;
}

function appointment({scheduledAt,timezone}) {
  try {
    const format=new Intl.DateTimeFormat('de-DE',{timeZone:timezone,day:'numeric',month:'short',year:'numeric',
      hour:'2-digit',minute:'2-digit',timeZoneName:'short'});
    return `<time datetime="${scheduledAt}" title="${format.resolvedOptions().timeZone}">${actionIcon('calendar')}
      <span>${format.format(new Date(scheduledAt))}</span></time>`;
  } catch { return ''; }
}

export function openBatchConnections(dialog,rows,{current,onLogin,onClose,returning}) {
  const doc=dialog.ownerDocument,missing=missingAccounts(rows);
  if (!missing || dialog.open || doc.hidden || !current()) return;
  const time=appointment(rows[0]);
  if (!time) return;
  const linked=rows.length-missing;
  dialog.innerHTML=`<header>
    <div><h2 id="batch-connections-title" tabindex="-1" autofocus>Konten verbinden</h2>${time}</div>
    <button type="button" id="batch-connections-close" class="icon-button" aria-label="Schließen">${actionIcon('x')}</button>
  </header>
  <div class="batch-connections-summary">
    <span id="batch-connections-count">${linked} von ${rows.length} verbunden</span>
    <progress aria-labelledby="batch-connections-count" max="${rows.length}" value="${linked}"></progress>
  </div>
  <p id="batch-connections-status" role="status" aria-live="polite"></p>
  <ul role="list" aria-label="Konten für diesen Termin">${rows.map(account).join('')}</ul>`;
  const find=selector=>dialog.querySelector(selector);
  const status=find('#batch-connections-status');
  const actions=rows.filter(row=>row.route!=='linked').map(row=>({
    row,button:find('[data-batch-connect="'+row.provider+'"]')
  }));
  const listeners=new AbortController(),options={signal:listeners.signal};
  let pending,busy=false;
  function close() {
    if (listeners.signal.aborted) return;
    listeners.abort();
    pending?.abort();
    if (dialog.open) dialog.close();
    dialog.replaceChildren();
    onClose();
  }
  function message(text,error=true) {
    status.dataset.error=String(error);
    status.textContent=text;
  }
  function lock(value) {
    busy=value;
    for (const {button} of actions) button.disabled=value;
  }
  async function login(row,button) {
    if (busy || button.disabled || !dialog.open || doc.hidden || listeners.signal.aborted) return;
    lock(true);
    if (!current()) return message('Termin geändert. Bitte öffne ihn erneut.');
    const name=names[row.provider];
    message(name+' · Anmeldung wird geöffnet …',false);
    pending=new AbortController();
    const {signal}=pending;
    let navigating=false;
    try { navigating=await onLogin(row,{signal})===true; }
    catch { /* Never display raw provider or transport errors. */ }
    if (signal.aborted || !dialog.open || doc.hidden) return;
    pending=null;
    // Keep controls locked while the successful navigation is taking over.
    if (navigating) return;
    if (!current()) return message('Termin geändert. Bitte öffne ihn erneut.');
    lock(false);
    message(name+' · '+messages.failed);
    if (doc.activeElement===doc.body || doc.activeElement===dialog) button.focus({preventScroll:true});
  }
  if (returning && actions.some(({row})=>row.provider===returning.provider) && Object.hasOwn(messages,returning.outcome)) {
    message(names[returning.provider]+' · '+messages[returning.outcome]);
  }
  for (const {row,button} of actions) button.addEventListener('click',()=>void login(row,button),options);
  find('#batch-connections-close').addEventListener('click',close,options);
  dialog.addEventListener('cancel',event=>{event.preventDefault();close();},options);
  dialog.addEventListener('close',()=>{if (!dialog.open) close();},options);
  doc.addEventListener('visibilitychange',()=>{if (doc.hidden) close();},options);
  doc.defaultView.addEventListener('pagehide',close,options);
  dialog.showModal();
}

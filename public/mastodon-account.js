import {accountPlanButton,renderConnectionCard} from './connection-card.js';
import {isMastodonAccount,mastodonStatusCopy,retryableMastodonProfile} from './mastodon-status.js';
import {isProviderSiteOrigin} from './provider-setup.js';
import {actionIcon} from './takt-icons.js';

const endpoint = '/api/providers/mastodon/oauth/';
const publishingPath = '/api/providers/mastodon/publishing/';
const availablePhases = ['not_connected','revoked','recovered'];
export const profileDisclosure = 'Takt registriert einmalig eine App bei kanoa.de und speichert den Profilzugriff („profile“) bis zum Widerruf verschlüsselt auf dem Server.';
const opaque = /^[A-Za-z0-9_-]{43}$/;
const failed = () => Error('Mastodon-Anmeldung unklar. Prüfe den Profilstatus.');

export function canStartMastodonProfile(mastodon) {
  return mastodon?.phase === 'ready' && (availablePhases.includes(mastodon.state?.phase) || retryableMastodonProfile(mastodon.state));
}

function linkedAccount(mastodon) {
  const account = mastodon?.state?.account;
  return mastodon?.phase === 'ready' && mastodon.state?.phase === 'linked' && isMastodonAccount(account) ? account : null;
}

export function canStartMastodonPublishing(mastodon,publishing) {
  const account = linkedAccount(mastodon);
  return account !== null && publishing?.phase === 'available' && publishing.account === account;
}

export function renderHostedMastodon({mastodon,publishing,expanded=false,busy=false,error=false}={}) {
  let [label,tone] = mastodonStatusCopy(mastodon);
  const phase = mastodon?.phase === 'ready' ? mastodon.state?.phase : null;
  const profile = (text,icon) => `<a class="button subtle" href="/mastodon.html">${actionIcon(icon)}${text}</a>`;
  let primary = profile('Status prüfen','refresh'), notice = '', options = '';
  if (phase === 'linked') {
    const account = linkedAccount(mastodon);
    const publish = (text,icon) => '<a class="button subtle" href="/mastodon-publish.html">'+actionIcon(icon)+text+'</a>';
    options = profile('Profilzugriff verwalten','settings');
    if (!error && canStartMastodonPublishing(mastodon,publishing)) {
      label = 'Profil verbunden · @'+account;
      primary = '<button type="button" class="button primary" data-mastodon-publishing-start aria-describedby="mastodon-publishing-consent" '+
        (busy?'disabled':'')+'>'+actionIcon('link')+(busy?'Weiter zu Mastodon …':'Schreibzugriff einrichten')+'</button>';
      notice = '<p class="connection-description" id="mastodon-publishing-consent">Takt registriert eine separate App bei kanoa.de und speichert den Zugriff verschlüsselt auf dem Server. „profile write:statuses“ erlaubt das Erstellen, Ändern und Löschen von Beiträgen bis zum Widerruf.</p>';
    } else if (error || publishing?.phase === 'error') {
      label = 'Schreibzugriff unklar';
      tone = 'error';
      primary = publish('Versand prüfen','refresh');
      if (error) notice = '<p class="connection-description" role="alert">Freigabe unklar. Prüfe den Versandstatus bei Mastodon.</p>';
    } else if (publishing?.phase === 'linked' && account && publishing.account === account) {
      label = 'Schreibzugriff · @'+account;
      primary = publish('Versand öffnen','send');
    } else if (publishing) {
      primary = publish('Versand prüfen','refresh');
    } else {
      primary = publish('Versand öffnen','send');
      options = '<p class="connection-description">Für Beiträge brauchst du eine eigene Freigabe.</p>'+options;
    }
    if (!busy && !error) primary += accountPlanButton('mastodon',{compact:true});
  } else if (busy || (canStartMastodonProfile(mastodon) && !error)) {
    primary = `<button type="button" class="button primary" data-mastodon-start aria-describedby="mastodon-profile-consent" ${busy?'disabled':''}>${actionIcon('link')}${busy?'Weiter zu Mastodon …':'Profil verbinden'}</button>`;
    notice = '<p class="connection-description" id="mastodon-profile-consent">'+profileDisclosure+'</p>';
    options = profile('Berechtigungen und Hilfe','help');
  } else if (error) {
    notice = '<p class="connection-description" role="alert">Anmeldung unklar. Prüfe zuerst den Profilstatus.</p>';
  } else if (phase === 'not_configured') {
    primary = profile('Einrichtung','settings');
  } else if (mastodon?.phase === 'loading') {
    primary = '';
  }
  return renderConnectionCard({id:'mastodon',name:'Mastodon',siteLabel:'kanoa.de',
    shortcut:phase==='linked'&&!error&&!busy?'<a class="company-link" href="/mastodon.html">'+actionIcon('settings')+'Profil</a>':'',
    label:error?'Prüfung erforderlich':label,tone:error?'error':tone,busy:busy || mastodon?.phase === 'loading',
    primary,notice,options,optionsLabel:'Profil verwalten',open:expanded});
}

export function mastodonAuthorizationURL(value,siteOrigin,stage,now=Date.now()) {
  if (!isProviderSiteOrigin(siteOrigin) || !['profile','publishing'].includes(stage)) throw failed();
  const scope = stage === 'publishing' ? 'profile write:statuses' : 'profile';
  const callback = stage === 'publishing' ? publishingPath+'oauth/callback' : endpoint+'callback';
  if (typeof value?.authorizationUrl !== 'string' || value.authorizationUrl.length > 16384 ||
      !Number.isSafeInteger(value.expiresAtMs) || !Number.isSafeInteger(now) || value.expiresAtMs <= now) throw failed();
  const url = new URL(value.authorizationUrl);
  const p = url.searchParams;
  const required = ['client_id','code_challenge','code_challenge_method','redirect_uri','response_type','scope','state'];
  if(stage==='profile')required.push('force_login');
  if (url.href !== value.authorizationUrl || url.origin !== 'https://kanoa.de' || url.username || url.password ||
      url.pathname !== '/oauth/authorize' || url.href.includes('#') ||
      p.size!==required.length || !required.every(key=>p.has(key)) ||
      p.get('response_type') !== 'code' || p.get('scope') !== scope || (stage==='profile'&&p.get('force_login')!=='true') ||
      p.get('redirect_uri') !== siteOrigin+callback || p.get('code_challenge_method') !== 'S256' ||
      !opaque.test(p.get('code_challenge')) || !opaque.test(p.get('state')) ||
      !/^[A-Za-z0-9._~+/-]{1,4096}$/.test(p.get('client_id'))) throw failed();
  return url.href;
}

// One deadline covers both transport and parsing, even if a transport ignores abort.
async function request(path,{fetcher=globalThis.fetch,signal,siteOrigin,timeoutMs},consent) {
  if (!isProviderSiteOrigin(siteOrigin) || signal?.aborted) throw failed();
  const controller = new AbortController();
  const abort = () => controller.abort();
  signal?.addEventListener('abort',abort,{once:true});
  const timer = setTimeout(abort,timeoutMs ?? (consent?20000:8000));
  try {
    const read = async () => {
      const headers = {Accept:'application/json','X-Planner-Request':'1'};
      if (consent) headers['Content-Type']='application/json';
      const response = await fetcher(path,{
        method:consent?'POST':'GET',credentials:'same-origin',cache:'no-store',redirect:'error',signal:controller.signal,
        headers,...(consent?{body:JSON.stringify({consent})}:{})
      });
      if (controller.signal.aborted || response.status !== 200 || response.redirected ||
          !/^application\/json(?:\s*;|$)/i.test(response.headers.get('Content-Type') || '')) throw failed();
      const value = await response.json();
      if (controller.signal.aborted) throw failed();
      return value;
    };
    const aborted = new Promise((_,reject) => controller.signal.addEventListener('abort',() => reject(failed()),{once:true}));
    return await Promise.race([read(),aborted]);
  } catch {
    throw failed();
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort',abort);
  }
}

// A failed POST may have reached the instance. Never replay a registration.
async function startGrant(stage,options) {
  const path = stage==='profile' ? endpoint : publishingPath+'oauth/';
  const value = await request(path+'start',options,'kanoa-'+stage+'-v1');
  if (options.signal?.aborted) throw failed();
  try { return mastodonAuthorizationURL(value,options.siteOrigin,stage,(options.now??Date.now)()); }
  catch { throw failed(); }
}
export function startMastodonProfile(options={}) {
  return startGrant('profile',options);
}

const flags = ['canRevoke','canRecover','recoveryPending','recoveryReady','accountMismatch','expired','profileRequired'];
// Only an explicitly declined authorization may coexist with a recovery option.
export function allowsMastodonWriteLogin(value) {
  const retry = value?.phase==='declined' && value.canRecover===true;
  return value?.canStart===true && value.canPublish===false && isMastodonAccount(value.account) &&
    (retry || availablePhases.includes(value.phase)) && flags.every(key =>
      retry && key==='canRecover' || value[key]===undefined || value[key]===false);
}
export async function readMastodonPublishing(mastodon,options={}) {
  const account = linkedAccount(mastodon);
  if (!account || options.signal?.aborted) return;
  try {
    const value = await request(publishingPath+'readiness',options);
    if (options.signal?.aborted) return;
    if (value?.account !== account || typeof value.phase !== 'string' ||
        typeof value.canPublish !== 'boolean' || typeof value.canStart !== 'boolean' ||
        value.canStart && value.canPublish || flags.some(key=>key in value && typeof value[key]!=='boolean')) throw failed();
    if (allowsMastodonWriteLogin(value)) {
      return {phase:'available',account};
    }
    if (value.phase==='linked' && value.canPublish && !value.profileRequired && !value.accountMismatch &&
        !value.expired && !value.recoveryPending && !value.recoveryReady) return {phase:'linked',account};
    return {phase:'blocked'};
  } catch {
    if (!options.signal?.aborted) return {phase:'error'};
  }
}

// Re-read the same account before the deliberate write grant. Another tab may
// already have registered a separate app or changed the connected profile.
export async function startMastodonPublishing({mastodon,publishing,...options}={}) {
  if (!canStartMastodonPublishing(mastodon,publishing)) throw failed();
  const current = await readMastodonPublishing(mastodon,options);
  if (!canStartMastodonPublishing(mastodon,current) || current.account!==publishing.account) throw failed();
  return startGrant('publishing',options);
}

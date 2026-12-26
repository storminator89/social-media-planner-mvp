import {accountPlanButton,renderConnectionCard} from './connection-card.js';
import {rememberPost} from './meta-handoff.js';
import {isProviderSiteOrigin} from './provider-setup.js';
import {actionIcon} from './takt-icons.js';

// The shared readiness service defaults to profile access. Publishing needs a separate opt-in.
const providers = {
  threads:{name:'Threads',authorize:'https://threads.com/oauth/authorize',scope:'threads_basic',dashboard:'https://developers.facebook.com/apps/',
    publishingScope:'threads_basic,threads_content_publish',publisher:'/social-publish.html?provider=threads'},
  tiktok:{name:'TikTok',authorize:'https://www.tiktok.com/v2/auth/authorize/',scope:'user.info.basic',dashboard:'https://developers.tiktok.com/apps/',
    publishingScope:'user.info.basic,video.upload',publisher:'/tiktok-upload.html',publishingLabel:'Profil und Upload ins TikTok-Postfach',
    openLabel:'Upload öffnen'},
  pinterest:{name:'Pinterest',authorize:'https://www.pinterest.com/oauth/',scope:'user_accounts:read',dashboard:'https://developers.pinterest.com/apps/',
    publishingScope:'user_accounts:read,boards:read,boards:write,pins:read,pins:write',publisher:'/pinterest-publish.html',
    publishingLabel:'Profil und Pins',profileLabel:'Nur Profilzugriff'},
  reddit:{name:'Reddit',authorize:'https://www.reddit.com/api/v1/authorize',scope:'identity',dashboard:'https://www.reddit.com/prefs/apps/',
    publishingScope:'identity read submit flair',publisher:'/reddit-publish.html',publishingLabel:'Profil und Textbeiträge'}
};
export const socialIds = Object.freeze(Object.keys(providers));
const directProviders = {
  bluesky:{name:'Bluesky',card:'bluesky',authorize:'https://bsky.social/oauth/authorize',publisher:'/bluesky-publish.html'},
  instagram:{name:'Instagram',card:'instagram-direct',authorize:'https://www.instagram.com/oauth/authorize',
    scope:'instagram_business_basic,instagram_business_content_publish',publisher:'/meta.html?channel=instagram'}
};
const directIds = Object.keys(directProviders);
// Instagram returns to its composer. Leave the planner URL untouched for that provider.
const returnIds = [...socialIds,'bluesky'];
const path = id => '/api/providers/' + id + '/oauth/';
const socialReadiness = '/api/providers/social/readiness';
const callback = (id,origin) => origin + path(id) + 'callback';
const selector = (id,action) => `[data-social-action="${id}-${action}"]`;
export const socialFocusSelectors = Object.freeze([...socialIds,...directIds].flatMap(id => {
  const {publisher} = directProviders[id] ?? providers[id];
  const items = ['start','refresh','disconnect','cancel','confirm','copy'].map(action => selector(id,action));
  if (providers[id]) items.push('#social-callback-' + id,'#social-dashboard-' + id);
  if (publisher) items.push('[href="'+publisher+'"]');
  return items;
}));
const invalid = () => Error('Kontostatus nicht bestätigt.');
const escape = text => String(text).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const positive = value => Number.isSafeInteger(value) && value > 0;
// Missing storage blocks delivery without changing the configured OAuth scopes.
const requestsPublishingScope = account => account.publishingEnabled === true || account.mediaUnavailable === true;
const renewable = (id,publishingEnabled) => ['tiktok','pinterest'].includes(id) || id === 'reddit' && publishingEnabled === true;
const renewablePublisher = id => ['pinterest','reddit','tiktok'].includes(id);
const blueskyHandle = /^@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

function readAccounts(data,ids) {
  const direct = ids.length === 1;
  if (direct) {
    if (typeof data?.publishingEnabled !== 'boolean') throw invalid();
    data = {providers:[data]};
  }
  if (!Array.isArray(data?.providers) || data.providers.length !== ids.length) throw invalid();
  const accounts = {};
  for (const row of data.providers) {
    const {provider,stage,connection,publishingEnabled} = row;
    if (!ids.includes(provider) || Object.hasOwn(accounts,provider)) throw invalid();
    if (!direct && publishingEnabled !== undefined &&
        (typeof publishingEnabled !== 'boolean' || publishingEnabled && !providers[provider].publisher)) throw invalid();
    const mediaUnavailable = Object.hasOwn(row,'mediaUnavailable');
    if (mediaUnavailable && (row.mediaUnavailable !== true || publishingEnabled !== false ||
        !['pinterest','tiktok','instagram'].includes(provider) || direct && !['ready','linked','expired'].includes(stage))) throw invalid();
    const posting = direct || publishingEnabled || mediaUnavailable ? {publishingEnabled} : {};
    if (mediaUnavailable) posting.mediaUnavailable = true;
    if (['not_configured','ready','unavailable'].includes(stage) && connection === null) {
      accounts[provider] = {stage,connection:null,...posting};
      continue;
    }
    if (!['linked','expired'].includes(stage) || !connection) throw invalid();
    const {id,label,revision,expiresAtMs,canRefresh = false} = connection;
    if (typeof canRefresh !== 'boolean' || typeof id !== 'string' || !uuid.test(id) || typeof label !== 'string' || !label.trim() || label.length > 255 ||
        /[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u.test(label) || !positive(revision) || !positive(expiresAtMs)) throw invalid();
    if (provider === 'bluesky' && (label.length > 254 || !blueskyHandle.test(label))) throw invalid();
    if (provider === 'instagram' && (!/^@[A-Za-z0-9._]{1,30}$/.test(label) ||
        typeof connection.subject !== 'string' || !/^[1-9][0-9]{0,30}$/.test(connection.subject))) throw invalid();
    if (canRefresh && (!renewable(provider,publishingEnabled) || requestsPublishingScope(posting) && stage !== 'expired')) throw invalid();
    accounts[provider] = {stage,connection:{id,label,revision,expiresAtMs,canRefresh},...posting};
  }
  return accounts;
}

export const readSocialAccounts = payload => readAccounts(payload,socialIds);

async function request(fetcher,path,signal,body,empty=false) {
  const headers = {Accept:'application/json','X-Planner-Request':'1'};
  if (body) headers['Content-Type'] = 'application/json';
  const deadline = AbortSignal.any([signal,AbortSignal.timeout(body?20000:10000)]);
  deadline.throwIfAborted();
  const response = await fetcher(path,{method:body?'POST':'GET',headers,body:body?JSON.stringify(body):undefined,
    credentials:'same-origin',cache:'no-store',redirect:'error',signal:deadline});
  if (deadline.aborted || !response.ok || response.redirected) throw invalid();
  if (empty && response.status === 204) return;
  if (empty || !/^application\/json(?:\s*;|$)/i.test(response.headers.get('Content-Type') || '')) throw invalid();
  const value = await response.json();
  if (deadline.aborted) throw invalid();
  return value;
}
export {request as socialAccountRequest};

function groupIds(group) {
  if (group === 'social') return socialIds;
  if (directIds.includes(group)) return [group];
  throw invalid();
}

export async function loadSocialLoginAccounts(group,{fetcher = globalThis.fetch,signal = new AbortController().signal} = {}) {
  const ids = groupIds(group);
  const url = group === 'social' ? socialReadiness : path(group)+'readiness';
  return readAccounts(await request(fetcher,url,signal),ids);
}

// Only an explicit user action can consume a refresh token. Reconcile a lost
// response with one read, but never retry it or navigate on that evidence alone.
export async function renewSocialPublisher(provider,{connectionId,revision},
    {fetcher = globalThis.fetch.bind(globalThis),signal = new AbortController().signal,now = Date.now} = {}) {
  if (!renewablePublisher(provider) || typeof connectionId !== 'string' || !uuid.test(connectionId) ||
      !positive(revision) || !positive(revision+1)) throw invalid();
  let confirmed = false;
  try {
    await request(fetcher,path(provider)+'refresh',signal,{connectionId,revision},true);
    confirmed = true;
  } catch { signal.throwIfAborted(); }
  const accounts = await loadSocialLoginAccounts('social',{fetcher,signal});
  const account = accounts[provider], time = now();
  const publisher = confirmed && account.stage === 'linked' && account.publishingEnabled === true &&
    account.connection.id === connectionId && account.connection.revision === revision+1 &&
    Number.isSafeInteger(time) && time >= 0 && account.connection.expiresAtMs > time ? providers[provider].publisher : null;
  return {accounts,publisher};
}

function authorizationURL(id,payload,siteOrigin,now,publishingEnabled=false) {
  const {authorizationUrl,expiresAtMs} = payload;
  const {authorize,scope,publishingScope} = providers[id] ?? directProviders[id];
  if (!positive(expiresAtMs) || expiresAtMs <= now || expiresAtMs > now + 600000 ||
      typeof authorizationUrl !== 'string' || authorizationUrl.length > 4096 ||
      !authorizationUrl.startsWith(authorize+'?') || /[\u0000-\u0020\u007f#]/.test(authorizationUrl)) throw invalid();
  const params = new URL(authorizationUrl).searchParams;
  if (id === 'bluesky') {
    // All scopes, state and redirect parameters are on the server in a PAR request.
    const client = params.get('client_id');
    const origin = new URL(client).origin;
    if (params.size !== 2 || !isProviderSiteOrigin(origin) || origin.length > 253 || origin.endsWith('.') || origin.endsWith('.local') ||
        client !== origin+'/bluesky-client-metadata.json' ||
        !/^urn:ietf:params:oauth:request_uri:[A-Za-z0-9._~-]{1,512}$/.test(params.get('request_uri') ?? '')) throw invalid();
    return authorizationUrl;
  }
  const expected = {scope,redirect_uri:callback(id,siteOrigin),response_type:'code'};
  if (publishingEnabled && publishingScope) expected.scope = publishingScope;
  if (id==='threads'&&payload.insights===true) expected.scope+=',threads_manage_insights'+(payload.readReplies===true?',threads_read_replies':'');
  if (id==='tiktok'&&payload.insights===true) expected.scope+=',video.list';
  if (id === 'reddit') expected.duration = publishingEnabled ? 'permanent' : 'temporary';
  if (id === 'instagram') expected.enable_fb_login = 'false';
  const client = params.get(id === 'tiktok' ? 'client_key' : 'client_id');
  const clientPattern = id === 'instagram' ? /^[1-9][0-9]{0,30}$/ : /^[A-Za-z0-9_-]{1,256}$/;
  if (params.size !== Object.keys(expected).length + 2 ||
      !Object.entries(expected).every(([key,value]) => params.get(key) === value) ||
      !clientPattern.test(client ?? '') || !/^[A-Za-z0-9_-]{43}$/.test(params.get('state') ?? '')) throw invalid();
  return authorizationUrl;
}

export function validateInstagramAuthorization(payload,siteOrigin,nowMs=Date.now()) {
  if (!isProviderSiteOrigin(siteOrigin) || siteOrigin.endsWith('.local') || siteOrigin.endsWith('.') ||
      !Number.isSafeInteger(nowMs) || nowMs < 0 || !payload) throw invalid();
  return authorizationURL('instagram',payload,siteOrigin,nowMs);
}

// Connections and the Queue must validate exactly the same authorization URL and scope.
export async function requestSocialLogin(provider,
    {fetcher = globalThis.fetch,signal = new AbortController().signal,siteOrigin,now = Date.now},publishingEnabled) {
  if (!socialIds.includes(provider) && !directIds.includes(provider) ||
      !isProviderSiteOrigin(siteOrigin) || siteOrigin.endsWith('.local') || siteOrigin.endsWith('.')) throw invalid();
  const data = await request(fetcher,path(provider)+'start',signal,{});
  const time = now();
  if (!Number.isSafeInteger(time) || time < 0) throw invalid();
  return provider === 'instagram' ? validateInstagramAuthorization(data,siteOrigin,time) :
    authorizationURL(provider,data,siteOrigin,time,publishingEnabled);
}

// The return query is a navigation hint. Only a fresh readiness response can establish a grant.
function consumeReturn(browser,siteOrigin) {
  try {
    const url = new URL(browser.location.href);
    const match = /^\?([a-z]+)=(linked|failed|cancelled)$/.exec(url.search);
    if (!match || !returnIds.includes(match[1]) || url.origin !== siteOrigin || url.pathname !== '/' || url.hash !== '#connections') return;
    browser.history.replaceState(browser.history.state,'','/#connections');
    return {id:match[1],outcome:match[2]};
  } catch { /* Readiness is still available when history is inaccessible. */ }
}

function button(id,action,icon,label,style='subtle',disabled=false) {
  return `<button type="button" class="button ${style}" data-social-action="${id}-${action}"${disabled?' disabled':''}>${actionIcon(icon)}${label}</button>`;
}

function setup(id,siteOrigin) {
  const {name,dashboard} = providers[id];
  const address = escape(callback(id,siteOrigin));
  return `<section class="provider-setup" aria-label="${name} einrichten">
    <label for="social-callback-${id}">Rückkehradresse für ${name}</label>
    <input id="social-callback-${id}" readonly spellcheck="false" autocomplete="off" value="${address}">
    <div class="account-actions">
      ${button(id,'copy','copy','Adresse kopieren')}
      <a id="social-dashboard-${id}" class="button subtle" href="${dashboard}" target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer">${actionIcon('settings')}App einrichten<span class="sr-only"> (neuer Tab)</span></a>
    </div>
  </section>`;
}

function renderAccount(id,{phase,accounts,operation,feedback},{expanded = [],siteOrigin}) {
  const direct = directProviders[id];
  const {name,publisher,publishingLabel='Profil und Beiträge',profileLabel,openLabel='Versand öffnen'} = direct ?? providers[id];
  const card = direct?.card ?? id;
  const account = phase === 'ready' ? accounts?.[id] : null;
  const posting = publisher && account?.publishingEnabled === true;
  if (direct && !['ready','linked','expired'].includes(account?.stage)) return '';
  const action = operation?.id === id ? operation.kind : null;
  const busy = phase === 'loading' || ['start','disconnect','refresh'].includes(action);
  let label = phase === 'loading' ? 'Wird geprüft …' : 'Status nicht verfügbar';
  let tone = 'unknown', primary = '', options = '', notice = '';
  if (!direct && !operation && (phase === 'error' || account?.stage === 'unavailable')) {
    primary = `<button type="button" class="button subtle" data-connection-recheck="${id}" aria-label="${name} erneut prüfen">${actionIcon('refresh')}Erneut prüfen</button>`;
    tone = 'error';
  }
  if (account?.stage === 'not_configured') {
    const manual = ['tiktok','reddit'].includes(id);
    label = manual ? 'Manuelle Übergabe' : 'Einrichtung erforderlich';
    tone = manual ? 'neutral' : 'setup';
    if (manual && !operation) primary = accountPlanButton(id,{manual:true});
    options = setup(id,siteOrigin);
  }
  if (account?.stage === 'ready' || account?.stage === 'expired') {
    const expired = account.stage === 'expired';
    label = expired ? 'Freigabe abgelaufen' : direct ? 'Bereit zum Verbinden' :
      posting ? publishingLabel : profileLabel ?? 'Profilzugriff · Manueller Versand';
    tone = expired ? 'setup' : 'approval';
    primary = expired && account.connection.canRefresh ?
      button(id,'refresh','refresh',action === 'refresh' ? 'Wird erneuert …' :
        posting && renewablePublisher(id) ? 'Erneuern &amp; öffnen' : 'Zugriff erneuern','primary',!!operation) :
      button(id,'start','link',action === 'start' ? 'Weiterleitung …' : expired ? 'Erneut verbinden' : 'Mit '+name+' verbinden','primary',!!operation);
  }
  if (account?.connection) {
    const disconnect = button(id,'disconnect','logout','Trennen','subtle',!!operation);
    if (account.stage === 'linked') {
      label = 'Verbunden · '+account.connection.label;
      if (!posting && !account.mediaUnavailable) label += ' · ' + (profileLabel ?? (direct ? 'Versand deaktiviert' : 'Manueller Versand'));
      tone = 'linked';
      if (posting && !action) primary = `<a class="button subtle" href="${publisher}">${actionIcon('send')}${openLabel}</a>`;
      if (!operation) primary += accountPlanButton(id,{compact:posting});
    }
    options = `<div class="account-actions">${disconnect}</div>`;
  }
  if (account?.mediaUnavailable && (account.stage === 'ready' || account.connection)) {
    label = (account.connection ? label + ' · ' : '') + 'Medienspeicher fehlt';
    tone = 'setup';
  }
  if (action === 'confirm') {
    notice = `<div class="account-row-body" role="group" aria-labelledby="social-question-${id}">
      <p class="connection-description" id="social-question-${id}">${name} in Takt trennen?</p>
      <div class="account-actions">${button(id,'cancel','x','Abbrechen')}${button(id,'confirm','logout','Jetzt trennen','danger')}</div>
    </div>`;
  }
  if (feedback?.id === id) notice += `<p class="connection-description" role="${feedback.error?'alert':'status'}">${escape(feedback.text)}</p>`;
  return renderConnectionCard({id:card,icon:id,name,label,tone,busy,primary,notice,options,open:expanded.includes(card),
    optionsLabel:account?.connection?'Zugriff verwalten':'Einrichtung'});
}

export function renderSocialAccounts(snapshot = {},options = {}) {
  return socialIds.map(id => renderSocialAccount(id,snapshot,options)).join('');
}

export function renderSocialAccount(id,snapshot = {},options = {}) {
  if (!isProviderSiteOrigin(options.siteOrigin) || !socialIds.includes(id)) return '';
  return renderAccount(id,snapshot,options);
}

export function renderBlueskyOAuth(snapshot = {},options = {}) {
  if (!isProviderSiteOrigin(options.siteOrigin)) return '';
  return renderAccount('bluesky',snapshot.bluesky ?? {},options);
}

export function renderInstagramOAuth(snapshot = {},options = {}) {
  if (!isProviderSiteOrigin(options.siteOrigin)) return '';
  return renderAccount('instagram',snapshot.instagram ?? {},options);
}

function createGroup(group,returned,{siteOrigin,windowTarget,fetcher,now,navigate,navigateLogin,onChange}) {
  const ids = groupIds(group);
  let phase = 'idle', accounts = {}, operation = null, feedback = null, active, timer;
  const snapshot = () => structuredClone({phase,accounts,operation,feedback});
  const emit = () => onChange();
  const focus = name => windowTarget?.document?.querySelector?.(name)?.focus?.();
  function hide() {
    active?.abort();
    active = null;
    clearTimeout(timer);
    phase = 'idle';
    accounts = {};
    operation = feedback = null;
  }
  function checkExpiry(recheck = true) {
    clearTimeout(timer);
    let next = Infinity, changed = false, reload = false;
    const currentTime = now();
    for (const [provider,account] of Object.entries(accounts)) {
      if (account.stage !== 'linked') continue;
      if (account.connection.expiresAtMs <= currentTime) {
        account.stage = 'expired';
        if (!account.connection.canRefresh && renewable(provider,account.publishingEnabled)) reload = true;
        changed = true;
      } else next = Math.min(next,account.connection.expiresAtMs);
    }
    if (next !== Infinity) {
      timer = setTimeout(checkExpiry,Math.min(next-currentTime,2147483647));
      timer.unref?.();
    }
    // A grant can acquire a refresh action only when the server confirms expiry.
    if (reload && recheck && !operation) void refresh();
    else if (changed) emit();
    return changed;
  }
  async function refresh(after = null) {
    if (!isProviderSiteOrigin(siteOrigin) || phase === 'loading' || operation) return;
    hide();
    active = new AbortController();
    const {signal} = active;
    phase = 'loading';
    emit();
    try {
      const data = await loadSocialLoginAccounts(group,{fetcher,signal});
      if (signal.aborted) return;
      accounts = data;
      phase = 'ready';
      if (after) {
        const {id,kind} = after;
        const account = accounts[id];
        if (kind === 'refresh' && account.stage === 'expired') {
          account.connection.canRefresh = false;
          feedback = {id,text:'Bitte melde dich erneut an.',error:true};
        } else if (kind === 'disconnect' && account.connection) {
          feedback = {id,text:'Trennung nicht bestätigt. Prüfe den Status.',error:true};
        }
      }
      if (returned && accounts[returned.id].stage !== 'linked') {
        const {id,outcome} = returned;
        feedback = outcome === 'cancelled' ? {id,text:'Anmeldung abgebrochen.'} : {id,text:'Verbindung nicht bestätigt.',error:true};
      }
      returned = null;
      if (checkExpiry(false)) return;
    } catch {
      if (signal.aborted) return;
      phase = 'error';
    }
    emit();
  }
  async function start(id) {
    const {signal} = active;
    operation = {id,kind:'start'};
    feedback = null;
    emit();
    try {
      const url = await requestSocialLogin(id,{siteOrigin,fetcher,signal,now},requestsPublishingScope(accounts[id]));
      if (signal.aborted) return;
      if (id==='instagram') rememberPost(windowTarget,null,true);
      if (navigateLogin) navigateLogin(id,url,accounts[id].publishingEnabled === true);
      else navigate(url);
    } catch {
      if (signal.aborted) return;
      operation = null;
      feedback = {id,text:'Anmeldung fehlgeschlagen. Prüfe den Status.',error:true};
      emit();
      focus(selector(id,'start'));
    }
  }
  function cancelDisconnect() {
    if (operation?.kind !== 'confirm') return false;
    const {id} = operation;
    operation = null;
    emit();
    focus(selector(id,'disconnect'));
    return true;
  }
  async function renewPublisher(id,previous,signal) {
    const doc = windowTarget?.document;
    let left = false, publisher;
    const visibility = () => { if (doc?.visibilityState === 'hidden') left = true; };
    doc?.addEventListener?.('visibilitychange',visibility);
    try {
      const result = await renewSocialPublisher(id,previous,{fetcher,signal,now});
      if (signal.aborted) return;
      accounts = result.accounts;
      publisher = result.publisher;
      if (accounts[id].stage === 'expired') {
        accounts[id].connection.canRefresh = false;
        feedback = {id,text:'Bitte melde dich erneut an.',error:true};
      } else if (!publisher) feedback = {id,text:'Erneuerung nicht bestätigt. Prüfe das Konto.',error:true};
    } catch {
      if (signal.aborted) return;
      accounts = {};
      phase = 'error';
      feedback = {id,text:'Kontostatus nicht verfügbar. Bitte aktualisieren.',error:true};
    } finally {
      doc?.removeEventListener?.('visibilitychange',visibility);
    }
    operation = null;
    if (!checkExpiry(false)) emit();
    if (signal.aborted || left || doc?.visibilityState === 'hidden' || operation) return;
    const account = accounts[id];
    if (!account) return focus('[data-connection-refresh]');
    if (account.stage === 'linked' && account.publishingEnabled) {
      focus('[href="'+providers[id].publisher+'"]');
      if (publisher && !signal.aborted && account.connection.expiresAtMs > now()) {
        try { navigate(publisher); } catch { /* The same editor remains available as a link. */ }
      }
    } else if (account.stage === 'linked') focus('[data-account-plan="'+id+'"]');
    else focus(selector(id,'start'));
  }
  async function updateConnection(id,kind) {
    const {signal} = active;
    const {id:connectionId,revision} = accounts[id].connection;
    const openEditor = kind === 'refresh' && renewablePublisher(id) && accounts[id].publishingEnabled;
    if (openEditor && windowTarget?.document?.visibilityState === 'hidden') return;
    operation = {id,kind};
    feedback = null;
    emit();
    if (openEditor) return renewPublisher(id,{connectionId,revision},signal);
    try {
      await request(fetcher,path(id)+kind,signal,{connectionId,revision},true);
    } catch { /* Reconcile with a read only. The server may have completed the action. */ }
    if (signal.aborted) return;
    operation = null;
    await refresh({id,kind});
    if (phase !== 'ready') return;
    const account = accounts[id];
    if (kind === 'refresh' && account.stage === 'linked' && account.publishingEnabled) {
      focus('[href="'+providers[id].publisher+'"]');
    } else if (account.stage === 'linked' && !account.publishingEnabled) {
      focus('[data-account-plan="'+id+'"]');
    } else focus(selector(id,account.stage === 'linked'?'disconnect':'start'));
  }
  async function copy(id) {
    const {signal} = active;
    try {
      await windowTarget.navigator.clipboard.writeText(callback(id,siteOrigin));
      if (signal.aborted || operation) return;
      feedback = {id,text:'Rückkehradresse kopiert.'};
    } catch {
      if (signal.aborted || operation) return;
      feedback = {id,text:'Markiere und kopiere die Adresse im Feld.'};
    }
    emit();
  }
  function click(target) {
    const retry = target?.closest?.('[data-connection-recheck]')?.dataset?.connectionRecheck;
    if (group === 'social' && ids.includes(retry) && (phase === 'error' || accounts[retry]?.stage === 'unavailable')) {
      void refresh();
      return true;
    }
    const value = target?.closest?.('[data-social-action]')?.dataset?.socialAction;
    if (typeof value !== 'string' || !/^[a-z]+-(?:start|refresh|disconnect|confirm|cancel|copy)$/.test(value)) return false;
    const [id,action] = value.split('-');
    if (!ids.includes(id)) return false;
    if (!active || phase !== 'ready') return true;
    if (checkExpiry() && phase !== 'ready') return true;
    const account = accounts[id];
    if (operation) {
      if (operation.kind === 'confirm' && operation.id === id) {
        if (action === 'cancel') cancelDisconnect();
        if (action === 'confirm') void updateConnection(id,'disconnect');
      }
    } else if (action === 'copy' && account.stage === 'not_configured') void copy(id);
    else if (action === 'refresh' && account.stage === 'expired' && account.connection.canRefresh) void updateConnection(id,'refresh');
    else if (action === 'start' && (account.stage === 'ready' || account.stage === 'expired' && !account.connection.canRefresh)) void start(id);
    else if (action === 'disconnect' && account.connection) {
      operation = {id,kind:'confirm'};
      feedback = null;
      emit();
      focus(selector(id,'cancel'));
    }
    return true;
  }
  return {refresh,hide,checkExpiry,click,cancelDisconnect,get snapshot() { return snapshot(); }};
}

// Read the profile service, Bluesky and Instagram independently so one failure cannot disable the others.
export function createSocialAccounts({siteOrigin = globalThis.location?.origin,windowTarget = globalThis.window,
  fetcher = globalThis.fetch.bind(globalThis),now = Date.now,navigate = url => { windowTarget.top.location.href = url; },navigateLogin,onChange = () => {}} = {}) {
  const returned = consumeReturn(windowTarget,siteOrigin);
  const options = {siteOrigin,windowTarget,fetcher,now,navigate,navigateLogin,onChange:()=>onChange(snapshot())};
  const social = createGroup('social',socialIds.includes(returned?.id)?returned:null,options);
  const bluesky = createGroup('bluesky',returned?.id==='bluesky'?returned:null,options);
  const instagram = createGroup('instagram',null,options);
  const groups = [social,bluesky,instagram];
  const snapshot = () => ({...social.snapshot,bluesky:bluesky.snapshot,instagram:instagram.snapshot});
  return {
    refresh:() => Promise.all(groups.map(group => group.refresh())),
    hide() { for (const group of groups) group.hide(); },
    checkExpiry:() => groups.map(group => group.checkExpiry()).includes(true),
    click:target => groups.some(group => group.click(target)),
    cancelDisconnect:() => groups.some(group => group.cancelDisconnect()),
    get snapshot() { return snapshot(); }
  };
}

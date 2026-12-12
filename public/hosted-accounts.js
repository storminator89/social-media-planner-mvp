import {instagramUpgradeBody,metaAuthorizationURL,readMetaReadiness,readMetaTargets} from './meta-auth.js';
import {rememberMetaAccount} from './meta-handoff.js';
import {actionIcon} from './takt-icons.js';
import {accountPlanButton,renderConnectionCard} from './connection-card.js';

const metaPath = '/api/providers/meta/oauth/';
const blueskyPath = '/api/providers/bluesky/publishing/readiness';
const isHandle = value => typeof value === 'string' && value.length <= 253 &&
  /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(value);

function pageUpgrade(readiness) {
  if (!readiness?.instagramUpgradeEnabled) return null;
  try { return instagramUpgradeBody(readiness); } catch { return null; }
}

export function renderMetaAccount({phase,readiness,upgradeError} = {}) {
  const account = readiness?.connection;
  const busy = phase === 'loading' || phase === 'starting';
  const link = (text,icon='link') => `<a class="button subtle" href="/meta.html">${actionIcon(icon)}${text}</a>`;
  let primary = link('Meta öffnen'), label = 'Status nicht verfügbar', tone = 'neutral', notice = '';
  if (phase === 'loading') {
    label = 'Wird geprüft …';
    primary = '';
  } else if (phase === 'choose') {
    label = 'Auswahl offen';
    tone = 'approval';
    primary = link('Seite wählen','chevron-right');
  } else if (readiness?.canStart) {
    const renew = readiness.stage === 'expired';
    label = renew ? 'Freigabe abgelaufen' : 'Bereit zum Verbinden';
    tone = 'approval';
    primary = `<button type="button" class="button primary" data-meta-start ${busy?'disabled':''}>${actionIcon('facebook')}${busy?'Weiter zu Facebook …':renew?'Erneut verbinden':'Mit Facebook verbinden'}</button>`;
    if (readiness.instagramDiscoveryEnabled && !busy) {
      label = renew ? 'Freigabe abgelaufen' : 'Über Facebook verbinden';
      primary = `<button type="button" class="button primary" data-meta-start aria-label="Mit Facebook verbinden">${actionIcon('facebook')}Facebook</button>
        <button type="button" class="button subtle" data-meta-instagram-start aria-label="Instagram über Facebook verbinden">${actionIcon('instagram')}Instagram</button>`;
    }
    if (phase === 'startFailed') {
      label = 'Anmeldung fehlgeschlagen';
      tone = 'error';
    }
  } else if (readiness?.stage === 'linked') {
    label = [account.pageName,account.instagramUsername && '@'+account.instagramUsername,
      !readiness.publishingEnabled && 'Versand deaktiviert'].filter(Boolean).join(' · ');
    tone = 'linked';
    primary = '';
    if (phase === 'ready') {
      const paired = !readiness.directInstagram && account.instagramAccountId && account.instagramUsername;
      primary = readiness.publishingEnabled ? link('Versand öffnen','send') : link('Verwalten','settings');
      primary += accountPlanButton('facebook',{compact:true,icon:paired?'facebook':'edit'});
      if (paired) primary += accountPlanButton('instagram',{compact:true,icon:'instagram'});
    }
    if (['ready','starting'].includes(phase) && pageUpgrade(readiness)) {
      const name = account.pageName.replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;').replaceAll('>','&gt;');
      primary += `<button type="button" class="button subtle" data-meta-instagram-upgrade aria-label="Instagram hinzufügen · Facebook-Seite ${name}"${busy?' disabled':''}>${actionIcon('instagram')}${busy?'Weiter zu Facebook …':'Instagram hinzufügen'}</button>`;
    }
    if (phase === 'ready' && readiness.instagramUpgradePending) {
      notice = '<p class="connection-description">Instagram nach dem Facebook-Versand hinzufügen</p>';
    } else if (upgradeError && !busy) {
      const message = upgradeError === 'META_CONNECTION_CHANGED' ? 'Die Facebook-Verbindung hat sich geändert. Aktualisiere den Status.' :
        upgradeError === 'META_INSTAGRAM_UNAVAILABLE' ? 'Instagram ist für diese Seite derzeit nicht verfügbar. Aktualisiere den Status.' :
        'Instagram-Anmeldung fehlgeschlagen. Prüfe den Kontostatus.';
      notice = `<p class="connection-description" role="alert">${message}</p>`;
    }
  } else if (readiness?.stage === 'not_configured') {
    label = 'Einrichtung erforderlich';
    tone = 'setup';
    primary = link('Einrichtung','settings');
  }
  if (readiness?.instagramMediaUnavailable && !busy && !notice) {
    notice = '<p class="connection-description">Instagram · Medienspeicher fehlt</p>';
    if (phase === 'ready') tone = 'setup';
  }
  const pageOnly=readiness?.directInstagram||readiness?.stage==='linked'&&!account.instagramAccountId;
  return renderConnectionCard({id:'instagram',name:pageOnly?'Facebook':'Facebook & Instagram',
    shortcut:pageOnly&&phase==='ready'&&readiness?.stage==='linked'&&readiness.publishingEnabled?
      '<a class="company-link" href="/comments.html?provider=facebook" aria-label="Facebook-Kommentare" title="Kommentare">'+actionIcon('message')+'<span>Kommentare</span></a>':'',
    icon:pageOnly?'facebook':'meta',tone,label,primary,busy,notice});
}

export function renderBlueskyAccount({phase,handle} = {}) {
  const needsSetup = phase === 'ready' && !handle;
  const label = handle ? '@'+handle+' · Eingerichtet' : needsSetup ? 'Einrichtung erforderlich' :
    phase === 'loading' ? 'Wird geprüft …' : 'Status nicht verfügbar';
  const plan = phase === 'ready' && isHandle(handle) ? accountPlanButton('bluesky',{compact:true}) : '';
  const primary = phase === 'loading' ? '' : `<a class="button subtle" href="/bluesky-publish.html">${actionIcon(needsSetup?'settings':'send')}${needsSetup?'Einrichtung':'Versand öffnen'}</a>${plan}`;
  return renderConnectionCard({id:'bluesky',name:'Bluesky',tone:needsSetup?'setup':'neutral',label,primary,busy:phase==='loading'});
}

export function createHostedAccounts({siteOrigin,windowTarget=globalThis.window,fetcher = globalThis.fetch.bind(globalThis),now = Date.now,navigate = url => { globalThis.top.location.href = url; },onChange}) {
  let meta = {}, bluesky = {}, active, timer;
  function emit() { onChange({meta,bluesky}); }
  async function request(path,signal,body) {
    const headers = {Accept:'application/json','X-Planner-Request':'1'};
    if (body) headers['Content-Type'] = 'application/json';
    const response = await fetcher(path,{
      method:body?'POST':'GET',headers,body:JSON.stringify(body),
      credentials:'same-origin',cache:'no-store',redirect:'error',
      signal:AbortSignal.any([signal,AbortSignal.timeout(10000)])
    });
    if (response.redirected || !/^application\/json(?:\s*;|$)/i.test(response.headers.get('Content-Type') || '')) throw Error();
    if (!response.ok) {
      const error = Error();
      if (response.status === 409 && body?.connectionId) error.code = (await response.json())?.error?.code;
      throw error;
    }
    return response.json();
  }
  function checkExpiry() {
    clearTimeout(timer);
    const expiry = meta.phase === 'choose' ? meta.expiresAtMs :
      meta.readiness?.stage === 'linked' ? meta.readiness.connection.expiresAtMs : null;
    if (!expiry) return;
    if (expiry <= now()) {
      if (meta.phase === 'choose') meta = {phase:'ready',readiness:meta.readiness};
      else {
        const {instagramUpgradeEnabled,instagramUpgradePending,...readiness} = meta.readiness;
        meta = {phase:'ready',readiness:{...readiness,stage:'expired',canStart:true}};
      }
      emit();
    } else {
      timer = setTimeout(checkExpiry,Math.min(expiry-now(),2147483647));
      timer.unref?.();
    }
  }
  async function loadMeta(signal) {
    try {
      const readiness = readMetaReadiness(await request(metaPath+'readiness',signal));
      if (signal.aborted) return;
      const selection = readiness.accountSelection && readiness.canStart ?
        readMetaTargets(await request(metaPath+'targets',signal)) : null;
      if (signal.aborted) return;
      meta = selection?.targets.length ? {phase:'choose',readiness,expiresAtMs:selection.expiresAtMs,
        hasInstagramTarget:selection.targets.some(page=>!!page.instagramAccountId)} : {phase:'ready',readiness};
      checkExpiry();
    } catch {
      if (signal.aborted) return;
      meta = {phase:'error'};
    }
    emit();
  }
  async function loadBluesky(signal) {
    try {
      const data = await request(blueskyPath,signal);
      if (signal.aborted) return;
      if (typeof data?.ready !== 'boolean' || data.ready && (data.oauth!==undefined || !isHandle(data.handle))) throw Error();
      bluesky = {phase:'ready',handle:data.ready?data.handle:null};
    } catch {
      if (signal.aborted) return;
      bluesky = {phase:'error'};
    }
    emit();
  }
  function hide() {
    clearTimeout(timer);
    active?.abort();
    active = null;
    meta = {};
    bluesky = {};
  }
  return {
    hide,checkExpiry,
    async refresh() {
      if (meta.phase === 'starting') return;
      hide();
      active = new AbortController();
      meta = {phase:'loading'};
      bluesky = {phase:'loading'};
      emit();
      await Promise.all([loadMeta(active.signal),loadBluesky(active.signal)]);
    },
    async start(target='facebook') {
      if (!active || !['ready','startFailed'].includes(meta.phase)) return;
      const {readiness} = meta;
      const upgrade = target === 'instagram-upgrade';
      let body;
      if (upgrade) {
        body = pageUpgrade(readiness);
        if (!body) return;
        checkExpiry();
        if (meta.readiness !== readiness) return;
      } else {
        if (!readiness?.canStart || target!=='facebook' && !(target==='instagram' && readiness.instagramDiscoveryEnabled)) return;
        body = target==='instagram'?{target}:{};
      }
      const {signal} = active;
      meta = {readiness,phase:'starting'};
      emit();
      try {
        const payload = await request(metaPath+'start',signal,body);
        if (signal.aborted) return;
        if (upgrade) checkExpiry();
        if (meta.readiness !== readiness) return;
        const url = metaAuthorizationURL(payload,siteOrigin,now());
        rememberMetaAccount(windowTarget,upgrade?'instagram':target);
        navigate(url);
      } catch (error) {
        if (upgrade && !signal.aborted) checkExpiry();
        if (signal.aborted || meta.readiness !== readiness) return;
        if (!upgrade) meta = {readiness,phase:'startFailed'};
        else if (['META_PUBLICATION_PENDING','META_CONNECTION_CHANGED','META_INSTAGRAM_UNAVAILABLE'].includes(error?.code)) {
          // A confirmed conflict invalidates only this offer. Require fresh readiness before retrying.
          const {instagramUpgradeEnabled,...page} = readiness;
          meta = error.code === 'META_PUBLICATION_PENDING' ?
            {phase:'ready',readiness:{...page,instagramUpgradePending:true}} :
            {phase:'ready',readiness:page,upgradeError:error.code};
        } else meta = {readiness,phase:'ready',upgradeError:'failed'};
        emit();
      }
    }
  };
}

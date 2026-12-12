import {accountPlanButton,renderConnectionCard} from './connection-card.js';
import {mastodonStatusCopy} from './mastodon-status.js';
import {isProviderSiteOrigin} from './provider-setup.js';
import {actionIcon} from './takt-icons.js';

const endpoint = '/api/providers/mastodon/oauth/';
export const profileDisclosure = 'Takt registriert einmalig eine App bei kanoa.de und speichert den Profilzugriff („profile“) bis zum Widerruf verschlüsselt auf dem Server.';
const opaque = /^[A-Za-z0-9_-]{43}$/;
const failed = () => Error('Mastodon-Anmeldung unklar. Prüfe den Profilstatus.');

export function canStartMastodonProfile(mastodon) {
  return mastodon?.phase === 'ready' && ['not_connected','revoked','recovered'].includes(mastodon.state?.phase);
}

export function renderHostedMastodon({mastodon,expanded=false,busy=false,error=false}={}) {
  const [label,tone] = mastodonStatusCopy(mastodon);
  const phase = mastodon?.phase === 'ready' ? mastodon.state?.phase : null;
  const profile = (text,icon) => `<a class="button subtle" href="/mastodon.html">${actionIcon(icon)}${text}</a>`;
  let primary = profile('Status prüfen','refresh'), notice = '', options = '';
  if (busy || (canStartMastodonProfile(mastodon) && !error)) {
    primary = `<button type="button" class="button primary" data-mastodon-start aria-describedby="mastodon-profile-consent" ${busy?'disabled':''}>${actionIcon('link')}${busy?'Weiter zu Mastodon …':'Profil verbinden'}</button>`;
    notice = '<p class="connection-description" id="mastodon-profile-consent">'+profileDisclosure+'</p>';
    options = profile('Berechtigungen und Hilfe','help');
  } else if (error) {
    notice = '<p class="connection-description" role="alert">Anmeldung unklar. Prüfe zuerst den Profilstatus.</p>';
  } else if (phase === 'linked') {
    primary = `<a class="button subtle" href="/mastodon-publish.html">${actionIcon('send')}Versand öffnen</a>` +
      accountPlanButton('mastodon',{compact:true});
    options = `<p class="connection-description">Für Beiträge brauchst du eine eigene Freigabe.</p>${profile('Profilzugriff verwalten','settings')}`;
  } else if (phase === 'not_configured') {
    primary = profile('Einrichtung','settings');
  } else if (mastodon?.phase === 'loading') {
    primary = '';
  }
  return renderConnectionCard({id:'mastodon',name:'Mastodon',siteLabel:'kanoa.de',
    label:error?'Prüfung erforderlich':label,tone:error?'error':tone,busy:busy || mastodon?.phase === 'loading',
    primary,notice,options,optionsLabel:'Profil verwalten',open:expanded});
}

export function mastodonAuthorizationURL(value,siteOrigin,stage,now=Date.now()) {
  if (!isProviderSiteOrigin(siteOrigin) || !['profile','publishing'].includes(stage)) throw failed();
  const scope = stage === 'publishing' ? 'profile write:statuses' : 'profile';
  const callback = stage === 'publishing' ? '/api/providers/mastodon/publishing/oauth/callback' : endpoint+'callback';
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

// Only the explicit profile button starts registration. A failed POST may have
// reached the instance, so the caller must check readiness before trying again.
export async function startMastodonProfile({fetcher=globalThis.fetch,signal,siteOrigin,now=Date.now,timeoutMs=20000}={}) {
  if (!isProviderSiteOrigin(siteOrigin) || signal?.aborted) throw failed();
  const controller = new AbortController();
  const abort = () => controller.abort();
  signal?.addEventListener('abort',abort,{once:true});
  const timer = setTimeout(abort,timeoutMs);
  try {
    const request = async () => {
      const response = await fetcher(endpoint+'start',{
        method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',signal:controller.signal,
        headers:{Accept:'application/json','Content-Type':'application/json','X-Planner-Request':'1'},
        body:JSON.stringify({consent:'kanoa-profile-v1'})
      });
      if (controller.signal.aborted || response.status !== 200 || response.redirected ||
          !/^application\/json(?:\s*;|$)/i.test(response.headers.get('Content-Type') || '')) throw failed();
      const value = await response.json();
      if (controller.signal.aborted) throw failed();
      return mastodonAuthorizationURL(value,siteOrigin,'profile',now());
    };
    const aborted = new Promise((_,reject) => controller.signal.addEventListener('abort',() => reject(failed()),{once:true}));
    return await Promise.race([request(),aborted]);
  } catch {
    throw failed();
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort',abort);
  }
}

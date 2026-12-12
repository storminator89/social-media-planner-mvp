import {metaAuthorizationURL,readInstagramReadiness,readMetaReadiness,readMetaTargets} from './meta-auth.js';
import {isProviderSiteOrigin} from './provider-setup.js';
import {requestSocialLogin,socialAccountRequest} from './social-accounts.js';

const facebookPath = '/api/providers/meta/oauth/';
const instagramPath = '/api/providers/instagram/oauth/';
const invalid = () => Error('Kontofreigabe nicht verfügbar.');

async function facebookAvailable(meta,request) {
  if (!meta.canStart || !meta.accountSelection) return true;
  // An outstanding Page choice belongs to the existing consent flow.
  const {targets} = readMetaTargets(await request(facebookPath+'targets'));
  return targets.length === 0;
}

export async function readQueueMetaLogins(
    {fetcher = globalThis.fetch,signal = new AbortController().signal,siteOrigin,now = Date.now}, providers) {
  signal.throwIfAborted();
  if (!isProviderSiteOrigin(siteOrigin) || siteOrigin.length > 253 || siteOrigin.endsWith('.local') ||
      siteOrigin.endsWith('.') || !Array.isArray(providers)) return {};
  const facebook = providers.includes('facebook'), instagram = providers.includes('instagram');
  if (!facebook && !instagram) return {};
  const request = path => socialAccountRequest(fetcher,path,signal);
  const meta = await request(facebookPath+'readiness').then(readMetaReadiness).catch(() => null);
  signal.throwIfAborted();
  // A direct login has its own readiness endpoint. When enabled the Facebook grant
  // never authorizes Instagram, even if a Page once had an Instagram account.
  const throughFacebook = instagram && meta && !meta.directInstagram &&
    (meta.instagramPublishingEnabled || meta.instagramDiscoveryEnabled);
  const [available,direct] = await Promise.all([
    meta?.publishingEnabled && (facebook || throughFacebook) && facebookAvailable(meta,request).catch(() => false),
    instagram && (!meta || meta.directInstagram) &&
      request(instagramPath+'readiness').then(readInstagramReadiness).catch(() => null)
  ]);
  signal.throwIfAborted();
  const result = {}, time = now();
  if (!Number.isSafeInteger(time) || time < 0) return result;
  if (available) {
    const linked = meta.stage === 'linked' && meta.connection.expiresAtMs > time;
    if (facebook && (linked || meta.canStart)) result.facebook = linked ? 'linked' : 'start';
    if (throughFacebook && (linked || meta.canStart)) result.instagram = linked ? 'linked' : 'start';
  }
  if (direct?.publishingEnabled) {
    if (direct.canStart) result.instagram = 'instagram';
    if (direct.stage === 'linked' && direct.connection.expiresAtMs > time) result.instagram = 'linked';
  }
  return result;
}

export async function startQueueMetaLogin(provider,
    {fetcher = globalThis.fetch,signal = new AbortController().signal,siteOrigin,now = Date.now},route) {
  if (!['facebook','instagram'].includes(provider) ||
      !(route === 'start' || provider === 'instagram' && route === 'instagram')) throw invalid();
  const options = {fetcher,signal,siteOrigin,now};
  const status = await readQueueMetaLogins(options,[provider]);
  // A configuration change must never silently switch the selected login provider.
  if (status[provider] !== route) throw invalid();
  if (route === 'instagram') return requestSocialLogin(provider,options,true);
  const target = provider === 'instagram' ? {target:'instagram'} : {};
  const data = await socialAccountRequest(fetcher,facebookPath+'start',signal,target);
  const time = now();
  if (!Number.isSafeInteger(time) || time < 0) throw invalid();
  return metaAuthorizationURL(data,siteOrigin,time);
}

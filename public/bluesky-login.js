import {blueskyHandoffReference,readBlueskyHandoff} from './bluesky-handoff.js';
import {isProviderSiteOrigin} from './provider-setup.js';
import {forgetQueueLogin,rememberQueueLogin,startQueueLogin} from './queue-login.js';
import {loadSocialLoginAccounts,socialAccountRequest} from './social-accounts.js';

const key = 'takt.bluesky.publisher';
const lifetime = 5 * 60 * 1000;
const page = '/bluesky-publish.html';
const handle = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const hosted = origin => isProviderSiteOrigin(origin) && !origin.endsWith('.local') && !origin.endsWith('.');
const invalid = () => Error('Kontostatus nicht bestätigt.');

export function blueskyPublishRoute({href,origin,hash}) {
  if (href === origin+page) return {};
  if (!hash || href !== origin+page+hash) return null;
  const receipt = /^#receipt=([A-Za-z0-9_-]{43})$/.exec(hash)?.[1];
  if (receipt) return {receipt};
  const source = readBlueskyHandoff(hash);
  return source && href === origin+blueskyHandoffReference(source.postId,source.channelId,source.revision) ? {source} : null;
}

// A configured app password takes precedence. Receipt access never requires login.
export async function loadBlueskyPublisher({fetcher=globalThis.fetch,signal=new AbortController().signal,siteOrigin,receipt}) {
  const data = await socialAccountRequest(fetcher,'/api/providers/bluesky/publishing/readiness',signal);
  if (data?.ready === true && typeof data.handle === 'string' && data.handle.length <= 253 && handle.test(data.handle) &&
      (data.oauth === undefined || data.oauth === true)) return {stage:'linked',handle:data.handle};
  if (data?.ready !== false || data.handle !== undefined || data.oauth !== undefined) throw invalid();
  if (receipt) return {stage:'receipt'};
  if (!hosted(siteOrigin)) return {stage:'setup'};
  const {bluesky} = await loadSocialLoginAccounts('bluesky',{fetcher,signal});
  if (bluesky.stage === 'not_configured' && !bluesky.publishingEnabled) return {stage:'setup'};
  if (!['ready','expired','linked'].includes(bluesky.stage)) throw invalid();
  if (!bluesky.publishingEnabled) return {stage:'profile'};
  if (bluesky.stage === 'linked') throw invalid(); // Status changed between the two reads.
  return {stage:bluesky.stage};
}

export function forgetBlueskyLogin(browser) {
  try { browser.sessionStorage.removeItem(key); } catch { /* Optional tab storage. */ }
}

// Standalone login stores only a deadline, never a URL, text, account or credential.
// The fixed editor destination must read its own publishing status again.
export function consumeBlueskyLogin(browser,siteOrigin,now=Date.now()) {
  try {
    const saved = browser.sessionStorage.getItem(key);
    browser.sessionStorage.removeItem(key);
    const expiry = Number(saved);
    return !browser.opener && hosted(siteOrigin) && browser.location.href === siteOrigin+'/?bluesky=linked#connections' &&
      typeof saved === 'string' && String(expiry) === saved && Number.isSafeInteger(expiry) &&
      Number.isSafeInteger(now) && now >= 0 && expiry > now && expiry <= now+lifetime;
  } catch { return false; }
}

export async function startBlueskyPublisherLogin(browser,{signal=new AbortController().signal,fetcher,now=Date.now}={}) {
  const {origin:siteOrigin,href} = browser.location;
  const route = blueskyPublishRoute(browser.location);
  const current = () => !signal.aborted && browser.location.href === href && !browser.document?.hidden;
  if (!route || route.receipt || !hosted(siteOrigin) || !current()) throw invalid();
  const login = {provider:'bluesky',route:'start'};
  const url = await startQueueLogin(login,{signal,siteOrigin,fetcher,now});
  const time = now();
  if (!current() || !Number.isSafeInteger(time) || time < 0 || !Number.isSafeInteger(time+lifetime)) throw invalid();
  forgetBlueskyLogin(browser);
  if (route.source) {
    // The Queue rechecks the grant, revision, channel and receipts after consent.
    rememberQueueLogin(browser,{...login,...route.source},time);
  } else {
    forgetQueueLogin(browser);
    try { browser.sessionStorage.setItem(key,String(time+lifetime)); } catch { /* Return to Connections instead. */ }
  }
  try { browser.top.location.href = url; }
  catch {
    forgetBlueskyLogin(browser);
    forgetQueueLogin(browser);
    throw invalid();
  }
}

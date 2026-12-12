import {isProviderSiteOrigin} from './provider-setup.js';
import {loadSocialLoginAccounts,requestSocialLogin,socialIds} from './social-accounts.js';

// Only report the action the Queue needs. Account labels and grant data stay with the
// connections panel. A disabled or failing endpoint must not hide another service.
export async function readQueueSocialLogins(
    {fetcher = globalThis.fetch,signal = new AbortController().signal,siteOrigin,now = Date.now}, providers) {
  signal.throwIfAborted();
  if (!isProviderSiteOrigin(siteOrigin) || siteOrigin.endsWith('.local') || siteOrigin.endsWith('.') ||
      !Array.isArray(providers)) return {};
  const groups = [];
  if (providers.some(id => socialIds.includes(id))) groups.push('social');
  if (providers.includes('bluesky')) groups.push('bluesky');
  if (!groups.length) return {};
  const statuses = await Promise.allSettled(groups.map(group => loadSocialLoginAccounts(group,{fetcher,signal})));
  signal.throwIfAborted();
  const result = {}, time = now();
  if (!Number.isSafeInteger(time) || time < 0) return result;
  for (const status of statuses) {
    if (status.status !== 'fulfilled') continue;
    for (const [provider,{stage,connection,publishingEnabled}] of Object.entries(status.value)) {
      if (!providers.includes(provider) || publishingEnabled !== true) continue;
      if (stage === 'ready' || stage === 'expired' && !connection.canRefresh) result[provider] = 'start';
      if (stage === 'linked' && connection.expiresAtMs > time) result[provider] = 'linked';
    }
  }
  return result;
}

// A stale button cannot replace a linked account or request a new login for a
// renewable grant. The caller owns navigation after checking the selected draft.
export async function startQueueSocialLogin(provider,options) {
  const status = await readQueueSocialLogins(options,[provider]);
  if (status[provider] !== 'start') throw Error('Kontostatus nicht bestätigt.');
  return requestSocialLogin(provider,options,true);
}

import {isProviderSiteOrigin} from './provider-setup.js';
import {loadSocialLoginAccounts,requestSocialLogin,socialAccountRequest,socialIds} from './social-accounts.js';

// Only report the action the Queue needs. Account labels and grant data stay with the
// connections panel. A disabled or failing endpoint must not hide another service.
export async function readQueueSocialLogins(
    {fetcher = globalThis.fetch,signal = new AbortController().signal,siteOrigin,now = Date.now,onIssue}, providers) {
  signal.throwIfAborted();
  if (!isProviderSiteOrigin(siteOrigin) || siteOrigin.endsWith('.local') || siteOrigin.endsWith('.') ||
      !Array.isArray(providers)) return {};
  const groups = [];
  if (providers.some(id => socialIds.includes(id))) groups.push('social');
  if (providers.includes('bluesky')) groups.push('bluesky');
  if (!groups.length) return {};
  const statuses = await Promise.allSettled(groups.map(async group => {
    const accounts = await loadSocialLoginAccounts(group,{fetcher,signal});
    if (!onIssue || accounts.bluesky?.stage !== 'not_configured') return accounts;
    // A pinned app password intentionally disables Bluesky OAuth. Check for it
    // while the shared endpoint is still in flight, only on the diagnostic path.
    if (accounts.bluesky.publishingEnabled) return {};
    const pinned = await socialAccountRequest(fetcher,'/api/providers/bluesky/publishing/readiness',signal);
    return pinned?.ready === false && Object.keys(pinned).length === 1 ? accounts : {};
  }));
  signal.throwIfAborted();
  const result = {}, time = now();
  if (!Number.isSafeInteger(time) || time < 0) return result;
  for (const status of statuses) {
    if (status.status !== 'fulfilled') continue;
    for (const [provider,{stage,connection,publishingEnabled,mediaUnavailable}] of Object.entries(status.value)) {
      if (!providers.includes(provider) || stage === 'unavailable') continue;
      if (stage === 'not_configured') {
        onIssue?.(provider,'setup');
        continue;
      }
      if (publishingEnabled !== true) {
        onIssue?.(provider,mediaUnavailable ? 'storage' : 'profile');
        continue;
      }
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

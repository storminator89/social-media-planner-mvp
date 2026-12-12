import {createLinkedInConnectionClient,offersLinkedInLogin} from './linkedin-connection.js';
import {createYouTubeConnectionClient,offersYouTubeLogin} from './youtube-connection.js';
import {isProviderSiteOrigin} from './provider-setup.js';

const services = {
  linkedin:{client:createLinkedInConnectionClient,offersLogin:offersLinkedInLogin,blocker:'PUBLISHING_DISABLED'},
  youtube:{client:createYouTubeConnectionClient,offersLogin:offersYouTubeLogin,blocker:'PRIVATE_UPLOAD_DISABLED'}
};
const unavailable = () => Error('Kontofreigabe nicht verfügbar.');

function status(readiness,now) {
  const {stage,capabilities,provider,connection,blockerCodes} = readiness;
  const service = services[provider];
  if (!Number.isSafeInteger(now) || now < 0 || blockerCodes.includes(service.blocker)) return;
  if (stage !== 'linked') {
    if (service.offersLogin(readiness)) return 'start';
    return;
  }
  if (!connection.revision || connection.expiresAtMs <= now) return;
  if (provider === 'linkedin' && capabilities.publishing) return 'linked';
  // A private upload is sufficient to open the video review. It grants no public visibility.
  if (provider === 'youtube' && capabilities.privateUpload && capabilities.accountVerification &&
      blockerCodes.every(code => ['TOKEN_REFRESH_UNAVAILABLE','PUBLISHING_DISABLED'].includes(code))) return 'linked';
}

export async function readQueueVideoLogins({fetcher,signal,siteOrigin,now=Date.now},providers) {
  if (!isProviderSiteOrigin(siteOrigin) || signal?.aborted || !Array.isArray(providers)) return {};
  const requested = Object.keys(services).filter(id => providers.includes(id));
  const results = await Promise.allSettled(requested.map(id =>
    services[id].client({fetcher,siteOrigin,now}).load({signal})));
  if (signal?.aborted) return {};
  const available = {};
  const time = now();
  for (const result of results) {
    if (result.status !== 'fulfilled') continue;
    const action = status(result.value,time);
    if (action) available[result.value.provider] = action;
  }
  return available;
}

// Re-read just the selected account. Reconnect is bound to the latest server-side revision.
export async function startQueueVideoLogin(provider,{fetcher,signal,siteOrigin,now=Date.now}) {
  if (typeof provider !== 'string' || !Object.hasOwn(services,provider) || !isProviderSiteOrigin(siteOrigin)) throw unavailable();
  const client = services[provider].client({fetcher,siteOrigin,now});
  const readiness = await client.load({signal});
  if (signal?.aborted || status(readiness,now()) !== 'start') throw unavailable();
  const result = await client.start({signal,connection:readiness.connection});
  if (signal?.aborted) throw unavailable();
  return result.authorizationUrl;
}

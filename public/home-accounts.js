import {isProviderSiteOrigin} from './provider-setup.js';
import {readInstagramReadiness,readMetaReadiness,readMetaTargets} from './meta-auth.js';
import {loadSocialLoginAccounts,socialAccountRequest,socialIds} from './social-accounts.js';
import {normalizeLinkedInReadiness} from './linkedin-connection.js';
import {normalizeYouTubeReadiness} from './youtube-connection.js';
import {normalizeXReadiness} from './x-connection.js';
import {normalizeMastodonStatus} from './mastodon-status.js';
import {mastodonComposerAccount} from './mastodon-planning.js';

const individual = {linkedin:normalizeLinkedInReadiness,youtube:normalizeYouTubeReadiness,x:normalizeXReadiness};

function expired(account,time) {
  const {stage,connection} = account ?? {};
  return connection?.revision > 0 && connection.expiresAtMs > 0 &&
    (stage === 'expired' || stage === 'linked' && connection.expiresAtMs <= time);
}

async function metaStatus(wanted,read) {
  const meta = await read('meta/oauth/readiness',readMetaReadiness);
  const direct = wanted.has('instagram') && (!meta || meta.directInstagram);
  const provider = wanted.has('facebook') ? 'facebook' : direct ? null : 'instagram';
  const [selection,instagram] = await Promise.all([
    provider && meta?.accountSelection && meta.canStart ? read('meta/oauth/targets',readMetaTargets) : undefined,
    direct && read('instagram/oauth/readiness',readInstagramReadiness)
  ]);
  return {meta,provider,selection,instagram};
}

async function mastodonExpired(read) {
  const profile = await read('mastodon/oauth/readiness');
  if (!normalizeMastodonStatus(profile).account) return false;
  const grant = await read('mastodon/publishing/readiness');
  return grant?.expired === true && !grant.canPublish && !grant.canStart && !grant.profileRequired &&
    !grant.recoveryPending && !grant.recoveryReady && mastodonComposerAccount(profile,grant).state === 'renew';
}

// Read the signed-in planner's stored evidence only, including for X. A single
// deadline bounds transport and JSON parsing without discarding other results.
export async function readHomeAccounts(providers,{siteOrigin,fetcher=globalThis.fetch,signal,now=Date.now}={}) {
  if (!Array.isArray(providers) || !providers.length || signal?.aborted || !isProviderSiteOrigin(siteOrigin) ||
      siteOrigin.endsWith('.local') || siteOrigin.endsWith('.') || siteOrigin.length > 253) return [];
  const wanted = new Set(providers);
  const controller = new AbortController();
  const stop = () => controller.abort();
  const stopped = new Promise(resolve=>controller.signal.addEventListener('abort',()=>resolve(null),{once:true}));
  const timer = setTimeout(stop,8000);
  signal?.addEventListener('abort',stop,{once:true});
  const safe = promise => Promise.race([promise,stopped]).catch(()=>null);
  const read = (path,validate) => safe(socialAccountRequest(fetcher,'/api/providers/'+path,controller.signal).then(validate));
  const group = id => safe(loadSocialLoginAccounts(id,{fetcher,signal:controller.signal}));
  try {
    const singles = Object.keys(individual).filter(id=>wanted.has(id));
    const [page,mastodon,social,bluesky,...statuses] = await Promise.all([
      (wanted.has('facebook') || wanted.has('instagram')) && metaStatus(wanted,read),
      wanted.has('mastodon') && mastodonExpired(read).catch(()=>false),
      socialIds.some(id=>wanted.has(id)) && group('social'),
      wanted.has('bluesky') && group('bluesky'),
      ...singles.map(id=>read(id+'/oauth/readiness',individual[id]))
    ]);
    let time;
    try { time = now(); } catch { return []; }
    if (signal?.aborted || !Number.isSafeInteger(time) || time < 0) return [];
    const alerts = new Map();
    const add = (provider,state='renew',accountId=provider) => alerts.set(provider,{provider,state,accountId});
    if (page) {
      const {meta,provider,selection,instagram} = page;
      // Facebook and its paired Instagram profile share one card and one action.
      if (provider && selection !== null) {
        if (selection?.expiresAtMs > time) {
          if (provider === 'facebook' || selection.targets.some(item=>item.instagramAccountId)) add(provider,'choose','instagram');
        } else if (expired(meta,time) && (provider === 'facebook' || meta.connection.instagramAccountId)) {
          add(provider,'renew','instagram');
        }
      }
      if (expired(instagram,time)) add('instagram','renew','instagram-direct');
    }
    if (mastodon) add('mastodon');
    if (expired(bluesky?.bluesky,time)) add('bluesky');
    for (const id of socialIds) if (wanted.has(id) && expired(social?.[id],time)) add(id);
    for (const status of statuses) {
      if (status?.provider === 'x' && status.blockerCodes.some(code=>code !== 'PUBLISHING_DISABLED')) continue;
      if (expired(status,time)) add(status.provider);
    }
    return [...wanted].filter(id=>alerts.has(id)).map(id=>alerts.get(id));
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort',stop);
  }
}

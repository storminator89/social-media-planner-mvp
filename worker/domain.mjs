import {createSitesHandler} from './handler.mjs';
import {secure, error, notFound} from './http.mjs';
import {allowedHost, domainConfig, binding, isolatedMedia} from '../modules/identity/policy.mjs';
import {currentSession, cleanIdentity} from '../modules/identity/accounts.mjs';
import {identityRoute, localWrite} from '../modules/identity/routes.mjs';
import {windowBinding, readCookie, sessionCookie, signInPage} from '../modules/identity/pages.mjs';
import {serveAsset} from './documents.mjs';
import {META_MEDIA_PREFIX} from '../modules/meta/publication-media.mjs';
import {TIKTOK_MEDIA_PREFIX} from '../modules/social/tiktok-config.mjs';
import {BLUESKY_METADATA_PATH} from '../modules/bluesky/client-metadata.mjs';

const read = request => request.method === 'GET' || request.method === 'HEAD';
const publicProvider = path =>
  path.startsWith(META_MEDIA_PREFIX) ||
  path.startsWith(TIKTOK_MEDIA_PREFIX) ||
  path === BLUESKY_METADATA_PATH ||
  path === '/api/providers/meta/inbox-webhook';
const domainPaths = path => path.startsWith('/auth/') || path === '/konto' || path === '/anmelden';
function expired() {
  const response = error(401, 'SESSION_EXPIRED', 'Bitte melde dich erneut an.');
  response.headers.set('X-Takt-Access', 'expired');
  return response;
}
const blocked = () => error(403, 'ACCESS_DENIED', 'Diese Anfrage ist nicht erlaubt.');

function applicationEnv(env, config) {
  // Both login and storage are tenant-local. There is no shared fallback key
  // for AI requests and no dispatch timer or service login over public HTTP.
  const scope = {...env, BUCKET: isolatedMedia(env.BUCKET, config.siteId)};
  for (const name of [
    'TAKT_GOOGLE_CLIENT_ID',
    'TAKT_GOOGLE_CLIENT_SECRET',
    'TAKT_AI_API_KEY',
    'TAKT_FACEBOOK_PAGE_ACCESS_TOKEN',
    'TAKT_CLOUD_QUEUE_MINUTES',
    'TAKT_AUTOMATION_TOKEN'
  ])
    delete scope[name];
  return scope;
}

// This is the only bridge to the internal planner. Strip every caller-supplied
// identity, forwarding hint and login cookie, preserving provider state cookies.
function applicationRequest(request, session) {
  const headers = new Headers(request.headers);
  for (const key of [...headers.keys()]) {
    if (/^(?:oai-|x-forwarded-|x-takt-|x-original-|x-real-|forwarded$|authorization$)/i.test(key))
      headers.delete(key);
  }
  const providerCookies = (headers.get('Cookie') || '')
    .split(';')
    .map(item => item.trim())
    .filter(item => item && !item.startsWith('__Host-takt-account=') && !item.startsWith('__Host-takt-login='));
  if (providerCookies.length) headers.set('Cookie', providerCookies.join('; '));
  else headers.delete('Cookie');
  if (session) headers.set('oai-authenticated-user-id', session.owner);
  return new Request(request, {headers});
}

async function protectDocument(response, session) {
  const headers = new Headers(response.headers);
  headers.set('Vary', 'Cookie');
  headers.set('Cache-Control', 'private, no-store');
  let body = response.body;
  if (body && headers.get('Content-Type')?.startsWith('text/html')) {
    const html = await response.text();
    body = html.replace('<head>', '<head>' + windowBinding(session));
    headers.delete('Content-Length');
  }
  return new Response(body, {status: response.status, headers});
}

export function createDomainHandler({
  assets = {},
  clock = Date.now,
  googleTransport = request => globalThis.fetch(request),
  oauthTransport = request => globalThis.fetch(request),
  ...services
} = {}) {
  const planner = createSitesHandler({...services, assets, clock, oauthTransport});
  async function route(request, env, execution) {
    if (!allowedHost(request, env.TAKT_SITE_ORIGIN)) return notFound();
    const url = new URL(request.url),
      path = url.pathname,
      asset = assets[path];
    // Static code and artwork contain no configuration, identity or user data.
    // Always gate documents, callbacks, media and every planner operation.
    if (read(request) && Object.hasOwn(assets, path) && asset && !asset.type.startsWith('text/html')) {
      if (asset.designAsset) {
        const source = new URL(path.slice('/designer/assets'.length), url.origin);
        // The pinned workerd date supports manual redirects. Accept only the
        // object itself, never a redirect or an HTML fallback.
        const object = await env.DESIGN_ASSETS.fetch(
          new Request(source, {method: request.method, redirect: 'manual'})
        );
        if (object.status !== 200) return notFound();
        return secure(
          new Response(request.method === 'HEAD' ? null : object.body, {
            headers: {'Content-Type': asset.type, 'Cache-Control': 'private, no-store'}
          })
        );
      }
      return serveAsset(request, url, assets);
    }
    const config = await domainConfig(env);
    await binding(env.DB, config);
    if (
      path.startsWith('/api/cloud/') ||
      path === '/signin-with-chatgpt' ||
      path === '/signout-with-chatgpt' ||
      path === '/callback'
    )
      return notFound();
    if (publicProvider(path)) {
      return planner.fetch(applicationRequest(request, null), applicationEnv(env, config), execution);
    }
    const session = await currentSession(env.DB, readCookie(request, sessionCookie), clock());
    if (domainPaths(path)) {
      const response = await identityRoute(request, {
        db: env.DB,
        session,
        config,
        clock,
        transport: googleTransport,
        clientSecret: env.TAKT_GOOGLE_CLIENT_SECRET,
        assets
      });
      return secure(response);
    }
    if (!session) {
      if (
        request.method === 'GET' &&
        (path === '/' || (Object.hasOwn(assets, path) && asset.type.startsWith('text/html')))
      ) {
        return signInPage(config, path);
      }
      return expired();
    }
    const proof = request.headers.get('X-Takt-Window');
    if (proof !== null && proof !== session.proof) return expired();
    if (!read(request) && (!localWrite(request, config) || proof !== session.proof)) return blocked();
    const result = await planner.fetch(
      applicationRequest(request, session),
      applicationEnv(env, config),
      execution
    );
    return protectDocument(result, session);
  }
  return {
    async fetch(request, env = {}, execution) {
      try {
        return await route(request, env, execution);
      } catch {
        return error(
          503,
          'DOMAIN_UNAVAILABLE',
          'Dieser Zugang ist noch nicht verfügbar. Bitte prüfe die Einrichtung der Domain.'
        );
      }
    },
    async scheduled(controller, env) {
      const config = await domainConfig(env);
      await binding(env.DB, config);
      const results = await Promise.allSettled([
        planner.scheduled(controller, applicationEnv(env, config)),
        cleanIdentity(env.DB, clock())
      ]);
      if (results.some(result => result.status === 'rejected')) throw Error('Domain background task failed');
    }
  };
}

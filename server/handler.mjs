import {BROWSER_HEADERS,foreignBrowserRequest} from '../modules/security/http-policy.mjs';
import {handleXOAuth} from '../modules/oauth/x/http-router.mjs';
import {handleInstagramOAuth} from '../modules/instagram/http-router.mjs';
import {EditorWorkspaceRepository} from '../modules/workspaces/workspace-repository.mjs';
import {createEditorWorkspaceApi} from '../modules/workspaces/workspace-api.mjs';
import {handleYouTube} from '../modules/youtube/http-router.mjs';
import {handleLinkedInOAuth} from '../modules/oauth/http-router.mjs';
import {handleMastodonOAuth} from '../modules/mastodon/http-router.mjs';
import {handleProviderStatus} from '../modules/providers/status-api.mjs';
import { readFile, realpath } from 'node:fs/promises';
import { resolve, sep, extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { handlePlannerRequest } from '../modules/data/api.mjs';
import { createAutomationHandler } from '../modules/automation/http.mjs';
import { handleAIRequest } from '../modules/ai/http.mjs';
import { LocalDatabase, LocalBucket } from './storage.mjs';

export const ROOT = fileURLToPath(new URL('../', import.meta.url));
const LOCAL_OWNER = 'local-preview-workspace';
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.woff':'font/woff', '.webp': 'image/webp' };
const SECURITY = { ...BROWSER_HEADERS, 'Cache-Control':'no-store' };
const errorResponse = (status, message) => new Response(JSON.stringify({ error: { code: 'LOCAL_PREVIEW_ONLY', message } }), { status, headers: { ...SECURITY, 'Content-Type': 'application/json' } });
const MASTODON_PROFILE_STATUS = '/api/providers/mastodon/oauth/readiness';
const MASTODON_PUBLISHING_STATUS = '/api/providers/mastodon/publishing/readiness';

export function createLocalHandler({ directory = join(ROOT, '.local'), publicDirectory = join(ROOT, 'public'), siteOrigin = 'http://localhost:3000', allowLocalAliases = false, clock = Date.now, automationTokenHash, aiConfig, aiTransport } = {}) {
  const origins = new Set([siteOrigin]);
  if (allowLocalAliases) {
    const url = new URL(siteOrigin);
    if (url.protocol !== 'http:' || !['127.0.0.1', 'localhost'].includes(url.hostname) || url.origin !== siteOrigin) {
      throw new Error('Loopback aliases require an explicit local HTTP origin.');
    }
    const port = url.port ? ':' + url.port : '';
    origins.add('http://localhost' + port);
    origins.add('http://127.0.0.1' + port);
  }
  const DB = new LocalDatabase(directory), BUCKET = new LocalBucket(join(directory, 'media'));
  const automation = createAutomationHandler({clock,allowLoopbackHttp:true});
  const workspaceRepository = new EditorWorkspaceRepository(DB, { siteId: 'local-preview-site' });
  const workspaceApis = new Map(Array.from(origins, origin => [origin, createEditorWorkspaceApi({
    repository: workspaceRepository,
    siteOrigin: origin,
    allowLoopbackHttp: true,
    authenticateRequest: () => LOCAL_OWNER
  })]));
  const app = {
    async fetch(request) {
      const url = new URL(request.url);
      // The preview is a local development tool, never an Internet authentication layer.
      if (!['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) return errorResponse(421, 'Nur lokale Entwicklungsaufrufe sind erlaubt.');
      if (!origins.has(url.origin)) return errorResponse(421, 'Diese lokale Planer-Adresse ist nicht konfiguriert.');
      if (foreignBrowserRequest(request,url)) return errorResponse(403, 'Fremde Webseiten dürfen nicht auf die lokale Planung zugreifen.');
      if (request.headers.has('oai-authenticated-user-id')) return errorResponse(400, 'Besucheridentität wird im lokalen Prototyp nicht akzeptiert.');
      if (url.pathname === '/api/automation/setup' && request.method === 'GET' && !url.search) {
        return Response.json({ownerId:LOCAL_OWNER,siteOrigin:url.origin},{headers:SECURITY});
      }
      if (url.pathname.startsWith('/api/v1/') || url.pathname === '/mcp') {
        return automation.fetch(request,{DB,BUCKET,TAKT_AUTOMATION_OWNER_ID:LOCAL_OWNER,
          TAKT_AUTOMATION_SITE_ORIGIN:url.origin,TAKT_AUTOMATION_TOKEN_SHA256:automationTokenHash});
      }
      if (url.pathname.startsWith('/api/')) {
        const headers = new Headers(request.headers); headers.set('oai-authenticated-user-id', LOCAL_OWNER);
        const internal = new Request(request, { headers });
        if(url.pathname.startsWith('/api/ai/')){
          return await handleAIRequest(internal,aiConfig,{allowLoopbackHttp:true,transport:aiTransport}) ??
            errorResponse(404,'Endpunkt nicht vorhanden.');
        }
        if ([MASTODON_PROFILE_STATUS, MASTODON_PUBLISHING_STATUS].includes(url.pathname)) {
          if (request.method !== 'GET') return errorResponse(405, 'Methode nicht erlaubt.');
          if (url.search) return errorResponse(400, 'Ungültige Statusabfrage.');
          if (url.pathname === MASTODON_PROFILE_STATUS) return handleMastodonOAuth(internal);
          return Response.json({ phase: 'not_configured', canStart: false, canPublish: false }, { headers: SECURITY });
        }
        const workspace = workspaceApis.get(url.origin);
        const response = await handleXOAuth(internal) ?? await handleInstagramOAuth(internal) ?? await handleYouTube(internal, {DB, BUCKET}) ?? await handleLinkedInOAuth(internal, {DB, BUCKET}) ?? await handleProviderStatus(internal, { DB, BUCKET }) ?? await workspace(internal) ?? await handlePlannerRequest(internal, { DB, BUCKET }, { clock });
        if (!response) return errorResponse(404, 'Endpunkt nicht vorhanden.');
        // Keep capability labels truthful: this is disk-backed emulation, not deployed D1/R2.
        if (url.pathname === '/api/planner/state' && response.ok) {
          const data = await response.json();
          data.capabilities = { ...data.capabilities, durableStorage: 'local-sqlite', mediaStorage: 'local-files', authentication: 'none-local-demo', productionReady: false };
          return new Response(JSON.stringify(data), { status: response.status, headers: response.headers });
        }
        return response;
      }
      if (!['GET', 'HEAD'].includes(request.method)) return errorResponse(405, 'Methode nicht erlaubt.');
      let pathname;
      try { pathname = decodeURIComponent(url.pathname); } catch { return errorResponse(400, 'Ungültiger Pfad.'); }
      const base = await realpath(publicDirectory);
      const target = resolve(base, '.' + (pathname === '/' ? '/index.html' : pathname));
      if (!target.startsWith(base + sep) || !TYPES[extname(target)]) return errorResponse(404, 'Datei nicht vorhanden.');
      try {
        const actual = await realpath(target);
        if (!actual.startsWith(base + sep)) return errorResponse(404, 'Datei nicht vorhanden.');
        return new Response(request.method === 'HEAD' ? null : await readFile(actual), { headers: { ...SECURITY, 'Content-Type': TYPES[extname(actual)] } });
      } catch (error) { if (['ENOENT', 'ENOTDIR'].includes(error.code)) return errorResponse(404, 'Datei nicht vorhanden.'); throw error; }
    }
  };
  return {
    close: () => DB.close(),
    async fetch(request) {
      const result=await app.fetch(request);
      const headers=new Headers(result.headers);
      for(const [key,value] of Object.entries(SECURITY))if(!headers.has(key))headers.set(key,value);
      return new Response(result.body,{status:result.status,headers});
    }
  };
}

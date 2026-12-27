import {trustedRequestOwner} from '../oauth/http-primitives.mjs';
import {prepareMorning} from './morning.mjs';
import {reviewAsset} from './team-space.mjs';
import {editorialGenerator} from './generation.mjs';
import {editorialActions, editorialRequest} from './editorial-http.mjs';
import {knowledgeRequest} from './knowledge-http.mjs';
import {generationRequest} from './generation-http.mjs';
import {error, json} from './http-response.mjs';

// Keep routing exact: an unknown path falls through to the next service.
// Stateful writes always require an explicit, matching Origin. The original
// stateless clients can omit Origin but must still supply the request marker.
const routes = new Map();
function register(path, operation, handle, access) {
  if (routes.has(path)) throw Error('Duplicate AI endpoint ' + path);
  routes.set(path, {operation, handle, access});
}
for (const [operation, action] of editorialActions) {
  register('/api/ai/' + operation, operation, scope => editorialRequest(scope, action), 'read-write');
}
register('/api/ai/knowledge', 'notes', knowledgeRequest, 'read-write');
register('/api/ai/knowledge/brands', 'brands', knowledgeRequest, 'read-write');
register('/api/ai/knowledge/learning', 'learning', knowledgeRequest, 'read-write');
register('/api/ai/knowledge/examples', 'examples', knowledgeRequest, 'read');
register('/api/ai/knowledge/palette', 'palette', knowledgeRequest, 'read');
register('/api/ai/knowledge/import', 'import', knowledgeRequest, 'write');
register('/api/ai/openai', 'openai', generationRequest, 'read-write');
register('/api/ai/status', 'status', generationRequest, 'read');
for (const operation of ['generate', 'image', 'describe', 'speech', 'transcribe']) {
  register('/api/ai/' + operation, operation, generationRequest, 'inference');
}

function checkRequest(request, url, access) {
  const read = access === 'read' || (access === 'read-write' && request.method === 'GET');
  const method = read ? 'GET' : 'POST';
  if (request.method !== method)
    return error(405, 'METHOD_NOT_ALLOWED', 'Methode nicht erlaubt.', {Allow: method});
  const origin = request.headers.get('Origin');
  const wrongOrigin = origin !== null && origin !== url.origin;
  const crossSite = request.headers.get('Sec-Fetch-Site') === 'cross-site';
  const missingMarker = !read && request.headers.get('X-Planner-Request') !== '1';
  const missingOrigin = !read && access !== 'inference' && origin === null;
  if (wrongOrigin || crossSite || missingMarker || missingOrigin)
    return error(403, 'CROSS_ORIGIN_REQUEST', 'Diese Anfrage ist nicht erlaubt.');
  if (url.search) return error(400, 'INVALID_REQUEST', 'Dieser Endpunkt erwartet keine URL-Parameter.');
  return null;
}

export async function runMorningTick(env, {owner, origin, clock, aiTransport, publicTransport, oauthTransport}) {
  const transport = aiTransport ?? (outbound => globalThis.fetch(outbound));
  return prepareMorning({
    env,
    owner,
    origin,
    now: clock(),
    json,
    error,
    transport: publicTransport,
    performanceScope: {owner, siteOrigin: origin, clock, transport: oauthTransport},
    generate: editorialGenerator(transport)
  });
}

export async function handleAIRequest(request, env = {}, options = {}) {
  const url = new URL(request.url);
  // Review assets apply their own team membership checks and opaque 404s.
  if (url.pathname.startsWith('/api/ai/review-asset/')) return reviewAsset(request, env);
  const route = routes.get(url.pathname);
  if (!route) return null;
  let owner;
  try {
    owner = trustedRequestOwner(request);
  } catch {
    return error(401, 'SIGN_IN_REQUIRED', 'Bitte mit ChatGPT anmelden.');
  }
  const rejected = checkRequest(request, url, route.access);
  if (rejected) return rejected;
  const {transport = outbound => globalThis.fetch(outbound)} = options;
  const performanceScope = {
    owner,
    siteOrigin: url.origin,
    clock: options.clock ?? Date.now,
    transport: options.oauthTransport,
    loadConnection: options.loadConnection,
    loadPerformanceAccount: options.loadPerformanceAccount
  };

  return route.handle({
    operation: route.operation,
    request,
    env,
    owner,
    url,
    options,
    performanceScope,
    transport,
    brand: request.headers.get('X-Takt-Brand'),
    postId: request.headers.get('X-Takt-Post')
  });
}

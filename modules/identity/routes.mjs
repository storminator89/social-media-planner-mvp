import {readRequestBytes} from '../security/request-body.mjs';
import {listMembers, setAccess} from './members.mjs';
import {beginGoogle, finishGoogle} from './google.mjs';
import {beginSession, endSession, loginAllowed, newInvite, cancelInvites, listAccess} from './accounts.mjs';
import {
  callbackPath,
  loginAge,
  sessionAge,
  opaquePattern,
  plannerEntries,
  isPhotoFormat,
  stockFormats,
  hasStockScene
} from './policy.mjs';
import {flowCookie, sessionCookie, readCookie, cookie, redirect, signInPage, accountPage} from './pages.mjs';

export function safeDestination(path, assets) {
  if (path === '/konto' || path === '/' || plannerEntries.includes(path)) return path;
  if (typeof path === 'string' && path.startsWith('/#designer?foto=')) {
    const parts = path.split('&format=');
    if (parts.length === 2 && plannerEntries.includes(parts[0]) && isPhotoFormat(parts[0], parts[1]))
      return path;
    return '/';
  }
  if (typeof path === 'string' && path.startsWith('/#designer?motiv=')) {
    const parts = path.split('&format=');
    if (parts[1] === 'kulisse' && !hasStockScene(parts[0])) return '/';
    if (parts.length === 2 && plannerEntries.includes(parts[0]) && stockFormats.includes(parts[1])) return path;
    return '/';
  }
  return typeof path === 'string' && /^\/[a-z0-9-]+\.html$/.test(path) && Object.hasOwn(assets, path) ? path : '/';
}

function denied(status = 403) {
  return Response.json({error: {code: 'ACCESS_DENIED', message: 'Zugriff nicht möglich.'}}, {status});
}
export function localWrite(request, config) {
  const site = request.headers.get('Sec-Fetch-Site');
  return request.headers.get('Origin') === config.origin && (!site || site === 'same-origin');
}
async function form(request) {
  try {
    if (!/^application\/x-www-form-urlencoded(?:;\s*charset=utf-8)?$/i.test(request.headers.get('Content-Type')))
      return null;
    const bytes = await readRequestBytes(request, 1024, 3000);
    const params = new URLSearchParams(new TextDecoder('utf-8', {fatal: true}).decode(bytes));
    return new Set(params.keys()).size === params.size ? params : null;
  } catch {
    return null;
  }
}

export async function identityRoute(request, {db, config, session, clock, transport, clientSecret, assets}) {
  const url = new URL(request.url),
    path = url.pathname;
  if (path === '/anmelden' && request.method === 'GET') {
    return session ? redirect('/konto') : signInPage(config, '/', url.searchParams.get('notice'));
  }
  if (path === '/konto' && request.method === 'GET') {
    return session
      ? accountPage(config, session, await listAccess(db, session, clock()))
      : signInPage(config, '/konto');
  }
  if (path === callbackPath && request.method === 'GET') {
    const clear = cookie(flowCookie);
    if (session) return redirect('/konto', [clear]);
    try {
      const verifier = readCookie(request, flowCookie);
      const identity = await finishGoogle(db, config, {url, verifier, clock, transport, clientSecret});
      if (identity.cancelled) return redirect('/anmelden?notice=cancel', [clear]);
      const token = await beginSession(db, config, identity, clock());
      if (!token) return redirect('/anmelden?notice=denied', [clear]);
      return redirect(safeDestination(identity.destination, assets), [
        clear,
        cookie(sessionCookie, token, sessionAge / 1000)
      ]);
    } catch {
      return redirect('/anmelden?notice=invalid', [clear]);
    }
  }
  if (path === '/auth/status' && request.method === 'GET') {
    const active = session && request.headers.get('X-Takt-Window') === session.proof;
    return new Response(null, {status: active ? 204 : 401});
  }
  if (path === '/auth/members' && request.method === 'GET') {
    if (!session || session.role !== 'operator' || request.headers.get('X-Takt-Window') !== session.proof)
      return denied();
    const result = await listMembers(db, session, url.searchParams.get('after') ?? '');
    return result ? Response.json(result) : denied(400);
  }
  if (request.method !== 'POST' || url.search) return denied(405);
  if (!localWrite(request, config)) return denied();
  const fields = await form(request);
  if (!fields) return denied(400);
  if (path === '/auth/google') {
    if (session) return redirect('/konto');
    if (!(await loginAllowed(db, request, clock()))) return signInPage(config, '/', 'later', 429);
    const destination = safeDestination(fields.get('destination'), assets),
      invite = fields.get('invite');
    if (invite && !opaquePattern.test(invite)) return denied(400);
    const login = await beginGoogle(db, config, {now: clock(), invite, destination});
    return redirect(login.location, [cookie(flowCookie, login.verifier, loginAge / 1000)]);
  }
  if (!session || fields.get('proof') !== session.proof) return denied();
  if (path === '/auth/logout' || path === '/auth/logout-all') {
    const device = fields.get('device');
    if (device && !opaquePattern.test(device)) return denied(400);
    await endSession(db, session, path === '/auth/logout-all', device);
    return redirect('/anmelden?notice=signedout', [cookie(sessionCookie), cookie(flowCookie)], true);
  }
  if (session.role !== 'operator') return denied();
  if (path === '/auth/members') {
    if (request.headers.get('X-Takt-Window') !== session.proof) return denied();
    const saved = await setAccess(db, session, fields, clock());
    return saved ? new Response(null, {status: 204}) : denied(409);
  }
  if (config.registration !== 'invite') return denied();
  if (path === '/auth/invite') {
    if (request.headers.get('X-Takt-Window') !== session.proof) return denied();
    const code = await newInvite(db, session, clock());
    return code ? Response.json({invite: code}) : denied(429);
  }
  if (path === '/auth/revoke-invites') {
    await cancelInvites(db, session);
    return redirect('/konto');
  }
  return denied(404);
}

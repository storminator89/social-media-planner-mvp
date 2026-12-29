import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {createDomainHandler} from '../../worker/domain.mjs';
import {tenantId, digest} from '../../modules/identity/policy.mjs';
import {D1TestAdapter, R2TestAdapter} from '../data/support.mjs';
import {createProviderFixture} from '../youtube-oauth/youtube-provider-fixture.mjs';

export const origin = 'https://west.atelier.example';
export const originB = 'https://ost.atelier.example';
export const demoEmail = 'lina@example.org';
export const stamp = Date.parse('2026-12-29T11:00:00Z');
export const formHeaders = {'Content-Type': 'application/x-www-form-urlencoded'};
export function opaque() {
  return randomBytes(32).toString('base64url');
}
export function cookies(response) {
  return response.headers
    .getSetCookie()
    .map(value => value.split(';')[0])
    .filter(value => !value.endsWith('='))
    .join('; ');
}

export async function makeFixture(t, {site = origin, registration = 'open', provider, bucket} = {}) {
  const DB = new D1TestAdapter();
  const sql = DB.sql;
  t?.after(() => sql.close());
  for (const {tag} of JSON.parse(
    readFileSync(new URL('../../drizzle/meta/_journal.json', import.meta.url))
  ).entries.slice(8)) {
    sql.exec(readFileSync(new URL('../../drizzle/' + tag + '.sql', import.meta.url), 'utf8'));
  }
  sql.exec(readFileSync(new URL('../../domain/identity.sql', import.meta.url), 'utf8'));
  const siteId = await tenantId(site);
  sql.prepare('INSERT INTO domain_installation(id,site_id,origin) VALUES(1,?,?)').run(siteId, site);
  let now = stamp;
  const clock = () => now;
  const google = provider ?? (await createProviderFixture({clock}));
  google.options.claims = {email: demoEmail, email_verified: true};
  google.options.token.scope = 'openid https://www.googleapis.com/auth/userinfo.email';
  const env = {
    DB,
    BUCKET: bucket ?? new R2TestAdapter(),
    TAKT_SITE_ORIGIN: site,
    TAKT_SITE_ID: siteId,
    TAKT_REGISTRATION: registration,
    TAKT_DOMAIN_NAME: 'Atelier West',
    TAKT_GOOGLE_CLIENT_ID: google.clientId,
    TAKT_GOOGLE_CLIENT_SECRET: google.clientSecret
  };
  const page = {
    type: 'text/html; charset=utf-8',
    body: '<html><head></head><body>Private application</body></html>'
  };
  const app = createDomainHandler({
    assets: {'/index.html': page, '/studio.html': page},
    clock,
    googleTransport: google.transport
  });
  const fetch = (path, {headers, method = 'GET', body, cookie, proof, source = site} = {}) => {
    const h = new Headers(headers);
    if (cookie) h.set('Cookie', cookie);
    if (proof) h.set('X-Takt-Window', proof);
    if (source && method !== 'GET') h.set('Origin', source);
    return app.fetch(new Request(site + path, {method, headers: h, body}), env);
  };
  const submit = (path, fields = {}, auth = {}) =>
    fetch(path, {
      method: 'POST',
      headers: formHeaders,
      body: new URLSearchParams(fields).toString(),
      ...auth
    });
  async function begin({invite = '', destination = '/'} = {}) {
    const res = await submit('/auth/google', {invite, destination});
    assert.equal(res.status, 303);
    const target = new URL(res.headers.get('Location'));
    const params = target.searchParams;
    assert.equal(target.origin + target.pathname, 'https://accounts.google.com/o/oauth2/v2/auth');
    const code = opaque();
    google.setAttempt({nonce: params.get('nonce'), codeChallenge: params.get('code_challenge')}, code);
    const path = '/auth/google/callback?' + new URLSearchParams({code, state: params.get('state')});
    return {res, target, params, code, path, cookie: cookies(res)};
  }
  async function finish(flow) {
    return fetch(flow.path, {
      cookie: flow.cookie,
      headers: {'Sec-Fetch-Site': 'cross-site', 'Sec-Fetch-Mode': 'navigate', 'Sec-Fetch-Dest': 'document'}
    });
  }
  async function signIn(options) {
    const start = await begin(options);
    const res = await finish(start);
    assert.equal(res.headers.get('Location'), options?.destination ?? '/');
    const cookie = cookies(res);
    const document = await fetch('/', {cookie});
    const proof = (await document.text()).match(/data-window="([\w-]{43})"/)?.[1];
    assert.ok(proof);
    return {cookie, proof};
  }
  async function makeInvite(role = 'member', expires = clock() + 3600000) {
    const code = opaque();
    sql
      .prepare('INSERT INTO domain_invites(invite_hash,role,issued_ms,expires_ms) VALUES(?,?,?,?)')
      .run(await digest(code), role, clock(), expires);
    return code;
  }
  return {
    site,
    env,
    sql,
    google,
    clock,
    advance: ms => {
      now += ms;
    },
    app,
    fetch,
    submit,
    begin,
    finish,
    signIn,
    makeInvite
  };
}

import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {makeFixture, origin, originB, opaque, cookies} from './support.mjs';
import {GOOGLE_TOKEN_ENDPOINT, GOOGLE_JWKS_ENDPOINT} from '../../modules/oauth/google-endpoints.mjs';

test('Google code flow uses dedicated scopes, confidential PKCE and a host-only revocable session', async t => {
  const f = await makeFixture(t);
  const login = await f.fetch('/');
  assert.equal(login.status, 200);
  assert.match(login.headers.get('Cache-Control'), /no-store/);
  const text = await login.text();
  assert.match(text, /Mit Google fortfahren/);
  assert.doesNotMatch(text, /Private application|signin-with-chatgpt|YouTube/);
  const a = await f.begin({destination: '/studio.html'});
  assert.equal(a.params.get('scope'), 'openid email');
  assert.equal(a.params.get('redirect_uri'), origin + '/auth/google/callback');
  assert.equal(a.params.get('code_challenge_method'), 'S256');
  assert.equal(a.params.get('client_id'), f.google.clientId);
  assert.equal(a.params.get('access_type'), 'online');
  assert.equal(a.params.get('response_type'), 'code');
  assert.ok(a.params.get('state') !== a.params.get('nonce'));
  const verifier = a.cookie.split('=')[1];
  assert.equal(createHash('sha256').update(verifier).digest('base64url'), a.params.get('code_challenge'));
  assert.ok(!a.target.href.includes(verifier));
  assert.ok(!a.target.href.includes(f.google.clientSecret));
  assert.match(
    a.res.headers.get('Set-Cookie'),
    /^__Host-takt-login=[\w-]{43}; Path=\/; Max-Age=600; Secure; HttpOnly; SameSite=Lax$/
  );
  const ticket = f.sql.prepare('SELECT * FROM domain_authorizations').get();
  for (const value of [verifier, a.params.get('state'), a.params.get('nonce')]) {
    assert.ok(!JSON.stringify(ticket).includes(value));
  }
  const response = await f.finish(a);
  assert.equal(response.status, 303);
  assert.equal(response.headers.get('Location'), '/studio.html');
  assert.match(
    response.headers.get('Set-Cookie'),
    /__Host-takt-account=[\w-]{43}; Path=\/; Max-Age=43200; Secure; HttpOnly; SameSite=Lax/
  );
  assert.doesNotMatch(response.headers.get('Set-Cookie'), /Domain=/i);
  const cookie = cookies(response);
  const html = await (await f.fetch('/studio.html', {cookie})).text();
  assert.match(html, /Private application/);
  const row = f.sql.prepare('SELECT * FROM domain_accounts JOIN domain_sessions USING(owner_id)').get();
  assert.equal(row.role, 'member');
  for (const value of [
    f.google.clientSecret,
    f.google.accessToken,
    f.google.subject,
    a.code,
    cookie.split('=')[1]
  ]) {
    assert.ok(!JSON.stringify(row).includes(value) && !html.includes(value));
  }
  assert.deepEqual(
    f.google.requests.map(r => r.url),
    [GOOGLE_TOKEN_ENDPOINT, GOOGLE_JWKS_ENDPOINT]
  );
  const form = new URLSearchParams(await f.google.requests[0].text());
  assert.equal(form.get('redirect_uri'), origin + '/auth/google/callback');
  assert.equal(form.get('client_secret'), f.google.clientSecret);
  assert.equal(form.get('code_verifier'), verifier);
  assert.equal(form.get('code'), a.code);
  assert.equal((await f.finish(a)).headers.get('Location'), '/anmelden?notice=invalid');
  assert.equal(f.google.requests.length, 2);
});

test('one-time browser binding cannot be exchanged by another device, after expiry or with duplicate parameters', async t => {
  const f = await makeFixture(t);
  const a = await f.begin(),
    b = await f.begin();
  for (const invalid of [
    {...a, cookie: b.cookie},
    {...a, cookie: ''},
    {...a, cookie: a.cookie + '; ' + a.cookie},
    {...a, path: a.path + '&state=' + a.params.get('state')},
    {...a, path: a.path.replace(a.params.get('state'), opaque())}
  ]) {
    assert.equal((await f.finish(invalid)).headers.get('Location'), '/anmelden?notice=invalid');
  }
  const responses = await Promise.all([f.finish(a), f.finish(a)]);
  assert.deepEqual(responses.map(r => r.headers.get('Location')).sort(), ['/', '/anmelden?notice=invalid']);
  assert.equal(f.google.requests.length, 2);
  f.advance(600000);
  assert.equal((await f.finish(b)).headers.get('Location'), '/anmelden?notice=invalid');
  for (const suffix of ['&iss=https://invalid.example', '&id_token=value', '&code=duplicate', '&error=error']) {
    const flow = await f.begin();
    assert.equal(
      (await f.finish({...flow, path: flow.path + suffix})).headers.get('Location'),
      '/anmelden?notice=invalid'
    );
  }
  assert.equal(f.google.requests.length, 2);
});

test('unverified email, foreign client, wrong issuer, time, signature, nonce and presented tokens are rejected', async t => {
  const f = await makeFixture(t);
  const claims = {...f.google.options.claims};
  for (const extra of [
    {email_verified: false},
    {email_verified: 'true'},
    {email: ''},
    {email: 'no-at'},
    {sub: ''},
    {nonce: opaque()},
    {iss: 'https://accounts.google.com.other.example'},
    {aud: 'other-client'},
    {azp: 'other-client'},
    {exp: 1},
    {iat: Math.floor(f.clock() / 1000) - 620},
    {at_hash: 'none'}
  ]) {
    f.google.options.claims = {...claims, ...extra};
    const res = await f.finish(await f.begin());
    assert.equal(res.headers.get('Location'), '/anmelden?notice=invalid');
    assert.equal(cookies(res), '');
  }
  f.google.options.claims = claims;
  f.google.options.header = {alg: 'none'};
  assert.equal((await f.finish(await f.begin())).headers.get('Location'), '/anmelden?notice=invalid');
  f.google.options.header = {};
  f.google.options.jwks = {keys: []};
  assert.equal((await f.finish(await f.begin())).headers.get('Location'), '/anmelden?notice=invalid');
  const attempt = await f.begin();
  f.google.options.jwks = null;
  const token = await f.google.signJWT({claims});
  const parts = token.split('.');
  parts[2] = (parts[2][0] === 'a' ? 'b' : 'a') + parts[2].slice(1);
  f.google.options.jwt = parts.join('.');
  assert.equal((await f.finish(attempt)).headers.get('Location'), '/anmelden?notice=invalid');
  assert.equal(f.sql.prepare('SELECT count(*) AS n FROM domain_accounts').get().n, 0);
});

test('a fresh sign-in restores a known planning screen without telling Google which one', async t => {
  const f = await makeFixture(t);
  for (const screen of [
    'versandwarnungen',
    'drafts',
    'queue',
    'calendar',
    'designer?motiv=sailday',
    'designer?motiv=catvinyl&format=instagram-story',
    'designer?motiv=sailday&format=motiv',
    'designer?motiv=sailday&format=story-video',
    'designer?motiv=bowlroll&format=kulisse'
  ]) {
    const destination = '/#' + screen;
    const start = await f.begin({destination});
    assert.ok(!start.target.href.includes(screen));
    assert.equal((await f.finish(start)).headers.get('Location'), destination);
  }
});

test('login rejects cross-origin writes, arbitrary returns and credential-bearing errors', async t => {
  const f = await makeFixture(t);
  for (const source of [null, 'null', originB]) {
    assert.equal((await f.submit('/auth/google', {}, {source})).status, 403);
  }
  for (const destination of [
    '//bad.example',
    '/#versandwarnungen?post=private',
    '/#designer?motiv=unlisted',
    '/#designer?motiv=unlisted&format=instagram-story',
    '/#calendar&format=instagram-square',
    '/#designer?motiv=sailday&format=custom',
    '/#designer?motiv=sailday&format=kulisse',
    '/#designer?motiv=bowlroll&format=kulisse&post=private',
    '/#designer?motiv=sailday&format=story-video&redirect=other',
    '/#designer?motiv=sailday&format=motiv&format=instagram-story',
    '/#designer?motiv=sailday&format=instagram-story&post=private',
    '/#designer?motiv=sailday&post=private',
    '/#designer?motiv=//bad.example',
    '/#einladung=secret',
    '/#queue\r\nLocation: https://bad.example',
    '/studio.html?secret=a',
    '/%2fsite',
    '/api/planner/state',
    '/auth/google',
    '/unknown.html'
  ]) {
    assert.equal((await f.finish(await f.begin({destination}))).headers.get('Location'), '/');
  }
  const attempt = await f.begin();
  f.google.overrides.set(GOOGLE_TOKEN_ENDPOINT, () => {
    throw Error(f.google.clientSecret);
  });
  const failure = await f.finish(attempt);
  assert.equal(failure.headers.get('Location'), '/anmelden?notice=invalid');
  assert.ok(!JSON.stringify([...failure.headers]).includes(f.google.clientSecret));
  assert.equal(await failure.text(), '');
  assert.equal((await f.finish(attempt)).headers.get('Location'), '/anmelden?notice=invalid');
});

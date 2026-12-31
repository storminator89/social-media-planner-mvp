// npm run build && node tests/domain-browser.mjs
// Test real Secure cookies and form redirects using a temporary local TLS
// origin. All DNS is confined to loopback. Google and its signing keys are fixtures.
import assert from 'node:assert/strict';
import {createServer} from 'node:https';
import {execFileSync} from 'node:child_process';
import {once} from 'node:events';
import {mkdtempSync, readFileSync, rmSync, mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {makeFixture, opaque, origin} from './identity/support.mjs';
import {createProviderFixture} from './youtube-oauth/youtube-provider-fixture.mjs';
import {designerBrowser, testDesignAssets} from './designer/browser.mjs';
import worker from '../dist/domain/index.js';

const {chromium} = await import(process.env.SOCIAL_QA_PLAYWRIGHT || 'playwright');
const provider = await createProviderFixture();
const f = await makeFixture(null, {provider});
f.env.DESIGN_ASSETS = testDesignAssets;
f.env.TAKT_AI_VAULT_KEY = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64');
const dir = mkdtempSync(join(tmpdir(), 'takt-domain-test-'));
const host = new URL(origin).host,
  errors = [],
  redirects = [];
const shots = process.env.SOCIAL_QA_SCREENSHOTS;
const savedFetch = globalThis.fetch;
let browser, server;

async function respond(req, res) {
  try {
    if (req.headers.host === 'accounts.google.com') {
      const url = new URL(req.url, 'https://accounts.google.com'),
        p = url.searchParams;
      assert.equal(req.method, 'GET');
      assert.equal(url.pathname, '/o/oauth2/v2/auth');
      assert.equal(p.get('redirect_uri'), origin + '/auth/google/callback');
      assert.equal(p.get('scope'), 'openid email');
      assert.ok(!req.headers.cookie);
      assert.ok(!req.headers.referer);
      const code = opaque();
      provider.setAttempt({nonce: p.get('nonce'), codeChallenge: p.get('code_challenge')}, code);
      redirects.push(url.pathname);
      const location = origin + '/auth/google/callback?' + new URLSearchParams({code, state: p.get('state')});
      res.writeHead(302, {Location: location, 'Cache-Control': 'no-store'}).end();
      return;
    }
    assert.equal(req.headers.host, host);
    assert.ok(req.url.startsWith('/') && !req.url.startsWith('//'));
    const bytes = [];
    for await (const part of req) bytes.push(part);
    const request = new Request(origin + req.url, {
      method: req.method,
      headers: req.headers,
      ...(bytes.length ? {body: Buffer.concat(bytes)} : {})
    });
    const response = await worker.fetch(request, f.env);
    const headers = Object.fromEntries(response.headers);
    if (headers['set-cookie']) headers['set-cookie'] = response.headers.getSetCookie();
    res.writeHead(response.status, headers);
    res.end(Buffer.from(await response.arrayBuffer()));
  } catch (error) {
    errors.push(error.name);
    res.writeHead(500).end();
  }
}

async function newBrowser() {
  const context = await browser.newContext({
    locale: 'de-DE',
    ignoreHTTPSErrors: true,
    viewport: {width: 1440, height: 940}
  });
  context.setDefaultTimeout(26000);
  context.on('page', page => {
    page.on('pageerror', err => errors.push(err.message.slice(0, 120)));
    page.on('console', message => {
      if (message.type() === 'error' && message.text().includes('Content Security Policy'))
        errors.push('CSP ' + message.text().slice(0, 90));
    });
    page.on('response', response => {
      if (process.env.TAKT_TEST_TRACE && (response.request().isNavigationRequest() || response.status() >= 400)) {
        const url = new URL(response.url());
        console.log(response.status(), url.pathname, url.searchParams.get('notice') ?? '');
      }
      if (response.status() >= 500)
        errors.push('Server ' + response.status() + ' ' + new URL(response.url()).pathname);
    });
  });
  return context;
}

async function snap(page, label, width, height = 900) {
  await page.setViewportSize({width, height});
  await page.evaluate(() => document.fonts.ready);
  await page.evaluate(
    () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))
  );
  assert.ok(
    await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
    label + ' ' + width
  );
  if (!shots) return;
  mkdirSync(shots, {recursive: true});
  await page.screenshot({path: join(shots, label + '-' + width + '.png'), animations: 'disabled', fullPage: true});
  if ((label === 'google-login' && width === 1440) || (label === 'members' && width === 390)) {
    await page.screenshot({
      path: join(shots, label + '.jpg'),
      quality: 90,
      animations: 'disabled',
      fullPage: true
    });
  }
}

async function enter(page) {
  await page.getByRole('button', {name: 'Mit Google fortfahren'}).click();
  await page.waitForSelector('.app-shell:not([inert])').catch(async error => {
    console.log(
      'Page',
      new URL(page.url()).pathname,
      await page.title(),
      redirects.length,
      provider.requests.length
    );
    throw error;
  });
  assert.equal(new URL(page.url()).origin, origin);
  const cookies = await page.context().cookies();
  const session = cookies.find(c => c.name === '__Host-takt-account');
  assert.ok(session?.secure && session.httpOnly && session.sameSite === 'Lax' && session.domain === host);
  assert.ok(!cookies.some(c => c.name === '__Host-takt-login'));
  assert.ok(!(await page.evaluate(() => document.cookie.includes('takt-account'))));
}

const draftText = 'Unser privater Entwurf für den nächsten Workshop';
async function drafts(page) {
  return page.evaluate(async () => {
    const response = await fetch('/api/planner/state', {cache: 'no-store'});
    if (!response.ok) throw Error('Could not read the authenticated planner');
    return (await response.json()).posts.map(post => [post.stage, post.body]);
  });
}

async function saveDraft(page) {
  await page.goto(origin + '/#drafts');
  await page.locator('.create-post[data-action=new-draft]').click();
  await page.locator('#post-text').fill(draftText);
  await page.locator('#composer-channels input[value=facebook]').check();
  await page.locator('#save-draft').click();
  await page.locator('#composer').waitFor({state: 'hidden'});
  await page.reload();
  await page.locator('.app-shell:not([inert])').waitFor();
  assert.deepEqual(await drafts(page), [['draft', draftText]]);
}

try {
  const cert = join(dir, 'cert.pem'),
    key = join(dir, 'key.pem');
  execFileSync(
    'openssl',
    [
      'req',
      '-x509',
      '-newkey',
      'rsa:2048',
      '-sha256',
      '-nodes',
      '-days',
      '1',
      '-subj',
      '/CN=' + host,
      '-addext',
      'subjectAltName=DNS:' + host,
      '-keyout',
      key,
      '-out',
      cert
    ],
    {stdio: 'ignore'}
  );
  server = createServer({cert: readFileSync(cert), key: readFileSync(key)}, respond);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  globalThis.fetch = provider.transport;
  browser = await chromium.launch({
    executablePath: process.env.SOCIAL_QA_CHROMIUM,
    ...(process.env.TAKT_TEST_DESIGNER ? {ignoreDefaultArgs:['--hide-scrollbars']} : {}),
    args: [
      ...(process.env.TAKT_TEST_DESIGNER ? ['--force-device-scale-factor=1.65'] : []),
      '--no-proxy-server',
      '--disable-background-networking',
      '--host-resolver-rules=MAP ' +
        host +
        ' 127.0.0.1:' +
        server.address().port +
        ', MAP accounts.google.com 127.0.0.1:' +
        server.address().port +
        ', MAP * ~NOTFOUND'
    ]
  });
  const context = await newBrowser();
  if (process.env.TAKT_TEST_DESIGNER) {
    for (const [stock, allowed] of [
      ['sailday&format=instagram-story', true],
      ['sailday&format=motiv', true],
      ['sailday&format=instagram-story&post=private', false]
    ]) {
      const login = await context.newPage();
      const path = '/#designer?motiv=' + stock;
      await login.goto(origin + path);
      assert.equal(await login.locator('#login [name=destination]').inputValue(), allowed ? path : '/');
      await login.close();
    }
  }
  const page = await context.newPage();
  await page.goto(origin + '/#versandwarnungen');
  if (!process.env.TAKT_TEST_FAST)
    for (const [w, h] of [
      [1440, 940],
      [1024, 768],
      [768, 924],
      [390, 844],
      [320, 568]
    ]) {
      await snap(page, 'google-login', w, h);
    }
  await page.setViewportSize({width: 1440, height: 940});
  await enter(page);
  await page.locator('#delivery-alerts[open]').waitFor();
  await page.locator('#delivery-alerts [data-da=close]').click();
  console.log('A push notification reopens delivery alerts after Google sign-in.');
  await saveDraft(page);
  if(process.env.TAKT_TEST_DESIGNER)await designerBrowser(context,origin,shots);
  await page.locator('[data-action=settings]:visible').first().click();
  await page.getByRole('link', {name: 'Mein Konto'}).click();
  await page.getByRole('heading', {name: 'Dein Konto'}).waitFor();
  await snap(page, 'account', 1440, 940);
  await page.locator('#logout button').click();
  await page.waitForURL('**/anmelden?notice=signedout');
  assert.equal(await page.evaluate(async () => (await fetch('/api/planner/state')).status), 401);
  console.log(
    'Google registration, authenticated application, account settings, logout and responsive layout passed.'
  );
  f.env.TAKT_REGISTRATION = 'invite';
  provider.options.claims = {email: 'contact@example.org', email_verified: true, sub: 'operator'};
  const link = origin + '/anmelden#einladung=' + (await f.makeInvite('operator', Date.now() + 3600000));
  await page.goto(link);
  assert.equal(page.url(), origin + '/anmelden');
  await page.getByRole('heading', {name: 'Einladung annehmen'}).waitFor();
  await enter(page);
  assert.deepEqual(await drafts(page), []);
  await page.goto(origin + '/konto');
  await page.locator('#access summary').click();
  await snap(page, 'access', 1440, 940);
  await snap(page, 'access', 390, 844);
  await page.getByRole('button', {name: 'Einladungslink erstellen'}).click();
  await page.locator('#invitation:visible').waitFor();
  const invitation = await page.locator('#invitation').inputValue();
  assert.ok(invitation.startsWith(origin + '/anmelden#einladung='));
  provider.options.claims = {email: 'luca@example.org', email_verified: true, sub: 'member'};
  const visitor = await newBrowser(),
    member = await visitor.newPage();
  await member.goto(invitation);
  await enter(member);
  assert.deepEqual(await drafts(member), []);
  if(process.env.TAKT_TEST_DESIGNER){
    const index=await member.evaluate(async()=> (await fetch('/api/planner/designs')).json());
    assert.deepEqual(index.designs,[]);
    assert.deepEqual(index.outputs,[]);
    assert.equal(index.market.profile,null);
  }
  await member.evaluate(() => {
    sessionStorage.setItem('takt.demo', 'private');
    localStorage.setItem('takt.demo', 'private');
  });
  const statePage = await visitor.newPage();
  await statePage.goto(origin + '/konto');
  assert.equal(await statePage.locator('#access').count(), 0);
  await statePage.locator('#logout button').click();
  await statePage.waitForURL('**/anmelden?notice=signedout');
  await member.bringToFront();
  await member.waitForURL('**/anmelden**');
  provider.options.claims = {email: 'lina@example.org', email_verified: true, sub: provider.subject};
  await enter(member);
  assert.deepEqual(await drafts(member), [['draft', draftText]]);
  console.log('Private draft survives reload and a new browser session, hidden from both other accounts.');
  assert.equal(
    await member.evaluate(() => localStorage.getItem('takt.demo') || sessionStorage.getItem('takt.demo')),
    null
  );
  assert.equal(redirects.length, 4);
  await page.bringToFront();
  await page.reload();
  await page.locator('#access summary').click();
  await page.getByRole('button', {name: 'Sperren · luca@example.org'}).waitFor();
  await snap(page, 'members', 390, 844);
  await page.getByRole('button', {name: 'Sperren · luca@example.org'}).click();
  await page.getByRole('button', {name: 'Abbrechen'}).click();
  await page.getByRole('button', {name: 'Sperren · luca@example.org'}).click();
  await page.getByRole('dialog').getByRole('button', {name: 'Sperren'}).click();
  await page.getByRole('button', {name: 'Freigeben · luca@example.org'}).waitFor();
  await page.getByRole('button', {name: 'Freigeben · luca@example.org'}).click();
  await page.getByRole('dialog').getByRole('button', {name: 'Freigeben'}).click();
  await page.getByRole('button', {name: 'Sperren · luca@example.org'}).waitFor();
  console.log('Operator link, invitation, browser session isolation and switching users passed.');
  assert.deepEqual(errors, []);
} finally {
  await browser?.close();
  if (server) {
    server.closeAllConnections();
    server.close();
  }
  globalThis.fetch = savedFetch;
  rmSync(dir, {recursive: true, force: true});
  f.sql.close();
  if (errors.length) console.error(errors.slice(0, 4));
}

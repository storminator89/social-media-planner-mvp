// npm run build && node tests/delivery-alerts-browser.mjs
// Test the compiled Worker with real Chromium service-worker registration on a
// temporary loopback origin. Both push endpoints are fixtures. No outbound traffic.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {PlannerRepository} from '../modules/data/repository.mjs';
import {setup, browser as client, origin, owner, hour, iso, meta, social} from './alerts/support.mjs';
import {receive} from './alerts/receiver.mjs';

const {chromium} = await import(
  process.env.SOCIAL_QA_PLAYWRIGHT || '/opt/codex/cua_node/lib/node_modules/playwright/index.mjs'
);
const {default: worker} = await import(process.env.SOCIAL_QA_WORKER || '../dist/server/index.js');
const {env, sql} = setup(null, Date.now());
const screenshots = process.env.SOCIAL_QA_SCREENSHOTS;
const errors = [],
  pushes = [],
  writes = [];
const nativeFetch = globalThis.fetch;
let pushStatus = 201;
const receiver = client();
const {subscription} = receiver;
const timezone = 'Europe/Berlin';
const start = Math.ceil(Date.now() / 60000) * 60000;
env.TAKT_LINKEDIN_SETUP_OWNER = owner;
env.TAKT_CLOUD_QUEUE_MINUTES = '60';

async function seed() {
  const names = {facebook: 'Facebook', linkedin: 'LinkedIn', threads: 'Threads', instagram: 'Instagram'};
  const channels = Object.keys(names).map(id => ({id, platform: id, name: names[id], postingSchedule: null}));
  const repo = new PlannerRepository(env.DB, {hasBucket: true});
  const entries = [
    ['print', 'facebook', -1, 'Vom ersten Entwurf zum fertigen Siebdruck.'],
    ['visit', 'linkedin', 2, 'Unser Atelier öffnet am Samstag die Türen.'],
    ['question', 'threads', 6, 'Welche Farbe sollen wir als Nächstes drucken?']
  ];
  const posts = entries.map(([id, channelId, offset, body]) => {
    const slot = {scheduledAt: iso(start + offset * hour), timezone};
    return {
      id,
      title: '',
      body,
      stage: 'planned',
      scheduleBinding: null,
      ...slot,
      variants: [
        {
          id: id + '-' + channelId,
          channelId,
          body,
          inheritsBody: false,
          format: 'post',
          status: 'planned',
          mediaIds: [],
          ...slot
        }
      ]
    };
  });
  await repo.save(owner, {schemaVersion: 3, revision: 0, settings: {timezone, locale: 'de-DE'}, channels, posts});
  meta(sql, {id: 'print', key: 'a'.repeat(64), status: 'unconfirmed', due: start - hour, changed: start});
  social(sql, {
    id: 'visit',
    provider: 'linkedin',
    target: 'urn:li:organization:4321',
    due: start + 2 * hour,
    changed: start
  });
  sql.exec(
    "UPDATE meta_publications SET target_label='Atelier Nord';UPDATE social_publications SET target_label='Atelier Nord'"
  );
}
async function respond(req, res) {
  try {
    assert.equal(req.headers.host, new URL(address).host);
    assert.ok(req.url.startsWith('/') && !req.url.startsWith('//'));
    const headers = new Headers(req.headers);
    if (headers.has('origin')) {
      assert.equal(headers.get('origin'), address);
      headers.set('origin', origin);
    }
    headers.set('oai-authenticated-user-id', owner);
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    if (req.method !== 'GET') {
      assert.ok(['/api/planner/delivery-alerts', '/api/planner/delivery-alerts/test'].includes(req.url), req.url);
      writes.push(req.method);
    }
    const result = await worker.fetch(
      new Request(origin + req.url, {
        method: req.method,
        headers,
        body: chunks.length ? Buffer.concat(chunks) : undefined
      }),
      env
    );
    res.writeHead(result.status, Object.fromEntries(result.headers));
    res.end(Buffer.from(await result.arrayBuffer()));
  } catch (error) {
    errors.push(error.message);
    res.writeHead(500).end();
  }
}

const server = createServer(respond);
server.listen(0, '127.0.0.1');
await once(server, 'listening');
const address = 'http://127.0.0.1:' + server.address().port;
const browser = await chromium.launch({
  executablePath: process.env.SOCIAL_QA_CHROMIUM || '/usr/bin/chromium',
  args: ['--no-sandbox', '--no-proxy-server', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1']
});
async function pageFor(context) {
  const page = await context.newPage();
  page.setDefaultTimeout(7500);
  page.on('pageerror', error => errors.push(error.message));
  return page;
}
async function capture(page, label) {
  const width = page.viewportSize().width;
  assert.ok(
    await page.evaluate(
      () =>
        document.documentElement.scrollWidth <= innerWidth + 1 &&
        [...document.querySelectorAll('#delivery-alerts[open],.da-scroll,.topbar')].every(
          el => el.scrollWidth <= el.clientWidth + 1
        )
    ),
    'overflow ' + label + ' ' + width
  );
  if (!screenshots) return;
  mkdirSync(screenshots, {recursive: true});
  await page.screenshot({
    path: join(screenshots, 'alerts-' + label + '-' + width + '.png'),
    animations: 'disabled'
  });
}
const button = page => page.locator('#open-delivery-alerts');
const item = page => page.locator('.da-item');
const panel = page => page.locator('#delivery-alerts');
const action = (page, id) =>
  panel(page)
    .locator('[data-da="' + id + '"]')
    .first();
const ready = page => page.waitForSelector('#delivery-alerts[open]:not([aria-busy]) .da-monitor');

async function scenario(width, mode = 'available') {
  const context = await browser.newContext({
    locale: 'de-DE',
    timezoneId: timezone,
    viewport: {width, height: width < 500 ? 844 : 930}
  });
  await context.addInitScript(
    ({subscription, mode}) => {
      if (mode === 'unsupported') {
        Object.defineProperty(window, 'PushManager', {value: null});
        return;
      }
      Object.defineProperty(Notification, 'permission', {
        get: () => (mode === 'blocked' ? 'denied' : sessionStorage.pushPermission || 'default')
      });
      Notification.requestPermission = async () => {
        sessionStorage.pushPermission = 'granted';
        return 'granted';
      };
      const sub = () => ({
        ...subscription,
        toJSON: () => subscription,
        unsubscribe: async () => {
          delete localStorage.pushOn;
          return true;
        }
      });
      PushManager.prototype.subscribe = async options => {
        if (!options.userVisibleOnly || options.applicationServerKey?.length !== 65)
          throw Error('Missing application key');
        localStorage.pushOn = 'yes';
        return sub();
      };
      PushManager.prototype.getSubscription = async () => (localStorage.pushOn ? sub() : null);
    },
    {subscription, mode}
  );
  try {
    const page = await pageFor(context);
    const previousWrites = writes.length;
    await page.goto(address + '/#calendar');
    await page
      .locator('#open-delivery-alerts [data-da-count]')
      .filter({hasText: '3'})
      .waitFor({state: 'attached'});
    await capture(page, 'calendar');
    assert.ok(await button(page).isVisible(), 'bell hidden at ' + width);
    assert.ok(await button(page).locator('[data-da-count]').isVisible(), 'badge hidden at ' + width);
    await button(page).click();
    await ready(page);
    await capture(page, 'inbox');
    assert.equal(await item(page).count(), 3);
    assert.equal(await item(page).first().getAttribute('href'), '/meta.html#receipt=' + 'a'.repeat(64));
    assert.equal(await page.evaluate(() => sessionStorage.pushPermission), undefined);
    assert.equal(writes.length, previousWrites);
    if (mode !== 'available') {
      assert.equal(await action(page, 'enable').count(), 0);
      assert.match(await panel(page).innerText(), /Website-Einstellungen|Browser mit Web Push/);
      return;
    }
    if (width === 1440) {
      await action(page, 'enable').click();
      await ready(page);
      assert.ok(
        (await panel(page).innerText()).includes('Benachrichtigungen aktiv'),
        await panel(page).innerText()
      );
      assert.equal(context.serviceWorkers().length, 1);
      const sw = context.serviceWorkers()[0];
      assert.equal(sw.url(), address + '/delivery-push.js');
      await capture(page, 'active');
      await page.locator('[data-da-approvals]').uncheck();
      await ready(page);
      assert.equal(sql.prepare('SELECT approvals FROM delivery_alert_devices').get().approvals, 0);
      await action(page, 'test').click();
      await page.getByText('Test vom Push-Dienst angenommen.').waitFor();
      assert.equal(pushes.length, 1);
      await page.reload();
      await button(page).click();
      await ready(page);
      assert.equal(await action(page, 'test').isVisible(), false);
      assert.equal(await item(page).count(), 3);
      await capture(page, 'subscribed');
      await panel(page).locator('.da-preferences > summary').click();
      assert.ok(!(await page.locator('[data-da-approvals]').isChecked()));
      // Simulate the test cooldown ending and a permanent rejection by the
      // push provider. Re-enabling must request a fresh subscription.
      sql.exec('UPDATE delivery_alert_devices SET tested_at_ms = NULL');
      pushStatus = 410;
      await action(page, 'test').click();
      await page.getByText('Die Registrierung ist abgelaufen. Bitte erneut aktivieren.').waitFor();
      assert.equal(await page.evaluate(() => localStorage.pushOn), undefined);
      pushStatus = 201;
      await action(page, 'enable').click();
      await ready(page);
      await action(page, 'test').waitFor();
      await panel(page).locator('.da-devices summary').click();
      await action(page, 'remove').click();
      await action(page, 'remove').click();
      await ready(page);
      await action(page, 'enable').waitFor();
      assert.equal(sql.prepare('SELECT count(*) n FROM delivery_alert_devices').get().n, 0);
      await action(page, 'close').click();
      assert.ok(await button(page).evaluate(el => el === document.activeElement));
      await page.goto(address + '/#versandwarnungen');
      await ready(page);
      await item(page).last().click();
      await page.waitForSelector('[data-queue-delivery-post=question]');
      assert.equal(await panel(page).isVisible(), false);
    }
  } finally {
    await context.close();
  }
}

async function closedTab() {
  const context = await browser.newContext();
  await context.grantPermissions(['notifications'], {origin: address});
  try {
    const page = await pageFor(context);
    await page.goto(address + '/#calendar');
    const publicKey = await page.evaluate(async subscription => {
      const {publicKey} = await (await fetch('/api/planner/delivery-alerts')).json();
      const registration = await navigator.serviceWorker.register('/delivery-push.js', {
        scope: '/versandwarnungen/'
      });
      const sw = registration.installing || registration.waiting || registration.active;
      if (sw.state !== 'activated')
        await new Promise(resolve =>
          sw.addEventListener('statechange', () => {
            if (sw.state === 'activated') resolve();
          })
        );
      const res = await fetch('/api/planner/delivery-alerts', {
        method: 'PUT',
        headers: {'X-Planner-Request': '1', 'Content-Type': 'application/json'},
        body: JSON.stringify({subscription, approvals: true})
      });
      if (!res.ok) throw Error('registration failed');
      return publicKey;
    }, subscription);
    const sw = context.serviceWorkers()[0];
    await page.close();
    assert.equal(context.pages().length, 0);
    const sent = pushes.length;
    const run = () => worker.scheduled(null, env);
    await run();
    assert.equal(pushes.length, sent + 1);
    const stamp = sql.prepare('SELECT notified_at_ms FROM delivery_alert_devices').get().notified_at_ms;
    const payload = await receive(pushes.at(-1), receiver, publicKey, stamp);
    // At Chromium's push service boundary inject only the verified plaintext.
    // Chromium displays and stores the real notification without an open tab.
    const result = await sw.evaluate(async data => {
      let completed;
      const event = new PushEvent('push', {data: JSON.stringify(data)});
      Object.defineProperty(event, 'waitUntil', {
        value: work => {
          completed = work;
        }
      });
      self.dispatchEvent(event);
      await completed;
      const list = await self.registration.getNotifications({tag: 'takt-delivery'});
      const copy = list.map(item => item.title);
      for (const entry of list) entry.close();
      return copy;
    }, payload);
    assert.deepEqual(result, ['Takt · Versand prüfen']);
    await run();
    assert.equal(pushes.length, sent + 1);
    assert.equal(context.pages().length, 0);
    console.log(
      'Closed tab: compiled scheduler, encrypted payload, Chromium service worker, notification and deduplication passed.'
    );
  } finally {
    await context.close();
  }
}

try {
  globalThis.fetch = async req => {
    if (req.url !== subscription.endpoint) {
      errors.push('Unexpected transport');
      throw Error('Live requests disabled');
    }
    assert.equal(req.headers.get('Content-Encoding'), 'aes128gcm');
    pushes.push(req);
    return new Response(null, {status: pushStatus});
  };
  await seed();
  if (!process.argv.includes('--closed-only')) {
    for (const width of [390, 320, 1440, 1024, 768]) await scenario(width);
    await scenario(430, 'blocked');
    await scenario(414, 'unsupported');
  }
  await closedTab();
  assert.deepEqual(errors, []);
  if (!process.argv.includes('--closed-only'))
    console.log(
      'Delivery alerts: real Worker + Chromium, permissions, registration, test, settings, revocation, deep link and queue navigation passed.'
    );
} finally {
  globalThis.fetch = nativeFetch;
  await browser.close();
  server.closeAllConnections();
  server.close();
  sql.close();
  if (errors.length) console.error(errors.slice(0, 4));
}

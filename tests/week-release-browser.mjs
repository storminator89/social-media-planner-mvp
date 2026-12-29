// Run after npm run build. All requests stay in the local Worker or the strict
// provider fixture. In particular no authorization or immediate posts are allowed.
import assert from 'node:assert/strict';
import {mkdirSync, readFileSync} from 'node:fs';
import {join} from 'node:path';
import {PlannerRepository} from '../modules/data/repository.mjs';
import {scheduleLocalTime} from '../modules/workflows/posting-schedules.mjs';
import {D1TestAdapter, R2TestAdapter} from './data/support.mjs';

const {chromium} = await import(
  process.env.SOCIAL_QA_PLAYWRIGHT || '/opt/codex/cua_node/lib/node_modules/playwright/index.mjs'
);
const {default: worker} = await import(process.env.SOCIAL_QA_WORKER || '../dist/server/index.js');
const migrations = JSON.parse(
  readFileSync(new URL('../drizzle/meta/_journal.json', import.meta.url))
).entries.slice(8);
const origin = 'https://planner.example',
  owner = 'alice',
  api = '/api/providers/',
  timezone = 'Europe/Berlin';
const screenshots = process.env.SOCIAL_QA_SCREENSHOTS;
const targets = {
  facebook: 'Atelier Nord',
  instagram: '@atelier.nord',
  linkedin: 'Unternehmensseite · Atelier Nord',
  threads: '@ateliernord'
};
const names = {facebook: 'Facebook', instagram: 'Instagram', linkedin: 'LinkedIn', threads: 'Threads', x: 'X'};
const meta = id => ['facebook', 'instagram'].includes(id);

async function seed(page, {DB, BUCKET}, partial, draftMode) {
  for (const {tag} of migrations)
    DB.sql.exec(readFileSync(new URL('../drizzle/' + tag + '.sql', import.meta.url), 'utf8'));
  const repo = new PlannerRepository(DB, {hasBucket: true});
  const jpeg = Buffer.from(
    await page.evaluate(() => {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 420;
      const c = canvas.getContext('2d');
      c.fillStyle = '#ffedcd';
      c.fillRect(0, 0, 420, 420);
      c.fillStyle = '#fc7743';
      c.beginPath();
      c.arc(302, 152, 95, 0, 2 * Math.PI);
      c.fill();
      c.fillStyle = '#155c53';
      for (let i = 0; i < 4; i++) {
        c.beginPath();
        c.ellipse(32 + i * 88, 260 + i * 32, 57, 142, -0.75, 0, 2 * Math.PI);
        c.fill();
      }
      return canvas.toDataURL('image/jpeg').split(',')[1];
    }),
    'base64'
  );
  const media = {id: 'print', name: 'Druck.jpg'};
  await BUCKET.put('alice/print', jpeg);
  await repo.addMedia(owner, {
    id: media.id,
    key: 'alice/print',
    filename: media.name,
    mimeType: 'image/jpeg',
    size: jpeg.length,
    altText: 'Blätter und Sonne'
  });
  const monday = new Date();
  monday.setUTCDate(monday.getUTCDate() + 7 - ((monday.getUTCDay() + 6) % 7));
  monday.setUTCHours(8, 30, 0, 0);
  const post = (id, day, bodies) => {
    const slot = {scheduledAt: new Date(+monday + day * 86400000).toISOString(), timezone};
    return {
      id,
      title: '',
      body: 'Gemeinsamer Text',
      stage: 'planned',
      scheduleBinding: null,
      ...slot,
      variants: Object.entries(bodies).map(([channelId, body]) => ({
        id: id + '-' + channelId,
        channelId,
        body,
        inheritsBody: false,
        format: 'post',
        status: 'planned',
        ...slot,
        mediaIds: channelId === 'instagram' ? [media.id] : []
      }))
    };
  };
  const posts = [
    post('visit', 0, {
      facebook: 'Am Montag öffnen wir unser Atelier. Kommt auf einen Kaffee vorbei!',
      instagram: 'Das Licht am Morgen, die ersten Drucke des Jahres. #atelier'
    }),
    post('process', 1, {
      linkedin: 'Was eine gute Druckvorlage ausmacht. Ein Blick hinter die Kulissen unserer Werkstatt.'
    }),
    post('workshop', 2, {threads: 'Welche Farbe sollen wir zuerst drucken?'}),
    post('recap', 4, {facebook: 'Fünf Tage, fünf Motive. Unsere Lieblingsstücke der Woche.'}),
    post('outside', 7, {facebook: 'Dieser Termin gehört zur nächsten Woche.'})
  ];
  if (partial) posts.push(post('manual', 3, {x: 'Ein Entwurf für X'}));
  if (draftMode)
    for (const p of posts.slice(1, 3)) {
      p.tags = ['Vorschlag ' + scheduleLocalTime(p.scheduledAt, timezone).replace('T', ' ')];
      p.stage = 'draft';
      p.scheduledAt = null;
      for (const v of p.variants) {
        v.scheduledAt = null;
        v.status = 'draft';
      }
    }
  const channels = Object.keys(names).map(id => ({id, platform: id, name: names[id], postingSchedule: null}));
  const {revision} = await repo.save(owner, {
    schemaVersion: 3,
    revision: 0,
    settings: {timezone},
    channels,
    posts
  });
  return {posts, media, revision, monday};
}

function providerFixture({posts, media, revision}, partial) {
  const grant = {id: 'df51333b-bd96-4bb5-b166-553701ac580d', revision: 4, expiresAtMs: Date.now() + 27 * 86400000};
  const empty = {receipts: [], hasMore: false};
  const reviews = new Map(),
    jobs = [],
    receipts = [],
    writes = [];
  const gate = Promise.withResolvers();
  let allowed = false;
  const responses = {
    'meta/oauth/readiness': {
      schemaVersion: 1,
      provider: 'meta',
      stage: 'linked',
      publishingEnabled: true,
      instagramPublishingEnabled: true,
      canStart: false,
      canDisconnect: true,
      connection: {
        ...grant,
        pageId: '202',
        pageName: targets.facebook,
        instagramAccountId: '303',
        instagramUsername: 'atelier.nord'
      }
    },
    'meta/publishing/history': empty,
    'meta/publishing/schedule': {
      enabled: true,
      runnerReady: true,
      jobs,
      hasMore: false,
      cloudMinutes: 60,
      nativeFacebook: true
    },
    'linkedin/publishing/pages': {configured: true, connected: true, pages: [{id: '1849', name: 'Atelier Nord'}]},
    'social/publishing/history': {readyProviders: ['linkedin', 'threads'], receipts, hasMore: false},
    'bluesky/publishing/history': empty,
    'mastodon/publishing/history': empty,
    'youtube/planner/receipts': {schemaVersion: 1, ...empty}
  };
  async function handle(route, path) {
    const req = route.request();
    assert.equal(req.headers()['x-planner-request'], '1');
    assert.equal(req.headers()['oai-authenticated-user-id'], undefined);
    if (req.method() === 'GET') {
      assert.ok(Object.hasOwn(responses, path), 'Unexpected provider read ' + path);
      return route.fulfill({json: responses[path]});
    }
    assert.equal(req.method(), 'POST');
    const body = req.postDataJSON();
    if (path.endsWith('/preview')) {
      const {postId, channelId: provider} = body.source;
      const source = {postId, channelId: provider, revision};
      const post = posts.find(p => p.id === postId);
      assert.notEqual(postId, 'outside');
      assert.ok(targets[provider]);
      const text = post.variants.find(v => v.channelId === provider).body;
      const slot = {scheduledAt: post.scheduledAt, timezone};
      const id = (reviews.size + 1).toString(16).padStart(meta(provider) ? 64 : 43, '0');
      const targetLabel = targets[provider];
      const image = provider === 'instagram' ? media : null;
      assert.deepEqual(
        body,
        meta(provider)
          ? {source, provider, text, mediaId: image?.id ?? null}
          : provider === 'linkedin'
            ? {source, organizationId: '1849'}
            : {source}
      );
      reviews.set(id, {provider, postId, targetLabel, ...slot});
      return route.fulfill({
        json: {
          id,
          provider,
          state: 'review',
          text,
          expiresAtMs: Date.now() + 300000,
          ...(meta(provider)
            ? {
                media: image,
                target: {id: provider === 'facebook' ? '202' : '303', label: targetLabel},
                schedule: {...slot, ...(provider === 'facebook' ? {nativeFacebook: true} : {hourly: true})}
              }
            : {
                targetLabel,
                canSchedule: true,
                ...slot,
                hourly: true,
                ...(provider === 'linkedin' ? {organizationId: '1849'} : {})
              })
        }
      });
    }
    assert.ok(allowed, 'Approval before the explicit click');
    assert.deepEqual(body, {id: body.id, confirm: true});
    const info = reviews.get(body.id),
      {provider, postId} = info;
    assert.equal(path, (meta(provider) ? 'meta' : provider) + '/publishing/schedule');
    const key = postId + '/' + provider;
    assert.ok(!writes.includes(key), 'Duplicate approval');
    writes.push(key);
    await gate.promise;
    if (partial && provider === 'threads')
      return route.fulfill({status: 409, json: {error: {code: 'SOCIAL_SCHEDULE_UNAVAILABLE'}}});
    const result = {
      id: body.id,
      state: 'scheduled',
      ...info,
      channelId: provider,
      recordedAt: new Date().toISOString()
    };
    if (meta(provider)) {
      const job = {
        ...result,
        scheduled: true,
        variantId: postId + '-' + provider,
        ...(provider === 'facebook' ? {nativeFacebook: true} : {})
      };
      jobs.push(job);
      if (partial && provider === 'instagram') return route.abort('connectionreset');
      return route.fulfill({json: job});
    }
    const receipt = {...result, remoteUrl: null};
    receipts.push({...receipt, sourceMatches: true});
    return route.fulfill({json: receipt});
  }
  return {
    handle,
    writes,
    gate,
    allow() {
      allowed = true;
    },
    update(saved) {
      revision = saved.revision;
      posts = saved.posts;
    }
  };
}

async function check(browser, width, partial = false, draftMode = false) {
  const DB = new D1TestAdapter(),
    env = {DB, BUCKET: new R2TestAdapter(), TAKT_SITE_ID: 'fixture-site', TAKT_SITE_ORIGIN: origin};
  const context = await browser.newContext({
    locale: 'de-DE',
    timezoneId: timezone,
    viewport: {width, height: width < 500 ? 844 : 980},
    serviceWorkers: 'block'
  });
  const errors = [];
  const page = await context.newPage();
  const shot = async label => {
    if (!screenshots) return;
    mkdirSync(screenshots, {recursive: true});
    await page.screenshot({
      path: join(screenshots, 'week-' + label + '-' + width + '.png'),
      animations: 'disabled'
    });
  };
  try {
    page.setDefaultTimeout(9000);
    page.on('pageerror', error => errors.push(error.message));
    const data = await seed(page, env, partial, draftMode);
    const mock = providerFixture(data, partial);
    let planning = false,
      plans = 0;
    await context.route('**/*', async route => {
      try {
        const request = route.request(),
          url = new URL(request.url());
        assert.equal(url.origin, origin);
        assert.ok(!url.username && !url.password && !request.headers().authorization && !request.headers().cookie);
        if (url.pathname.startsWith(api))
          return await mock.handle(route, url.pathname.slice(api.length) + url.search);
        const put = request.method() === 'PUT' && url.pathname === '/api/planner/state';
        if (put) assert.ok(planning && plans++ === 0, 'Only one explicit planner save');
        else if (request.method() === 'POST' && url.pathname === '/api/planner/resolve-time') assert.ok(planning);
        else assert.equal(request.method(), 'GET', url.pathname);
        const response = await worker.fetch(
          new Request(url, {
            method: request.method(),
            headers: {
              ...(await request.allHeaders()),
              'oai-authenticated-user-id': owner
            },
            body: request.postDataBuffer() ?? undefined
          }),
          env
        );
        if (put) {
          const saved = await response.clone().json();
          assert.equal(saved.revision, data.revision + 1, JSON.stringify(saved.error));
          assert.ok(saved.posts.every(p => p.stage === 'planned'));
          mock.update(saved);
        }
        return await route.fulfill({
          status: response.status,
          headers: Object.fromEntries(response.headers),
          body: Buffer.from(await response.arrayBuffer())
        });
      } catch (error) {
        errors.push(error.message);
        return route.abort();
      }
    });
    await page.goto(origin + '/#queue');
    const trigger = page.locator('[data-review-week]');
    const dialog = page.locator('#week-release[open]');
    const ready = dialog.locator('[data-week-state=ready]');
    const approve = dialog.locator('[data-week-confirm]');
    await trigger.click();
    if (draftMode) {
      await page.locator('#week-release[data-phase=ready]').waitFor();
      assert.equal(await dialog.locator('[data-week-state=draft]').count(), 2);
      assert.deepEqual(mock.writes, []);
      assert.equal(plans, 0);
      await shot('proposals');
      planning = true;
      await dialog.locator('[data-week-drafts]').click();
      await dialog.locator('[data-week-drafts]').waitFor({state: 'detached'});
      assert.equal(plans, 1);
      assert.deepEqual(mock.writes, []);
    }
    await dialog.locator('[data-week-target=linkedin]').waitFor();
    await page.locator('#week-release[data-phase=ready]').waitFor();
    assert.deepEqual(errors, []);
    assert.equal(await ready.count(), 5);
    assert.equal(await dialog.locator('[data-week-state=manual]').count(), Number(partial));
    assert.equal(await dialog.locator('input[data-week-pick]:checked').count(), 5);
    assert.equal(await dialog.locator('[data-week-target=linkedin]').inputValue(), '1849');
    assert.match(await dialog.innerText(), /Stundenlauf/);
    assert.match(await dialog.innerText(), /Direkt bei Facebook/);
    assert.ok(!(await dialog.innerText()).includes('nächsten Woche'));
    assert.equal(await dialog.locator('.wr-thumb').evaluate(img => img.complete && img.naturalWidth > 0), true);
    await dialog.locator('summary').nth(1).click();
    await dialog.locator('figure').waitFor();
    await dialog.locator('summary').nth(1).click();
    await dialog.locator('[data-week-all]').uncheck();
    assert.equal(await approve.isDisabled(), true);
    await dialog.locator('[data-week-all]').check();
    if (partial) {
      await ready.locator('input').last().uncheck();
      await dialog.locator('[data-week-reload]').click();
      await page.locator('#week-release[data-phase=ready]').waitFor();
      assert.equal(
        await dialog.locator('input[data-week-pick]:checked').count(),
        4,
        'Keep exclusions across a fresh review'
      );
    }
    assert.equal(await approve.innerText(), partial ? 'Auswahl freigeben' : 'Woche freigeben');
    assert.ok(
      await dialog.evaluate(el =>
        [el, ...el.querySelectorAll('.wr-scroll,.wr-group,.wr-row,footer')].every(
          node => node.scrollWidth <= node.clientWidth + 1
        )
      ),
      'Week overflow'
    );
    assert.deepEqual(mock.writes, []);
    await dialog.locator('.wr-scroll').evaluate(el => (el.scrollTop = 0));
    await page.mouse.move(1, 1);
    await shot('review');
    mock.allow();
    await approve.click();
    await page.keyboard.press('Escape');
    assert.equal(await dialog.count(), 1);
    assert.equal(await approve.isDisabled(), true);
    mock.gate.resolve();
    await dialog.locator('[data-week-finish]').waitFor();
    assert.deepEqual(errors, []);
    assert.equal(await dialog.locator('[data-week-state=scheduled]').count(), partial ? 3 : 5);
    assert.equal(await dialog.locator('[data-week-state=blocked]').count(), partial ? 1 : 0);
    assert.equal(mock.writes.length, partial ? 4 : 5);
    assert.equal(mock.writes.includes('recap/facebook'), !partial);
    await shot('results');
    await dialog.locator('[data-week-finish]').click();
    await trigger.click();
    await page.locator('#week-release[data-phase=ready]').waitFor();
    assert.equal(await ready.count(), partial ? 2 : 0);
    await page.keyboard.press('Escape');
    await page.locator('nav [data-view=calendar]:visible').first().click();
    await page.locator('#calendar-date > summary').click();
    await page.locator('#jump-date').fill(data.monday.toISOString().slice(0, 10));
    await page.locator('#jump-date').dispatchEvent('change');
    await page.locator('.week-deliveries [data-week-state=scheduled]').first().waitFor({state: 'attached'});
    assert.deepEqual(errors, []);
    assert.equal(
      await page.locator('[data-reschedule-post=visit],[draggable=true][data-calendar-post=visit]').count(),
      0
    );
    const hint = await page.locator('[data-post-id=visit]:visible').first().getAttribute('aria-description');
    assert.match(hint, /Facebook · Freigegeben/);
    assert.match(hint, /Instagram · Freigegeben/);
    const details = page.locator('[data-week-receipt=visit]:visible');
    await details.waitFor();
    await page.keyboard.press('Escape');
    await page.locator('#jump-date').blur();
    await shot('calendar');
    await details.click();
    await page.locator('#week-release[data-phase=ready]').waitFor();
    await dialog
      .locator('[data-week-state=scheduled] summary:focus, [data-week-state=scheduled] a:focus')
      .first()
      .waitFor();
    assert.equal(await dialog.locator('[data-week-state=scheduled]').count(), partial ? 3 : 5);
    assert.equal(mock.writes.length, partial ? 4 : 5);
    await page.keyboard.press('Escape');
    if (width === 1440) {
      await page.locator('#search').fill('keine passenden Termine');
      await page.getByRole('button', {name: 'Ganze Woche prüfen'}).click();
      await page.locator('#week-release[data-phase=ready]').waitFor();
      assert.equal(await dialog.locator('[data-week-state=scheduled]').count(), 5);
      await dialog.locator('[data-week-step="-1"]').click();
      await dialog.locator('[data-week-plan]').click();
      assert.equal(await page.locator('#search').inputValue(), '');
      const previous = new Date(+data.monday - 7 * 86400000).toISOString().slice(0, 10);
      assert.equal(await page.locator('#jump-date').inputValue(), previous);
      assert.equal(mock.writes.length, 5);
      assert.deepEqual(errors, []);
    }
    console.log('Weekly release', width, 'passed', partial ? 'partial' : 'full');
  } catch (error) {
    await shot('error');
    console.error(errors.slice(0, 4));
    throw error;
  } finally {
    await context.close();
    DB.sql.close();
  }
}

const browser = await chromium.launch({
  executablePath: process.env.SOCIAL_QA_CHROMIUM || '/usr/bin/chromium',
  args: ['--no-sandbox', '--no-proxy-server', '--host-resolver-rules=MAP * ~NOTFOUND']
});
const nativeFetch = globalThis.fetch;
try {
  globalThis.fetch = async () => {
    throw Error('Live provider requests are disabled');
  };
  await check(browser, 1440);
  await check(browser, 390, true);
  await check(browser, 320);
  await check(browser, 1024, false, true);
} finally {
  globalThis.fetch = nativeFetch;
  await browser.close();
}

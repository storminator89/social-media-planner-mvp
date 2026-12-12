import assert from 'node:assert/strict';
import test from 'node:test';
import { createStudioDraftStore } from '../../public/studio-drafts.js';
import { createPlannerClient, PlannerClientError } from '../../public/data-client/client.mjs';
import { handlePlannerRequest } from '../../modules/data/api.mjs';
import { D1TestAdapter, R2TestAdapter } from '../data/support.mjs';

const clock = () => Date.parse('2026-12-02T12:00:00Z');

function fixture(t) {
  const DB = new D1TestAdapter();
  const BUCKET = new R2TestAdapter();
  t.after(() => DB.sql.close());
  const client = createPlannerClient({
    fetcher(path, options) {
      const headers = new Headers(options.headers);
      headers.set('oai-authenticated-user-id', 'studio-owner');
      return handlePlannerRequest(new Request('https://planner.example' + path, { ...options, headers }), { DB, BUCKET }, { clock });
    }
  });
  return { client, DB, BUCKET };
}

function draft(overrides = {}) {
  return {
    id: 'studio-sample', title: 'Aus dem Studio', caption: 'Unsere erste Szene',
    channels: ['instagram', 'facebook'], channelTexts: { instagram: 'Ein eigener Kanaltext' },
    tags: ['Produktion', 'Short'], ...overrides
  };
}

function video() {
  return new File([Uint8Array.of(0x1a, 0x45, 0xdf, 0xa3, 0x01)], 'studio.webm', { type: 'video/webm' });
}

test('Studio saves title, labels, channel copy and video as an ordinary editable draft', async t => {
  const { client } = fixture(t);
  const studio = createStudioDraftStore({ client, clock });
  const channels = await studio.loadStudioChannels();
  assert.ok(channels.some(({ id, enabled }) => id === 'instagram' && enabled));
  for (const target of ['youtube','x']) assert.ok(channels.some(({ id, enabled }) => id === target && enabled));
  const input = draft({ file: video(), altText: 'Zwei Szenen aus der Werkstatt' });
  assert.deepEqual(await studio.saveStudioDraft(input), { id: input.id });
  assert.deepEqual(await studio.saveStudioDraft(input), { id: input.id });

  const snapshot = await client.load();
  assert.equal(snapshot.revision, 1);
  assert.equal(snapshot.posts.length, 1);
  assert.equal(snapshot.media.length, 1);
  const [stored] = snapshot.posts;
  assert.equal(stored.title, input.title);
  assert.equal(stored.stage, 'draft');
  assert.equal(stored.scheduledAt, null);
  assert.deepEqual(stored.tags, input.tags);
  assert.equal(stored.body, input.caption);
  assert.equal(snapshot.media[0].altText, input.altText);
  for (const variant of stored.variants) {
    const channelText = input.channelTexts[variant.channelId];
    assert.equal(variant.format, 'post');
    assert.equal(variant.status, 'draft');
    assert.equal(variant.body, channelText ?? input.caption);
    assert.equal(variant.inheritsBody, channelText === undefined);
    assert.deepEqual(variant.mediaIds, [snapshot.media[0].id]);
  }
});

test('a Short keeps distinct X and YouTube copy with a single saved video', async t => {
  const {client} = fixture(t);
  const studio = createStudioDraftStore({client,clock});
  const channels = ['x','youtube'];
  const channelTexts = {x:'Im Studio',youtube:'Ein Blick hinter die Kulissen'};
  await studio.saveStudioDraft(draft({channels,channelTexts,file:video(),altText:'Werkstatt'}));
  const snapshot = await client.load();
  assert.equal(snapshot.media.length,1);
  assert.equal(snapshot.posts[0].stage,'draft');
  const variants = snapshot.posts[0].variants;
  assert.deepEqual(variants.map(item=>item.channelId).sort(),channels);
  for (const variant of variants) {
    assert.equal(variant.body,channelTexts[variant.channelId]);
    assert.deepEqual(variant.mediaIds,[snapshot.media[0].id]);
    assert.equal(variant.inheritsBody,false);
  }
});

test('a concurrent planner edit is preserved by a revision reload and the video is uploaded once', async t => {
  const { client } = fixture(t);
  let writes = 0, uploads = 0;
  const studio = createStudioDraftStore({ clock, client: {
    ...client,
    async save(snapshot) {
      if (++writes === 1) {
        const latest = await client.load();
        await client.save({ ...latest, settings: { ...latest.settings, locale: 'en-GB' } });
      }
      return client.save(snapshot);
    },
    async uploadMedia(file, alt) {
      uploads++;
      return client.uploadMedia(file, alt);
    }
  } });
  await studio.saveStudioDraft(draft({ file: video(), altText: 'Ein kurzer Clip' }));
  const snapshot = await client.load();
  assert.equal(writes, 2);
  assert.equal(uploads, 1);
  assert.equal(snapshot.posts.length, 1);
  assert.equal(snapshot.revision, 2);
  assert.equal(snapshot.settings.locale, 'en-GB');
});

test('a lost commit response is recovered only by matching the saved draft and its media', async t => {
  const { client } = fixture(t);
  let writes = 0;
  const studio = createStudioDraftStore({ clock, client: {
    ...client,
    async save(snapshot) {
      writes++;
      await client.save(snapshot);
      throw Error('Verbindung verloren.');
    }
  } });
  const input = draft({ file: video(), altText: 'Beschreibung' });
  assert.deepEqual(await studio.saveStudioDraft(input), { id: input.id });
  assert.deepEqual(await studio.saveStudioDraft(input), { id: input.id });
  assert.equal(writes, 1);

  const latest = await client.load();
  await client.save({ ...latest, posts: latest.posts.map(post => ({ ...post, title: 'Manuell geändert' })) });
  await assert.rejects(studio.saveStudioDraft(input), { code: 'STUDIO_DRAFT_CHANGED' });
  assert.equal(writes, 1);
  assert.equal((await client.load()).posts[0].title, 'Manuell geändert');
});

test('unconfirmed write and upload outcomes do not submit a second mutation for the same operation', async t => {
  const { client } = fixture(t);
  let writes = 0, uploads = 0;
  const studio = createStudioDraftStore({ clock, client: {
    ...client,
    async save() { writes++; throw Error('Zeitüberschreitung.'); },
    async uploadMedia() { uploads++; throw Error('Upload nicht bestätigt.'); }
  } });
  const input = draft();
  const clip = draft({ id: 'studio-video', file: video(), altText: 'Aus der Produktion' });
  for (let attempt = 0; attempt < 2; attempt++) {
    await assert.rejects(studio.saveStudioDraft(input), { code: 'STUDIO_SAVE_UNCONFIRMED' });
    await assert.rejects(studio.saveStudioDraft(clip), { code: 'STUDIO_UPLOAD_UNCONFIRMED' });
  }
  assert.equal(writes, 1);
  assert.equal(uploads, 1);
});

test('input and stay-with-draft validation runs before uploading or saving', async () => {
  const studio = createStudioDraftStore({ clock, client: {
    load() { assert.fail('Unexpected planner read'); },
    save() { assert.fail('Unexpected planner write'); },
    uploadMedia() { assert.fail('Unexpected upload'); }
  } });
  for (const input of [
    draft({ channels: ['unknown-provider'], channelTexts: {} }),
    draft({ caption: ' ', channelTexts: {} }),
    draft({ file: video(), altText: ' ' }),
    draft({ file: video(), altText: 'Beschreibung', channels: [] }),
    draft({ file: new File([Uint8Array.of(0)], 'input.txt', { type: 'text/plain' }), altText: 'Beschreibung' })
  ]) {
    await assert.rejects(studio.saveStudioDraft(input), error =>
      error instanceof PlannerClientError && error.code === 'INVALID_STUDIO_DRAFT');
  }
});

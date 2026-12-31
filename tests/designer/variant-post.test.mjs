import test from 'node:test';
import assert from 'node:assert/strict';
import {newDesign, templateById} from '../../public/designer/templates.js';
import {variantShelf} from '../../public/designer/variant-edits.js';
import {designFormats} from '../../modules/workflows/design-formats.mjs';
import {
  formatsForChannel,
  postChoices,
  togglePostPage,
  postJobs,
  savePostImages
} from '../../public/designer/variant-post.js';
import {channelImages, inspectImages} from '../../public/designer/variant-attach.js';
import {effectiveMediaItems} from '../../modules/workflows/media-items.mjs';
const format = id => designFormats.find(s => s.id === id);
const all = [...new Set(designFormats.map(s => s.platform))];
const chosen = [
  'instagram-feed',
  'instagram-story',
  'instagram-square',
  'facebook-square',
  'youtube-standard',
  'linkedin-landscape'
].map(format);
const host = {postingChannels: all, channels: []};
const image = (id, alt = 'Bild') => ({
  id,
  alt,
  type: 'image/jpeg',
  url: '/api/planner/media/' + id,
  name: id + '.jpg'
});
function setup() {
  const data = newDesign(templateById('weekend'));
  const indices = [1, 3];
  const choices = postChoices(host, chosen, indices);
  const shelf = variantShelf(data, indices);
  return {data, indices, shelf, choices};
}
test('offer feed-compatible placements, never turn a banner, profile, story or ad into a post', () => {
  const found = postChoices(host, chosen, [0]);
  assert.deepEqual(
    found.rows.map(r => r.size.id),
    ['instagram-feed', 'facebook-square', 'linkedin-landscape']
  );
  assert.equal(found.available, true);
  assert.equal(postChoices(host, [format('instagram-story')], [0]).available, false);
  for (const id of all) {
    assert.ok(formatsForChannel(id).length);
    assert.ok(
      formatsForChannel(id).every(
        s => s.usage === 'post' || ['youtube-community', 'tiktok-photo', 'tiktok-square'].includes(s.id)
      )
    );
  }
  assert.ok(found.row('tiktok').manual);
  assert.ok(found.row('youtube').manual);
  assert.ok(!found.row('instagram').manual);
  assert.equal(postChoices({...host, replacing: true}, chosen, [0]).available, false);
  assert.equal(postChoices({...host, postingChannels: []}, chosen, [0]).available, false);
});
test('an open editor pins its channel order, refuses a disabled target and never discards a channel', () => {
  const editor = {...host, inEditor: true, channels: ['bluesky', 'linkedin', 'facebook']};
  const choices = postChoices(editor, chosen, [0, 1, 2, 3]);
  assert.equal(choices.locked, true);
  assert.deepEqual(
    choices.rows.map(row => row.id),
    editor.channels
  );
  assert.equal(choices.rows[0].size.platform, 'bluesky');
  assert.equal(choices.rows[1].size.id, 'linkedin-landscape');
  assert.equal(postChoices({...editor, postingChannels: ['facebook']}, chosen, [0]).available, false);
  assert.equal(postChoices({...editor, channels: all}, chosen, [0]).available, false);
  assert.deepEqual(chosen.map(s => s.id).slice(0, 2), ['instagram-feed', 'instagram-story']);
});
test('the first selected picture can change at one tap, multi-image selections keep page order and platform limits', () => {
  const choices = postChoices(host, chosen, [1, 2, 3, 4, 5]);
  const meta = choices.row('instagram');
  assert.deepEqual(togglePostPage(meta, 3), [3]);
  const bsky = choices.row('bluesky');
  for (const n of [4, 2, 3, 5]) bsky.pages = togglePostPage(bsky, n);
  assert.deepEqual(bsky.pages, [1, 2, 3, 4]);
  for (const n of [3, 2, 1, 4]) bsky.pages = togglePostPage(bsky, n);
  assert.deepEqual(bsky.pages, [4]);
});
test('a subset keeps independent sizes, edited layout, original page labels, and copy-local output indices', () => {
  const {data, shelf, indices, choices} = setup();
  const rows = [...choices.rows, choices.row('bluesky')];
  const edit = structuredClone(data.pages[3]);
  edit.alt = 'Überarbeitet';
  rows[0].pages = [3];
  shelf.update(rows[0].size, new Map([[3, {page: edit, mode: 'auto', touched: true}]]));
  const jobs = postJobs(rows, indices, shelf, 'image/png');
  assert.deepEqual(
    jobs.map(j => j.options.indices),
    [[1], [0], [0], [0, 1]]
  );
  assert.equal(jobs[0].options.alts[1], 'Überarbeitet');
  assert.equal(jobs[0].options.type, 'image/jpeg');
  assert.equal(jobs[1].options.type, 'image/png');
  assert.ok(jobs.every(j => j.data.pages.length === 2 && j.data.size.id === j.size.id));
  assert.notEqual(data.pages[3].alt, 'Überarbeitet');
  assert.throws(() => postJobs([rows[1], rows[1]], indices, shelf, 'image/png'));
  assert.throws(() => postJobs([{...rows[1], pages: [1, 3]}], indices, shelf, 'image/png'));
  assert.throws(() => postJobs([{...rows[1], pages: [0]}], indices, shelf, 'image/png'));
  assert.throws(() => postJobs([{...rows[0], size: format('instagram-story')}], indices, shelf, 'image/png'));
  assert.throws(() => postJobs(rows, indices, shelf, 'image/png', ['x', '  ']));
});
test('a failed source read saves nothing, partial rendering is resumable and stale copies fail closed', async () => {
  const {shelf, indices, choices} = setup();
  const docs = new Map();
  const ctx = {
    host,
    pictures: {
      page: async () => {
        throw Error('offline');
      }
    },
    library: {
      index: {designs: []},
      async get(id) {
        return docs.get(id);
      },
      async saveNew(id, data) {
        docs.set(id, {id, version: 1, data});
        return 1;
      }
    }
  };
  const forms = {rows: choices.rows, indices, shelf, type: 'image/png', alts: ['Seite 2', 'Seite 4']};
  const noop = () => {};
  await assert.rejects(savePostImages(ctx, forms, noop), /offline/);
  assert.equal(docs.size, 0);
  ctx.pictures.page = noop;
  await assert.rejects(
    savePostImages(ctx, forms, noop, async () => {
      throw Error('abgebrochen');
    }),
    /abgebrochen/
  );
  assert.equal(docs.size, 3);
  const render = async ({s}, {indices, alts}, progress) => {
    const {id, version, data} = s.entry;
    assert.deepEqual(data, docs.get(id).data);
    assert.equal(version, 1);
    progress();
    return indices.map(i => image(id + i, alts[i]));
  };
  const map = await savePostImages(ctx, forms, noop, render);
  assert.equal(docs.size, 3);
  assert.deepEqual(Object.keys(map), ['instagram', 'facebook', 'linkedin']);
  assert.equal(map.instagram[0].alt, 'Seite 2');
  docs.values().next().value.version = 2;
  await assert.rejects(savePostImages(ctx, forms, noop, render), /verändert/);
  await assert.rejects(
    savePostImages({...ctx, host: {...host, inEditor: true, channels: ['facebook']}}, forms, noop, render),
    /Kanäle/
  );
});
test('hand off a complete ordered set of private gallery images only after each one decoded', async () => {
  const a = image('a'),
    b = image('b'),
    map = {facebook: [a], instagram: [b]},
    targets = Object.keys(map);
  const images = [a, b],
    list = () => images;
  const checked = [];
  await inspectImages(map, {...host, images: list}, async item => checked.push(item.id));
  assert.deepEqual(checked, ['a', 'b']);
  await assert.rejects(
    inspectImages(map, {...host, images: list}, async item => {
      if (item.id === 'b') throw Error('defekt');
    }),
    /defekt/
  );
  const post = {
    channels: targets,
    mediaItems: [a],
    channelMediaItems: channelImages(map, [a], all, targets, images).map
  };
  assert.deepEqual(effectiveMediaItems(post, 'instagram'), [b]);
  assert.throws(() => channelImages(map, [a], ['instagram'], [], images));
  assert.throws(() => channelImages(map, [a], all, targets.toReversed(), images));
  assert.throws(() => channelImages(map, [b], all, targets, images));
  assert.throws(() => channelImages({...map, instagram: []}, [a], all, targets, images));
  assert.throws(() =>
    channelImages({...map, instagram: [{...b, url: 'https://example.org/b'}]}, [a], all, targets, images)
  );
  assert.throws(() => channelImages(map, [a], all, targets, [a, {...b, alt: 'Veraltet'}]));
  images.pop();
  assert.throws(() => channelImages(map, [a], all, targets, images));
});

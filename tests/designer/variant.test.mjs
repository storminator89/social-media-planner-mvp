import test from 'node:test';
import assert from 'node:assert/strict';
import {newDesign, templateById, resizeDesign} from '../../public/designer/templates.js';
import {
  variantPage,
  variantDocument,
  variantItems,
  transformVariant,
  variantTarget,
  safeRect
} from '../../public/designer/variant-model.js';
import {variantEdits, variantShelf} from '../../public/designer/variant-edits.js';
import {designLibrary} from '../../public/designer/library.js';
import {createLayer, union, center} from '../../public/designer/layers.js';
import {designFormats} from '../../modules/workflows/design-formats.mjs';
import {designLimits, inspectDesign} from '../../modules/workflows/design-model.mjs';

const format = id => designFormats.find(s => s.id === id);
const story = format('instagram-story'),
  banner = format('linkedin-company'),
  square = format('facebook-square');
const art = () => newDesign(templateById('offers-ernte-4'));
test('one independent document per target keeps all prices, layer IDs and timing without mutating its source', () => {
  const data = art(),
    copy = structuredClone(data);
  const old = data.pages[0].layers.find(l => l.id === 'item0-old');
  const label = 'a'.repeat(65);
  data.name = 'abc' + '🪴'.repeat(42);
  copy.name = data.name;
  for (const size of designFormats)
    for (const mode of ['auto', 'fit', 'fill', 'safe']) {
      const page = variantPage(data.pages[0], data.size, size, mode);
      const doc = variantDocument(data, size, [0], () => page, label);
      assert.ok(doc.name.length <= 90 && doc.name.isWellFormed());
      assert.equal(doc.pages[0].layers.find(l => l.id === old.id).text, old.text);
      assert.equal(doc.pages[0].layers.length, data.pages[0].layers.length);
      assert.deepEqual(inspectDesign(doc), []);
      assert.notEqual(page.layers[0], data.pages[0].layers[0]);
      if (mode === 'safe') {
        const area = safeRect(size);
        const bounds = union(page.layers.filter(l => (l.type === 'text' && !l.hidden) || l.id === 'logo'));
        assert.ok(
          bounds.x >= area.x - 0.1 &&
            bounds.y >= area.y - 0.1 &&
            bounds.x + bounds.w <= area.x + area.w + 0.1 &&
            bounds.y + bounds.h <= area.y + area.h + 0.1,
          size.id
        );
      }
    }
  assert.deepEqual(data, copy);
  assert.throws(() => variantDocument(data, story, [0, 0], () => copy.pages[0]));
  assert.throws(() => variantPage(copy.pages[0], copy.size, story, 'invalid'));
});

test('free logo groups reflow as a unit and a locked member prevents independent edits', () => {
  const data = newDesign(null),
    p = data.pages[0];
  const a = createLayer('shape', {x: 40, y: 500, w: 120, h: 80}, {group: 'badge'});
  const b = createLayer('text', {x: 60, y: 522, w: 75, h: 25}, {group: 'badge', text: 'Aktion'});
  p.layers.push(a, b);
  for (const size of [story, square, banner]) {
    const doc = resizeDesign(data, size);
    const [frame, text] = doc.pages[0].layers;
    const k = Math.min(size.width / data.size.width, size.height / data.size.height);
    assert.ok(Math.abs(text.x - frame.x - 20 * k) < 0.03);
    assert.ok(Math.abs(text.y - frame.y - 22 * k) < 0.03);
  }
  assert.equal(variantTarget(p, data.size, center(b)), b.id);
  const next = transformVariant(p, data.size, b.id, {dx: 101, dy: -12, scale: 1.5}).page;
  assert.equal(next.layers[1].size, 1.5 * b.size);
  assert.equal(next.layers[1].x - next.layers[0].x, 30);
  a.locked = true;
  assert.deepEqual(variantItems(p, data.size, b.id), []);
  assert.deepEqual(variantItems(p, data.size, ''), []);
  assert.equal(variantTarget(p, data.size, center(b)), null);
  assert.equal(transformVariant(p, data.size, b.id, {dx: 52}).page, p);
});

test('switch layouts across a carousel, adjust just one page, undo, redo and retain the ordering', () => {
  const source = newDesign(templateById('weekend'));
  const ctx = variantEdits(source, story, [2, 0], null, 2);
  const before = ctx.doc();
  ctx.apply('fit', true);
  assert.equal(ctx.read(0).mode, 'fit');
  assert.equal(ctx.read(2).mode, 'fit');
  ctx.go(0);
  const a = ctx.read().page;
  ctx.change(transformVariant(a, story, 'title', {dy: -60}).page);
  const after = ctx.doc();
  assert.equal(after.pages[0].template, source.pages[2].template);
  assert.equal(ctx.read().touched, true);
  ctx.go(2);
  ctx.undo();
  assert.equal(ctx.at, 0);
  assert.deepEqual(ctx.read().page, a);
  ctx.undo();
  assert.deepEqual(ctx.doc(), before);
  ctx.undo(true);
  ctx.undo(true);
  assert.deepEqual(ctx.doc(), after);
  ctx.apply('fit', true);
  assert.deepEqual(ctx.doc(), after);
  ctx.apply('auto');
  assert.equal(ctx.canRedo, false);
  assert.equal(ctx.read().mode, 'auto');
});

test('partial variant saves only repeat unfinished requests under the same ID and respect the shared quota', async () => {
  const shelf = variantShelf(art(), [0]),
    calls = [];
  const storage = {
    index: {designs: []},
    async saveNew(id, doc) {
      calls.push([id, doc.size.id]);
      if (calls.length === 2) throw Error('offline');
      return 'v1';
    }
  };
  const targets = [story, square, banner].map(size => ({size, label: size.id}));
  await assert.rejects(
    shelf.save(storage, targets, () => {}),
    /offline/
  );
  assert.equal(shelf.done(story), true);
  assert.equal(shelf.done(square), false);
  await shelf.save(storage, targets, () => {});
  assert.equal(calls.length, 4);
  assert.equal(calls[1][0], calls[2][0]);
  assert.equal(new Set(calls.map(c => c[0])).size, 3);
  const alternate = variantEdits(art(), story, [0], null, 0);
  alternate.apply('fit');
  shelf.update(story, alternate.entries);
  assert.equal(shelf.done(story), false);
  assert.equal(shelf.done(banner), true);
  storage.index.scenes = Array(designLimits.designs);
  await assert.rejects(
    shelf.save(storage, targets, () => {}),
    /Platz/
  );
  assert.equal(calls.length, 4);
});

test('a lost copy response requires an exact owner-scoped readback, unrelated content is never credited', async () => {
  const data = art(),
    scope = '0'.repeat(64),
    id = crypto.randomUUID();
  let stored = data;
  const library = await designLibrary({
    fetcher: async (url, init) => {
      if (url.endsWith('/designs')) return Response.json({scope, designs: [], outputs: []});
      assert.equal(init.headers['X-Planner-Design-Scope'], scope);
      if (init.method === 'PUT') throw Error('Timeout');
      return Response.json({id, version: 'v2', data: stored});
    }
  });
  assert.equal(await library.saveNew(id, data), 'v2');
  assert.equal(library.index.designs.length, 1);
  assert.ok(!library.index.designs[0].data);
  assert.equal(await library.saveNew(id, data), 'v2');
  assert.equal(library.index.designs.length, 1);
  stored = {...data, name: 'Neu'};
  await assert.rejects(library.saveNew(id, data), /Timeout/);
  assert.equal(library.index.designs[0].name, data.name);
});

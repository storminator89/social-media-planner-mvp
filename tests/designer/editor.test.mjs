import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, existsSync} from 'node:fs';
import {autosave} from '../../public/designer/library.js';
import {editorState} from '../../public/designer/state.js';
import {designHistory} from '../../public/designer/history.js';
import {designFonts, inspectDesign} from '../../modules/workflows/design-model.mjs';
import {newDesign, templateById} from '../../public/designer/templates.js';
import {formatRange, textRuns, changeText, atStyle} from '../../public/designer/text.js';
import {matchingType, preferences} from '../../public/designer/typography.js';
import {
  createLayer,
  rotateItems,
  rotate,
  center,
  copies,
  containsPoint,
  resizeBox,
  snapMove
} from '../../public/designer/layers.js';
import {maxFileBytes, pictureArchive, exportName} from '../../public/designer/output.js';
import {batchName, formatPage, suggestedFormats} from '../../public/designer/format-set.js';

const art = () => newDesign(templateById('offers-ernte-4'));
const record = () => ({id: crypto.randomUUID(), version: null, data: art()});
const shape = over => createLayer('shape', {x: 0, y: 0, w: 100, h: 50}, over);

test('undo and redo restore the selection for the matching page, including a removed element', () => {
  const s = editorState(record());
  s.select(['title']);
  s.pageAction('duplicate');
  assert.deepEqual(s.ids, []);
  s.travel('undo');
  assert.equal(s.index, 0);
  assert.equal(s.item.id, 'title');
  s.travel('redo');
  assert.equal(s.index, 1);
  assert.deepEqual(s.ids, []);
  s.select(['title']);
  s.remove();
  assert.equal(s.item, null);
  s.travel('undo');
  assert.equal(s.item.id, 'title');
  s.travel('redo');
  assert.deepEqual(s.ids, []);
});

test('typing is coalesced by field and page. Invalid changes fail atomically without corrupting undo', () => {
  const entry = record(),
    s = editorState(entry);
  const title = () => s.page.layers.find(l => l.id === 'title').text;
  const original = title();
  s.setText('title', 'Hallo');
  s.setText('title', 'Hallo Welt');
  s.travel('undo');
  assert.equal(title(), original);
  s.travel('redo');
  assert.equal(title(), 'Hallo Welt');
  s.pageAction('duplicate');
  assert.equal(s.index, 1);
  s.setText('title', 'Seite 2');
  assert.equal(s.data.pages[0].layers.find(l => l.id === 'title').text, 'Hallo Welt');
  assert.throws(() =>
    s.change((doc, p) => {
      p.layers[0].evil = 'script';
    })
  );
  inspectDesign(s.data);
  s.travel('undo');
  assert.equal(title(), 'Hallo Welt');
  s.travel('undo');
  assert.equal(s.index, 0);
  assert.equal(s.data.pages.length, 1);
  s.travel('redo');
  assert.equal(s.index, 1);
  s.pageAction('move', 1, 0);
  assert.equal(s.index, 0);
  s.pageAction('remove', 0);
  assert.equal(s.data.pages.length, 1);
  s.pageAction('remove', 0);
  assert.equal(s.data.pages.length, 1);
});

test('gesture cancellation and snapshot bounds', () => {
  let time = 0;
  const entry = {data: {text: 'start'}},
    history = designHistory(entry, 0, () => time);
  history.begin(2);
  entry.data.text = 'new';
  assert.equal(history.cancel(), 2);
  assert.equal(entry.data.text, 'start');
  assert.equal(history.canUndo, false);
  for (let i = 0; i < 100; i++) {
    time += 1300;
    history.change(
      0,
      d => {
        d.text = i;
      },
      'x'
    );
  }
  let count = 0;
  while (history.canUndo) {
    history.undo();
    count++;
  }
  assert.equal(count, 80);
  history.change(0, d => {
    d.text = 'branch';
  });
  assert.equal(history.canRedo, false);
});
test('move and resize work in rotated coordinates, copied groups get fresh IDs and snap guides are optional', () => {
  const box = shape({x: 100, y: 100, angle: 90, group: 'apples'});
  const copy = copies([box, shape({group: 'apples'})], 20);
  assert.notEqual(copy[0].id, box.id);
  assert.notEqual(copy[0].group, box.group);
  assert.equal(copy[0].group, copy[1].group);
  const point = rotate({x: box.x, y: box.y}, center(box), 90);
  const next = resizeBox(box, 'se', {x: 0, y: 0}, {x: -50, y: 100}, true, 1);
  assert.equal(next.w, 200);
  assert.equal(next.h, 100);
  const fixed = rotate({x: next.x, y: next.y}, center(next), 90);
  assert.ok(Math.hypot(fixed.x - point.x, fixed.y - point.y) < 0.001);
  const [rotated] = rotateItems([box], center(box), -90);
  assert.equal(rotated.angle, 0);
  assert.equal(containsPoint(rotated, center(box)), true);
  const {x, guides} = snapMove(rotated, 351, 26, {width: 1000, height: 1000}, [], 3);
  assert.equal(x, 350);
  assert.deepEqual(guides, [{axis: 'x', value: 500}]);
});

test('partial formatting is stored as data. Edits keep other marks and locked text is skipped in global replacements', () => {
  const doc = art(),
    p = doc.pages[0],
    item = p.layers.find(l => l.id === 'title');
  changeText(item, 'Unser Preis: 4,25 €');
  formatRange(item, 'underline', true, 6, 11);
  formatRange(item, 'color', '#ee3311', 6, 18);
  assert.equal(atStyle(item, 6, 'underline'), true);
  assert.equal(atStyle(item, 13, 'color'), '#ee3311');
  assert.equal(atStyle(item, 13, 'underline'), false);
  changeText(item, 'Der Preis: 4,25 €');
  assert.equal(atStyle(item, 4, 'underline'), true);
  assert.equal(
    textRuns(item)
      .map(r => r.text)
      .join(''),
    item.text
  );
  formatRange(item, 'underline', false);
  assert.equal(atStyle(item, 5, 'underline'), false);
  assert.equal(atStyle(item, 6, 'color'), '#ee3311');
  doc.pages.push(structuredClone(p));
  item.locked = true;
  assert.ok(!matchingType(doc, item.font).includes(item));
  assert.ok(matchingType(doc, item.font).some(l => l.id === 'title'));
  inspectDesign(doc);
});

test('one writer drains newer changes with the previous version and a conflict is never overwritten by retry-as-copy', async () => {
  const entry = record(),
    calls = [];
  const first = Promise.withResolvers();
  const saver = autosave(
    {
      async save(id, version, data) {
        calls.push([id, version, data.name]);
        if (calls.length === 1) return first.promise;
        if (calls.length === 3) throw Object.assign(Error('Changed'), {code: 'DESIGN_CHANGED'});
        return 'v' + calls.length;
      }
    },
    entry,
    {delay: 60000}
  );
  const {id} = entry;
  entry.data.name = 'A';
  saver.schedule();
  const pending = saver.flush();
  entry.data.name = 'B';
  saver.schedule();
  const second = saver.flush();
  assert.deepEqual(calls, [[id, null, 'A']]);
  first.resolve('v1');
  await Promise.all([pending, second]);
  assert.equal(entry.version, 'v2');
  assert.deepEqual(calls[1], [id, 'v1', 'B']);
  assert.equal(saver.unsaved, false);
  saver.schedule();
  await saver.flush();
  assert.equal(calls.length, 2);
  entry.data.name = 'C';
  saver.schedule();
  await assert.rejects(saver.flush(), {code: 'DESIGN_CHANGED'});
  assert.ok(saver.unsaved);
  entry.data.name = 'D';
  saver.schedule();
  await saver.retry(true);
  assert.notEqual(entry.id, id);
  assert.deepEqual(calls.at(-1), [entry.id, null, 'D · Kopie']);
  assert.equal(entry.version, 'v4');
  assert.equal(saver.unsaved, false);
  saver.dispose();
});

test('an interrupted initial save reconciles only identical data', async () => {
  const entry = record();
  let tries = 0;
  const saver = autosave(
    {
      async save() {
        tries++;
        throw Error('offline');
      },
      async get() {
        return {...entry, version: 'recovered'};
      }
    },
    entry
  );
  saver.schedule();
  await assert.rejects(saver.flush(), /offline/);
  await saver.retry();
  assert.equal(tries, 1);
  assert.equal(saver.unsaved, false);
  assert.equal(entry.version, 'recovered');
  saver.dispose();
});

test('every selectable family is supplied locally, including offline examples of the three Source families', () => {
  const css = readFileSync(new URL('../../public/designer/designer.css', import.meta.url), 'utf8');
  const root = new URL('../../public/designer/', import.meta.url);
  const assets = [...css.matchAll(/url\(['"]?(\.\/assets\/fonts\/[\w-]+\.woff2?)['"]?\)/g)];
  assert.ok(assets.length >= 61);
  assert.equal(new Set(Object.values(designFonts)).size, 62);
  for (const [, asset] of assets) assert.ok(existsSync(new URL(asset, root)), asset);
  for (const [id, name] of Object.entries(designFonts)) if (id !== 'sans') assert.ok(css.includes(name), name);
  assert.equal(Object.keys(designFonts).filter(k => k.startsWith('source')).length, 3);
  const old = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const memory = new Map();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {getItem: k => memory.get(k), setItem: (k, v) => memory.set(k, v)}
  });
  try {
    preferences('alice').toggle('lobster');
    assert.ok(preferences('alice').liked.has('lobster'));
    assert.ok(!preferences('bob').liked.size);
  } finally {
    if (old) Object.defineProperty(globalThis, 'localStorage', old);
    else delete globalThis.localStorage;
  }
});

test('format sets keep independent reflow geometry, safe names and a ZIP central directory with UTF-8 filenames', async () => {
  const doc = art(),
    snapshot = structuredClone(doc);
  const items = suggestedFormats(doc.size);
  assert.ok(items.length >= 6);
  assert.equal(new Set(items.map(item => item.id)).size, items.length);
  const files = items.map(size => {
    const page = formatPage(doc, 0, size);
    assert.equal(page.layers.find(l => l.id === 'item0-price').text, '1,49 €');
    const name = batchName(doc, size, 0, 'image/jpeg');
    assert.ok(name.endsWith(size.width + 'x' + size.height + '.jpg'));
    return new File(['Test'], name);
  });
  assert.deepEqual(doc, snapshot);
  assert.equal(maxFileBytes(['bluesky', 'facebook']) < maxFileBytes(['facebook']), true);
  assert.doesNotMatch(exportName('../../Test <> ä'), /\.\.|[<>\/\\]/);
  const zip = Buffer.from(await (await pictureArchive(files)).arrayBuffer());
  assert.equal(zip.readUInt32LE(0), 0x04034b50);
  assert.equal(zip.readUInt16LE(6), 0x800);
  assert.equal(zip.readUInt16LE(8), 0);
  assert.equal(zip.readUInt32LE(zip.length - 22), 0x06054b50);
  assert.equal(zip.readUInt16LE(zip.length - 12), files.length);
  assert.equal(zip.readUInt32LE(zip.readUInt32LE(zip.length - 6)), 0x02014b50);
  assert.ok(zip.includes(Buffer.from(files[0].name)));
});

test('variable typeface weights respect the available axis in canvas, inline editor and clipboard', async () => {
  const {fontWeight, fontStyle} = await import('../../public/designer/text.js');
  const {layerStyle} = await import('../../public/designer/styling.js');
  const doc = art(),
    title = doc.pages[0].layers.find(l => l.id === 'title');
  Object.assign(title, {font: 'sourcesans3', weight: 240});
  assert.equal(fontWeight(title), 240);
  assert.match(fontStyle(title), /^240 /);
  assert.equal(fontWeight(title, {bold: true}), 700);
  assert.equal(layerStyle(title).values.weight, 240);
  title.font = 'playfairdisplay';
  assert.equal(fontWeight(title), 400);
  formatRange(title, 'bold', true);
  assert.equal(fontWeight(title), 700);
  title.weight = 880;
  assert.equal(fontWeight(title, {bold: false}), 400);
  inspectDesign(doc);
  title.weight = 1100;
  assert.throws(() => inspectDesign(doc));
});

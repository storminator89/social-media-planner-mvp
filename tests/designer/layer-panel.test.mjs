import test from 'node:test';
import assert from 'node:assert/strict';
import {inspectDesign, designLimits} from '../../public/workflows/design-model.mjs';
import {designFormats} from '../../public/workflows/design-formats.mjs';
import {createLayer, hits} from '../../public/designer/layers.js';
import {drawLayer} from '../../public/designer/render.js';
import {editorState} from '../../public/designer/state.js';
import {layerList, layerTitle} from '../../public/designer/layer-panel.js';
import {newDesign, templateById, templates, resizeDesign} from '../../public/designer/templates.js';
import {searchTemplates, templatePreferences} from '../../public/designer/template-search.js';
const size = designFormats[0],
  box = {x: 22, y: 42, w: 202, h: 130};
const start = () => editorState({data: newDesign(null, size)});
test('blank slots do not intercept artwork or export pixels; filling respects identity, z-order and undo', () => {
  const s = start(),
    blank = createLayer('blank', box),
    below = createLayer('shape', box),
    above = createLayer('text', box);
  s.add([below, blank, above]);
  s.select([blank.id]);
  s.rename(blank, '   Zweites   Logo  ');
  assert.equal(layerTitle(blank), 'Zweites Logo');
  assert.deepEqual(hits(s.layers, {x: 66, y: 80}), [above, below]);
  drawLayer(null, blank);
  s.fill(blank, createLayer('photo', {...box, x: 200, w: 100}, {source: 'art:mango'}));
  assert.equal(s.item.type, 'photo');
  assert.equal(s.item.label, 'Zweites Logo');
  assert.deepEqual(
    s.layers.map(l => l.id),
    [below.id, blank.id, above.id]
  );
  assert.equal(s.item.fit, 'contain');
  assert.equal(s.item.x, 22);
  assert.equal(s.item.w, 202);
  inspectDesign(s.data);
  const resized = resizeDesign(s.data, designFormats[1]);
  assert.equal(resized.pages[0].layers[1].label, 'Zweites Logo');
  s.travel('undo');
  assert.equal(s.item.type, 'blank');
  s.travel('redo');
  assert.equal(s.item.type, 'photo');
  s.rename(s.item, '');
  assert.ok(!Object.hasOwn(s.item, 'label'));
});
test('layer names remain plain text and invalid fields cannot turn empty slots into arbitrary images', () => {
  const s = start(),
    a = createLayer('blank', box);
  s.add([a]);
  s.rename(a, 'Logo <b> & "Titel"');
  const html = layerList({s});
  assert.ok(!html.includes('<b> &'));
  assert.match(html, /&lt;b&gt;/);
  for (const label of [
    true,
    '',
    '   ',
    '\nabc',
    'a\u0000',
    'x'.repeat(designLimits.layerName + 1),
    '\udc01'
  ]) {
    const copy = structuredClone(s.data);
    copy.pages[0].layers[0].label = label;
    assert.throws(() => inspectDesign(copy));
  }
  const copy = structuredClone(s.data);
  copy.pages[0].layers[0].source = 'media:unknown';
  assert.throws(() => inspectDesign(copy));
  assert.throws(() => s.rename(a, 'x'.repeat(61)));
  inspectDesign(s.data);
});
test('a late photo cannot fill the wrong page, a locked layer or an already-filled slot', () => {
  const s = start(),
    blank = createLayer('blank', box),
    photo = createLayer('photo', box);
  s.add([blank]);
  s.pageAction('duplicate');
  assert.throws(() => s.fill(blank, photo));
  const copy = s.layers[0];
  s.change(() => {
    copy.locked = true;
  });
  assert.throws(() => s.fill(copy, photo));
  assert.equal(s.rename(copy, 'Logo'), false);
  s.change(() => {
    copy.locked = false;
  });
  s.fill(copy, photo);
  assert.throws(() => s.fill(copy, photo));
  assert.equal(s.data.pages[0].layers[0].type, 'blank');
  assert.equal(s.data.pages[1].layers[0].type, 'photo');
});
test('stack insertion targets the exact side of the row in either direction', () => {
  const s = start(),
    [a, b, c, d] = Array.from({length: 4}, () => createLayer('shape', box));
  s.add([a, b, c, d]);
  const order = () => s.layers.map(l => l.id).join();
  s.moveLayer(b, d, true);
  assert.equal(order(), [a, c, d, b].map(l => l.id).join());
  s.moveLayer(b, c, false);
  assert.equal(order(), [a, b, c, d].map(l => l.id).join());
  s.moveLayer(b, d, false);
  assert.equal(order(), [a, c, b, d].map(l => l.id).join());
  s.change(() => {
    a.locked = true;
  });
  assert.equal(s.moveLayer(a, d, true), false);
});
test('favorites and bounded recent IDs are private to the browser account and work without storage', () => {
  const store = new Map(),
    storage = () => ({getItem: key => store.get(key), setItem: (k, v) => store.set(k, v)});
  const mine = templatePreferences('one', storage);
  mine.toggle('weekend');
  mine.toggle('unknown');
  mine.use('not-a-template');
  for (const {id} of templates.slice(0, 20)) mine.use(id);
  mine.use('smash');
  const again = templatePreferences('one', storage);
  assert.deepEqual([...again.liked], ['weekend']);
  assert.equal(again.recent.size, 12);
  assert.equal(searchTemplates({size, category: 'Zuletzt'}, again)[0].id, 'smash');
  const other = templatePreferences('two', storage);
  assert.equal(other.liked.size + other.recent.size, 0);
  const temporary = templatePreferences('x', () => {
    throw Error('disabled');
  });
  temporary.toggle('weekend');
  temporary.use('smash');
  assert.equal(temporary.liked.size, 1);
  assert.equal(temporary.recent.size, 1);
});
test('search includes text on every slide and linked prices outside the supermarket category', () => {
  const prefs = templatePreferences(null);
  prefs.toggle('weekend');
  assert.deepEqual(searchTemplates({size, category: 'Favoriten', query: 'kleinen bar am hafen'}, prefs), [
    templateById('weekend')
  ]);
  assert.ok(searchTemplates({size, query: 'preis burger'}, prefs).some(t => t.id === 'smash'));
  assert.equal(searchTemplates({size, category: 'Favoriten', query: 'preis burger'}, prefs).length, 0);
});

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {editorState} from '../../public/designer/state.js';
import {newDesign, templateById, blankPage} from '../../public/designer/templates.js';
import {layerTransfer, canTransfer, layerWindow} from '../../public/designer/page-layers.js';
import {createLayer, union} from '../../public/designer/layers.js';
import {inspectDesign} from '../../modules/workflows/design-model.mjs';

const series = () => newDesign(templateById('school-series'));
const get = (data, i, id) => data.pages[i].layers.find(l => l.id === id);
const text = (name, x = 50) => createLayer('text', {x, y: 20, w: 200, h: 70}, {text: name});
function session(doc, ids) {
  const s = editorState({data: doc});
  s.select(ids);
  return {s, pass: layerTransfer(s)};
}
test('preview and selective brand updates preserve local lettering, photos and editorial history', () => {
  const data = series();
  get(data, 0, 'brand').text = 'Die grüne Kiste';
  get(data, 1, 'brand').font = 'serif';
  const before = structuredClone(data);
  const {s, pass} = session(data, ['brand']);
  const settings = {mode: 'content'};
  const rows = pass.preview(settings);
  assert.deepEqual(
    rows.map(r => r.reason),
    ['', '', '']
  );
  assert.equal(rows[0].page.layers.find(l => l.id === 'brand').text, 'Die grüne Kiste');
  assert.deepEqual(data, before);
  pass.apply(settings, [1, 3]);
  assert.equal(get(s.data, 1, 'brand').font, 'serif');
  assert.deepEqual(s.data.pages[2], before.pages[2]);
  assert.equal(get(s.data, 3, 'brand').text, 'Die grüne Kiste');
  assert.deepEqual(get(s.data, 3, 'hero'), get(before, 3, 'hero'));
  assert.throws(() => pass.apply(settings, [2]), /geändert/);
  s.travel('undo');
  assert.deepEqual(s.data, before);
  assert.deepEqual(s.ids, ['brand']);
  s.travel('redo');
  inspectDesign(s.data);
});

test('matching content fields always protect product data, counters, hidden and locked targets', () => {
  const data = newDesign(templateById('offers-school-4'));
  data.pages.push(structuredClone(data.pages[0]));
  get(data, 1, 'item0-price').text = '2,50 €';
  get(data, 0, 'item0-price').font = 'serif';
  const {s, pass} = session(data, ['item0-price']);
  assert.ok(!pass.modes.includes('content'));
  pass.apply({mode: 'style'}, [1]);
  assert.equal(get(s.data, 1, 'item0-price').text, '2,50 €');
  assert.equal(get(s.data, 1, 'item0-price').font, 'serif');
  const pages = series();
  get(pages, 1, 'brand').hidden = true;
  get(pages, 2, 'brand').locked = true;
  get(pages, 0, 'brand').text = 'Zentrale';
  const check = session(pages, ['brand']).pass;
  assert.deepEqual(
    check.preview({mode: 'content'}).map(x => x.reason),
    ['Ebene ausgeblendet', 'Ebene gesperrt', '']
  );
  assert.throws(() => check.apply({mode: 'content'}, [3, 1]), /ausgeblendet/);
  assert.notEqual(get(pages, 3, 'brand').text, 'Zentrale');
  assert.ok(!session(pages, ['folio']).pass.modes.includes('content'));
  assert.equal(canTransfer([get(pages, 1, 'brand')]), false);
  assert.equal(canTransfer([get(pages, 2, 'brand')]), false);
});

test('unique labels match on unrelated pages, while ambiguous targets are skipped', () => {
  const data = series();
  const handle = text('@abendmarkt');
  handle.label = 'Adresse';
  data.pages[0].layers.push(handle);
  for (let i = 1; i < 4; i++) {
    const layer = text('@alt');
    layer.label = i === 3 ? 'Andere' : 'ADRESSE';
    data.pages[i].layers.push(layer);
  }
  const dup = text('Weiteres Feld');
  dup.label = 'Adresse';
  data.pages[2].layers.push(dup);
  const {pass} = session(data, [handle.id]);
  const rows = pass.preview({mode: 'content'});
  assert.deepEqual(
    rows.map(r => !!r.reason),
    [false, true, true]
  );
  assert.equal(rows[0].page.layers.at(-1).text, handle.text);
});

test('new grouped copies fit the chosen anchor using rotated bounds and remain updatable', () => {
  const data = series();
  data.pages.push(blankPage());
  const items = [text('Hofcafé'), text('Markt 11', 270)];
  items[0].angle = -16;
  items.forEach(l => {
    l.group = 'source-group';
    data.pages[0].layers.push(l);
  });
  const {s, pass} = session(
    data,
    items.map(l => l.id)
  );
  const settings = {mode: 'copy', behind: true, anchor: '1:1', margin: 5};
  pass.apply(settings, [1, 3, 4]);
  const target = s.data.pages[1].layers.slice(0, 2);
  const box = union(target);
  assert.ok(Math.abs(box.x + box.w - 1026) < 0.01);
  assert.ok(Math.abs(box.y + box.h - 1296) < 0.01);
  assert.equal(target[0].group, target[1].group);
  assert.notEqual(target[0].group, items[0].group);
  assert.notEqual(target[0].group, s.data.pages[3].layers[0].group);
  assert.deepEqual(
    target.map(l => l.id),
    items.map(l => l.id)
  );
  items[0].text = 'Hofladen';
  layerTransfer(s).apply({mode: 'content'}, [1, 3]);
  assert.equal(s.data.pages[1].layers[0].text, 'Hofladen');
  assert.equal(s.data.pages[4].layers[0].text, 'Hofcafé');
  inspectDesign(s.data);
});

test('position-only edits preserve content, geometry is kept when just updating a photo', () => {
  const data = series();
  const hero = get(data, 0, 'hero');
  hero.source = 'art:apple';
  const old = structuredClone(get(data, 1, 'hero'));
  const {s, pass} = session(data, ['hero']);
  pass.apply({mode: 'content'}, [1]);
  assert.deepEqual(get(data, 1, 'hero'), {...old, source: 'art:apple'});
  layerTransfer(s).apply({mode: 'position'}, [2]);
  assert.equal(get(data, 2, 'hero').x, hero.x);
  assert.equal(get(data, 2, 'hero').w, hero.w);
  assert.notEqual(get(data, 2, 'hero').source, 'art:apple');
});

test('duplicate layer limits, blank sources and stale selections leave the document intact', () => {
  const data = series();
  data.pages[1].layers = Array.from({length: 80}, () => text('Belegt'));
  const {s, pass} = session(data, ['title']);
  const state = structuredClone(data);
  assert.throws(() => pass.apply({mode: 'copy'}, [2, 1]), /Kein Platz/);
  assert.deepEqual(data, state);
  assert.equal(s.history.canUndo, false);
  assert.equal(canTransfer([createLayer('blank', {x: 0, y: 0, w: 1, h: 1})]), false);
  assert.throws(() => pass.apply({mode: 'copy'}, [0]), /Zielseite/);
  s.navigate(1);
  assert.throws(() => pass.apply({mode: 'copy'}, [3]), /geändert/);
});
test('close-up previews stay inside the page, follow a stamp and show locked fields', () => {
  const data = series();
  for (const p of data.pages.slice(1)) p.layers.find(l => l.id === 'brand').locked = true;
  const {pass} = session(data, ['brand']);
  assert.ok(pass.modes.includes('content'));
  assert.equal(pass.preview({mode: 'content'})[0].reason, 'Ebene gesperrt');
  const row = pass.preview({mode: 'copy', anchor: '1:1'})[0];
  const view = pass.detail(row, 'copy');
  assert.deepEqual(view, pass.detail(row, 'copy', true));
  assert.ok(view.y > data.size.height / 2 && view.x >= 0);
  assert.ok(view.y + view.height <= data.size.height && view.x + view.width <= data.size.width);
  const far = text('A', -2000);
  assert.equal(layerWindow([far], data.size), undefined);
  far.x = -30;
  far.angle = 27;
  assert.equal(layerWindow([far], data.size).x, 0);
});

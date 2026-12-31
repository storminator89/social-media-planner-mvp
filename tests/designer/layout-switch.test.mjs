import test from 'node:test';
import assert from 'node:assert/strict';
import {designFormats} from '../../modules/workflows/design-formats.mjs';
import {inspectDesign} from '../../modules/workflows/design-model.mjs';
import {
  templates,
  templateById,
  newDesign,
  resizeDesign,
  blankPage
} from '../../public/designer/templates.js';
import {shopInfo, setShopLogo, setLogoMatte} from '../../public/designer/market.js';
import {readProduct, adjustProduct, productSlots, updateField} from '../../public/designer/offers.js';
import {createLayer} from '../../public/designer/layers.js';
import {
  layoutSession,
  layoutSource,
  switchPage,
  canSwitchLayout
} from '../../public/designer/switch-layout.js';
import {editorState} from '../../public/designer/state.js';
import {briefPresets} from '../../public/designer/brief-presets.js';

const design = (name, size = designFormats[0]) => newDesign(templateById(name), size);
const get = (p, id) => p.layers.find(l => l.id === id);
const products = p => productSlots(p).map(slot => readProduct(p, slot));
const photos = p =>
  p.layers
    .filter(l => l.type === 'photo')
    .map(l => l.source)
    .sort();
const text = p =>
  p.layers
    .filter(l => l.type === 'text' && l.text.trim() && l.id !== 'folio')
    .map(l => l.text)
    .sort();
const frames = p => p.layers.filter(l => l.id.startsWith('panel-'));
test('one product can move to a price comparison, a season or a weekly layout without changing facts', () => {
  const doc = design('blackfriday-offer'),
    page = doc.pages[0];
  setShopLogo(page, doc.size, 'media:logo');
  setLogoMatte(page, 'dark');
  updateField(page, 'address', 'Markt 7 · Köln');
  updateField(page, 'week', '10.02. – 14.02.');
  updateField(page, 'brand', 'Laden & Co.');
  updateField(page, 'title', 'Neu bei uns');
  adjustProduct(page, 'item0', 'old', '129,00 €');
  adjustProduct(page, 'item0', 'price', '79,00 €');
  adjustProduct(page, 'item0', 'reference', '99,00 €');
  const shot = get(page, 'item0-photo');
  Object.assign(shot, {
    label: 'Klang',
    source: 'media:current',
    panX: 0.31,
    zoom: 1.55,
    brightness: 0.92,
    flip: true
  });
  const title = get(page, 'title');
  title.marks = [{from: 0, to: 3, style: {italic: true}}];
  title.motion = {effect: 'lift', start: 0, end: 700, exit: 'none'};
  page.alt = 'Ein schwarzer Kopfhörer';
  doc.pages[0].guides = {x: [70000], y: [], locked: true};
  const before = structuredClone(doc),
    src = layoutSource(doc, 0);
  assert.ok(src.choices.length >= 54);
  for (const variant of src.choices) {
    const next = switchPage(src, variant.id, {fonts: true}).page;
    assert.equal(next.alt, page.alt);
    assert.deepEqual(next.guides, page.guides);
    assert.deepEqual(products(next), products(page));
    assert.deepEqual(photos(next), photos(page));
    assert.equal(get(next, 'logo').matte, 'dark');
    assert.equal(get(next, 'item0-photo').panX, 0.31);
    assert.equal(get(next, 'item0-photo').label, 'Klang');
    assert.deepEqual(get(next, 'title').motion, title.motion);
    assert.deepEqual(get(next, 'title').marks, title.marks);
    for (const field of ['title', 'brand', 'address', 'range', 'logo'])
      assert.equal(shopInfo(next)[field], shopInfo(page)[field]);
    for (const item of next.layers.filter(l => l.id === 'item0-saving')) assert.equal(item.text, '−20 %');
  }
  assert.deepEqual(doc, before);
});
test('a flyer never falls back to one sample product or makes up a reference price', () => {
  const doc = design('offers-ernte-4'),
    page = doc.pages[0];
  adjustProduct(page, 'item2', 'name', 'Frische Bio-Beeren');
  adjustProduct(page, 'item2', 'reference', '1,99 €');
  adjustProduct(page, 'item1', 'old', '');
  updateField(page, 'address', 'Wiesenweg 12');
  const src = layoutSource(doc, 0);
  assert.ok(src.choices.length >= 24);
  assert.throws(() => switchPage(src, 'pick'));
  for (const layout of src.choices) {
    assert.ok(layout.style);
    const next = switchPage(src, layout.id, {colors: true}).page;
    assert.deepEqual(products(next), products(page));
    assert.ok(!get(next, 'item1-reference'));
    assert.equal(get(next, 'item1-old').hidden, true);
    assert.equal(get(next, 'address').text, 'Wiesenweg 12');
  }
  const p = get(page, 'item0-price');
  p.locked = true;
  assert.equal(canSwitchLayout(page), false);
});
test('all supported template families use the original editable content without ghost example fields', () => {
  let count = 0;
  for (const t of templates) {
    const doc = newDesign(t);
    const src = layoutSource(doc, 0);
    if (!src) continue;
    count++;
    const target = src.choices.find(c => c.id !== t.id);
    const result = switchPage(src, target.id);
    const page = result.page;
    assert.equal(result.additional, 0, t.id);
    assert.deepEqual(photos(page), photos(src.page), t.id);
    if (src.article) assert.deepEqual(text(page), text(src.page), t.id);
    else assert.deepEqual(products(page), products(src.page), t.id);
  }
  assert.ok(count >= 197);
});
test('dedicated table, diagram, QR and photo areas do not overlap and survive reflow', () => {
  const size = designFormats.find(s => s.id === 'instagram-story');
  for (const name of ['table-lunch', 'chart-market', 'qr-market', 'grill-story']) {
    const doc = design(name),
      page = doc.pages[0];
    const code = page.layers.find(l => l.type === 'qr');
    if (code) code.link = 'https://example.org/preisliste';
    const src = layoutSource(doc, 0);
    for (const style of briefPresets) {
      const next = switchPage(src, 'brief-' + style.id).page;
      for (const target of [next, resizeDesign({...doc, pages: [next]}, size).pages[0]]) {
        assert.deepEqual(photos(target), photos(page));
        assert.deepEqual(text(target), text(page));
        const special = frames(target);
        assert.ok(special.length >= 2);
        for (const l of special) {
          if (l.type === 'qr') {
            assert.equal(l.link, code.link);
            assert.equal(l.w, l.h);
          }
          if (l.type === 'chart') assert.deepEqual(l.cells, page.layers.find(k => k.type === 'chart').cells);
          for (const other of [...special, get(target, 'title'), get(target, 'body')].filter(
            k => k && k !== l
          )) {
            assert.ok(
              other.x + other.w <= l.x + 0.1 ||
                l.x + l.w <= other.x + 0.1 ||
                other.y + other.h <= l.y + 0.1 ||
                l.y + l.h <= other.y + 0.1,
              name + '/' + style.id
            );
          }
        }
      }
    }
  }
});
test('one reversible operation across matching pages preserves unrelated pages and additional private layers', () => {
  const doc = design('weekend');
  doc.pages.push(design('offers-ernte-4').pages[0], blankPage());
  const extra = createLayer(
    'shape',
    {x: 80, y: 91, w: 18, h: 28},
    {id: 'stamp1', locked: true, label: 'Eigene Form'}
  );
  doc.pages[0].layers.push(extra);
  const before = structuredClone(doc),
    session = layoutSession(doc, 0);
  const preview = session.render('brief-frame', true, {fonts: true, colors: true});
  assert.equal(preview.selected.length, 4);
  assert.equal(preview.checks[0].additional, 1);
  assert.deepEqual(get(preview.data.pages[0], extra.id), extra);
  assert.deepEqual(preview.data.pages.slice(4), before.pages.slice(4));
  assert.deepEqual(doc, before);
  const state = editorState({data: doc});
  state.change(d => (d.pages = preview.data.pages), {event: 'format', index: 2, select: []});
  assert.equal(state.index, 2);
  state.travel('undo');
  assert.equal(state.index, 0);
  assert.deepEqual(state.data, before);
  state.travel('redo');
  assert.deepEqual(state.data, preview.data);
  assert.equal(layoutSession(design('pano-rail'), 0), undefined);
  assert.equal(layoutSource(design('mask-grill'), 0), null);
});
test('a four-product campaign can change season at every supported size', () => {
  for (const size of designFormats) {
    const doc = design('offers-carnival-4', size);
    const preview = layoutSession(doc, 0).render('catalog-summer', false, {});
    assert.deepEqual(products(preview.data.pages[0]), products(doc.pages[0]));
    inspectDesign(preview.data);
  }
});

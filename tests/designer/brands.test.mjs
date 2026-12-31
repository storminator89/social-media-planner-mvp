import test from 'node:test';
import assert from 'node:assert/strict';
import {templates, templateById, newDesign} from '../../public/designer/templates.js';
import {editorState} from '../../public/designer/state.js';
import {
  brandSession,
  brandOptions,
  brandedPage,
  withBrand,
  withoutBrand,
  freshBrand
} from '../../public/designer/brand-design.js';
import {inspectDesign} from '../../modules/workflows/design-model.mjs';
import {weeklyPage, shopInfo} from '../../public/designer/market.js';
const kit = {
  ...freshBrand(),
  brand: 'Frisch & fein',
  address: 'Marktplatz 7',
  logo: 'media:company-1',
  variants: ['media:company-2'],
  matte: 'light',
  colors: ['#17342F', '#FFC655', '#ffecda', '#dad6bf'],
  fonts: {title: 'sourceserif4', name: 'inter', price: 'black'}
};
const make = id => newDesign(templateById(id));
test('brand settings commute with switching branches and deactivation never erases a different profile', () => {
  const first = withBrand({}, kit, true);
  assert.equal(first.active, kit.id);
  const other = {...kit, id: crypto.randomUUID(), address: 'Markt 2'};
  const next = withBrand(first, other, false);
  const third = withBrand(next, {...other, colors: []}, true);
  assert.equal(third.active, other.id);
  assert.equal(third.kits.length, 2);
  assert.deepEqual(withoutBrand(third, other.id), {active: null, kits: [kit]});
  assert.deepEqual(first.kits, [kit]);
  assert.deepEqual(next.kits, [kit, other]);
});
test('all built-in designs accept a kit with alternate logo without changing product values, art or page count', () => {
  let touched = 0;
  for (const t of templates) {
    const doc = newDesign(t);
    const config = {...brandOptions(doc, kit), picture: kit.variants[0]};
    const pages = doc.pages.map(page => brandedPage(page, doc.size, kit, config));
    assert.equal(pages.length, doc.pages.length);
    assert.doesNotThrow(() => inspectDesign({...doc, pages}), t.id);
    for (const [i, page] of pages.entries()) {
      if (weeklyPage(page)) {
        touched++;
        const info = shopInfo(page);
        assert.equal(info.brand, kit.brand, t.id);
        assert.equal(info.logo, kit.variants[0], t.id);
        assert.equal(info.address, kit.address, t.id);
      }
      const before = doc.pages[i];
      for (const l of before.layers) {
        const after = page.layers.find(v => v.id === l.id);
        if (l.type === 'photo' && l.id !== 'logo') assert.equal(after.source, l.source, t.id);
        if (l.type === 'text' && !['brand', 'address'].includes(l.id)) assert.equal(after.text, l.text, t.id);
        if (l.locked || l.hidden) assert.deepEqual(after, l, t.id);
      }
    }
  }
  assert.ok(touched > 60);
});
test('a kit can update a subset, retain locked layers and restore multiple pages in one undo', () => {
  const doc = make('school-series');
  const state = editorState({data: doc});
  const bag = brandOptions(doc, kit);
  const fixed = doc.pages[0].layers.find(l => l.id === 'brand');
  fixed.locked = true;
  const before = structuredClone(doc);
  const session = brandSession(state);
  const sample = session.preview(kit, {...bag, all: false, colors: false, fonts: false, logo: false});
  assert.deepEqual(sample.pages[1], before.pages[1]);
  assert.deepEqual(
    sample.pages[0].layers.find(l => l.id === 'brand'),
    fixed
  );
  const all = session.preview(kit, bag);
  const slot = all.pages[1].layers.find(l => l.id === 'brand-logo');
  const name = all.pages[1].layers.find(l => l.id === 'brand');
  const folio = all.pages[1].layers.find(l => l.id === 'folio');
  assert.ok(slot.x + slot.w < name.x && name.x + name.w <= folio.x);
  const manual = session.preview(kit, {...bag, anchor: 6, scale: 20});
  assert.ok(manual.pages[1].layers.find(l => l.id === 'brand-logo').y > doc.size.height * 0.6);
  assert.equal(
    manual.pages[1].layers.find(l => l.id === 'brand').x,
    doc.pages[1].layers.find(l => l.id === 'brand').x
  );
  assert.deepEqual(doc, before);
  assert.deepEqual(
    all.pages[0].layers.find(l => l.id === 'brand'),
    fixed
  );
  assert.equal(all.pages[1].layers.find(l => l.id === 'brand').text, kit.brand);
  session.apply(all);
  assert.deepEqual(doc, all);
  assert.throws(() => session.apply(all), /geändert/);
  const swapped = brandSession(state).preview(kit, {...bag, picture: kit.variants[0]});
  for (const page of swapped.pages) {
    const logos = page.layers.filter(l => l.id === 'brand-logo');
    assert.equal(logos.length, 1);
    assert.equal(logos[0].source, kit.variants[0]);
  }
  state.travel('undo');
  assert.deepEqual(state.data, before);
});
test('old market layouts, optional colors and hidden logos apply only writable fields', () => {
  const doc = make('offers-ernte-4'),
    page = doc.pages[0];
  const locked = page.layers.filter(l => ['logo', 'brand', 'item0-price', 'item0-ticket'].includes(l.id));
  for (const l of locked) l.locked = true;
  const settings = brandOptions(doc, kit);
  const next = brandedPage(page, doc.size, kit, settings);
  for (const l of locked)
    assert.deepEqual(
      next.layers.find(k => k.id === l.id),
      l
    );
  const original = freshBrand(page);
  assert.equal(original.brand, shopInfo(page).brand);
  assert.equal(original.fonts.name, page.layers.find(l => l.id === 'item0-name').font);
  const bare = {...kit, colors: [], logo: ''};
  delete bare.fonts;
  const justName = brandedPage(page, doc.size, bare, brandOptions(doc, bare));
  assert.equal(justName.background, page.background);
  assert.equal(justName.style, undefined);
  assert.equal(justName.layers.find(l => l.id === 'address').text, bare.address);
});

import {newType} from '../../public/designer/typography.js';
import {shapeElement} from '../../public/designer/appearances.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {inspectDesign} from '../../modules/workflows/design-model.mjs';
import {styleCatalog, styleLibrary, validColor, validFont} from '../../public/designer/style-catalog.js';
import {
  contrast,
  paletteFrom,
  styledPage,
  currentStyle,
  styleSession,
  styleVariant,
  brandPair
} from '../../public/designer/style-engine.js';
import {newDesign, templates, templateById} from '../../public/designer/templates.js';
import {readProduct, productSlots} from '../../public/designer/offers.js';
import {seasons} from '../../public/designer/seasons.js';
import {editorState} from '../../public/designer/state.js';

const design = id => newDesign(templateById(id));
const get = (page, id) => page.layers.find(l => l.id === id);
const style = styleCatalog[0];

test('whole-design styles only use local fonts and bounded colors for all templates', () => {
  assert.equal(new Set(styleCatalog.map(s => s.id)).size, styleCatalog.length);
  assert.ok(styleCatalog.length >= 16);
  for (const s of styleCatalog) {
    assert.ok(s.colors.length === 5 && s.colors.every(validColor));
    assert.ok(s.fonts.length === 2 && s.fonts.every(validFont));
    assert.ok(contrast(...s.colors) >= 4.5, s.id);
    assert.deepEqual(styleVariant(s, 4), s);
  }
  for (const [index, t] of templates.entries()) {
    const doc = newDesign(t);
    const original = structuredClone(doc);
    const pages = doc.pages.map(page => styledPage(page, styleCatalog[index % styleCatalog.length]));
    inspectDesign({...doc, pages});
    assert.deepEqual(doc, original);
    pages.forEach((page, n) => {
      const before = doc.pages[n];
      assert.deepEqual(
        page.layers.map(l => [l.id, l.text]),
        before.layers.map(l => [l.id, l.text])
      );
      const untouched = page =>
        page.layers.filter(l => l.type === 'photo' || l.type === 'blank' || l.locked || l.hidden);
      assert.deepEqual(untouched(page), untouched(before));
    });
  }
});
test('all seasonal promotions preserve products and contrast for shelf labels, prices and discounts', () => {
  for (const t of seasons)
    for (const name of ['offers-' + t.id + '-4', t.id + '-offer']) {
      const doc = design(name),
        before = doc.pages[0];
      const slots = productSlots(before);
      assert.ok(slots.length, name);
      for (const spec of [...styleCatalog, {...style, colors: Array(5).fill('#828282')}]) {
        const page = styledPage(before, spec);
        inspectDesign({...doc, pages: [page]});
        for (const slot of slots) {
          assert.deepEqual(readProduct(page, slot), readProduct(before, slot));
          const ink = part => get(page, slot + '-' + part)?.color;
          const background = ink('card') || page.background;
          const price = ink('ticket') || ink('tag') || background;
          for (const part of ['price', 'name', 'saving', 'old', 'unit', 'base']) {
            if (!get(page, slot + '-' + part)?.text) continue;
            const surface =
              part === 'price' ? price : part === 'saving' ? ink('seal') || page.background : background;
            assert.ok(
              contrast(ink(part), surface) >= 4.5,
              [name, slot, spec.id, part, ink(part), surface].join(' ')
            );
          }
        }
      }
    }
});
test('font, color and full style modes respect locks, invisibility, transparency and inline styles', () => {
  const doc = design('offers-blackfriday-4'),
    before = doc.pages[0];
  const title = get(before, 'title');
  title.marks = [
    {from: 0, to: 2, style: {font: title.font, color: '#a41111', highlight: '#ff00ee'}},
    {from: 3, to: 5, style: {font: 'mono'}}
  ];
  get(before, 'brand').locked = true;
  get(before, 'week').hidden = true;
  before.background = 'transparent';
  const colors = styledPage(before, style, 'colors');
  const fonts = styledPage(before, style, 'fonts');
  const both = styledPage(before, style);
  for (const p of [colors, fonts, both]) {
    assert.equal(p.background, 'transparent');
    assert.deepEqual(get(p, 'brand'), get(before, 'brand'));
    assert.deepEqual(get(p, 'week'), get(before, 'week'));
    inspectDesign({...doc, pages: [p]});
  }
  assert.deepEqual(get(colors, 'title').font, title.font);
  assert.equal(get(fonts, 'title').font, style.fonts[0]);
  assert.equal(get(fonts, 'title').color, title.color);
  assert.equal(get(fonts, 'title').marks[0].style.font, style.fonts[0]);
  assert.equal(get(fonts, 'title').marks[1].style.font, 'mono');
  assert.notEqual(get(both, 'item0-ticket').color, get(before, 'item0-ticket').color);
  const marked = get(styledPage({...before, background: '#623654'}, style), 'title').marks[0].style;
  assert.ok(contrast(marked.color, marked.highlight) >= 4.5);
});
test('shop styles honor configured title, product and price fonts and incomplete profiles', () => {
  const page = design('offers-mothersday-4').pages[0];
  assert.equal(brandPair(null), null);
  assert.equal(brandPair({colors: []}), null);
  for (const input of [[], ['#ffffee'], ['#543210', '#543210'], ['bad', '#ffffff', '#eeeeee']]) {
    const colors = paletteFrom(input);
    assert.equal(colors.length, 5);
    assert.ok(colors.every(validColor));
    assert.ok(contrast(...colors) >= 4.5);
  }
  const fonts = {title: 'fraunces', name: 'inter', price: 'black'},
    colors = ['#fffdee', '#653343'];
  const pair = brandPair({fonts, colors});
  const result = styledPage(page, pair);
  assert.equal(get(result, 'title').font, fonts.title);
  assert.equal(get(result, 'item0-name').font, fonts.name);
  assert.equal(get(result, 'item0-price').font, fonts.price);
  assert.equal(styledPage(page, brandPair({fonts})).background, page.background);
  assert.equal(get(styledPage(page, brandPair({colors})), 'title').font, get(page, 'title').font);
  const saved = currentStyle(result);
  assert.ok(saved.fonts.every(validFont) && saved.colors.every(validColor));
});
test('a series is restyled in one undo step, variations loop without drift and preserve later edits', () => {
  const entry = {data: design('valentine-series')},
    original = structuredClone(entry.data);
  let reflow;
  const s = editorState(entry, 1, {
    typeset: (doc, index) => {
      reflow = index;
    }
  });
  const session = styleSession();
  const trial = session.preview(s.page, style, 'both');
  assert.equal(s.history.canUndo, false);
  assert.deepEqual(s.data, original);
  session.apply(s, style, 'both', true);
  assert.equal(reflow, null);
  assert.deepEqual(s.page, trial);
  assert.ok(s.data.pages.every(p => p.background === style.colors[0]));
  s.travel('undo');
  assert.equal(s.index, 1);
  assert.deepEqual(s.data, original);
  s.travel('redo');
  const first = structuredClone(s.data);
  for (const n of [1, 2, 3, 4]) session.apply(s, styleVariant(style, n), 'both', true);
  assert.deepEqual(s.data, first);
  const title = s.page.layers.find(l => l.type === 'text' && !l.locked);
  s.change(() => {
    title.text = 'Meine Angebotswoche';
    title.marks = [];
  });
  session.apply(s, styleCatalog[2], 'both', false);
  assert.equal(reflow, 1);
  assert.deepEqual(s.data.pages[0], first.pages[0]);
  assert.equal(get(s.page, title.id).text, 'Meine Angebotswoche');
});
test('style storage is opt-in, account-scoped, bounded and validates all data on load, create and edit', () => {
  const values = new Map();
  const storage = () => ({getItem: key => values.get(key), setItem: (key, v) => values.set(key, v)});
  const lib = styleLibrary('one', storage);
  assert.ok(lib.save({...style, secret: 'never persist', name: ' Meine Farben '}));
  assert.ok(![...values.values()][0].includes('secret'));
  assert.equal(lib.entries[0].name, 'Meine Farben');
  assert.deepEqual(styleLibrary('two', storage).entries, []);
  assert.deepEqual(lib.entries, styleLibrary('one', storage).entries);
  const copy = lib.entries;
  copy[0].colors[0] = 'invalid';
  assert.notEqual(lib.entries[0].colors[0], 'invalid');
  assert.throws(() => lib.save({...style, fonts: ['constructor', 'sans']}));
  assert.throws(() => lib.save({...style, colors: ['#aaa', 'url(bad)']}));
  assert.throws(() => lib.save({...style, name: ' '}));
  assert.throws(() => lib.save(style, 'local-80'));
  for (let i = 1; i < 16; i++) lib.save(style);
  assert.ok(lib.full);
  assert.throws(() => lib.save(style));
  assert.ok(lib.save(styleCatalog[1], 'local-0'));
  assert.equal(lib.entries[0].name, styleCatalog[1].name);
  assert.ok(lib.remove('local-0'));
  assert.equal(lib.full, false);
  const key = values.keys().next().value;
  values.set(key, JSON.stringify([{...style, fonts: ['__proto__', 'bad']}, style, {...style, name: 123}]));
  assert.equal(styleLibrary('one', storage).entries.length, 1);
  values.set(key, 'not json');
  assert.deepEqual(styleLibrary('one', storage).entries, []);
  const blocked = styleLibrary('one', () => {
    throw Error('blocked');
  });
  assert.equal(blocked.save(style), false);
  assert.equal(blocked.entries.length, 1);
  assert.equal(styleLibrary('', storage).save(style), false);
});

test('a broad title retains contrast where it crosses a decorative arch', () => {
  const page = design('mothersday-offer').pages[0];
  for (const spec of styleCatalog) {
    const styled = styledPage(page, spec),
      title = get(styled, 'title');
    assert.ok(contrast(get(styled, 'window').color, title.color) >= 4.5, spec.id);
  }
  get(page, 'window').locked = true;
  assert.deepEqual(get(styledPage(page, style), 'window'), get(page, 'window'));
});

test('saved styles supply defaults for future text, shapes and blank pages without storing personal labels', () => {
  const data = newDesign();
  const page = styledPage(data.pages[0], style, 'fonts');
  assert.deepEqual(page.style, {fonts: style.fonts, colors: []});
  assert.ok(!JSON.stringify(page).includes(style.name));
  const composed = styledPage(page, styleCatalog[1], 'colors');
  const entry = JSON.parse(JSON.stringify({data: {...data, pages: [composed]}}));
  inspectDesign(entry.data);
  const s = editorState(entry);
  assert.equal(newType(s, 'title').font, style.fonts[0]);
  assert.equal(newType(s, 'body').font, style.fonts[1]);
  assert.equal(shapeElement(s, 'star').color, styleCatalog[1].colors[2]);
  assert.ok(contrast(newType(s, 'title').color, s.page.background) >= 4.5);
  s.pageAction('add');
  assert.deepEqual(s.page.style, composed.style);
  assert.notEqual(s.data.pages[0].style, s.page.style);
  assert.equal(s.page.background, composed.background);
  assert.equal(newType(s, 'body').font, style.fonts[1]);
  inspectDesign(s.data);
});
test('stored page defaults reject extra fields and non-design fonts or colors', () => {
  const data = design('valentine-offer'),
    page = data.pages[0];
  for (const invalid of [
    null,
    false,
    [],
    {},
    {colors: [], fonts: []},
    {colors: style.colors, fonts: ['constructor', 'mono']},
    {colors: [], fonts: ['sans']},
    {colors: ['#aaa'], fonts: []},
    {colors: Array(5).fill('url(bad)'), fonts: []},
    {colors: style.colors, fonts: style.fonts, name: 'x'}
  ]) {
    page.style = invalid;
    assert.throws(() => inspectDesign(data));
  }
  delete page.style;
  inspectDesign(data);
});

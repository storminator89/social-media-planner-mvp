import test from 'node:test';
import assert from 'node:assert/strict';
import {newDesign, templates, templateById, resizeDesign} from '../../public/designer/templates.js';
import {editorState} from '../../public/designer/state.js';
import {
  atStyle,
  formatRange,
  typefaces,
  layoutText,
  textSizing,
  drawText
} from '../../public/designer/text.js';
import {
  rewrite,
  changeCase,
  toggleList,
  continueList,
  textMatches,
  clearStyles
} from '../../public/designer/text-tools.js';
import {newType, resizeType, matchingType, replaceFont} from '../../public/designer/typography.js';
import {createLayer} from '../../public/designer/layers.js';
import {colorTargets} from '../../public/designer/palette.js';
import {applyStyle, layerStyle} from '../../public/designer/styling.js';
import {inspectDesign} from '../../modules/workflows/design-model.mjs';
import {designFormats} from '../../modules/workflows/design-formats.mjs';

const size = designFormats[0];
const layer = (text, props = {}) =>
  createLayer('text', {x: 30, y: 100, w: 400, h: 100}, {text, size: 50, ...props});
function context() {
  const output = [];
  return {
    output,
    save() {},
    restore() {},
    translate() {},
    rotate() {},
    measureText(text) {
      return {width: [...text].length * (parseFloat(this.font.match(/([\d.]+)px/)[1]) * 0.52)};
    },
    fillText(text, x, y) {
      output.push({text, x, y});
    },
    createLinearGradient() {
      return {addColorStop() {}};
    }
  };
}
test('rich selections keep their own typeface, size, colour, case, and script through replacements', () => {
  const text = layer('Gruß an Köln');
  formatRange(text, 'font', 'lobster', 0, 4);
  formatRange(text, 'color', '#ee5555', 0, 4);
  formatRange(text, 'script', 'super', 8, 12);
  resizeType(text, 75, {from: 0, to: 4});
  assert.equal(atStyle(text, 1, 'scale'), 1.5);
  assert.equal(atStyle(text, 4, 'scale'), 1);
  assert.deepEqual(changeCase(text, {from: 0, to: 4}), {from: 0, to: 5});
  assert.equal(text.text, 'GRUSS an Köln');
  assert.equal(atStyle(text, 4, 'font'), 'lobster');
  rewrite(text, [{from: 6, to: 8, value: 'aus'}]);
  assert.equal(text.text, 'GRUSS aus Köln');
  assert.equal(atStyle(text, 11, 'script'), 'super');
  assert.equal(atStyle(text, 2, 'color'), '#ee5555');
  const doc = newDesign();
  doc.pages[0].layers = [text];
  assert.ok(typefaces(text).includes('lobster'));
  assert.deepEqual(matchingType(doc, 'lobster'), [text]);
  replaceFont(text, 'lobster', 'kalam');
  assert.equal(atStyle(text, 2, 'font'), 'kalam');
  clearStyles(text, {from: 0, to: 5});
  assert.equal(atStyle(text, 1, 'font'), text.font);
  assert.equal(atStyle(text, 10, 'script'), 'super');
  inspectDesign(doc);
  assert.throws(() => rewrite(text, [{from: 0, to: 1, value: 'x'.repeat(1201)}]));
  assert.equal(text.text, 'GRUSS aus Köln');
});

test('lists affect whole selected lines, continue the numbering and stop at an empty marker', () => {
  const item = layer('Start\nApfel\nBanane\nEnde');
  formatRange(item, 'font', 'mono', 6, 11);
  const selection = toggleList(item, {from: 6, to: 19}, 'number');
  assert.equal(item.text, 'Start\n1. Apfel\n2. Banane\nEnde');
  assert.equal(atStyle(item, 10, 'font'), 'mono');
  assert.equal(continueList(item, {from: selection.to, to: selection.to}).value, '\n3. ');
  toggleList(item, selection, 'number');
  assert.equal(item.text, 'Start\nApfel\nBanane\nEnde');
  toggleList(item, {from: 7, to: 9}, 'check');
  assert.equal(item.text, 'Start\n✓ Apfel\nBanane\nEnde');
  assert.deepEqual(continueList(layer('1. '), {from: 3, to: 3}), {from: 0, to: 3, value: ''});
  assert.equal(continueList(item, {from: 6, to: 9}), undefined);
});

test('canvas layout grows free text, keeps template geometry fixed and bends complete graphemes', () => {
  const c = context(),
    doc = newDesign();
  const free = newType({size, page: doc.pages[0]}, 'body');
  const fixed = layer('eins\nzwei\ndrei');
  free.text = fixed.text;
  const before = free.y;
  doc.pages[0].layers = [free, fixed];
  textSizing(c)(doc, 0);
  assert.ok(free.h >= free.size * 3);
  assert.equal(free.y, before);
  assert.equal(fixed.h, 100);
  assert.ok(layoutText(c, fixed).size < fixed.size);
  const curve = layer('A🛍️e\u0301', {effect: 'gradient', bend: -140});
  assert.ok(layoutText(c, curve).height <= curve.h + 0.25);
  drawText(c, curve);
  assert.deepEqual(
    c.output.map(x => x.text),
    ['A', '🛍️', 'e\u0301']
  );
  assert.ok(c.output.every(g => Number.isFinite(g.x + g.y)));
  inspectDesign(doc);
});
test('literal cross-page replacement protects prices and hidden or locked text and is atomic on undo', () => {
  const data = newDesign(templateById('shop-series'));
  for (const [i, page] of data.pages.entries()) {
    page.layers.push(layer('A+B, A+B', {id: 'custom', locked: i === 2, hidden: i === 3}));
  }
  assert.equal(textMatches(data, '€').length, 0);
  assert.equal(textMatches(data, 'A+B', 1).length, 1);
  const s = editorState({data});
  const found = textMatches(data, 'A+B');
  assert.equal(found.length, 2);
  s.change(() => {
    for (const {item, offsets} of found)
      rewrite(
        item,
        offsets.map(e => ({...e, value: '$1'}))
      );
  });
  assert.deepEqual(
    s.data.pages.map(p => p.layers.at(-1).text),
    ['$1, $1', '$1, $1', 'A+B, A+B', 'A+B, A+B']
  );
  s.travel('undo');
  assert.ok(s.data.pages.every(p => p.layers.at(-1).text === 'A+B, A+B'));
});

test('colour replacements reach inline marks but leave hidden and locked art intact', () => {
  const data = newDesign();
  const item = layer('Brand', {color: '#ff11BB'});
  formatRange(item, 'highlight', '#FF11BB', 0, 3);
  const hidden = layer('h', {color: item.color, hidden: true});
  const locked = layer('l', {color: item.color, locked: true});
  data.pages[0].layers = [item, locked, hidden];
  const targets = colorTargets(data, '#ff11bb');
  assert.equal(targets.length, 2);
  for (const {owner, key} of targets) owner[key] = '#777777';
  assert.equal(atStyle(item, 1, 'highlight'), '#777777');
  assert.equal(locked.color, '#ff11BB');
  assert.equal(hidden.color, '#ff11BB');
  const title = layer('Anderer Text', {bend: 90, weight: 400});
  applyStyle(title, layerStyle(item));
  assert.equal(title.text, 'Anderer Text');
  assert.equal(title.bend, undefined);
  assert.equal(title.color, '#777777');
  inspectDesign(data);
});

test('carousel pages keep their own layout on all formats and follow the page order', () => {
  const seen = new Set();
  for (const item of templates) {
    for (const slide of [item, ...(item.slides || [])]) {
      assert.ok(!seen.has(slide.id));
      seen.add(slide.id);
      assert.equal(templateById(slide.id), slide);
    }
    if (!item.slides) continue;
    const data = newDesign(item);
    assert.equal(data.pages.length, item.slides.length + 1);
    const s = editorState({data});
    s.pageAction('move', 0, 2);
    const ids = s.data.pages.map(p => p.template);
    assert.equal(ids[2], item.id);
    const folio = s.data.pages[0].layers.find(l => ['number', 'folio'].includes(l.id));
    const expected =
      folio.id === 'number'
        ? '1 / ' + data.pages.length
        : '01  /  ' + String(data.pages.length).padStart(2, '0');
    assert.equal(folio.text, expected);
    folio.locked = true;
    s.pageAction('move', 0, data.pages.length - 1);
    assert.equal(folio.text, expected);
    for (const format of designFormats.slice(0, 8)) {
      const resized = resizeDesign(s.data, format);
      assert.deepEqual(
        resized.pages.map(p => p.template),
        s.data.pages.map(p => p.template)
      );
      inspectDesign(resized);
    }
  }
  assert.ok(seen.size >= 99);
});
test('new schema options remain data only, bounded and backwards compatible', () => {
  const doc = newDesign(templateById('weekend'));
  const picture = doc.pages[0].layers.find(l => l.type === 'photo'),
    word = doc.pages[0].layers.find(l => l.type === 'text');
  const rejected = (item, key, value) => {
    const original = {...item};
    item[key] = value;
    assert.throws(() => inspectDesign(doc), TypeError, key);
    delete item[key];
    Object.assign(item, original);
  };
  for (const [k, v] of Object.entries({
    bend: 181,
    autoHeight: 1,
    valign: 'start',
    strength: 77,
    effect: 'toString'
  }))
    rejected(word, k, v);
  for (const style of [
    {font: 'constructor'},
    {scale: 11},
    {script: 'hi'},
    {scale: 0},
    {highlight: 'invalid'}
  ])
    rejected(word, 'marks', [{from: 0, to: 2, style}]);
  for (const [k, v] of Object.entries({
    border: 1,
    filter: 'url()',
    frame: '__proto__',
    edgeColor: 'red',
    blur: 4,
    tilt: 270,
    flipY: 'false',
    grid: 'a'
  }))
    rejected(picture, k, v);
  const cell = {id: 'a', layout: 'top', slot: 0, gap: 1, inset: 1};
  for (const options of [
    {extra: 1},
    {slot: -1},
    {slot: 1.2},
    {slot: 3},
    {layout: 'constructor'},
    {id: '/'},
    {inset: 30},
    {gap: -1}
  ])
    rejected(picture, 'grid', {...cell, ...options});
  inspectDesign(doc);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {letterPlan, presetLetters, letteringPresets, fitCurve} from '../../public/designer/letter-curves.js';
import {letterDraft} from '../../public/designer/letter-preview.js';
import {pathLayout, drawText, textSizing, formatRange} from '../../public/designer/text.js';
import {letterTemplates} from '../../public/designer/templates-lettering.js';
import {editorState} from '../../public/designer/state.js';
import {newDesign, templateById, resizeDesign} from '../../public/designer/templates.js';
import {inspectDesign} from '../../modules/workflows/design-model.mjs';
import {designFormats} from '../../modules/workflows/design-formats.mjs';
import {layerStyle, applyStyle} from '../../public/designer/styling.js';

const sample = () => newDesign(templateById('blackfriday-offer'));
const get = (d, key = 'title') => d.pages[0].layers.find(l => l.id === key);
const price = 'item0-price';
const line = () => ({...presetLetters('arch'), points: [0, 5000, 10000, 5000]});
const glyph = t => ({text: t, advance: 0.5, style: {}});
const ctx = () => ({
  save() {},
  restore() {},
  rotate() {},
  translate() {},
  measureText(t) {
    return {width: Array.from(t).length * 50, actualBoundingBoxAscent: 72};
  },
  rendered: [],
  fillText(t) {
    this.rendered.push(t);
  }
});

test('open paths distribute over their full length and natural text can start at either edge', () => {
  const layer = {w: 500, h: 400, size: 40, letterPath: line()};
  const pair = ['A', 'B'].map(glyph);
  const positions = () => letterPlan(layer, pair).glyphs.map(g => Math.round(g.x));
  assert.deepEqual(positions(), [10, 490]);
  layer.letterPath.reverse = true;
  assert.deepEqual(positions(), [490, 10]);
  Object.assign(layer.letterPath, {reverse: false, distributed: false, offset: 0});
  assert.deepEqual(positions(), [10, 30]);
  layer.letterPath.offset = 500;
  assert.deepEqual(positions(), [240, 260]);
  layer.letterPath.offset = 1000;
  assert.deepEqual(positions(), [470, 490]);
  assert.equal(letterPlan(layer, []).glyphs.length, 0);
  layer.letterPath.points = [];
  assert.equal(letterPlan(layer, pair).glyphs.length, 0);
});
test('all paths scale in bounds and leave source points independent', () => {
  const d = sample(),
    item = get(d);
  assert.ok(Object.keys(letteringPresets).length >= 9);
  for (const id of Object.keys(letteringPresets)) {
    const shaped = fitCurve(item, id, d.size);
    assert.notStrictEqual(shaped, item);
    assert.ok(shaped.y >= 0 && shaped.h + shaped.y <= d.size.height + 0.01);
    const pts = shaped.letterPath.points;
    const second = presetLetters(id);
    assert.deepEqual(pts, second.points);
    assert.notStrictEqual(pts, second.points);
    const row = letterPlan(shaped, Array.from('Schön hier!').map(glyph));
    assert.ok(row.length > 0 && row.size > 0 && row.size <= item.size);
    assert.ok(row.glyphs.every(g => [g.along, g.angle, g.x, g.y].every(Number.isFinite)));
    assert.ok(row.glyphs.some(g => Math.abs(g.angle) > 0.02));
    shaped.letterPath.upright = true;
    assert.ok(letterPlan(shaped, [glyph('x')]).glyphs.every(g => g.angle === 0));
    Object.assign(get(d), shaped);
    inspectDesign(d);
  }
  assert.equal(presetLetters('__proto__'), undefined);
});
test('circle lettering wraps by one full turn and includes a gap across the seam', () => {
  const layer = {w: 600, h: 600, size: 96, letterPath: presetLetters('ring')};
  const phrase = Array.from('MORGEN · HEUTE · ').map(glyph);
  const a = letterPlan(layer, phrase);
  layer.letterPath.offset = 1000;
  const b = letterPlan(layer, phrase);
  for (let i = 0; i < phrase.length; i++) assert.ok(Math.abs(a.glyphs[i].x - b.glyphs[i].x) < 0.01);
  const first = a.glyphs[0],
    last = a.glyphs.at(-1);
  assert.ok(Math.hypot(first.x - last.x, first.y - last.y) > first.width);
  layer.letterPath.offset = 500;
  assert.ok(Math.abs(first.y - letterPlan(layer, phrase).glyphs[0].y) > 400);
});
test('marks, joined emoji and accents survive typing, animation and cache refresh on a curve', () => {
  const item = get(sample()),
    context = ctx();
  Object.assign(item, {text: 'Üe\u0301👨‍👩‍👧‍👦 ✨', letterPath: presetLetters('arch'), marks: []});
  formatRange(item, 'color', '#cc0044', 1, 3);
  const plan = pathLayout(context, item);
  assert.equal(plan.glyphs.length, 5);
  assert.equal(plan.glyphs[1].style.color, '#cc0044');
  assert.equal(plan.glyphs[2].text, '👨‍👩‍👧‍👦');
  drawText(context, item, 5);
  assert.deepEqual(context.rendered, ['Ü', 'e\u0301']);
  assert.equal(plan, pathLayout(context, item));
  item.letterPath.points[0] += 30;
  assert.notEqual(plan, pathLayout(context, item));
  context.rendered = [];
  drawText(context, item);
  assert.equal(context.rendered.join(''), item.text);
});
test('a path change and derived product discount remain one undo operation', () => {
  const d = sample();
  const s = editorState({data: d});
  s.select([price]);
  const start = structuredClone(s.item);
  const options = {...fitCurve(s.item, 'swell', s.size), text: '74,50 €'};
  s.patch((l, a) => letterDraft(a, l.id, options));
  assert.equal(s.item.text, '74,50 €');
  assert.equal(get(s.data, 'item0-saving').text, '−50 %');
  assert.equal(s.item.letterPath.points.length, 18);
  s.travel('undo');
  assert.deepEqual(s.item, start);
  assert.equal(get(s.data, 'item0-saving').text, '−40 %');
  s.travel('redo');
  assert.equal(s.item.text, '74,50 €');
  s.patch((l, a) => letterDraft(a, l.id, {...l, letterPath: null}));
  assert.equal(s.item.letterPath, undefined);
  s.item.locked = true;
  assert.throws(() => letterDraft(s.page, price, options));
});
test('styles and auto height never mutate the original curve or box', () => {
  const design = sample();
  const item = get(design);
  Object.assign(item, fitCurve(item, 'ring', design.size), {autoHeight: true});
  const style = layerStyle(item);
  const next = get(design, 'brand');
  applyStyle(next, style);
  const before = structuredClone(item);
  next.letterPath.points[1]--;
  assert.deepEqual(item, before);
  assert.deepEqual(style.values.letterPath, item.letterPath);
  textSizing(ctx())(design, 0);
  assert.deepEqual(item, before);
  inspectDesign(design);
});
test('reject malformed path types, cycles, bounds, coordinates and oversized data', () => {
  for (const patch of [
    {points: []},
    {points: [0, 0, 100]},
    {points: [-1, 2, 3, 4]},
    {points: [1, 1, 1, 1]},
    {points: [0, 0, 1.2, 1]},
    {points: [0, 0, 10000, 10001]},
    {points: Array.from({length: 130}, (_, i) => i)},
    {trip: 'invalid'},
    {trip: 'loop'},
    {trip: 'loop', points: [0, 0, 3, 5, 0, 0]},
    {offset: 1001},
    {offset: 0.2},
    {upright: 'true'},
    {distributed: 0},
    {svg: 'file'},
    {reverse: null}
  ]) {
    const d = sample();
    get(d).letterPath = {...line(), ...patch};
    assert.throws(() => inspectDesign(d));
  }
  const d = sample();
  d.pages[0].layers.find(l => l.type === 'photo').letterPath = line();
  assert.throws(() => inspectDesign(d));
});
test('all nine lettering posters keep their type and retail details in all named sizes', () => {
  assert.equal(letterTemplates.length, 9);
  for (const t of letterTemplates) {
    const start = newDesign(t);
    const title = get(start);
    assert.ok(title.letterPath);
    title.letterPath.reverse = true;
    for (const size of designFormats) {
      const design = resizeDesign(start, size);
      inspectDesign(design);
      assert.deepEqual(get(design).letterPath, title.letterPath);
      const p = get(design, price);
      if (p) {
        const backing = get(design, 'label');
        for (const id of [price, 'item0-name', 'item0-unit', 'item0-old', 'item0-base']) {
          const l = get(design, id);
          assert.ok(
            l.y >= backing.y - 0.1 && l.y + l.h <= backing.y + backing.h + 0.1,
            t.id + ' ' + size.id + ' ' + id
          );
        }
        const unit = get(design, 'item0-unit');
        assert.ok(unit.x + unit.w < p.x);
      }
    }
  }
});

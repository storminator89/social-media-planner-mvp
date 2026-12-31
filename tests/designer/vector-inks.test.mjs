import test from 'node:test';
import assert from 'node:assert/strict';
import {illustrations} from '../../public/designer/illustration-index.js';
import {newDesign, templateById} from '../../public/designer/templates.js';
import {styleCatalog, validColor} from '../../public/designer/style-catalog.js';
import {brandPair, styledPage} from '../../public/designer/style-engine.js';
import {copies} from '../../public/designer/layers.js';
import {asElement, placeElement} from '../../public/designer/elements.js';
import {printParts, stockInks} from '../../public/designer/vector-palette.js';
import {tintable, vectorInks} from '../../public/designer/vector-inks.js';
import {inspectDesign} from '../../modules/workflows/design-model.mjs';
import {layoutSession} from '../../public/designer/switch-layout.js';

const pageFor = id => newDesign(templateById('motiv-' + id));
const colors = items => items.map(l => l.color.toLowerCase());

test('all illustration masters keep their inks when a page style is applied', () => {
  let total = 0;
  for (const [index, art] of illustrations.entries()) {
    const doc = pageFor(art.id),
      page = doc.pages[0];
    const parts = printParts(page);
    assert.ok(tintable(parts), art.id);
    assert.equal(parts.length, art.labels.length);
    total += parts.length;
    const spec = styleCatalog[index % styleCatalog.length];
    const result = styledPage(page, spec);
    assert.deepEqual(printParts(result), parts, art.id);
    assert.equal(result.background, spec.colors[0]);
    inspectDesign({...doc, pages: [result]});
  }
  assert.ok(total >= 2573);
});

test('each of the sixteen palettes preserves every independently editable ink of all 100 drawings', () => {
  for (const art of illustrations) {
    const original = colors(printParts(pageFor(art.id).pages[0]));
    for (const style of styleCatalog) {
      const fills = vectorInks(original, style.colors);
      assert.equal(fills.length, original.length);
      assert.ok(fills.every(validColor));
      assert.notDeepEqual(fills, original);
      const mapped = new Map(original.map((c, i) => [c, fills[i]]));
      assert.equal(new Set(fills).size, mapped.size, art.id + ' / ' + style.name);
      assert.deepEqual(
        original.map(c => mapped.get(c)),
        fills
      );
    }
  }
});

test('duplicate inks, shuffled layers, neutral palettes and almost equal source colors keep their identity', () => {
  const original = ['#fc1100', '#fc1101', '#FC1100', '#fc1102', '#090909', '#ffffff', '#fffffe', '#ffffff'];
  for (const palette of [
    brandPair({colors: ['#55aaee', '#7030ab']}).colors,
    ...['#000000', '#808080', '#ffffff'].map(c => Array(5).fill(c))
  ]) {
    const next = vectorInks(original, palette);
    assert.equal(next[0], next[2]);
    assert.equal(next[5], next[7]);
    assert.equal(new Set(next).size, 6);
    assert.ok(next.every(validColor));
    assert.deepEqual(next, vectorInks(original.slice().reverse(), palette).reverse());
  }
  assert.throws(() => vectorInks(['transparent'], styleCatalog[0].colors));
  assert.throws(() => vectorInks(original, ['#222222']));
});

test('recoloring excludes locks, invisible paths, mixed selections, photo fills and gradients', () => {
  const page = pageFor('sailday').pages[0],
    parts = printParts(page);
  assert.equal(tintable([]), false);
  assert.equal(tintable(parts.slice(0, 1)), false);
  for (const patch of [
    {locked: true},
    {opacity: 0},
    {hidden: true},
    {shape: 'rect'},
    {type: 'photo'},
    {photoFill: {}},
    {gradient: {}}
  ]) {
    assert.equal(tintable([{...parts[0], ...patch}, ...parts.slice(1)]), false);
  }
  const logo = structuredClone(parts[0]);
  Object.assign(logo, {
    id: 'my-logo',
    group: 'my-mark',
    gradient: {
      stops: [
        {color: '#000000', at: 0},
        {color: '#eb27cd', at: 100}
      ]
    }
  });
  page.layers.push(logo);
  assert.deepEqual(printParts(page), parts);
  const restyle = styledPage(page, styleCatalog[4]);
  assert.deepEqual(restyle.layers.at(-1), logo);
  assert.deepEqual(printParts({...page, template: 'blank'}), []);
});

test('inserted and copied drawings restore all source inks after saving, separately from their poster', () => {
  const doc = pageFor('sailday'),
    page = doc.pages[0];
  const parts = printParts(page);
  const source = asElement(parts, 'Boot');
  const extra = placeElement(source.pages[0].layers, doc.size);
  const original = colors(parts);
  extra.forEach(l => {
    l.color = '#616161';
  });
  let group = extra;
  for (let i = 0; i < 8; i++) group = copies(group, 0);
  assert.notDeepEqual(
    group.map(l => l.id),
    extra.map(l => l.id)
  );
  page.layers.push(...extra, ...group);
  inspectDesign(doc);
  assert.deepEqual(printParts(page), parts);
  assert.deepEqual(stockInks(JSON.parse(JSON.stringify(group))), original);
  assert.deepEqual(stockInks([...group].reverse()), original.slice().reverse());
  assert.equal(stockInks([{...group[0], id: 'art-other-0'}, ...group.slice(1)]), undefined);
  assert.equal(stockInks([{...group[0], id: 'art-sailday-99'}]), undefined);
  assert.equal(stockInks([{...group[0], id: 'my-vector'}]), undefined);
});

test('switching illustration and then layout uses and preserves the correct custom set of path colors', () => {
  const base = pageFor('citrusbox');
  const doc = layoutSession(base, 0, true).render('subject-pearbranch', false).data;
  const from = printParts(doc.pages[0]);
  assert.ok(from.every(l => l.id.startsWith('art-pearbranch-')));
  const next = vectorInks(colors(from), styleCatalog[7].colors);
  from.forEach((l, i) => {
    l.color = next[i];
  });
  const result = layoutSession(doc, 0).render('print-burst', false).data;
  assert.deepEqual(colors(printParts(result.pages[0])), next);
  inspectDesign(result);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {plannerEntries} from '../../modules/identity/policy.mjs';
import {inspectDesign, designLimits} from '../../modules/workflows/design-model.mjs';
import {defaultSize, designFormats} from '../../modules/workflows/design-formats.mjs';
import {templates, templateById, newDesign, resizeDesign} from '../../public/designer/templates.js';
import {layoutSession, layoutSource, switchPage} from '../../public/designer/switch-layout.js';
import {illustrations} from '../../public/designer/illustration-index.js';
import {printVariant} from '../../public/designer/illustration-templates.js';
import {linkedIllustration} from '../../public/designer/gallery.js';
import {originalLink} from '../../public/designer/print-link.js';
import {center, union, createLayer, rotateItems, scaleItems} from '../../public/designer/layers.js';
import {adjustProduct, readProduct, setReference} from '../../public/designer/offers.js';
import {setShopLogo} from '../../public/designer/market.js';
const ig = defaultSize('instagram');
const start = (id = 'sailday') => newDesign(templateById('motiv-' + id), ig);
const drawing = page => page.layers.filter(l => l.shape === 'vector');
const others = page => page.layers.filter(l => l.shape !== 'vector');
const origin = 'https://takt.example';
const replace = (doc, id) => layoutSession(doc, 0, true).render('subject-' + id, false).data;
test('Authentication allows exactly the built-in illustration links. Each opens a fresh copy without a stored ID.', () => {
  const keys = plannerEntries.filter(k => k.startsWith('/#designer?motiv=')).sort();
  const expected = illustrations.map(art => '/#designer?motiv=' + art.id).sort();
  assert.deepEqual(keys, expected);
  const ctx = {settings: {size: ig}, library: {index: {}}};
  for (const art of illustrations) {
    const opened = linkedIllustration(ctx, art.id);
    assert.equal(opened.version, null);
    assert.equal(opened.data.pages[0].template, 'motiv-' + art.id);
    assert.equal(
      originalLink(opened.data.pages[0], origin + '/private?draft=a#b'),
      origin + '/#designer?motiv=' + art.id
    );
    inspectDesign(opened.data);
  }
  assert.notEqual(linkedIllustration(ctx, 'sailday').id, linkedIllustration(ctx, 'sailday').id);
  for (const id of [
    'unlisted',
    '//other',
    'sailday&post=secret',
    'sailday-frame',
    'sailday-frame-catvinyl',
    'constructor',
    '',
    null,
    42
  ]) {
    assert.equal(linkedIllustration(ctx, id), undefined);
  }
  assert.equal(originalLink({template: 'blank'}, origin), undefined);
  assert.equal(templates.filter(t => t.category === 'Illustrationen').length, 100);
});

test('All 100 drawings are interchangeable and never inject example copy or new layout fields', () => {
  const d = start(),
    p = d.pages[0];
  p.layers.find(l => l.id === 'title').text = 'Meine nächste Reise';
  p.layers[0].opacity = 0.73;
  p.background = '#15634c';
  p.alt = 'Mein Alternativtext';
  const extra = createLayer('shape', {x: 5, y: 2, w: 43, h: 50}, {locked: true});
  p.layers.unshift(extra);
  const before = structuredClone(d);
  const session = layoutSession(d, 0, true);
  assert.equal(session.active.choices.length, 100);
  for (const art of illustrations) {
    const copy = session.render('subject-' + art.id, false).data;
    const page = copy.pages[0],
      variant = printVariant(page.template);
    assert.equal(variant.subject.id, art.id);
    assert.equal(variant.entry.id, 'sailday');
    assert.equal(variant.layout, 'serif');
    assert.equal(originalLink(page, origin), origin + '/#designer?motiv=sailday');
    assert.deepEqual(others(page), others(p));
    assert.equal(page.background, p.background);
    assert.equal(page.alt, p.alt);
    assert.deepEqual(
      drawing(page).map(l => l.label),
      art.labels
    );
    assert.equal(new Set(drawing(page).map(l => l.group)).size, 1);
    assert.deepEqual(drawing(page), drawing(templateById(page.template).create(ig)));
    inspectDesign(resizeDesign(copy, defaultSize('linkedin')));
  }
  assert.deepEqual(d, before);
});

test('A replacement illustration follows every placement and remains editable across subsequent layout switches', () => {
  const replaced = replace(start(), 'catvinyl');
  const p = replaced.pages[0];
  drawing(p)[0].color = '#12e6bd';
  drawing(p)[1].vector.paths[0].knots[0] += 1;
  p.layers = p.layers.filter(l => l.id !== 'art-catvinyl-2');
  const source = layoutSource(replaced, 0);
  assert.equal(source.choices.length, 22);
  for (const choice of source.choices) {
    const page = switchPage(source, choice.id).page;
    assert.equal(printVariant(page.template).subject.id, 'catvinyl');
    assert.deepEqual(
      drawing(page).map(l => l.vector),
      drawing(p).map(l => l.vector)
    );
    assert.equal(drawing(page)[0].color, '#12e6bd');
  }
  for (const format of designFormats) inspectDesign(resizeDesign(replaced, format));
  const next = replace(replaced, 'sailday');
  assert.equal(next.pages[0].template, 'motiv-sailday');
  for (const bad of [
    'motiv-sailday-frame-x',
    'motiv-sailday-market-catvinyl',
    'motiv-sailday-ser er',
    'motiv-sailday-frame-sailday',
    'motiv-sailday-frame-catvinyl-abc',
    'motiv-sailday-__proto__-catvinyl'
  ]) {
    assert.equal(templateById(bad), undefined);
  }
});

test('Changing the illustration on a weekly deal leaves retailer, logo, discount, reference and quantity in place', () => {
  const d = start('citrusbox'),
    page = d.pages[0];
  setShopLogo(page, d.size, 'art:berries');
  adjustProduct(page, 'item0', 'name', 'Birnen aus dem Alten Land');
  adjustProduct(page, 'item0', 'price', '1,99 €');
  setReference(page, 'item0', '2,49 €');
  const changed = replace(d, 'pearbranch'),
    next = changed.pages[0];
  assert.deepEqual(others(next), others(page));
  assert.deepEqual(readProduct(next, 'item0'), readProduct(page, 'item0'));
  const source = layoutSource(changed, 0);
  assert.equal(source.choices.length, 3);
  for (const choice of source.choices) {
    const out = switchPage(source, choice.id).page;
    assert.deepEqual(readProduct(out, 'item0'), readProduct(page, 'item0'));
    assert.equal(out.layers.find(l => l.id === 'logo').source, 'art:berries');
    assert.equal(printVariant(out.template).subject.id, 'pearbranch');
    inspectDesign(resizeDesign({...d, pages: [out]}, defaultSize('linkedin')));
  }
});

test('A moved and rotated group keeps its perspective in a subject swap. Mixed pages and protected parts stay intact.', () => {
  const d = start();
  const normal = replace(d, 'catvinyl');
  const original = drawing(d.pages[0]),
    bounds = union(original);
  const dest = {x: 170, y: 380, w: bounds.w * 0.73, h: bounds.h * 0.73};
  const moved = rotateItems(scaleItems(original, bounds, dest), center(dest), 27);
  const map = new Map(moved.map(l => [l.id, l]));
  d.pages[0].layers = d.pages[0].layers.map(l => map.get(l.id) || l);
  d.pages.push(start('citrusbox').pages[0], newDesign().pages[0], start('pizzaslice').pages[0]);
  drawing(d.pages[3])[2].locked = true;
  const session = layoutSession(d, 0, true);
  assert.deepEqual(session.matching('subject-catvinyl'), [0, 1]);
  const {data, selected} = session.render('subject-catvinyl', true);
  assert.deepEqual(selected, [0, 1]);
  assert.deepEqual(data.pages.slice(2), d.pages.slice(2));
  const fresh = drawing(normal.pages[0]),
    actual = drawing(data.pages[0]);
  assert.ok(actual.every(l => l.angle === 27));
  assert.ok(Math.abs(union(actual).w / union(rotateItems(fresh, center(union(fresh)), 27)).w - 0.73) < 0.01);
  assert.equal(layoutSession(d, 3, true), undefined);
  assert.ok(!layoutSession(newDesign(), 0, true));
  const snapshot = structuredClone(data);
  layoutSession(data, 0, true).render('subject-catvinyl', false);
  assert.deepEqual(snapshot, data);
});

test('The picker filters replacements that exceed the page limit and fails closed before touching the page', () => {
  const doc = start(),
    page = doc.pages[0];
  while (page.layers.length < designLimits.layers)
    page.layers.push(createLayer('shape', {x: 12, y: 14, w: 45, h: 71}));
  inspectDesign(doc);
  const before = structuredClone(doc),
    session = layoutSession(doc, 0, true);
  assert.equal(session.matching('subject-catvinyl').length, 0);
  assert.throws(() => session.render('subject-catvinyl', false));
  assert.throws(() => session.render('subject-unknown', false));
  assert.deepEqual(doc, before);
});

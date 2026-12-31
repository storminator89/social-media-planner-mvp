import test from 'node:test';
import assert from 'node:assert/strict';
import {designLimits, inspectDesign} from '../../modules/workflows/design-model.mjs';
import {designFormats} from '../../modules/workflows/design-formats.mjs';
import {templates, templateById, newDesign, resizeDesign} from '../../public/designer/templates.js';
import {illustrations} from '../../public/designer/illustration-index.js';
import {printVariant} from '../../public/designer/illustration-templates.js';
import {paperNames} from '../../public/designer/illustration-papers.js';
import {subjectSource} from '../../public/designer/switch-subject.js';
import {layoutSession, layoutSource} from '../../public/designer/switch-layout.js';
import {createLayer} from '../../public/designer/layers.js';

const format = id => designFormats.find(s => s.id === id);
const feed = format('instagram-feed');
const wide = format('facebook-link');
const paper = illustrations.filter(e => e.previousLayout);
const make = (id, size = feed) => newDesign(templateById('motiv-' + id), size);
const layer = (doc, id) => doc.pages[0].layers.find(l => l.id === id);

test('the first hundred cover 44 arrangements and never repeat a frame and palette pair', () => {
  const originals = illustrations.filter(e => !e.scene);
  assert.equal(new Set(originals.map(e => e.layout + '/' + e.style)).size, 100);
  assert.equal(new Set(originals.map(e => e.layout)).size, 44);
  assert.deepEqual(paper.map(e => e.layout).sort(), Object.keys(paperNames).sort());
  assert.equal(paper.length, 19);
  for (const entry of paper) {
    const original = make(entry.id),
      page = original.pages[0];
    assert.equal(printVariant(page.template, page).layout, entry.layout);
    assert.equal(layoutSource(original, 0).retained.length, 0);
    assert.equal(layoutSource(original, 0).choices.length, 41);
    const fullest = layoutSession(original, 0, true).render('subject-kitchencut', false).data;
    for (const size of [feed, wide, format('instagram-story'), format('linkedin-company')]) {
      const doc = resizeDesign(fullest, size);
      inspectDesign(doc);
      assert.deepEqual(
        doc.pages[0].layers
          .filter(l => l.type === 'text')
          .map(l => l.id)
          .sort(),
        ['brand', 'date', 'sub', 'title']
      );
      assert.equal(doc.pages[0].layers.filter(l => l.shape === 'vector').length, 46);
    }
  }
});

test('saved default posters still use their former layout when resized, re-illustrated or given a photo', () => {
  for (const entry of paper) {
    const id = entry.id + '-' + entry.previousLayout;
    const previous = make(id);
    const snapshot = structuredClone(previous);
    // Before the new stock design was introduced, the default was unsuffixed.
    const page = snapshot.pages[0];
    page.template = 'motiv-' + entry.id;
    layer(snapshot, 'title').text = 'Meine nächste Veranstaltung';
    layer(previous, 'title').text = layer(snapshot, 'title').text;
    assert.equal(subjectSource(snapshot, 0).variant.layout, entry.previousLayout, entry.id);
    assert.equal(layoutSource(snapshot, 0).retained.length, 0, entry.id);
    assert.deepEqual(
      resizeDesign(snapshot, wide).pages[0].layers,
      resizeDesign(previous, wide).pages[0].layers
    );
    const swapped = layoutSession(snapshot, 0, true).render('subject-sailday', false).data;
    assert.equal(printVariant(swapped.pages[0].template).layout, entry.previousLayout);
    const picture = layoutSession(snapshot, 0, true, 'media:private_image_123').render(
      'subject-photo',
      false
    ).data;
    assert.equal(layer(picture, 'title').text, layer(snapshot, 'title').text);
    assert.equal(subjectSource(picture, 0).variant.layout, entry.previousLayout);
    inspectDesign(resizeDesign(picture, wide));
  }
});

test('switching a stock poster between portrait and landscape matches opening it at the destination size', () => {
  for (const t of templates.filter(t => t.category === 'Illustrationen')) {
    for (const [a, b] of [
      [feed, wide],
      [wide, feed]
    ]) {
      const changed = resizeDesign(newDesign(t, a), b);
      const original = newDesign(t, b);
      assert.deepEqual(changed.pages[0].layers, original.pages[0].layers, t.id + ' in ' + b.id);
    }
  }
});

test('reframing a poster preserves user colors, type, custom artwork, and locked, hidden or renamed trim', () => {
  const doc = make('megaphone');
  const p = doc.pages[0];
  layer(doc, 'title').text = 'Eigener Titel';
  layer(doc, 'title').color = '#25924c';
  layer(doc, 'date').font = 'bungee';
  layer(doc, 'arrow').locked = true;
  layer(doc, 'line').label = 'Unsere Trennlinie';
  const art = p.layers.find(l => l.shape === 'vector');
  art.color = '#445566';
  const extra = createLayer('shape', {x: 13, y: 14, w: 100, h: 200}, {id: 'drawing', shape: 'star'});
  p.layers.unshift(extra);
  const saved = structuredClone(doc);
  const next = resizeDesign(doc, wide);
  assert.deepEqual(doc, saved);
  for (const id of ['arrow', 'line', 'drawing', 'tape-edge']) assert.ok(layer(next, id), id);
  assert.equal(layer(next, 'title').text, 'Eigener Titel');
  assert.equal(layer(next, 'title').color, '#25924c');
  assert.equal(layer(next, 'date').font, 'bungee');
  assert.equal(layer(next, art.id).color, art.color);
  assert.equal(layer(next, 'arrow').locked, true);
  assert.equal(layer(next, 'line').label, 'Unsere Trennlinie');
  const table = make('tabletennis');
  layer(table, 'heading').hidden = true;
  const turned = resizeDesign(table, wide);
  assert.equal(layer(turned, 'heading').hidden, true);
  assert.equal(layer(turned, 'foot'), undefined);
  const full = make('tabletennis', wide);
  while (full.pages[0].layers.length < designLimits.layers)
    full.pages[0].layers.push(createLayer('shape', {x: 0, y: 0, w: 8, h: 8}));
  const fitted = resizeDesign(full, feed);
  assert.equal(fitted.pages[0].layers.length, designLimits.layers);
  inspectDesign(fitted);
});
test('retaining the page color when choosing another illustrated layout also retains an optional gradient', () => {
  const doc = make('roadrun');
  const solid = make('tabletennis');
  const keep = (d, id) => layoutSession(d, 0).render('print-' + id, false, {colors: true}).data.pages[0];
  const page = keep(doc, 'court');
  assert.deepEqual(page.gradient, doc.pages[0].gradient);
  assert.notEqual(page.gradient, doc.pages[0].gradient);
  assert.ok(!Object.hasOwn(keep(solid, 'relay'), 'gradient'));
});

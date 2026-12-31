import test from 'node:test';
import assert from 'node:assert/strict';
import {designFormats, safeArea} from '../../modules/workflows/design-formats.mjs';
import {inspectDesign} from '../../modules/workflows/design-model.mjs';
import {illustrations} from '../../public/designer/illustration-index.js';
import {newDesign, resizeDesign, templateById} from '../../public/designer/templates.js';

const format = id => designFormats.find(s => s.id === id);
const feed = format('instagram-feed');
const story = format('instagram-story');
const wide = format('facebook-link');
const make = (id, size = feed) => newDesign(templateById('motiv-' + id), size);
const layer = (doc, id) => doc.pages[0].layers.find(l => l.id === id);

test('inset Atelier paper reveals the scene outside the readable area only', () => {
  let top = 0,
    bottom = 0;
  const safe = safeArea(story);
  for (const {id} of illustrations.filter(a => a.scene)) {
    const paper = make(id, story);
    const fromFeed = resizeDesign(make(id), story);
    const cropped = resizeDesign(paper, feed);
    for (const item of paper.pages[0].layers) {
      if (item.gradient?.stops[0].opacity !== 18) continue;
      assert.deepEqual(layer(fromFeed, item.id).gradient, item.gradient);
      assert.equal(layer(cropped, item.id).gradient, undefined);
      assert.equal(item.gradient.stops.at(-1).opacity, 100);
      const [, y, , end] = item.gradient.axis;
      const opaqueAt = item.y + (item.h * end) / 1000;
      if (y === 0) {
        top++;
        assert.ok(opaqueAt <= safe.y * story.height + 0.02, id);
      } else {
        bottom++;
        assert.ok(opaqueAt >= (safe.y + safe.h) * story.height - 0.02, id);
      }
    }
  }
  assert.ok(top > 0 && bottom > 0);
});

test('story margins and the title shadow retain custom fills on resize', () => {
  const personal = make('cherrypair');
  layer(personal, 'name-stock').color = '#ceb4da';
  const next = resizeDesign(personal, story);
  assert.equal(layer(next, 'name-stock').gradient, undefined);
  assert.equal(layer(next, 'name-stock').color, '#ceb4da');
  const fill = layer(next, 'shop-strip').gradient;
  fill.stops[1].opacity = 52;
  assert.deepEqual(layer(resizeDesign(next, feed), 'shop-strip').gradient, fill);
  const rug = make('knottedrug');
  const title = layer(resizeDesign(rug, wide), 'title');
  assert.notEqual(title.accent, title.color);
  assert.equal(title.accent, layer(make('knottedrug', wide), 'title').accent);
  layer(rug, 'title').accent = '#ed7c05';
  assert.equal(layer(resizeDesign(rug, wide), 'title').accent, '#ed7c05');
});

test('editable details can be named and recolored without changing a different layer or the master', () => {
  for (const [id, label] of [
    ['orchardjuice', 'Apfelkerne'],
    ['matchaswirl', 'Bambusborsten'],
    ['knottedrug', 'Fransen'],
    ['dartboard', 'Pfeilgriff'],
    ['repairphone', 'Akku und Linsenmitte'],
    ['plugride', 'Radkappe vorn']
  ]) {
    const doc = make(id);
    const page = doc.pages[0];
    const found = page.layers.find(l => l.label === label);
    assert.equal(found.shape, 'vector');
    assert.ok(!found.locked && !found.hidden);
    found.color = '#fb4904';
    found.label = 'Mein Detail';
    const resized = resizeDesign(doc, wide);
    inspectDesign(resized);
    assert.equal(layer(resized, found.id).color, '#fb4904');
    assert.equal(layer(resized, found.id).label, 'Mein Detail');
    assert.deepEqual(layer(resized, found.id).vector, found.vector);
    assert.equal(layer(make(id), found.id).label, label);
  }
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {designShapes, designBlends, inspectDesign} from '../../modules/workflows/design-model.mjs';
import {designFormats} from '../../modules/workflows/design-formats.mjs';
import {newDesign, templates, templateById, resizeDesign} from '../../public/designer/templates.js';
import {editorState} from '../../public/designer/state.js';
import {layerStyle, applyStyle} from '../../public/designer/styling.js';
import {
  imageSource,
  photoFill,
  canFill,
  attachPhotoFill,
  panFill,
  coverImage,
  patternSource
} from '../../public/designer/photo-fill.js';
import {makeGradient, assignFill} from '../../public/designer/gradients.js';
import {asMaster, templateFields, masterCopy} from '../../public/designer/masters.js';
import {seriesFields, guessBindings, imageDirectory} from '../../public/designer/series-fields.js';
import {seriesRenderer} from '../../public/designer/series-merge.js';

const sample = (id = 'coast') => newDesign(templateById('mask-' + id));
const layer = (doc, key = 'title') => doc.pages[0].layers.find(l => l.id === key);

test('photo artwork offers independent, editable type and shapes, including for gallery sources', () => {
  const art = templates.filter(t => t.category === 'Fotokunst');
  assert.ok(art.length >= 10);
  for (const t of art) {
    const doc = newDesign(t),
      key = doc.pages[0].layers.find(l => l.photoFill).id;
    const before = structuredClone(doc);
    for (const format of designFormats) {
      const adapted = resizeDesign(doc, format);
      assert.deepEqual(layer(adapted, key).photoFill, layer(before, key).photoFill);
      assert.deepEqual(inspectDesign(adapted), []);
    }
    assert.deepEqual(doc, before);
  }
  const fromPhoto = newDesign(templateById('mask-coast'), undefined, {id: 'user-344', alt: 'Küste'});
  for (const key of ['title', 'sub']) assert.equal(imageSource(layer(fromPhoto, key)), 'media:user-344');
  assert.equal(fromPhoto.pages[0].layers.length, sample().pages[0].layers.length);
  assert.deepEqual(inspectDesign(fromPhoto), ['user-344']);
});

test('photo crops stay covered after pan, mirrored zoom and non-square aspect changes', () => {
  for (const item of [
    {w: 2310, h: 18},
    {w: 16, h: 1720},
    {w: 651, h: 641}
  ]) {
    for (const image of [
      {width: 800, height: 415},
      {width: 500, height: 1600}
    ]) {
      assert.equal(patternSource(photoFill('art:coast'), image), image);
      for (const zoom of [1, 1.42, 6]) {
        const fill = {...photoFill('art:coast'), zoom, flip: true};
        for (const delta of [-100000, -3, 20, 100000]) {
          const next = panFill(item, fill, image, delta, -delta);
          const {x, y, width, height, scale} = coverImage(item, next, image);
          assert.ok(next.panX >= 0 && next.panX <= 1 && next.panY >= 0 && next.panY <= 1);
          assert.ok(x < 0 && y < 0 && width + x > item.w && height + y > item.h);
          assert.equal(width, image.width * scale);
          assert.equal(height, image.height * scale);
          assert.equal(fill.panX, 0.5);
          assert.equal(fill.panY, 0.5);
        }
      }
    }
  }
});

test('switching paint and copying a style preserves undo and never shares mutable image metadata', () => {
  const s = editorState({data: sample()});
  s.select(['title']);
  const before = structuredClone(s.item);
  s.property('color', '#800000');
  assert.equal(s.item.photoFill, undefined);
  s.travel('undo');
  assert.deepEqual(s.item, before);
  const fill = photoFill('art:alley');
  s.patch(l => assignFill(l, makeGradient(['#ffffff', '#111111'])));
  assert.equal(s.item.photoFill, undefined);
  s.patch(l => attachPhotoFill(l, fill));
  assert.equal(s.item.gradient, undefined);
  assert.equal(s.item.effect, 'none');
  s.patch(l => {
    l.blend = 'screen';
  });
  const copy = layerStyle(s.item);
  const target = layer(s.data, 'sub');
  applyStyle(target, copy);
  assert.equal(target.text, 'LUFT');
  assert.equal(target.blend, 'screen');
  assert.deepEqual(target.photoFill, fill);
  target.photoFill.zoom = 3;
  assert.equal(s.item.photoFill.zoom, 1);
  assert.equal(copy.values.photoFill.zoom, 1);
  assert.deepEqual(inspectDesign(s.data), []);
  for (const extra of [
    {locked: true},
    {hidden: true},
    {type: 'blank'},
    {type: 'photo'},
    {type: 'shape', shape: 'ink'}
  ]) {
    const item = {type: 'text', ...extra};
    assert.equal(canFill(item), false);
    attachPhotoFill(item, fill);
    assert.ok(!item.photoFill);
  }
});

test('spreadsheet and private template map the photo and words on one layer separately', () => {
  const data = sample(),
    page = data.pages[0];
  const fields = seriesFields(page),
    headers = ['Titel', 'Bild'],
    images = imageDirectory(data);
  const table = {headers, rows: [['WALD', 'Goldener Herbstwald']]};
  const links = guessBindings(fields, headers);
  assert.equal(links.get('title'), '0');
  assert.equal(links.get('fill:title'), '1');
  const created = seriesRenderer({page, fields, table, links, images})(0);
  const title = created.layers.find(l => l.id === 'title');
  assert.equal(title.text, 'WALD');
  assert.equal(title.photoFill.source, 'art:foliage');
  assert.equal(layer(data).text, 'MEER');
  const local = templateFields(data)
    .filter(f => ['title', 'fill:title'].includes(f.id))
    .map(f => ({...f, selected: true}));
  const master = asMaster(data, 'Eigene Fotos', local);
  const values = new Map(local.map(({photo}, i) => [i, photo ? 'art:gelato' : 'EIS']));
  const updated = masterCopy(master, {values, images});
  assert.equal(layer(updated).photoFill.source, 'art:gelato');
  assert.equal(layer(updated).text, 'EIS');
  assert.equal(layer(master).text, 'MEER');
  for (const id of ['fill:brand', 'fill:fill:title', 'fill:', 'fill:__proto__']) {
    const invalid = structuredClone(master);
    invalid.prompts[0].targets = [[0, id]];
    assert.throws(() => inspectDesign(invalid), TypeError);
  }
  const dup = structuredClone(master);
  dup.prompts[0].targets.push([0, 'title']);
  assert.throws(() => inspectDesign(dup), TypeError);
});

test('photo paint rejects external sources, forged references, bad ranges and conflicting styles', () => {
  const sampleDoc = sample('heart'),
    shape = layer(sampleDoc, 'heart');
  for (const key of Object.keys(designShapes)) {
    shape.shape = key;
    assert.deepEqual(inspectDesign(sampleDoc), []);
  }
  for (const key of Object.keys(designBlends)) {
    shape.blend = key;
    assert.deepEqual(inspectDesign(sampleDoc), []);
  }
  for (const blend of [null, 'constructor', 'source-in', 'destination-out', 'inherit', [], 123]) {
    shape.blend = blend;
    assert.throws(() => inspectDesign(sampleDoc), TypeError);
  }
  for (const invalid of [
    {source: 'https://test.invalid/a.png'},
    {source: 'data:img'},
    {source: 'art:missing'},
    {source: 'art:__proto__'},
    {source: 'media:../private'},
    {panX: -1},
    {panX: NaN},
    {panY: 1.02},
    {zoom: 0.99},
    {zoom: 7},
    {flip: 0},
    {external: true}
  ]) {
    const data = sample();
    Object.assign(layer(data).photoFill, invalid);
    assert.throws(() => inspectDesign(data), TypeError);
  }
  for (const opts of [
    {effect: 'hollow'},
    {effect: 'gradient', gradient: makeGradient(['#444444', '#ffffff'])}
  ]) {
    const data = sample();
    Object.assign(layer(data), opts);
    assert.throws(() => inspectDesign(data), TypeError);
  }
});

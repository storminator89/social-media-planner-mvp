import test from 'node:test';
import assert from 'node:assert/strict';
import {duotone, outline, lineAcross} from '../../public/designer/photo-composite.js';
import {picturePresets, presetPhoto, displayPreset} from '../../public/designer/photo-presets.js';
import {newDesign, templateById} from '../../public/designer/templates.js';
import {inspectDesign} from '../../modules/workflows/design-model.mjs';
import {photoLook, layerStyle, applyStyle, applyPhotoLook} from '../../public/designer/styling.js';
import {colorTargets} from '../../public/designer/palette.js';
import {turnHandle} from '../../public/designer/surface.js';

test('a rotation handle can move around the edges without covering the floating controls', () => {
  const room = {left: -28, top: -26, right: 528, bottom: 526};
  const toolbar = {x: 125, y: 0, w: 250, h: 48};
  const box = {x: 0, y: 0, w: 500, h: 500};
  assert.equal(turnHandle(box, 1, room, toolbar), 'inner');
  assert.equal(turnHandle({...box, w: 200}, 1, room, toolbar), 'right');
  assert.equal(turnHandle({...box, w: 200, h: 200}, 1, room, toolbar), 'bottom');
  assert.notEqual(
    turnHandle({...box, x: 300, y: 150, w: 200, h: 200, angle: -90}, 1, room, toolbar),
    'bottom'
  );
});

test('photo effects stack independently, are reversible and follow copied styles without swapping the subject or crop', () => {
  const doc = newDesign(templateById('voice'));
  const layer = doc.pages[0].layers.find(l => l.type === 'photo');
  const original = structuredClone(layer);
  for (const [section, items] of Object.entries(picturePresets)) {
    for (const id of Object.keys(items)) {
      const sample = presetPhoto(layer, section, id);
      assert.equal(displayPreset(sample, section), id);
      Object.assign(layer, sample);
      inspectDesign(doc);
    }
  }
  assert.ok(layer.shadowStyle && layer.duoLow && layer.shadeColor);
  const target = {...original, source: 'art:lemon', zoom: 1.75, panX: 0.87};
  const styled = {...target};
  applyStyle(styled, layerStyle(layer));
  assert.deepEqual(photoLook(styled), photoLook(layer));
  assert.equal(styled.zoom, target.zoom);
  assert.equal(styled.panX, target.panX);
  assert.equal(styled.source, target.source);
  applyPhotoLook(styled, target);
  assert.deepEqual(photoLook(styled), photoLook(target));
  const color = layer.duoLow;
  assert.ok(colorTargets(doc, color).some(t => t.owner === layer && t.key === 'duoLow'));
  layer.locked = true;
  assert.ok(!colorTargets(doc, color).some(t => t.owner === layer));
  for (const group of Object.keys(picturePresets)) applyPhotoLook(layer, presetPhoto(layer, group, 'clear'));
  assert.deepEqual(photoLook(layer), photoLook(original));
});

test('photo treatment data is bounded and cannot introduce URLs, unknown effects or incomplete color pairs', () => {
  const design = newDesign(templateById('voice'));
  const item = design.pages[0].layers.find(l => l.type === 'photo');
  for (const [key, value] of Object.entries({
    shadowOpacity: 1.02,
    shadowStyle: 'unknown',
    shadowAngle: -181,
    shadowWidth: 2,
    shadeAngle: 180.1,
    shadowDistance: -1,
    duoMix: 42,
    shadeDepth: -0.1,
    shadowColor: 'red',
    shadeColor: 'url(short)',
    duoLow: '#223344'
  })) {
    item[key] = value;
    assert.throws(() => inspectDesign(design), TypeError, key);
    delete item[key];
  }
  inspectDesign(design);
});

test('duotone maps black to shadows and white to highlights, preserving partial and full transparency', () => {
  const data = Uint8ClampedArray.of(0, 0, 0, 255, 255, 255, 255, 98, 12, 123, 245, 0, 128, 128, 128, 190);
  const orig = data.slice();
  duotone(data, '#ff0000', '#00ff00', 0);
  assert.deepEqual(data, orig);
  duotone(data, '#ff0000', '#00ff00');
  assert.deepEqual(Array.from(data), [255, 0, 0, 255, 0, 255, 0, 98, 12, 123, 245, 0, 127, 128, 0, 190]);
});

test('stickers follow a transparent subject and diagonal gradients span the frame corners', () => {
  const alpha = new Uint8ClampedArray(13 * 13 * 4);
  const index = (x, y) => (y * 13 + x) * 4;
  alpha[index(6, 6) + 3] = 255;
  alpha[index(0, 0) + 3] = 24;
  outline(alpha, 13, 13, 2.1, '#ffee55');
  assert.equal(alpha[3], 0);
  assert.deepEqual(Array.from(alpha.slice(index(6, 6), index(6, 6) + 4)), [255, 238, 85, 255]);
  assert.equal(alpha[index(8, 8) + 3], 0);
  assert.equal(alpha[index(7, 7) + 3], 255);
  assert.ok(alpha[index(8, 6) + 3] > 110);
  assert.equal(alpha[index(6, 9) + 3], 0);
  assert.deepEqual(lineAcross(300, 100, 0), [0, 50, 300, 50]);
  const [x, y, a, b] = lineAcross(120, 120, 45);
  assert.ok(Math.max(Math.abs(x), Math.abs(y), Math.abs(a - 120), Math.abs(b - 120)) < 0.001);
});

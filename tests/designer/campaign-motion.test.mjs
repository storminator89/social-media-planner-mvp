import test from 'node:test';
import assert from 'node:assert/strict';
import {actionTiming, campaigns} from '../../public/designer/motion-campaigns.js';
import {seasons} from '../../public/designer/seasons.js';
import {templates, newDesign, templateById} from '../../public/designer/templates.js';
import {motionPlan, pose, isVisible} from '../../public/designer/motion.js';
import {accentPosition} from '../../public/designer/motion-render.js';
import {overlay} from '../../public/designer/motion-overlays.js';
import {inspectDesign, motionCampaigns, motionOverlays} from '../../modules/workflows/design-model.mjs';
import {travelOptions} from '../../public/designer/travel.js';
import {designFormats} from '../../modules/workflows/design-formats.mjs';

test('every seasonal invitation, offer, flyer and story can play from the first to last frame', () => {
  assert.deepEqual(
    Object.keys(campaigns),
    seasons.map(t => t.id)
  );
  const source = templates.filter(t => t.season);
  assert.equal(source.length, 75);
  for (const item of source) {
    const design = newDesign(item);
    assert.equal(motionCampaigns[item.season], seasons.find(t => t.id === item.season).name);
    for (const page of design.pages) {
      const initial = structuredClone(page.layers);
      const id = templateById(page.template).season;
      assert.equal(id, item.season);
      page.motion = actionTiming(id);
      const last = page.motion.frames - 1;
      const layers = motionPlan(page, design.size);
      assert.equal(layers.length, page.layers.filter(isVisible).length);
      assert.ok(
        layers.some(l => (pose(l, 0)?.alpha ?? 0) > 0.6),
        item.id
      );
      for (const layer of layers) {
        assert.ok(Object.values(pose(layer, Math.round(last / 2))).every(Number.isFinite));
        const end = pose(layer, last);
        assert.ok(Math.abs(end.turn) < 1e-10);
        assert.deepEqual({...end, turn: 0}, {x: 0, y: 0, turn: 0, scale: 1, alpha: 1, portion: 1});
      }
      assert.deepEqual(page.layers, initial);
    }
    inspectDesign(design);
  }
});
test('all 15 offers preserve price, product and brand visibility in all social formats', () => {
  for (const theme of seasons)
    for (const size of designFormats) {
      const data = newDesign(templateById(theme.id + '-offer'), size);
      const page = data.pages[0];
      page.motion = actionTiming(theme.id);
      const plans = motionPlan(page, data.size);
      for (const layer of plans.filter(l =>
        ['item0-price', 'item0-old', 'item0-photo', 'title', 'brand'].includes(l.layer.id)
      )) {
        assert.ok(pose(layer, 0)?.alpha >= 0.8, theme.id + ' ' + layer.layer.id);
        if (layer.layer.id !== 'item0-photo') assert.ok(!layer.path);
      }
      inspectDesign(data);
    }
});
test('an explicit motion path and manual timing take precedence over a campaign look', () => {
  const data = newDesign(templateById('blackfriday-offer'));
  const p = data.pages[0];
  p.motion = actionTiming('blackfriday');
  const photo = p.layers.find(l => l.id === 'item0-photo');
  const plan = () => motionPlan(p, data.size).find(l => l.layer === photo);
  assert.ok(plan().path);
  photo.motion = {start: 300, end: 1000, exit: 'none', effect: 'fade'};
  assert.equal(plan().path, null);
  assert.equal(pose(plan(), 3), null);
  photo.motion = {
    ...photo.motion,
    start: 0,
    effect: 'still',
    path: {...travelOptions, points: [0, 0, 500, 0]}
  };
  const end = pose(plan(), p.motion.frames - 1);
  assert.ok(Math.abs(end.x - data.size.width / 20) < 0.001);
  assert.equal(end.scale, 1);
  inspectDesign(data);
  delete photo.motion;
  photo.locked = true;
  assert.equal(plan().path, null);
  assert.equal(actionTiming('constructor'), undefined);
});
test('decorations respect QR codes and foreground text and chart layers', () => {
  const plans = ['photo', 'text', 'shape', 'text', 'chart'].map(type => ({layer: {type}}));
  assert.equal(accentPosition(plans, {look: 'blackfriday'}), 3);
  assert.equal(accentPosition(plans, {look: 'still'}), 5);
  plans.splice(1, 0, {layer: {type: 'qr'}});
  assert.equal(accentPosition(plans, {look: 'summer'}), 1);
  assert.equal(accentPosition(plans, {look: 'still'}), 1);
});
test('the themed artwork uses deterministic frames with balanced canvas transforms', () => {
  function calls(mode, time, index) {
    const trace = [];
    const log = (fn, ...values) => {
      assert.ok(!values.some(v => typeof v === 'number' && !Number.isFinite(v)));
      trace.push([fn, ...values]);
    };
    const context = new Proxy(
      {},
      {
        get: (ctx, name) =>
          ctx[name] ??
          ((...args) => {
            log(name, ...args);
            if (name === 'createRadialGradient' || name === 'createLinearGradient')
              return {addColorStop: (...stops) => log('stop', ...stops)};
          }),
        set: (ctx, key, value) => {
          if (typeof value !== 'object') log(key, value);
          ctx[key] = value;
          return true;
        }
      }
    );
    overlay(context, mode, {width: 1080, height: 1350}, time, index);
    return trace;
  }
  for (const key of Object.keys(motionOverlays).filter(x => x !== 'none')) {
    const a = calls(key, 0.3, 1);
    assert.ok(a.length > 4);
    assert.equal(a.filter(t => t[0] === 'save').length, a.filter(t => t[0] === 'restore').length);
    assert.deepEqual(calls(key, 0.3, 1), a);
    assert.notDeepEqual(calls(key, 1, 1), a);
  }
});

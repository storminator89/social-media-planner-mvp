import {test} from 'node:test';
import assert from 'node:assert/strict';
import {editorState} from '../../public/designer/state.js';
import {newDesign, templateById} from '../../public/designer/templates.js';
import {
  postLayout,
  presentationFor,
  previewFormats,
  previewEdges,
  keepPlacement
} from '../../public/designer/post-layout.js';
import {previewCaption, postFrame} from '../../public/designer/post-frame.js';
import {createLayer} from '../../public/designer/layers.js';
import {suggestedCaption} from '../../public/designer/market.js';
import {inspectDesign} from '../../modules/workflows/design-model.mjs';
import {designFormats} from '../../modules/workflows/design-formats.mjs';

const series = () => newDesign(templateById('school-series'));
const format = id => designFormats.find(f => f.id === id);
const plain = {host: {}, library: {index: {}}};
test('all placements across the eleven platforms render valid previews without touching the design or history', () => {
  const s = editorState({data: series()}, 1),
    snapshot = structuredClone(s.data);
  const plan = postLayout(s),
    views = new Set(),
    platforms = new Set();
  assert.equal(plan.formats.length, designFormats.length);
  for (const target of plan.formats) {
    const copy = plan.render(target.id);
    inspectDesign(copy);
    assert.equal(copy.size.id, target.id);
    assert.equal(copy.pages.length, s.data.pages.length);
    const html = postFrame(plain, copy, target, false);
    const category = presentationFor(copy.size);
    assert.ok(html.includes('data-view="' + category + '"'));
    assert.equal((html.match(/<canvas /g) || []).length, copy.pages.length);
    assert.ok(postFrame(plain, copy, target, true).includes('data-view="art"'));
    assert.doesNotMatch(html, /style=|<script|<iframe|<img /);
    views.add(category);
    platforms.add(target.platform);
    copy.pages[0].layers.splice(0, 1);
  }
  assert.equal(platforms.size, 11);
  assert.deepEqual([...views].sort(), [
    'avatar',
    'banner',
    'feed',
    'image',
    'pin',
    'short',
    'story',
    'video'
  ]);
  assert.equal(s.index, 1);
  assert.deepEqual(s.data, snapshot);
  assert.ok(!s.history.canUndo);
  assert.throws(() => plan.render('missing'));
});
test('switches keep the same aspect or placement where possible, including custom originals', () => {
  assert.equal(keepPlacement(format('instagram-feed'), 'linkedin').id, 'linkedin-portrait');
  assert.equal(keepPlacement(format('instagram-story'), 'facebook').id, 'facebook-story');
  assert.equal(keepPlacement(format('instagram-profile'), 'pinterest').usage, 'avatar');
  const custom = {id: 'custom', width: 720, height: 960};
  const choices = previewFormats(custom);
  assert.equal(choices.length, designFormats.length + 1);
  assert.equal(presentationFor(custom), 'art');
  assert.equal(keepPlacement(format('reddit-wide'), '', choices).id, 'custom');
  assert.throws(() => previewFormats({...custom, width: 0}));
});
test('apply is one undo, an independent copy preserves the cursor and stale changes cannot be overwritten', () => {
  const s = editorState({data: series()}, 1);
  s.select(['brand']);
  const plan = postLayout(s),
    before = structuredClone(s.data),
    copy = plan.copy('tiktok-photo');
  inspectDesign(copy);
  assert.equal(copy.size.id, 'tiktok-photo');
  assert.equal(s.index, 1);
  assert.ok(!s.history.canUndo);
  plan.apply('tiktok-photo', 3);
  assert.deepEqual(s.data.pages, copy.pages);
  assert.equal(s.index, 3);
  assert.throws(() => plan.apply('instagram-story', 0), /geändert/);
  assert.throws(() => plan.copy('instagram-square'), /geändert/);
  s.travel('undo');
  assert.equal(s.index, 1);
  assert.deepEqual(s.ids, ['brand']);
  assert.deepEqual(s.data, before);
  assert.ok(!s.history.canUndo);
  plan.apply(plan.original.id, 3);
  assert.equal(s.index, 3);
  assert.ok(!s.history.canUndo);
});
test('margins flag information under controls or clipped at the edge, never bleed or hidden data', () => {
  const text = createLayer('text', {x: 50, y: 110, w: 150, h: 70}, {text: '9,99 €'});
  const turned = {...text, x: 80, y: 3, angle: 50};
  const view = {
    layers: [
      text,
      {...text, hidden: true},
      {...text, opacity: 0},
      {...text, text: ' '},
      {...text, type: 'photo'},
      turned
    ]
  };
  const warnings = previewEdges(view, format('instagram-story'));
  assert.deepEqual(warnings, [
    {layer: turned, clipped: true},
    {layer: text, clipped: false}
  ]);
  assert.equal(previewEdges(view, format('instagram-feed')).length, 1);
  const avatar = {layers: [{...text, x: 4, y: 4, w: 30, h: 30}]};
  assert.equal(previewEdges(avatar, format('instagram-profile')).length, 1);
});
test('channel variants and updated offer text use the same handoff rules and are always escaped', () => {
  const doc = newDesign(templateById('offers-carnival-4'));
  const updated = suggestedCaption(doc);
  assert.ok(updated);
  const channel = format('linkedin-portrait');
  const ctx = {
    ...plain,
    initialCaption: 'Früheres Angebot',
    host: {
      replacing: true,
      hasText: true,
      linkedCaption: 'Früheres Angebot',
      previewText: id => (id === 'linkedin' ? 'Früheres Angebot' : '<img src=x>')
    }
  };
  assert.equal(previewCaption(ctx, doc, channel), updated);
  assert.equal(previewCaption(ctx, doc, format('instagram-feed')), '<img src=x>');
  const html = postFrame(ctx, doc, format('instagram-feed'), false);
  assert.doesNotMatch(html, /<img /);
  assert.match(html, /&lt;img src=x&gt;/);
  ctx.host.linkedCaption = null;
  assert.equal(previewCaption(ctx, doc, channel), 'Früheres Angebot');
});

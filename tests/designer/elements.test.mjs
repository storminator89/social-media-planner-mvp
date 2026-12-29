import test from 'node:test';
import assert from 'node:assert/strict';
import {elementRecipes} from '../../public/designer/element-recipes.js';
import {asElement, placeElement, usableLayers} from '../../public/designer/elements.js';
import {copies, union, createLayer} from '../../public/designer/layers.js';
import {editElementColor} from '../../public/designer/element-panel.js';
import {editorState} from '../../public/designer/state.js';
import {designFormats, designSize} from '../../modules/workflows/design-formats.mjs';
import {inspectDesign} from '../../modules/workflows/design-model.mjs';

const size = designSize(designFormats[0]);
const make = layers => ({
  name: 'Test',
  schema: 1,
  size,
  pages: [{layers, background: '#345432', template: 'blank', alt: ''}]
});
test('all built-in stickers are detached editable groups across every named size', () => {
  assert.ok(elementRecipes.length >= 48);
  assert.equal(new Set(elementRecipes.map(r => r.id)).size, elementRecipes.length);
  for (const r of elementRecipes) {
    const source = r.create();
    const element = asElement(source, r.name);
    const preview = structuredClone(element);
    assert.deepEqual(inspectDesign(preview), []);
    const ids = new Set(source.map(l => l.id));
    for (const format of designFormats) {
      const layers = placeElement(element.pages[0].layers, format);
      assert.equal(layers.length, source.length);
      assert.ok(layers.every(l => !ids.has(l.id) && !l.locked && !l.hidden));
      if (layers.length > 1) assert.ok(layers[0].group && layers.every(l => l.group === layers[0].group));
      else assert.equal(layers[0].group, undefined);
      inspectDesign({...make(layers), size: designSize(format)});
      const bounds = union(layers);
      assert.ok(
        bounds.x >= 0 &&
          bounds.y >= 0 &&
          bounds.x + bounds.w <= format.width &&
          bounds.y + bounds.h <= format.height
      );
    }
    assert.deepEqual(element, preview);
  }
});

test('a saved element is independent of product fields, drawings, future edits and duplicate groups', () => {
  const source = elementRecipes.find(r => r.id === 'sale-duo').create();
  const line = elementRecipes.find(r => r.id === 'pen-loop').create()[0];
  source.push(line);
  source[0].locked = true;
  const price = source.find(l => l.text === '2,99 €');
  price.id = 'item0-price';
  price.marks = [{from: 0, to: 1, style: {color: '#ffaaaa'}}];
  const snapshot = structuredClone(source);
  const doc = asElement(source, 'Hauspreis');
  const layers = doc.pages[0].layers;
  assert.deepEqual(snapshot, source);
  assert(!layers.some(l => l.id === 'item0-price' || l.locked));
  assert.equal(layers.at(-1).shape, 'ink');
  const s = editorState({data: make([])});
  const placed = placeElement(layers, size);
  s.add(placed);
  assert(s.grouped);
  const first = s.selected.find(l => l.text === '2,99 €');
  s.setText(first.id, '1,99 €');
  assert(s.grouped);
  s.duplicate();
  assert.notEqual(s.selected[0].group, placed[0].group);
  s.selected.at(-1).stroke.points[0] = 10;
  assert.deepEqual(layers.at(-1).stroke.points, line.stroke.points);
  assert.equal(price.text, '2,99 €');
  assert.equal(
    layers.find(l => l.id === first.id),
    undefined
  );
  assert.ok(layers.find(l => l.text === '2,99 €'));
  s.travel('undo');
  s.travel('undo');
  s.travel('undo');
  assert.equal(s.layers.length, 0);
  s.travel('redo');
  assert(s.grouped);
});

test('dragged pieces respect the chosen point and are kept on the artboard', () => {
  const source = elementRecipes.find(r => r.id === 'frame-note').create();
  const center = union(placeElement(source, size, {x: size.width * 0.63, y: size.height * 0.58}));
  assert(Math.abs(center.x + center.w / 2 - size.width * 0.63) < 0.05);
  assert(Math.abs(center.y + center.h / 2 - size.height * 0.58) < 0.05);
  const edge = union(placeElement(source, size, {x: -820, y: 26000}));
  assert.ok(edge.x >= -0.02 && edge.y + edge.h <= size.height + 0.02);
});

test('saving only copies visible content, releases locks and remaps photo grids', () => {
  const empty = createLayer('blank', {x: 0, y: 0, w: 4, h: 4});
  const layers = [...elementRecipes.find(r => r.id === 'frame-duo').create(), empty];
  layers[0].opacity = 0;
  layers.at(-2).hidden = true;
  layers[1].locked = true;
  for (let i = 1; i <= 2; i++) layers[i].grid = {id: 'old', layout: 'diptych', slot: i - 1, gap: 1, inset: 2};
  assert.equal(usableLayers(layers).length, 2);
  const fresh = asElement(layers, 'Grid').pages[0].layers;
  assert.notEqual(fresh[0].grid.id, 'old');
  assert.equal(fresh[0].grid.id, fresh[1].grid.id);
  assert(!copies(fresh.slice(0, 1), 0)[0].grid);
  const saved = asElement(layers.slice(1, 2), 'Foto');
  assert.equal(saved.pages[0].layers[0].locked, false);
  assert.equal(saved.pages[0].layers[0].group, undefined);
  assert.throws(() => asElement([empty, layers[0]], 'Leer'), /sichtbare/);
});

test('an element cannot be confused with a normal design or contain hidden extra pages', () => {
  const data = asElement(elementRecipes[0].create(), 'Angebot');
  for (const patch of [
    d => (d.kind = 'other'),
    d => d.pages.push(d.pages[0]),
    d => (d.pages[0].layers[0].hidden = true),
    d => (d.pages[0].layers[0].locked = true),
    d => (d.pages[0].layers = []),
    d => (d.pages[0].background = '#ffffff'),
    d => (d.pages[0].style = {colors: [], fonts: ['hand', 'hand']}),
    d => (d.pages[0].template = 'other'),
    d => (d.extra = 1)
  ]) {
    const bad = structuredClone(data);
    patch(bad);
    assert.throws(() => inspectDesign(bad));
  }
  assert.doesNotThrow(() => inspectDesign(make([])));
});

test('a live recolor crossing another swatch only edits original targets and undoes in one step', () => {
  const s = editorState({data: make([])});
  const group = placeElement(elementRecipes[0].create(), size);
  s.add(group);
  const input = {value: group[0].color, dataset: {pieceColor: group[1].color}};
  const ctx = {s, panel: 'adjust', update() {}};
  const before = structuredClone(s.data);
  editElementColor(ctx, input, false);
  input.value = '#bbf5cd';
  editElementColor(ctx, input, true);
  assert.equal(group[1].color, '#bbf5cd');
  assert.equal(group[0].color, before.pages[0].layers[0].color);
  assert.equal(s.page.background, '#345432');
  s.travel('undo');
  assert.deepEqual(s.data, before);
});

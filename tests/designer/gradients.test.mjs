import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addStop,
  alphaColor,
  angleAxis,
  assignFill,
  clearFill,
  colorAt,
  direction,
  handles,
  makeGradient,
  moveHandle,
  reverseStops,
  gradientPaint,
  legacyFill
} from '../../public/designer/gradients.js';
import {gradientPresets, paintKey} from '../../public/designer/gradient-presets.js';
import {previewAxis} from '../../public/designer/gradient-handles.js';
import {createLayer} from '../../public/designer/layers.js';
import {colorTargets} from '../../public/designer/palette.js';
import {applyStyle, layerStyle} from '../../public/designer/styling.js';
import {asElement} from '../../public/designer/elements.js';
import {editorState} from '../../public/designer/state.js';
import {styledPage} from '../../public/designer/style-engine.js';
import {styleCatalog} from '../../public/designer/style-catalog.js';
import {designShapes, inspectDesign} from '../../modules/workflows/design-model.mjs';

const size = {id: 'custom', width: 960, height: 1400};
const box = {x: 112, y: 227, w: 420, h: 254, angle: 0};
const make = (...layers) => ({
  name: 'Testverlauf',
  schema: 1,
  size,
  pages: [{layers, background: '#913871', template: 'blank', alt: ''}]
});
const two = () => makeGradient(['#000000', '#ffffff'], 'linear', undefined, [0, 100]);

test('numeric gradients round trip on the background, rich text and every regular shape', () => {
  const presets = gradientPresets(['#ffaa00', '#ff0055'], ['#957254', '#657587', '#c241c4']);
  assert.equal(presets.length, 14);
  for (const {name, ...fill} of presets) {
    const layers = Object.keys(designShapes).map(shape => createLayer('shape', box, {shape}));
    layers.push(createLayer('text', box, {text: 'Grüße', bend: 77}));
    const data = make(...layers);
    for (const item of [data.pages[0], ...layers]) assignFill(item, fill);
    assert.deepEqual(inspectDesign(JSON.parse(JSON.stringify(data))), []);
    assert.deepEqual(inspectDesign(asElement(layers, name)), []);
    assert.equal(layers.at(-1).effect, 'gradient');
    assert.match(paintKey(fill), /^(conic|linear|radial)-gradient\(/);
    assert.equal(legacyFill(layers[0]), layers[0].gradient);
  }
});

test('blend stops add between neighbors, preserve endpoint positions and reverse twice without drift', () => {
  const fill = two();
  assert.deepEqual(colorAt(fill.stops, 50), {at: 50, color: '#808080', opacity: 50});
  assert.equal(alphaColor({color: '#3a1221', opacity: 50}), '#3a122180');
  assert.equal(alphaColor(fill.stops[0]), '#00000000');
  assert.equal(alphaColor(fill.stops[1]), '#ffffffff');
  const first = addStop(fill, 0);
  assert.equal(first, 1);
  addStop(fill, first);
  addStop(fill, 1);
  addStop(fill, 1);
  assert.equal(fill.stops.length, 5);
  assert.deepEqual(
    fill.stops.map(s => s.at),
    [0, 50, 62, 75, 100]
  );
  const before = structuredClone(fill);
  reverseStops(fill);
  assert.deepEqual(
    fill.stops.map(s => s.at),
    [0, 25, 38, 50, 100]
  );
  reverseStops(fill);
  assert.deepEqual(fill, before);
});

test('rotated and portrait handles follow screen coordinates; cancelled previews are read-only', () => {
  for (const a of [-159, 0, 45, 90, 173]) {
    const frame = {...box, angle: a};
    for (const kind of ['linear', 'radial', 'conic']) {
      const base = makeGradient(['#c4281b', '#998421'], kind, [207, 308, 793, 691]);
      for (const [index, p] of handles(base, frame).entries()) {
        assert.deepEqual(moveHandle(base, frame, index, p), base);
        const layer = createLayer('shape', box, {angle: a});
        const result = previewAxis(
          {layer, box: frame, fill: base, index, from: p},
          {x: p.x - 30, y: p.y + 50}
        );
        assert(!layer.gradient);
        const moved = handles(result.gradient, frame)[index];
        assert(Math.abs(moved.x - p.x + 30) < 0.4 && Math.abs(moved.y - p.y - 50) < 0.4);
        assert.deepEqual(moveHandle(base, frame, index, handles(base, frame)[1 - index]), base);
      }
      for (const deg of [0, 20, 45, 90, 135, 180, 270, 321, 359]) {
        const axis = angleAxis(deg, frame, kind);
        assert.equal(direction({axis}, frame), deg);
        assert.ok(axis.every(n => n >= 0 && n <= 1000));
      }
    }
  }
});

test('all fill types use local canvas coordinates, alpha and normalized color stops', () => {
  const operations = [];
  const create =
    key =>
    (...args) => {
      operations.push([key, ...args]);
      return {addColorStop: (...stop) => operations.push(stop)};
    };
  const pen = {
    createLinearGradient: create('line'),
    createRadialGradient: create('radial'),
    createConicGradient: create('angle')
  };
  gradientPaint(pen, two(), 800, 100);
  assert.deepEqual(operations.splice(0), [
    ['line', 0, 50, 800, 50],
    [0, '#00000000'],
    [1, '#ffffffff']
  ]);
  gradientPaint(pen, {...two(), kind: 'radial', axis: [500, 500, 800, 900]}, 100, 100, 14, 9);
  assert.deepEqual(operations.splice(0)[0], ['radial', 64, 59, 0, 64, 59, 50]);
  gradientPaint(pen, {...two(), kind: 'conic', axis: [500, 500, 500, 1000]}, 100, 100);
  assert.deepEqual(operations.splice(0)[0], ['angle', Math.PI / 2, 50, 50]);
});

test('solid paint, word-level marks, copied styles and account palettes keep independent state', () => {
  const text = createLayer('text', box, {text: 'Grüße heute'});
  assignFill(text, two());
  const target = createLayer('text', box);
  applyStyle(target, layerStyle(text));
  assert.deepEqual(text.gradient, target.gradient);
  target.gradient.stops[0].opacity = 100;
  assert.equal(text.gradient.stops[0].opacity, 0);
  const doc = make(text, target),
    s = editorState({data: doc});
  s.select([text.id]);
  s.property('color', '#ff0033', {from: 1, to: 2});
  assert(text.gradient);
  assert.equal(text.marks[0].style.color, '#ff0033');
  s.property('color', '#643fb5');
  assert.equal(text.gradient, undefined);
  assert.equal(text.effect, 'none');
  s.travel('undo');
  assert(s.item.gradient);
  const page = s.page;
  assignFill(page, two());
  const withFonts = styledPage(page, styleCatalog[0], 'fonts');
  assert.deepEqual(withFonts.gradient, page.gradient);
  const painted = styledPage(page, styleCatalog[0], 'colors');
  assert.equal(painted.gradient.stops[0].color, painted.background);
  assert.equal(painted.layers[0].gradient.stops[0].color, painted.layers[0].color);
  assert.equal(painted.layers[0].gradient.stops.at(-1).color, painted.layers[0].accent);
  assert.equal(painted.gradient.stops[0].opacity, 0);
  for (const ref of colorTargets(s.data, '#ffffff')) ref.owner[ref.key] = '#aabbcc';
  assert.equal(s.item.gradient.stops[1].color, '#aabbcc');
  clearFill(s.item);
  assert(!s.item.gradient);
  assert.doesNotThrow(() => inspectDesign(s.data));
});

test('invalid gradients never reach rendering or durable storage', () => {
  for (const mutate of [
    g => (g.kind = 'url'),
    g => (g.axis = [1, 1, 1, 1]),
    g => (g.axis = [0, 0, 2000, 0]),
    g => (g.axis[0] = NaN),
    g => (g.stops[0].opacity = -1),
    g => (g.stops[0].at = 12),
    g => (g.stops[1].at = 95),
    g => g.stops.push(g.stops[1]),
    g => (g.stops[1].color = 'url(/file)'),
    g => (g.stops[1].style = 'blue'),
    g => (g.stops[1].opacity = 0.1),
    g => (g.stops = []),
    g => (g.texture = 'image')
  ]) {
    const fill = two();
    mutate(fill);
    const a = make();
    a.pages[0].gradient = fill;
    const b = make(createLayer('shape', box, {gradient: fill}));
    assert.throws(() => inspectDesign(a));
    assert.throws(() => inspectDesign(b));
  }
  const invalid = make(createLayer('photo', box, {gradient: two()}));
  assert.throws(() => inspectDesign(invalid));
  const blank = make();
  blank.pages[0].gradient = two();
  blank.pages[0].background = 'transparent';
  assert.throws(() => inspectDesign(blank));
});

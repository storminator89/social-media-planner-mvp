import {makeGradient} from './gradients.js';
import {edge, darken} from './edition-shared.js';

// Position copy inside the platform safe area. The set, paper and
// photographic light extend into the outer margins of the actual bitmap.
export function studioSet(b) {
  const {shape, at, wide, full, entry, page} = b;
  const scene = entry.scene ? full('print-scene', entry.scene, {label: 'Kulisse'}) : null;
  function stock(id, ink, box, sides = '', props = {}) {
    const panel = shape(id, 'rect', ink, box, props);
    if (sides) edge(b, panel, sides);
    // Let the photograph return behind the platform's controls. The paper
    // stays completely opaque throughout the safe area, including prices.
    if (scene && b.inset && (sides === 'ltr' || sides === 'lrb')) {
      const safe = b.box([0, 0, 100, 100]);
      const top = sides === 'ltr';
      const margin = top ? safe.y : panel.y + panel.h - safe.y - safe.h;
      const extent = Math.floor((margin * 1000) / panel.h);
      if (extent > 0) {
        const axis = top ? [500, 0, 500, extent] : [500, 1000, 500, 1000 - extent];
        panel.gradient = makeGradient([ink, ink, ink], 'linear', axis, [18, 60, 100]);
      }
    }
    return panel;
  }
  function table(ink, top = 71, end = 49) {
    stock('print-stock', ink, at([0, top, 100, 100 - top], [0, 0, end, 100]), wide ? 'ltb' : 'lrb');
  }
  function light(id, tone, from, opacity = 88, extent = 53) {
    const bounds =
      from === 'bottom'
        ? [0, 100 - extent, 100, extent]
        : from === 'top'
          ? [0, 0, 100, extent]
          : [0, 0, extent, 100];
    darken(b, id, tone, bounds, from, opacity);
  }
  function spectrum(tone, alpha = 33) {
    return stock('filter', tone, [0, 0, 100, 100], '', {bleed: true, opacity: alpha / 100});
  }
  return {...b, scene, stock, table, light, spectrum};
}
export function keepScene(page, original) {
  const target = page.layers.findIndex(l => l.id === 'print-scene' && l.type === 'photo');
  if (target < 0) return;
  const scene = original.layers.find(l => l.id === 'print-scene' && l.type === 'photo');
  if (scene) page.layers[target] = structuredClone(scene);
  else page.layers.splice(target, 1);
}

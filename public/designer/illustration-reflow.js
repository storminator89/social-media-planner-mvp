// A portrait sometimes needs a solid strip under a headline. In a wide
// crop the copy is already on opaque paper. Move only the template's own
// decoration, leaving custom drawings, text, media and layer order intact.
function decoration(layer) {
  return layer.type === 'shape' && layer.shape !== 'vector' && layer.shape !== 'ink';
}
function sameDecoration(layer, seed) {
  if (!seed || !decoration(seed) || !decoration(layer)) return false;
  const keys = Object.keys(layer);
  return (
    keys.length === Object.keys(seed).length &&
    keys.every(
      k => layer[k] === seed[k] || (k === 'gradient' && JSON.stringify(layer[k]) === JSON.stringify(seed[k]))
    )
  );
}

export function printLayers(page, before, after, layers, capacity) {
  const initial = new Map(before.layers.map(l => [l.id, l]));
  const target = new Map(after.layers.map(l => [l.id, l]));
  const result = layers.filter((layer, i) => {
    const from = initial.get(layer.id);
    const to = target.get(layer.id);
    const original = page.layers[i];
    if (!to) return !sameDecoration(original, from);
    if (
      from &&
      from.type === layer.type &&
      to.type === layer.type &&
      !layer.locked &&
      !layer.hidden &&
      (layer.type === 'text' || decoration(layer))
    ) {
      // Preserve explicitly selected colors and fonts. Copy a new default
      // only if the previous stock treatment is still in effect.
      for (const key of ['color', 'font', 'accent'])
        if (to[key] && original[key] === from[key]) layer[key] = to[key];
      // Margin fades only belong on inset story formats. Preserve custom
      // fills and avoid introducing a gradient on a recolored panel.
      if (Boolean(from.gradient) !== Boolean(to.gradient) && sameDecoration(original, from)) {
        if (to.gradient) layer.gradient = structuredClone(to.gradient);
        else delete layer.gradient;
      }
    }
    return true;
  });
  const present = new Set(result.map(l => l.id));
  const additional = after.layers.filter(l => decoration(l) && !initial.has(l.id) && !present.has(l.id));
  if (result.length + additional.length > capacity) return result;
  // Visit back-to-front so several adjacent decorations keep their order.
  for (const layer of additional.reverse()) {
    const next = after.layers.slice(after.layers.indexOf(layer) + 1).find(l => present.has(l.id));
    const at = next ? result.findIndex(l => l.id === next.id) : result.length;
    result.splice(at, 0, layer);
    present.add(layer.id);
  }
  return result;
}

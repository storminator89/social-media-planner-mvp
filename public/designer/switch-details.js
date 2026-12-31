// The text fields stay independent, including their word-level formatting,
// layer names, timing, copy targets and data bindings across reflow.
export function detailFrame(page, fields, keepIds = false) {
  const index = page.layers.findIndex(l => l.id === 'body' && l.type === 'text');
  if (!fields.length || index < 0) return [];
  const detail = page.layers[index];
  const n = fields.length;
  const units = fields.map(l => Math.min(3, Math.max(1, Math.sqrt(l.text.length / 32))));
  const sum = units.reduce((a, b) => a + b, 0);
  const gutter = n > 1 ? Math.max(0, Math.min(detail.h * 0.025, (detail.h - n) / (n - 1))) : 0;
  let y = detail.y;
  const items = fields.map((field, i) => {
    const fraction = (detail.h - gutter * (n - 1)) / sum;
    const h = Math.max(1, units[i] * fraction);
    const id = keepIds ? field.id : i ? 'body-' + i : 'body';
    const layer = {...structuredClone(detail), id, y, h, text: field.text, marks: []};
    y += h + gutter;
    if (n > 1) {
      layer.valign = 'middle';
      layer.size = Math.max(1, Math.min(layer.size, h * 0.9));
      if (!i) layer.weight = 700;
    }
    return layer;
  });
  page.layers.splice(index, 1, ...items);
  return items;
}
export function rebuildDetails(original, seed) {
  const fields = original.layers
    .filter(l => l.type === 'text' && /^body(?:-[1-9]\d*)?$/.test(l.id))
    .sort((a, b) => Number(a.id.slice(5)) - Number(b.id.slice(5)));
  if (fields.length > 1 && fields.some(l => l.id === 'body')) detailFrame(seed, fields, true);
  return seed;
}

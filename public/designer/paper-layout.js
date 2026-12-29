// Dimensions are millimetres from the upper left. Both the proof and
// the PDF consume this plan, including repeat sheets and clipping.
export const papers = {
  original: ['Originalformat'],
  a4: ['A4', 210, 297],
  a5: ['A5', 148, 210],
  a6: ['A6', 105, 148],
  photo: ['Foto 10 × 15', 100, 150],
  long: ['DIN lang', 105, 210],
  a3: ['A3', 297, 420],
  letter: ['US Letter', 215.9, 279.4]
};
export const defaultPaper = {
  paper: 'original',
  orientation: 'auto',
  count: 1,
  margin: 8,
  mode: 'fit',
  marks: false,
  repeat: false,
  quality: 'high'
};
const tilings = {1: [1, 1], 2: [1, 2], 4: [2, 2], 6: [2, 3], 8: [2, 4], 9: [3, 3], 12: [3, 4]};
export const perSheet = Object.keys(tilings).map(Number);
const rect = (x, y, w, h) => ({x, y, w, h});
function place(cell, ratio, fill) {
  const scale = cell.w / cell.h > ratio === fill ? cell.w / ratio : cell.h;
  const w = ratio * scale,
    h = scale;
  return rect(cell.x + (cell.w - w) / 2, cell.y + (cell.h - h) / 2, w, h);
}
function pick(size, config) {
  const {paper, orientation, count, mode, marks} = config;
  const ratio = size.width / size.height;
  if (paper === 'original') {
    const w = (size.width * 25.4) / 96,
      h = (size.height * 25.4) / 96;
    const image = rect(0, 0, w, h);
    return {w, h, cols: 1, rows: 1, trim: image, bleed: image, slots: [{image, clip: image}], cut: 0};
  }
  if (
    !Object.hasOwn(papers, paper) ||
    !perSheet.includes(count) ||
    !['auto', 'portrait', 'landscape'].includes(orientation) ||
    !['fit', 'fill', 'bleed'].includes(mode)
  )
    throw Error('Bitte das Papierformat prüfen.');
  const [, short, long] = papers[paper];
  const extra = count === 1 && mode === 'bleed' ? 8 : 0;
  const cut = extra ? 5 : marks ? 3 : 0;
  const margin = extra ? 0 : Math.min(25, Math.max(cut, Math.round(Number(config.margin) || 0)));
  const gap = extra ? 0 : Math.max(cut * 2, margin / 2);
  const paths = orientation === 'portrait' ? [false] : orientation === 'landscape' ? [true] : [false, true];
  const [a, b] = tilings[count];
  let best;
  for (const horizontal of paths) {
    const w = horizontal ? long : short,
      h = horizontal ? short : long;
    for (const [cols, rows] of a === b
      ? [[a, b]]
      : [
          [a, b],
          [b, a]
        ]) {
      const cw = (w - 2 * margin - (cols - 1) * gap) / cols;
      const ch = (h - 2 * margin - (rows - 1) * gap) / rows;
      if (cw < 8 || ch < 8) continue;
      const trim = rect(extra, extra, w, h);
      const bleed = extra ? rect(5, 5, w + 6, h + 6) : trim;
      const slots = Array.from({length: count}, (_, i) => {
        const cell = extra
          ? bleed
          : rect(margin + (i % cols) * (cw + gap), margin + Math.floor(i / cols) * (ch + gap), cw, ch);
        const image = place(cell, ratio, mode !== 'fit');
        const clip = mode === 'fit' ? image : cell;
        return {image, clip};
      });
      const {image, clip} = slots[0];
      const shown = clip.w * clip.h;
      const cost = (shown * shown) / (image.w * image.h);
      if (!best || cost > best.cost + 0.001)
        best = {cost, w: w + 2 * extra, h: h + 2 * extra, cols, rows, trim, bleed, slots, cut};
    }
  }
  if (!best) throw Error('Bitte einen kleineren Rand oder weniger Karten wählen.');
  return best;
}
export function paperPlan(size, indices, options = {}) {
  const config = {...defaultPaper, ...options};
  if (!indices.length || indices.length > 10 || indices.some(i => !Number.isInteger(i) || i < 0 || i > 9))
    throw Error('Bitte eine bis zehn Seiten wählen.');
  const plan = pick(size, config);
  // The press version lays out the original layers at the physical trim,
  // then extends edge backgrounds into the bleed. Never crop a price label.
  if (plan.cut === 5) {
    size = {width: Math.round(plan.bleed.w * 6), height: Math.round(plan.bleed.h * 6)};
    plan.slots = [{image: plan.bleed, clip: plan.bleed}];
  }
  const {slots} = plan;
  const count = slots.length;
  const repeat = count > 1 && config.repeat;
  const sheets = [];
  for (let i = 0; i < indices.length; i += repeat ? 1 : count) {
    const batch = repeat ? Array(count).fill(indices[i]) : indices.slice(i, i + count);
    sheets.push(batch.map((index, j) => ({index, ...slots[j]})));
  }
  const {image, clip} = slots[0];
  const screen = config.paper === 'original',
    high = config.quality === 'high';
  const wanted = screen
    ? high
      ? 1
      : Math.min(1, 1920 / Math.max(size.width, size.height))
    : ((high ? 300 : 150) * image.w) / 25.4 / size.width;
  const pixelScale = Math.min(
    wanted,
    Math.sqrt(12000000 / (size.width * size.height)),
    5400 / Math.max(size.width, size.height)
  );
  const dpi = Math.round((pixelScale * size.width * 25.4) / image.w);
  const crop = Math.max(0, Math.round(100 * (1 - (clip.w * clip.h) / (image.w * image.h))));
  return {...plan, size, pixelScale, dpi, crop, sheets, screen, quality: high ? 0.97 : 0.87};
}
export function cropLines(plan, sheet) {
  if (!plan.cut) return [];
  const offset = plan.cut === 5 ? 3.5 : 0.8;
  const end = plan.cut === 5 ? 7.5 : 2.7;
  const lines = [];
  for (const slot of sheet) {
    const box = plan.cut === 5 ? plan.trim : slot.clip;
    for (const a of [-1, 1])
      for (const b of [-1, 1]) {
        const x = box.x + (a === 1 ? box.w : 0),
          y = box.y + (b === 1 ? box.h : 0);
        lines.push([x + a * offset, y, x + a * end, y], [x, y + b * offset, x, y + b * end]);
      }
  }
  return lines;
}

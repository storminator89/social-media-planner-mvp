import {designLimits} from '../workflows/design-model.mjs';

// Parts per million preserve subpixel guide positions on a resized canvas.
const step = 1000000;
export const axes = ['x', 'y'];
export const dimension = (size, axis) => (axis === 'x' ? size.width : size.height);
export const blankGuides = () => ({x: [], y: [], locked: false});
export const fromPixel = (position, length) => Math.round((position * step) / length);
export const markPixel = (value, length) => Math.round(((value * length) / step) * 100) / 100;
export function pixelGuides(guides, size) {
  const all = blankGuides();
  if (guides) {
    for (const axis of axes) all[axis] = guides[axis].map(value => markPixel(value, dimension(size, axis)));
  }
  return all;
}

export function changeGuide(guides, axis, previous, value) {
  const draft = structuredClone(guides || blankGuides());
  if (draft.locked) throw Error('Bitte die Hilfslinien zuerst entsperren.');
  if (!axes.includes(axis)) throw Error('Ausrichtung prüfen.');
  const list = draft[axis].filter(v => v !== previous);
  if (value > 0 && value < step && Number.isInteger(value) && !list.includes(value)) list.push(value);
  if (list.length > designLimits.guides)
    throw Error('Bis zu ' + designLimits.guides + ' Linien je Richtung.');
  draft[axis] = list.sort((a, b) => a - b);
  return draft;
}

export function layoutGuides(size, {columns = 1, rows = 1, margin = 0, gap = 0} = {}) {
  const guides = blankGuides();
  if (![columns, rows].every(n => Number.isInteger(n) && n >= 1 && n <= 12))
    throw Error('Bitte 1 bis 12 Spalten und Zeilen eingeben.');
  if (![margin, gap].every(v => Number.isFinite(v) && v >= 0))
    throw Error('Rand und Abstand in Pixeln eingeben.');
  for (const axis of axes) {
    const n = axis === 'x' ? columns : rows,
      length = dimension(size, axis);
    const cell = (length - margin * 2 - gap * (n - 1)) / n;
    if (cell < 1) throw Error('Bitte den Rand oder den Abstand verkleinern.');
    const add = coord => {
      const v = fromPixel(coord, length);
      if (v > 0 && v < step && !guides[axis].includes(v)) guides[axis].push(v);
    };
    for (let i = 0; i < n; i++) {
      const edge = margin + i * (cell + gap);
      add(edge);
      add(edge + cell);
    }
  }
  if (!guides.x.length && !guides.y.length) throw Error('Wähle mehr Felder oder einen Rand.');
  return guides;
}

export const hasGuides = data => !!(data?.x.length || data?.y.length);
export function applyGuides(page, draft) {
  if (hasGuides(draft)) page.guides = structuredClone(draft);
  else delete page.guides;
}
export function tickSizes(scale) {
  const v = 62 / scale;
  const magnitude = 10 ** Math.floor(Math.log10(v));
  const major = [1, 2, 5, 10].find(n => n * magnitude >= v) * magnitude;
  return {major, minor: major / 10};
}

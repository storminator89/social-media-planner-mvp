import {colorStudy} from '../brand-style.js';
import {sourceBox} from './render.js';

// Cache per decoded image. Product artwork may be a tile within the same
// bitmap, so sampling the entire source would mix several product palettes.
const studies = new WeakMap();
export function imagePalette(image, source) {
  if (!image) return [];
  let studiesForImage = studies.get(image);
  if (!studiesForImage) studies.set(image, (studiesForImage = new Map()));
  if (!studiesForImage.has(source)) {
    const {x, y, w, h} = sourceBox(image, source);
    const canvas = document.createElement('canvas'),
      scale = 72 / Math.max(w, h);
    canvas.width = Math.max(1, Math.round(w * scale));
    canvas.height = Math.max(1, Math.round(h * scale));
    const pen = canvas.getContext('2d', {willReadFrequently: true});
    let palette = [];
    try {
      pen.drawImage(image, x, y, w, h, 0, 0, canvas.width, canvas.height);
      palette = colorStudy(pen.getImageData(0, 0, canvas.width, canvas.height).data).palette;
    } catch {
      /* Empty or unreadable photos simply offer no extra swatches. */
    }
    studiesForImage.set(source, palette);
  }
  return studiesForImage.get(source);
}

export function pagePalette(page, pictures) {
  const found = new Set();
  for (const l of [...page.layers].reverse()) {
    if (l.type !== 'photo' || l.hidden || !l.opacity || found.size >= 12) continue;
    for (const color of imagePalette(pictures.get(l.source), l.source).slice(0, 5)) found.add(color);
  }
  return [...found].slice(0, 12);
}

// A monochrome logo only changes the background. Preserve the existing
// ticket colour instead of inventing an accent that is not in the artwork.
export function logoColors(palette, old) {
  if (!palette.length) return [];
  const rgb = color => [1, 3, 5].map(i => parseInt(color.slice(i, i + 2), 16));
  const main = rgb(palette[0]);
  const different = palette.slice(1).find(color => {
    const v = rgb(color);
    return Math.max(...v) - Math.min(...v) > 38 && Math.hypot(...v.map((n, i) => n - main[i])) > 86;
  });
  return [palette[0], different || old[1]];
}

// One choice can update a recurring brand colour without touching other
// ink, locked items or photo content. References include word-level marks.
export function colorTargets(doc, color) {
  const found = [];
  if (!color || color === 'transparent') return found;
  const needle = color.toLowerCase();
  function add(owner, key) {
    if (owner[key]?.toLowerCase() === needle) found.push({owner, key});
  }
  for (const page of doc.pages) {
    add(page, 'background');
    for (const stop of page.gradient?.stops || []) add(stop, 'color');
    for (const item of page.layers) {
      if (item.locked || item.hidden) continue;
      if (item.type === 'photo') {
        if (item.border) add(item, 'edgeColor');
        for (const pair of item.recolor?.spots || []) add(pair, 'to');
        for (const name of ['shadowColor', 'duoLow', 'duoHigh', 'shadeColor']) add(item, name);
        continue;
      }
      add(item, 'color');
      for (const stop of item.gradient?.stops || []) add(stop, 'color');
      if (item.type !== 'text') continue;
      if (!['none', 'hollow'].includes(item.effect)) add(item, 'accent');
      for (const mark of item.marks) {
        add(mark.style, 'color');
        add(mark.style, 'highlight');
      }
    }
  }
  return found;
}

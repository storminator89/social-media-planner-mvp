import {left} from './artboard.js';
import {edge} from './edition-shared.js';

const palettes = {
  ultramarine: ['#172f9a', '#fdf9f0', '#bde7ff', '#12215f'],
  vermilion: ['#a52d25', '#fff8ec', '#ffd49b', '#752119'],
  night: ['#121b2b', '#f2f7ff', '#a8dcec', '#222f49'],
  lemon: ['#f4e976', '#282837', '#59345c', '#fff9b8'],
  plum: ['#321e43', '#fff7ed', '#f5bcf2', '#4b2c5c'],
  lilac: ['#e7d5f4', '#292139', '#632f74', '#f3eafd'],
  mint: ['#c5edcd', '#17372d', '#215c43', '#e3fae7'],
  coral: ['#ffb79b', '#351c23', '#722941', '#ffe8d9'],
  aubergine: ['#231738', '#faedfb', '#e8b6ed', '#472959'],
  powder: ['#cde9ff', '#17334b', '#2a5676', '#e9f4ff'],
  spruce: ['#153c31', '#f1f8ed', '#b9eb8b', '#235043'],
  ivory: ['#f6eddc', '#261f2c', '#6c4255', '#fff9ee'],
  rust: ['#a04326', '#fff1db', '#ffdda3', '#76331e']
};
const [catalog, sans, serif, condensed, mono] =
  ['spacegrotesk', 'manrope', 'fraunces', 'barlowcondensed', 'jetbrainsmono'];

// Every composition describes its own crop, reading order and text placement.
// Boxes are relative to the safe area. Photographs alone can bleed out of it.
function frame(photo, kicker, title, sub, options = {}) {
  return {photo, kicker, title, sub, ...options};
}
const wide = {
  split: frame([49, 0, 51, 100], [5, 6, 40, 10], [4, 20, 42, 48], [5, 74, 40, 17], {bleed: 'trb'}),
  reverse: frame([0, 0, 47, 100], [52, 6, 43, 10], [52, 21, 43, 48], [53, 74, 42, 17], {bleed: 'ltb'}),
  card: frame([31, 0, 69, 100], [6, 8, 41, 12], [5, 24, 42, 43], [6, 72, 39, 19], {plate: [0, 5, 49, 91], bleed: 'trb'}),
  band: frame([0, 0, 100, 58], [5, 62, 33, 11], [5, 73, 55, 23], [64, 65, 31, 28], {bleed: 'tlr'}),
  panel: frame([0, 0, 100, 100], [7, 9, 41, 10], [7, 25, 46, 43], [7, 73, 43, 17], {plate: [3, 5, 54, 91], full: true}),
  inset: frame([57, 8, 38, 84], [6, 6, 45, 10], [5, 19, 47, 49], [6, 72, 43, 18], {radius: 9}),
  caption: frame([0, 20, 62, 80], [5, 3, 89, 11], [65, 20, 30, 47], [65, 72, 29, 21], {bleed: 'lb'}),
  center: frame([26, 0, 48, 100], [4, 5, 40, 10], [4, 24, 39, 52], [76, 62, 20, 32], {plate: [0, 0, 45, 100], bleed: 'tb'})
};

const covers = {
  opening: [catalog, 13.3, 'split', frame([0, 47, 100, 53], [6, 4, 88, 8], [5, 13, 90, 24], [6, 38, 87, 7], {bleed: 'lrb'})],
  feature: [serif, 13.3, 'reverse', frame([0, 0, 100, 50], [6, 53, 88, 8], [5, 63, 90, 23], [6, 88, 88, 8], {bleed: 'lrt'})],
  column: [sans, 11.6, 'card', frame([37, 10, 63, 90], [6, 4, 83, 8], [6, 25, 57, 32], [6, 62, 48, 14], {plate: [0, 19, 68, 61], bleed: 'rb'})],
  poster: [condensed, 16, 'panel', frame([0, 0, 100, 100], [10, 49, 79, 8], [9, 60, 82, 22], [10, 84, 79, 9], {plate: [5, 46, 90, 50], full: true})],
  mural: [serif, 12.8, 'inset', frame([6, 30, 88, 59], [6, 4, 87, 8], [5, 13, 90, 16], [6, 90, 88, 7], {radius: 8})],
  dossier: [catalog, 11.8, 'inset', frame([7, 37, 54, 56], [6, 4, 88, 8], [5, 14, 89, 21], [65, 63, 29, 28], {radius: 5})],
  contact: [condensed, 14, 'caption', frame([0, 23, 100, 42], [5, 4, 90, 8], [6, 68, 88, 19], [6, 89, 87, 7], {bleed: 'lr'})],
  report: [serif, 11.4, 'center', frame([0, 24, 39, 76], [6, 4, 86, 8], [44, 27, 51, 38], [44, 70, 50, 23], {bleed: 'lb'})],
  crossing: [catalog, 12.2, 'card', frame([21, 19, 79, 55], [6, 4, 87, 8], [6, 54, 82, 30], [6, 86, 87, 10], {plate: [0, 50, 92, 48], bleed: 'r'})],
  folio: [serif, 11.6, 'caption', frame([13, 38, 77, 48], [13, 5, 75, 8], [12, 14, 76, 22], [13, 88, 75, 9], {align: 'center', radius: 5})],
  panorama: [sans, 13.4, 'band', frame([0, 0, 100, 41], [6, 45, 86, 8], [6, 56, 88, 24], [6, 83, 87, 12], {bleed: 'tlr'})],
  inset: [serif, 12.2, 'reverse', frame([7, 10, 86, 52], [10, 48, 80, 8], [10, 59, 80, 22], [10, 84, 79, 9], {plate: [4, 44, 92, 52], radius: 19})],
  ledger: [condensed, 15, 'inset', frame([54, 34, 46, 66], [6, 4, 87, 8], [5, 15, 90, 18], [6, 52, 44, 39], {bleed: 'rb'})],
  ribbon: [sans, 13.2, 'panel', frame([0, 18, 100, 82], [6, 4, 88, 8], [7, 29, 77, 24], [7, 56, 75, 10], {plate: [0, 24, 88, 45], bleed: 'lrb'})],
  rail: [condensed, 15, 'center', frame([56, 0, 44, 100], [6, 5, 47, 9], [6, 21, 47, 46], [6, 72, 45, 21], {bleed: 'trb'})],
  studio: [catalog, 12.2, 'band', frame([0, 53, 100, 40], [6, 5, 87, 8], [5, 15, 90, 27], [6, 44, 87, 7], {bleed: 'lr'})]
};

// Art direction pairs an individual story with a composition and a palette.
// A newsroom row can therefore move between a cover, a column and a folio.
const assignments = {
  release: ['opening:night','feature:vermilion','mural:ultramarine','rail:spruce','column:powder','dossier:ivory','crossing:aubergine','ledger:lemon','ribbon:mint','poster:night'],
  dispatch: ['poster:night','report:coral','feature:plum','column:ultramarine','crossing:powder','ledger:spruce','rail:rust','folio:lemon','ribbon:aubergine','inset:lilac'],
  visual: ['mural:mint','dossier:coral','panorama:ultramarine','rail:night','poster:plum','folio:ivory','ledger:lemon','inset:powder','ribbon:rust','crossing:lilac'],
  motion: ['contact:spruce','poster:night','mural:mint','rail:plum','feature:rust','column:coral','inset:powder','dossier:ultramarine','ribbon:aubergine','panorama:lemon'],
  metric: ['ledger:lemon','rail:powder','dossier:night','contact:vermilion','crossing:ultramarine','report:ivory','inset:mint','opening:rust','column:spruce','mural:lilac'],
  workflow: ['feature:powder','column:lemon','folio:mint','ribbon:rust','dossier:coral','crossing:night','panorama:lilac','rail:ultramarine','poster:spruce','report:aubergine'],
  technical: ['mural:lilac','rail:mint','contact:ultramarine','dossier:night','opening:plum','ribbon:spruce','column:lemon','ledger:vermilion','panorama:powder','report:aubergine'],
  brief: ['report:ivory','poster:night','column:coral','folio:mint','dossier:vermilion','inset:ultramarine','rail:powder','feature:lilac','ribbon:rust','opening:lemon'],
  editorial: ['studio:plum','opening:vermilion','crossing:lemon','folio:mint','feature:night','poster:ultramarine','report:spruce','dossier:powder','mural:rust','inset:coral']
};

const comparisonFrames = [
  [[0, 39, 100, 29], [5, 5, 89, 7], [5, 14, 90, 17], [6, 32, 87, 6], [5, 71, 44, 25], [51, 71, 44, 25]],
  [[0, 0, 100, 45], [5, 49, 89, 7], [5, 57, 90, 16], [6, 74, 87, 6], [5, 82, 44, 15], [51, 82, 44, 15]],
  [[46, 29, 54, 71], [5, 5, 89, 7], [5, 13, 90, 15], [6, 32, 36, 12], [5, 49, 37, 22], [5, 74, 37, 22]],
  [[24, 40, 52, 48], [5, 5, 89, 7], [5, 14, 90, 17], [6, 33, 87, 6], [5, 59, 37, 29], [58, 59, 37, 29]],
  [[5, 36, 90, 33], [5, 5, 89, 7], [5, 13, 90, 15], [6, 29, 87, 6], [10, 61, 38, 33], [52, 61, 38, 33]],
  [[0, 0, 100, 100], [7, 8, 85, 7], [7, 16, 86, 19], [8, 36, 81, 8], [7, 69, 41, 23], [52, 69, 41, 23]],
  [[0, 36, 48, 64], [5, 5, 89, 7], [5, 13, 90, 15], [6, 29, 87, 6], [53, 40, 42, 25], [53, 69, 42, 25]],
  [[5, 18, 90, 39], [5, 5, 89, 7], [5, 59, 90, 16], [6, 76, 87, 6], [5, 83, 44, 14], [51, 83, 44, 14]],
  [[0, 32, 100, 33], [5, 5, 89, 7], [5, 13, 90, 17], [6, 91, 87, 6], [5, 67, 44, 22], [51, 67, 44, 22]],
  [[19, 24, 81, 40], [5, 5, 89, 7], [5, 66, 90, 17], [6, 86, 87, 9], [5, 17, 33, 19], [5, 41, 33, 19]]
];
const compareColors = ['ultramarine','plum','lemon','night','spruce','aubergine','coral','lilac','mint','rust'];

const wideComparisons = [
  [[47, 0, 53, 100], [5, 5, 40, 9], [5, 16, 39, 41], [5, 60, 40, 14], [5, 76, 19, 19], [26, 76, 19, 19]],
  [[0, 0, 44, 100], [49, 5, 46, 9], [49, 17, 45, 40], [49, 60, 45, 14], [49, 76, 22, 19], [73, 76, 22, 19]],
  [[36, 0, 64, 100], [5, 5, 45, 9], [5, 17, 46, 41], [5, 61, 45, 16], [56, 56, 18, 36], [76, 56, 18, 36]],
  [[0, 0, 100, 100], [6, 8, 42, 9], [6, 21, 42, 47], [6, 71, 42, 17], [54, 60, 19, 33], [75, 60, 19, 33]],
  [[0, 0, 100, 54], [5, 57, 37, 9], [5, 66, 43, 24], [50, 66, 20, 24], [73, 59, 22, 17], [73, 78, 22, 17]]
];

function brandMark(area, key, box) {
  const [x, y, w, h] = box;
  area.shape('ai-logo-paper', 'rect', '#ffffff', box, {radius: 6});
  area.photo('ai-logo', 'ai-logo-' + key, [x + w * .12, y + h * .12, w * .76, h * .76], {fit: 'contain'});
}

function picture(area, source, box, options = {}) {
  if (options.full) return area.full('hero', source);
  const photo = area.photo('hero', source, box, {radius: options.radius || 0});
  if (area.inset && options.bleed) edge(area, photo, options.bleed);
  return photo;
}

function heading(area, title, box, ink, face, scale, align = 'left') {
  area.text('title', title, box, area.banner ? scale * 1.46 : scale, ink, face,
    {align, weight: 730, tracking: -.053, leading: .98});
}

function layoutName(family, index) {
  return assignments[family][index].split(':')[0];
}

export function newsPalette(family, index) {
  return palettes[family === 'compare' ? compareColors[index] : assignments[family][index].split(':')[1]];
}

function comparison(area, copy, source, index, nameOf) {
  const [, ink, accent, panel] = newsPalette('compare', index);
  const {wide, banner, shape, text, photo} = area;
  const [image, kicker, title, sub, first, second] = wide ? wideComparisons[index % wideComparisons.length] : comparisonFrames[index];
  const full = wide ? index % 5 === 3 : index === 5;
  picture(area, source, image, {full, bleed: wide || index === 1 ? 'tr' : ''});
  if (full || (wide && index % 5 === 2)) {
    const plate = wide ? [0, 0, 52, 100] : [3, 3, 94, 46];
    shape('reading-field', 'rect', panel, plate, {radius: wide ? 0 : 7});
  }
  text('kicker', 'Modellvergleich', kicker, banner ? 6.7 : 4.1, accent, sans, {...left, bold: true});
  heading(area, copy[1], title, ink, index % 3 === 1 ? serif : catalog, 12.4);
  text('sub', copy[2], sub, banner ? 6.6 : 4.3, ink, sans, left);
  for (const [i, box] of [first, second].entries()) {
    const [x, y, w, h] = box;
    const id = i === 0 ? 'ai-logo' : 'ai-logo-second';
    const key = copy[3 + i];
    const horizontal = area.box(box).w > area.box(box).h * 1.48;
    shape(id + '-card', 'rect', i ? '#f8dabe' : '#eef6ff', box, {radius: 8});
    const logoBox = horizontal ? [x + w * .06, y + h * .12, w * .32, h * .76] : [x + w * .2, y + h * .08, w * .6, h * .59];
    const labelBox = horizontal ? [x + w * .42, y + h * .11, w * .51, h * .78] : [x + w * .07, y + h * .71, w * .86, h * .21];
    photo(id, 'ai-logo-' + key, logoBox, {fit: 'contain'});
    text('label-' + (i + 1), nameOf(key), labelBox, banner ? 6.3 : 3.8, '#172136', sans,
      {align: horizontal ? 'left' : 'center', bold: true});
  }
}

export function drawNews(area, family, copy, index, nameOf) {
  const source = 'ai-news-' + family + '-' + (index + 1);
  if (family === 'compare') return comparison(area, copy, source, index, nameOf);

  const [, ink, accent, panel] = newsPalette(family, index);
  const [face, scale, wideName, portrait] = covers[layoutName(family, index)];
  const layout = area.wide ? wide[wideName] : portrait;
  picture(area, source, layout.photo, layout);
  if (layout.plate) area.shape('reading-field', 'rect', panel, layout.plate, {radius: layout.full ? 6 : 0});
  const [x, y, w, h] = layout.kicker;
  const mark = Math.min(w * .25, area.wide ? 7.5 : 10);
  if (copy[3]) brandMark(area, copy[3], [x, y, mark, h]);
  const offset = copy[3] ? mark + 2.2 : 0;
  const style = family === 'technical' || family === 'metric' ? mono : sans;
  const align = layout.align || 'left';
  area.text('kicker', copy[0], [x + offset, y, w - offset, h], area.banner ? 6.8 : 3.8, accent, style,
    {align: copy[3] ? 'left' : align, bold: true});
  const copilot = family === 'dispatch' && copy[3] === 'microsoft';
  const title = copilot ? 'Copilot im Arbeitsalltag' : copy[1];
  const summary = copilot ? 'Zugriff, Freigaben und Kontrolle im Unternehmen' : copy[2];
  heading(area, title, layout.title, ink, face, scale, align);
  area.text('sub', summary, layout.sub, area.banner ? 6.6 : 4.35, ink, sans, {align, leading: 1.12});
}

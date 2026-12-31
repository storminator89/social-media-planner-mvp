import {designArtwork} from '../workflows/design-model.mjs';
import {outerBounds, round} from './layers.js';
import {template} from './artboard.js';
import {illustrations} from './illustration-index.js';
import {printBoard, printColors} from './illustration-layout.js';
import {editorialPrints} from './illustration-editorial.js';
import {posterPrints} from './illustration-posters.js';
import {specialPrints} from './illustration-specials.js';
import {paperNames, paperPrint} from './illustration-papers.js';
import {retailPrint} from './illustration-retail.js';

import {studioNames, studioPrint} from './atelier-posters.js';
import {counterPrint, counterNames} from './atelier-offers.js';

const setNames = {...studioNames, ...counterNames};
const layouts = {
  ...Object.fromEntries(Object.keys(studioNames).map(id => [id, studioPrint])),
  ...Object.fromEntries(Object.keys(counterNames).map(id => [id, counterPrint])),
  ...editorialPrints,
  ...posterPrints,
  ...specialPrints,
  ...Object.fromEntries(Object.keys(paperNames).map(id => [id, paperPrint])),
  market: retailPrint,
  label: retailPrint,
  burst: retailPrint
};

function isRetail(draw) {
  return draw === retailPrint || draw === counterPrint;
}
const byId = new Map(illustrations.map(art => [art.id, art]));
const names = {
  cover: 'Titelseite',
  podium: 'Podium',
  sport: 'Sprint',
  sweet: 'Konfetti',
  press: 'Zeitung',
  bloom: 'Blüte',
  night: 'Sternennacht',
  banner: 'Kulisse',
  arch: 'Bogen',
  serif: 'Magazin',
  float: 'Schwebe',
  frame: 'Galerie',
  split: 'Geteilt',
  round: 'Rund',
  block: 'Block',
  tilt: 'Tempo',
  stamp: 'Postmarke',
  stack: 'Streifen',
  ticket: 'Eintrittskarte',
  ribbon: 'Schleife',
  zine: 'Fanzine',
  orbit: 'Umlaufbahn',
  ...paperNames,
  market: 'Markt',
  label: 'Banderole',
  burst: 'Siegel'
};
// A replacement drawing is independent of the copy, palette, retail
// fields and layout. Never turn a replaced subject into a new catalogue tile.
function makePrint(entry, layout = entry.layout, subject = entry, photo = '') {
  const draw = layouts[layout];
  const image = photo ? {id: pictureId(isRetail(draw)), source: photo} : null;
  const options = layout === entry.layout ? entry : {...entry, layout};
  const suffix =
    subject.id === entry.id ? (layout === entry.layout ? '' : '-' + layout) : '-' + layout + '-' + subject.id;
  return template(
    'motiv-' + entry.id + suffix,
    entry.title + ' · ' + subject.label,
    'Illustrationen',
    printColors(entry).bg,
    board => {
      draw(printBoard(board, options, subject, image));
      if (image) reserveType(board.page, image.id);
    },
    {
      tags: [
        entry.tags,
        entry.title,
        entry.sub,
        entry.brand,
        entry.hint,
        'SVG Illustration Vektor',
        entry.scene ? 'Atelier Hintergrund ' + designArtwork[entry.scene] : ''
      ].join(' '),
      topic: entry.topic,
      ...(entry.scene ? {scene: entry.scene} : {}),
      ...(isRetail(draw) ? {retail: true} : {})
    }
  );
}
export const illustrationTemplates = illustrations.map(entry => makePrint(entry));

// Only the original layouts belong in the catalogue. Save the selected
// arrangement in the template key so resize and undo can reconstruct it.
// The earliest posters stored their default frame without the layout suffix.
// Keep those compositions on resize and subject changes. The names below
// identify decorative stock shapes, independent of user copy or palette.
const formerFrames = {
  tilt: ['stripe0', 'stripe1', 'stripe2'],
  split: ['ticks', 'field'],
  stamp: ['print', 'mark'],
  round: ['medal'],
  ribbon: ['tape'],
  zine: ['burst', 'bars'],
  orbit: ['orbit0', 'orbit1', 'glow'],
  cover: ['folio', 'shade', 'barcode'],
  podium: ['podium', 'plinth', 'spotlight'],
  sweet: ['cherry0', 'cherry1', 'burst'],
  banner: ['curtain'],
  night: ['beam0', 'beam1', 'beam2', 'twinkle', 'shine']
};
function previousLayout(entry, page) {
  const keys = formerFrames[entry.previousLayout];
  if (keys && page?.layers?.some(l => l.type === 'shape' && keys.includes(l.id))) return entry.previousLayout;
}
export function printVariant(key, page) {
  if (typeof key !== 'string' || !key.startsWith('motiv-')) return;
  const [, id, chosen, replacement, ...rest] = key.split('-');
  const entry = byId.get(id);
  const subject = byId.get(replacement ?? id);
  if (!entry || !subject || rest.length || replacement === id) return;
  const layout = chosen ?? previousLayout(entry, page) ?? entry.layout;
  if (!Object.hasOwn(layouts, layout) || Object.hasOwn(setNames, layout) !== Boolean(entry.scene)) return;
  const retail = isRetail(layouts[entry.layout]);
  if (retail !== isRetail(layouts[layout])) return;
  return {entry, layout, retail, subject};
}
export function printTemplate(key, page) {
  const choice = printVariant(key, page);
  return choice && makePrint(choice.entry, choice.layout, choice.subject);
}
export function subjectTemplate({entry, layout}, id) {
  const subject = byId.get(id);
  return subject && makePrint(entry, layout, subject);
}
// The negative space of a drawing can accommodate a nearby title.
// A rectangular photo can obscure it. Trim only the generated reference
// frame. Subsequent crop, position and resize edits are independent.
function reserveType(page, id) {
  const shot = page.layers.find(l => l.id === id);
  const gap = Math.min(shot.w, shot.h) * 0.035;
  for (const item of page.layers) {
    // These are deliberate overlays with an opaque plate of their own.
    if (item.type !== 'text' || ['race', 'note', 'saving'].includes(item.group)) continue;
    const t = outerBounds(item);
    const {x, y, w, h} = shot;
    const left = t.x - gap,
      right = t.x + t.w + gap,
      top = t.y - gap,
      bottom = t.y + t.h + gap;
    if (right <= x || bottom <= y || left >= x + w || top >= y + h) continue;
    const candidates = [
      {x, y, w: left - x, h},
      {x: right, y, w: x + w - right, h},
      {x, y, w, h: top - y},
      {x, y: bottom, w, h: y + h - bottom}
    ].filter(r => r.w > 0 && r.h > 0);
    const room = candidates.sort((a, b) => b.w * b.h - a.w * a.h)[0];
    if (room) for (const key of ['x', 'y', 'w', 'h']) shot[key] = round(room[key]);
  }
}
// Media stays on the actual photo layer. The template ID, shared link
// and built-in catalogue never contain an account's media reference.
function pictureId(retail) {
  return retail ? 'item0-photo' : 'poster-photo';
}
export function printPhoto(page) {
  const variant = printVariant(page?.template);
  if (!variant) return;
  return page.layers.find(l => l.id === pictureId(variant.retail) && l.type === 'photo');
}
export function photoTemplate({entry, layout, subject}, source) {
  return makePrint(entry, layout, subject, source);
}
export function printChoices({entry, retail, subject}, photo = '') {
  return Object.entries(entry.scene ? setNames : names)
    .filter(([id]) => isRetail(layouts[id]) === retail)
    .map(([layout, name]) => ({
      id: 'print-' + layout,
      name,
      label: name,
      group: 'Illustrationen',
      template: makePrint(entry, layout, subject, photo)
    }));
}

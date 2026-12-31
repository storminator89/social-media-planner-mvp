import {outerBounds, round} from './layers.js';
import {template} from './artboard.js';
import {illustrations} from './illustration-index.js';
import {printBoard, printColors} from './illustration-layout.js';
import {editorialPrints} from './illustration-editorial.js';
import {posterPrints} from './illustration-posters.js';
import {specialPrints} from './illustration-specials.js';
import {retailPrint} from './illustration-retail.js';

const layouts = {
  ...editorialPrints,
  ...posterPrints,
  ...specialPrints,
  market: retailPrint,
  label: retailPrint,
  burst: retailPrint
};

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
  market: 'Markt',
  label: 'Banderole',
  burst: 'Siegel'
};
// A replacement drawing is independent of the copy, palette, retail
// fields and layout. Never turn a replaced subject into a new catalogue tile.
function makePrint(entry, layout = entry.layout, subject = entry, photo = '') {
  const draw = layouts[layout];
  const image = photo ? {id: pictureId(draw === retailPrint), source: photo} : null;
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
      tags: [entry.tags, entry.title, entry.sub, entry.brand, entry.hint, 'SVG Illustration Vektor'].join(
        ' '
      ),
      topic: entry.topic,
      ...(draw === retailPrint ? {retail: true} : {})
    }
  );
}
export const illustrationTemplates = illustrations.map(entry => makePrint(entry));

// Only the original layouts belong in the catalogue. Save the selected
// arrangement in the template key so resize and undo can reconstruct it.
export function printVariant(key) {
  if (typeof key !== 'string' || !key.startsWith('motiv-')) return;
  const [, id, chosen, replacement, ...rest] = key.split('-');
  const entry = byId.get(id);
  const subject = byId.get(replacement ?? id);
  if (!entry || !subject || rest.length || replacement === id) return;
  const layout = chosen ?? entry.layout;
  if (!Object.hasOwn(layouts, layout)) return;
  const retail = layouts[entry.layout] === retailPrint;
  if (retail !== (layouts[layout] === retailPrint)) return;
  return {entry, layout, retail, subject};
}
export function printTemplate(key) {
  const choice = printVariant(key);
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
  return Object.entries(names)
    .filter(([id]) => (layouts[id] === retailPrint) === retail)
    .map(([layout, name]) => ({
      id: 'print-' + layout,
      name,
      label: name,
      group: 'Illustrationen',
      template: makePrint(entry, layout, subject, photo)
    }));
}

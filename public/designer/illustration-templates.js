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
function makePrint(entry, layout = entry.layout) {
  const draw = layouts[layout];
  const options = layout === entry.layout ? entry : {...entry, layout};
  return template(
    'motiv-' + entry.id + (layout === entry.layout ? '' : '-' + layout),
    entry.title + ' · ' + entry.label,
    'Illustrationen',
    printColors(entry).bg,
    board => draw(printBoard(board, options)),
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
  const [, id, chosen, ...rest] = key.split('-');
  const entry = byId.get(id);
  if (!entry || rest.length) return;
  const layout = chosen ?? entry.layout;
  if (!Object.hasOwn(layouts, layout)) return;
  const retail = layouts[entry.layout] === retailPrint;
  if (retail !== (layouts[layout] === retailPrint)) return;
  return {entry, layout, retail};
}
export function printTemplate(key) {
  const choice = printVariant(key);
  return choice && makePrint(choice.entry, choice.layout);
}
export function printChoices({entry, retail}) {
  return Object.entries(names)
    .filter(([id]) => (layouts[id] === retailPrint) === retail)
    .map(([layout, name]) => ({
      id: 'print-' + layout,
      name,
      label: name,
      group: 'Illustrationen',
      template: makePrint(entry, layout)
    }));
}

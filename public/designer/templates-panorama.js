import {template, white, left, right, display} from './artboard.js';
import {shopHeader} from './offer-card.js';
import {saleInfo, refreshDiscount} from './offers.js';

function set(id, name, tags, background, draw, retail = false) {
  const [first, ...slides] = [0, 1, 2].map(part =>
    template('pano-' + id + (part ? '-' + (part + 1) : ''), name, 'Panorama', background, a =>
      draw(a, {part, count: 3})
    )
  );
  return {...first, tags: 'Panorama Karussell nahtlos Bildstrecke ' + tags, slides, retail};
}
function number(a, part, pos, ink) {
  a.text('folio', '0' + (part + 1) + '  /  03', pos, a.banner ? 5 : 3, ink, 'jetbrainsmono', {
    ...right,
    weight: 650
  });
}
const cream = '#fff5cf',
  wine = '#741628',
  rose = '#ffcedc',
  pine = '#003f32',
  denim = '#0e3987',
  butter = '#fff4d8';
// Vertical placement follows the same platform-specific safe area as type.
// Horizontal bleed must extend to the outermost pixel of each slide.
function band(a, source, panorama, top, height) {
  const {y, h} = a.box([0, top, 100, height]);
  return a.full('item0-photo', source, {panorama, y, h});
}
// Artwork outside the text-safe area still shows behind Story controls.
function trim(a, ink) {
  const h = a.inset ? 8 : 0.62;
  for (const [key, y] of [
    ['top', 0],
    ['end', 100 - h]
  ]) {
    a.shape('print-' + key, 'stripes', ink, [0, y, 100, h], {bleed: true, opacity: a.inset ? 0.17 : 0.88});
  }
}
function berries(a, panorama) {
  const {part} = panorama;
  const {text, shape, rule, at, wide, banner} = a;
  const [name, unit, old, price, accent, paper] = [
    ['Erdbeeren', '500 g Schale', '4,49 €', '2,99 €', wine, rose],
    ['Heidelbeeren', '250 g Schale', '3,29 €', '2,49 €', '#172962', '#ceeaff'],
    ['Himbeeren', '125 g Schale', '2,49 €', '1,79 €', pine, '#e1f59b']
  ][part];
  const track = band(a, 'berryfarm', panorama, wide ? 14 : 10, wide ? 51 : 53);
  shopHeader(a, 'OBSTHOF  /  SOMMER', pine);
  rule('border', pine, 5, wide ? 10 : 8, 90);
  shape('item0-seal', 'burst', paper, at([68, 13, 28, 23], [74, 17, 22, 32]), {
    group: 'saving',
    angle: -12,
    square: true
  });
  text(
    'item0-saving',
    '',
    at([71.5, 20.5, 21, 8], [77, 27, 16, 12]),
    banner ? 11 : 7,
    accent,
    'barlowcondensed',
    {weight: 800, group: 'saving', angle: -12, tracking: -0.03}
  );
  const bottom = track.y + track.h;
  const fullHeight = a.box([0, 0, 100, 100], false, true).h;
  shape('card', 'rect', paper, [0, 0, 100, 100], {bleed: true, y: bottom, h: fullHeight - bottom});
  text('item0-name', name, at([4, 64, 92, 14], [4, 68, 51, 14]), wide ? 14 : 13, accent, 'fraunces', {
    ...display,
    weight: 780
  });
  text('item0-unit', unit, at([5, 79, 44, 6], [4, 82, 27, 9]), banner ? 5 : 4.3, accent, 'spacegrotesk', {
    ...left,
    weight: 700
  });
  text('item0-old', old, at([45, 79, 16, 10], [55, 69, 13, 16]), wide ? 7 : 4.5, accent, 'sans', {
    ...right,
    strike: true
  });
  text(
    'item0-price',
    price,
    at([62, 76, 33, 16], [69, 66, 27, 22]),
    wide ? 19 : 12,
    accent,
    'leaguespartan',
    {...right, weight: 820, tracking: -0.054}
  );
  text(
    'item0-base',
    saleInfo({unit, price}).base || '',
    at([5, 85, 42, 7], [32, 82, 22, 8]),
    banner ? 5 : 3.7,
    accent,
    'sans',
    left
  );
  number(a, part, at([70, 93, 25, 5], [74, 90, 22, 8]), accent);
  trim(a, accent);
  refreshDiscount(a.page);
}

function pastry(a, panorama) {
  const {part} = panorama;
  const {text, shape, rule, at, wide, banner} = a;
  const [name, old, price, note] = [
    ['Croissant', '2,30 €', '1,80 €', 'Mit feiner Butter'],
    ['Zimtschnecke', '3,20 €', '2,60 €', 'Mit Ceylon-Zimt'],
    ['Pain au chocolat', '2,80 €', '2,20 €', 'Mit dunkler Schokolade']
  ][part];
  band(a, 'pastries', panorama, wide ? 20 : 22, wide ? 48 : 49);
  shopHeader(a, 'CAFÉ  /  MATIN', denim);
  rule('trim', denim, 5, 8, 90);
  text('title', 'Bonjour!', at([6, 8, 88, 14], [8, 8, 84, 12]), wide ? 14 : 13, denim, 'lobster', {
    tracking: -0.04
  });
  shape('item0-seal', 'ellipse', denim, at([5, 61, 24, 16], [5, 46, 16, 25]), {
    square: true,
    group: 'saving',
    angle: -11
  });
  text('item0-saving', '', at([7, 65, 20, 8], [7, 53, 12, 11]), wide ? 7 : 4.6, butter, 'outfit', {
    weight: 800,
    group: 'saving',
    angle: -11
  });
  text('item0-name', name, at([5, 76, 56, 10], [4, 72, 49, 11]), wide ? 12 : 8.3, denim, 'serif', {
    ...display,
    tracking: -0.025
  });
  text(
    'item0-unit',
    '1 Stück · ' + note,
    at([5, 85, 59, 6], [4, 82, 49, 8]),
    banner ? 5 : 3.75,
    denim,
    'outfit',
    left
  );
  text('item0-old', old, at([66, 71, 29, 6], [52, 72, 13, 11]), wide ? 7 : 4.1, denim, 'outfit', {
    strike: true,
    ...right
  });
  text('item0-price', price, at([66, 76, 29, 12], [67, 70, 29, 17]), wide ? 16 : 10, denim, 'fraunces', {
    ...right,
    weight: 700,
    tracking: -0.056
  });
  text('item0-base', '', at([59, 87, 36, 6], [56, 84, 40, 6]), banner ? 5 : 3.3, denim, 'outfit', right);
  rule('line', denim, 5, 93, 90);
  number(a, part, at([70, 94, 25, 5], [75, 93, 21, 6]), denim);
  trim(a, denim);
  refreshDiscount(a.page);
}
function alpine(a, panorama) {
  const {part} = panorama;
  const {text, rule, full, shape, at, wide, banner} = a;
  const [heading, note] = [
    ['Einsteigen.', 'Früh los, wenn die ersten Gipfel leuchten.'],
    ['Abschalten.', 'Fensterplatz links. Unter uns nur das Tal.'],
    ['Ankommen.', 'Lust auf die nächste Reise? Steig ein.']
  ][part];
  const apricot = '#ffde9a',
    black = '#0c1922';
  full('hero', 'alpinerail', {
    panorama,
    shadeColor: black,
    shadeAngle: 90,
    shadeDepth: 0.47,
    shadeAmount: 0.96
  });
  const header = {group: 'flag'};
  shape('label', 'rect', '#bc210d', at([6, 5, 47, 7], [4, 5, 36, 11]), header);
  text('brand', 'NORD  /  SÜD', at([7, 5, 45, 7], [5, 5, 34, 11]), banner ? 6 : 3.6, white, 'spacegrotesk', {
    ...header,
    tracking: 0.14,
    weight: 740
  });
  text('title', heading, at([5, 65, 90, 17], [4, 63, 61, 22]), wide ? 21 : 17, apricot, 'fraunces', {
    ...display,
    weight: 560
  });
  text('copy', note, at([6, 81, 88, 8], [4, 84, 66, 11]), banner ? 7 : 4.2, white, 'sans', {
    ...left,
    weight: 550
  });
  if (!wide) rule('divider', white, 6, 91, 88);
  text(
    'stop',
    ['01  /  MORGEN', '02  /  MITTAG', '03  /  ABEND'][part],
    at([6, 92, 55, 6], [71, 66, 25, 11]),
    banner ? 6 : 3.5,
    white,
    'jetbrainsmono',
    {...(wide ? right : left), weight: 650}
  );
  number(a, part, at([69, 92, 25, 6], [69, 84, 27, 11]), white);
}
export const panoramaTemplates = [
  set(
    'berries',
    'Beeren vom Hof',
    'Wochenangebote Angebotsserie Erdbeeren Obst Saison',
    cream,
    berries,
    true
  ),
  set('rail', 'Quer durch die Alpen', 'Urlaub Reisen Reisebericht Schweiz Bahn', pine, alpine),
  set(
    'pastry',
    'Frühstück in Paris',
    'Frühstück Bäckerei Café Angebot Croissant Gebäck',
    butter,
    pastry,
    true
  )
];

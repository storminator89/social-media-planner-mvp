import {left, right, white} from './artboard.js';
import {edition, cream, mono, tight, edge, darken} from './edition-shared.js';
import {receipt} from './edition-launch.js';
import {header, discount} from './edition-offers.js';

function collection(id, name, tags, rows, render, retail = false) {
  const [first, ...slides] = rows.map(([bg, ...data], i) =>
    edition(id + (i ? '-' + (i + 1) : ''), name, bg, a => render(a, data, i, rows.length), tags, retail)
  );
  return {...first, slides};
}
const pine = '#09372b',
  lime = '#ddff47',
  cherry = '#b91821',
  ink = '#101323',
  shell = '#fffaee',
  red = '#ff502f',
  indigo = '#002bcc';
const sky = '#b5e3fc',
  melon = '#ffb3cf',
  dusk = '#122349';

function pricePage(a, product, i, count) {
  const {at, photo, wide, banner, text, shape} = a;
  const [fg, spot, reverse, name, art, unit, old, price, base] = product;
  header(a, 'MARKT   AM   PLATZ', fg);
  shape('line', 'line', fg, at([4, 8, 92, 0.18], [3.5, 11, 93, 0.3]));
  for (const [tag, top] of [
    ['head', -9],
    ['tail', 87]
  ]) {
    shape('border-' + tag, 'ellipse', spot, at([-16, top, 132, 21], [92, top, 13, 16]), {
      bleed: true,
      opacity: a.inset ? 0.9 : 0
    });
  }
  text('title', 'WOCHENPOST', at([4, 9, 65, 6], [4, 14, 30, 7]), banner ? 5.7 : 3.3, fg, 'jetbrainsmono', {
    ...mono,
    ...left
  });
  text(
    'number',
    i + 1 + ' / ' + count,
    at([70, 9, 26, 6], [34, 14, 12, 7]),
    banner ? 6 : 3.8,
    fg,
    'jetbrainsmono',
    {...mono, ...right}
  );
  const window = at([0, 24, 100, 45], [48, 13, 51, 86]);
  shape('disc', 'ellipse', spot, window, {square: true, opacity: 0.91});
  shape('spark', 'spark', fg, at([7, 42, 8, 8], [50, 29, 6, 9]), {square: true});
  shape('spark-small', 'spark', fg, at([15, 40, 4, 4], [55, 25, 3, 5]), {square: true});
  text('item0-name', name, at([3, 14, 94, 17], [3, 24, 43, 22]), banner ? 24 : wide ? 18 : 17, fg, 'outfit', {
    weight: 850,
    ...tight,
    align: wide ? 'left' : 'center'
  });
  photo('item0-photo', art, at([7, 27.4, 86, 46], [47, 12, 55, 87]), {
    fit: 'contain',
    angle: [-6, 9, -7, 4][i]
  });
  discount(a, at([71, 50, 24, 21], [75, 55, 22, 32]), reverse, fg, 'ellipse', -9);
  shape('divider', 'line', fg, at([4, 76, 92, 0.19], [4, 63, 42, 0.27]));
  receipt(a, [unit, old, price, base], fg, 'leaguespartan');
}

const week = collection(
  'week',
  'Wochenpost · Frischemarkt',
  'Einkauf Supermarkt Wochenangebote Preise Obst Gemüse Wochenprospekt',
  [
    [lime, pine, '#fff6ce', lime, 'Marktkorb', 'tillbasket', 'pro Korb', '14,99 €', '9,99 €'],
    [
      '#ffd4c3',
      '#932531',
      '#fff4dc',
      cream,
      'Pfirsiche',
      'peachfloat',
      '500 g · Italien',
      '3,29 €',
      '2,49 €',
      '4,98 €/kg'
    ],
    [
      sky,
      dusk,
      '#ffe29b',
      white,
      'Butterzopf',
      'braid',
      '400 g · Backstube',
      '3,49 €',
      '2,79 €',
      '6,98 €/kg'
    ],
    ['#ffe892', '#ac162d', '#ffa266', cream, 'Radieschen', 'radish', 'pro Bund', '1,29 €', '0,89 €']
  ],
  pricePage,
  true
);

function deli(a, product, i, count) {
  const {at, photo, wide, text, banner, shape} = a;
  const [fg, name, art, unit, old, price] = product;
  header(a, 'CAFÉ   DEL   SOLE', fg);
  const frame = at([0, 10, 100, 43], [49, 12, 51, 88]);
  edge(a, photo('item0-photo', art, frame, {panY: [0.45, 0.38, 0.43][i]}), wide ? 'rb' : 'lr');
  shape('keyline', 'line', fg, at([4, 8, 92, 0.14], [4, 10.6, 92, 0.2]));
  for (const [tag, top] of [
    ['head', -6],
    ['tail', 90]
  ]) {
    shape('border-' + tag, 'stripes', fg, [0, top, 100, 15], {bleed: true, opacity: a.inset ? 0.22 : 0});
  }
  discount(a, at([69, 32, 28, 21], [75, 15, 20, 30]), a.page.background, fg, 'scallop', i === 1 ? -6 : 7);
  text('title', 'A TAVOLA', at([4, 54, 65, 6], [4, 15, 24, 9]), banner ? 6 : 3.7, fg, 'spacegrotesk', {
    ...left,
    weight: 750,
    tracking: 0.13
  });
  text(
    'number',
    i + 1 + ' / ' + count,
    at([70, 54, 26, 6], [33, 15, 13, 9]),
    banner ? 6 : 3.4,
    fg,
    'jetbrainsmono',
    {...mono, ...right}
  );
  text(
    'item0-name',
    name,
    at([3, 60, 94, 16], [3, 27, 42, 27]),
    banner ? 27 : wide ? 22 : 14,
    fg,
    'youngserif',
    {...tight, ...left}
  );
  shape('rim', 'line', fg, at([4, 76, 92, 0.2], [4, 64, 42, 0.26]));
  receipt(a, [unit, old, price], fg, 'sourceserif4');
}
const lunch = collection(
  'deli',
  'A tavola · Tageskarte',
  'Café Restaurant Kaffee Speisekarte Bistro Frühstück Mittagessen Pasta',
  [
    [shell, cherry, 'Croissant', 'paperhands', 'Morgens · pro Stück', '2,50 €', '1,90 €'],
    [cherry, shell, 'Spaghetti', 'pastabloom', 'Mittags · pro Teller', '13,90 €', '10,90 €'],
    [pine, '#ffdde9', 'Iced Matcha', 'teaclub', 'Nachmittags · im Glas', '6,50 €', '4,90 €']
  ],
  deli,
  true
);

function folio(a, i, n, color, brand) {
  const {at, banner, text} = a;
  text('brand', brand, at([4, 2.4, 59, 5.5], [4, 3.8, 43, 8]), banner ? 6 : 3.5, color, 'spacegrotesk', {
    weight: 700,
    ...left,
    tracking: 0.04
  });
  text(
    'folio',
    '0' + (i + 1) + '  /  0' + n,
    at([66, 2.4, 30, 5.5], [70, 3.8, 26, 8]),
    banner ? 6 : 3.4,
    color,
    'jetbrainsmono',
    {...mono, ...right}
  );
}
function team(a, contents, i, n) {
  const {text, photo, shape, full, wide, at, banner} = a;
  const [fg, title, copy, tag] = contents;
  if (!i) {
    full('hero', 'tracklight', {panY: 0.38, panX: 0.62, saturation: 0.22, brightness: 0.83});
    darken(a, 'shadow', ink, at([0, 30, 100, 70], [0, 0, 66, 100]), wide ? 'left' : 'bottom', 99);
    darken(a, 'sky', ink, [0, 0, 100, 30], 'top', 92);
  } else if (i === 1) {
    shape('swoop', 'ellipse', melon, at([5, 12, 89, 31], [51, 21, 48, 55]), {angle: -14});
    photo('hero', 'violetsole', at([10, 8, 86, 45], [48, 7, 51, 92]), {fit: 'contain', angle: -6});
  } else {
    const lanes = at([-11, 17, 123, 26], [54, 18, 46, 61]);
    shape('lane', 'stripes', red, lanes, {angle: banner ? 5 : wide ? 14 : 8, opacity: 0.9});
    shape('ring', 'ellipse', ink, at([16, 13, 68, 31], [57, 22, 37, 48]), {square: true});
    shape('direction', 'arrow', lime, at([37, 26, 26, 7], [66, 41, 20, 12]), {angle: -25});
  }
  folio(a, i, n, fg, 'WEST / RUN CLUB');
  text('kicker', tag, at([4, 53, 92, 6], [4, 22, 40, 9]), banner ? 6.6 : 4, fg, 'jetbrainsmono', {
    ...mono,
    ...left
  });
  text('title', title, at([3.5, 58, 93, 19], [3, 30, 44, 24]), banner ? 22 : wide ? 18 : 17, fg, 'poster', {
    ...left,
    tracking: -0.015
  });
  shape('hairline', 'line', fg, at([4, 78, 92, 0.25], [4, 58, 43, 0.4]));
  text(
    'copy',
    copy,
    at([4, 80, 89, 15], [4, 60, 42, 31]),
    banner ? 7 : wide ? 6.2 : 5.1,
    fg,
    'spacegrotesk',
    {...left, weight: 550, leading: 1.13, valign: 'top', tracking: -0.02}
  );
}
const squad = collection(
  'squad',
  'Fünf Kilometer · Laufgruppe',
  'Running Sport Verein Training Anfänger Einladung Event Nachtlauf Sneaker',
  [
    [
      ink,
      lime,
      'DEIN ERSTER 5ER',
      'Am Donnerstag laufen wir zusammen. Du bestimmst das Tempo.',
      'START  /  19:00 UHR'
    ],
    [
      cream,
      ink,
      'DAS BRAUCHST DU',
      'Bequeme Schuhe und etwas Wasser reichen. Du brauchst keine Sportuhr.',
      'VORBEREITUNG'
    ],
    [
      lime,
      ink,
      'TREFFPUNKT',
      'Wir warten am Hafenbecken vor der alten Werft. Komm einfach dazu.',
      'DONNERSTAG  /  19:00'
    ]
  ],
  team
);

function lab(a, contents, i, n) {
  const {text, photo, shape, wide, at, banner} = a;
  const [fg, title, copy, topic] = contents;
  const field = at([4, 10, 92, 42], [50, 16, 46, 79]);
  if (i === 0) photo('hero', 'softgrid', field, {panY: 0.5});
  if (i === 1) photo('hero', 'fieldnotes', field, {frame: 'arch', panY: 0.33});
  if (i === 2) {
    shape('spot', 'ellipse', '#f8c5a0', field, {square: true});
    const ring = at([26, 23, 48, 16], [54, 41, 38, 21]);
    for (let j = 0; j < 5; j++)
      shape('line' + j, 'ellipse', fg, ring, {outline: true, group: 'form', angle: 36 * j});
  }
  if (i === 3) photo('hero', 'chromelily', field, {panY: 0.55, frame: 'oval'});
  folio(a, i, n, fg, 'WERKSTATT   /   KI');
  text('tag', topic, at([4, 54, 92, 6], [4, 20, 41, 9]), banner ? 6 : 3.5, fg, 'jetbrainsmono', {
    ...left,
    weight: 700,
    tracking: 0.045
  });
  text(
    'title',
    title,
    at([3.4, 60, 93, 14], [3.5, 32, 42, 24]),
    banner ? 20 : wide ? 15 : 10.4,
    fg,
    'manrope',
    {...tight, ...left, weight: 800}
  );
  text('copy', copy, at([4, 76, 91, 20], [4, 58, 41, 35]), banner ? 7.4 : wide ? 5.8 : 4.7, fg, 'sans', {
    ...left,
    weight: 500,
    tracking: -0.014,
    leading: 1.17,
    valign: 'top'
  });
}
const studio = collection(
  'lab',
  'KI im Team · Mini-Workshop',
  'KI Beratung Ausbildung Lernen Marketing Briefing Tipps Wissen Workshop Business',
  [
    [
      '#e7f0fc',
      indigo,
      'Besser briefen',
      'Wie du aus „Schreib mal was“ einen brauchbaren Auftrag für die KI machst.',
      'KI IM TEAM'
    ],
    [
      indigo,
      white,
      'Für wen?',
      '„Unsere Kundschaft kauft regional ein. Sie will wissen, was heute frisch angekommen ist.“',
      'PUBLIKUM'
    ],
    [
      cream,
      indigo,
      'Was zählt?',
      '„Nutze nur die Obstsorten und Preise aus der Liste. Markiere fehlende Angaben.“',
      'FAKTEN'
    ],
    [
      ink,
      sky,
      'Welches Format?',
      '„Schreibe drei kurze Storys, je eine pro Produkt. Nenne zum Schluss die Öffnungszeiten.“',
      'ERGEBNIS'
    ]
  ],
  lab
);
export const editionSeries = [week, lunch, squad, studio];

import {normalizeLayer} from './layers.js';
import {template, white, paper, ink, left, right, citrus} from './artboard.js';
import {presetLetters} from './letter-curves.js';
import {refreshDiscount} from './offers.js';

const curve = (style, props = {}) => ({...props, letterPath: presetLetters(style)});
function poster(id, name, color, draw, tags) {
  return template('typepath-' + id, name, 'Schriftkunst', color, draw, {
    tags: 'Textpfad Text auf Pfad Schriftzug Bogen Stempel Kurve Typografie ' + tags
  });
}
function top({at, label}, brand, week, color) {
  label('brand', brand, at([5, 2, 54, 6], [4, 2, 51, 9]), color, left);
  label('week', week, at([59, 2, 36, 6], [57, 2, 39, 9]), color, right);
}
// Price and footer text follow the safe area, but their backing needs
// to extend under Story controls and all the way to the page edge.
function band(board, id, color, top) {
  const backing = board.shape(id, 'rect', color, [0, top, 100, 100 - top]);
  const {w, h} = board.box([0, 0, 100, 100], false, true);
  normalizeLayer(Object.assign(backing, {x: 0, w, h: h - backing.y}));
}
function bottom(a, [name, unit, old, price, base], fg, bg, accent, alt) {
  const {at, shape, text, wide, banner} = a;
  const align = {...left, bold: true};
  band(a, 'label', bg, wide ? 71 : 72);
  text('item0-name', name, at([5, 74, 56, 8], [4, 72, 42, 12]), banner ? 12 : 7.7, fg, 'leaguespartan', {
    ...align,
    tracking: -0.02
  });
  text('item0-unit', unit, at([5, 82, 41, 7], [4, 85, 41, 7]), banner ? 6 : 3.9, fg, 'sans', left);
  text('item0-old', old, at([66, 74, 29, 6], [52, 74, 14, 9]), banner ? 8 : 5.2, fg, 'sans', {
    strike: true,
    ...right
  });
  text('item0-price', price, at([49, 80, 46, 14], [68, 72, 28, 21]), banner ? 21 : 15, fg, 'black', {
    ...right,
    tracking: -0.05
  });
  text('item0-base', base, at([45, 94, 50, 4], [70, 92, 26, 6]), banner ? 5 : 3, fg, 'sans', right);
  text('address', '', at([5, 90, 35, 6], [4, 92, 44, 6]), banner ? 5 : 3, fg, 'sans', left);
  const pos = at([78, 52, 21, 19], [72, 43, 20, 26], [64, 39, 23, 29]);
  shape('item0-seal', 'burst', accent, pos, {group: 'deal', square: true, angle: -5});
  text('item0-saving', '', pos, wide ? 7 : 5, alt, 'black', {
    group: 'deal',
    square: true,
    angle: -9,
    tracking: -0.04
  });
  refreshDiscount(a.page);
}
const green = '#133c28',
  lime = '#e3f490',
  wine = '#6b1b2b',
  cream = '#fff0c9',
  pink = '#ffb3cf',
  cocoa = '#4f1732';
const shops = [
  poster(
    'farm',
    'Vom Hof',
    lime,
    a => {
      const {shape, text, photo, at} = a;
      top(a, 'HOF  /  MARKT', 'DO  –  SA', green);
      const seal = at([8, 8, 84, 63], [19, 10, 62, 60]);
      shape('seal', 'ellipse', green, seal, {square: true});
      text(
        'title',
        'FRISCH GEERNTET  ·  REGIONAL  ·',
        seal,
        8.5,
        lime,
        'barlowcondensed',
        curve('ring', {square: true, bold: true})
      );
      photo('item0-photo', 'apples', at([22, 18, 56, 43], [31, 20, 38, 39]), {fit: 'contain', angle: -6});
      for (const [i, x, y, d] of [
        [1, 10, 19, 6],
        [2, 81, 12, 10],
        [3, 12, 51, 9],
        [4, 89, 29, 4]
      ]) {
        shape('star' + i, 'spark', green, at([x, y, d, d], [x, y, d * 0.8, d * 1.6]), {
          square: true,
          angle: i * 9
        });
      }
      bottom(
        a,
        ['Elstar', 'Deutschland · 2 kg', '5,98 €', '3,98 €', '1,99 €/kg'],
        cream,
        green,
        '#ffb585',
        green
      );
    },
    'Kreis Regional Wochenmarkt Apfel Obst Supermarkt Angebot Hofladen'
  ),
  poster(
    'bake',
    'Ofenwarm',
    cream,
    a => {
      const {at, shape, photo, text, wide, banner} = a;
      top(a, 'CAFÉ RENÉ', 'SA  +  SO', wine);
      shape('dawn', 'ellipse', '#ffbc75', at([12, 23, 76, 45], [28, 24, 44, 42]), {square: true});
      text(
        'title',
        'OFENWARM',
        at([4, 8, 92, 32], [17, 11, 66, 34], [23, 11, 54, 32]),
        banner ? 20 : 15,
        wine,
        'alfaslabone',
        curve('arch')
      );
      photo('item0-photo', 'butterroll', at([8, 24, 84, 46], [22, 25, 56, 44]), {fit: 'contain', angle: 8});
      for (let i = 0; i < 4; i++) {
        const x = [7, 16, 81, 87][i],
          y = [37, 53, 43, 32][i];
        shape('grain' + i, 'spark', wine, [x, y, 6, wide ? 10 : 6], {square: true, angle: i * 12});
      }
      bottom(
        a,
        ['Buttercroissant', 'Mit französischer Butter · Stück', '1,80 €', '1,29 €', ''],
        cream,
        wine,
        '#ffbf6a',
        wine
      );
    },
    'Bogen Bäckerei Backstube Croissant Frühstück Café Aktionspreis'
  ),
  poster(
    'ice',
    'Ciao Gelato',
    pink,
    a => {
      const {at, text, shape, photo, banner, wide} = a;
      top(a, 'GELATO  /  08', 'NUR HEUTE', cocoa);
      shape('rays', 'sun', '#ffdd97', at([7, 13, 86, 56], [24, 13, 52, 55]), {square: true});
      const box = at([3, 9, 94, 24], [11, 8, 76, 29], [17, 8, 66, 28]);
      text(
        'title',
        'CIAO GELATO',
        box,
        banner ? 18 : 14,
        cocoa,
        'lilitaone',
        curve('swell', {effect: 'outline', accent: cream, strength: 1.55, angle: wide ? -2 : -4})
      );
      photo('item0-photo', 'sorbet', at([20, 31, 60, 40], [23, 33, 54, 38]), {fit: 'contain', angle: -9});
      for (const [i, x, y] of [
        [1, 23, 44],
        [2, 13, 54],
        [3, 67, 35]
      ]) {
        shape('puff' + i, 'heart', cocoa, [x, y, 7, wide ? 12 : 6], {square: true, angle: i % 2 ? -15 : 23});
      }
      bottom(
        a,
        ['Fruchtsorbet', 'Zwei Kugeln · Waffel oder Becher', '3,60 €', '2,50 €', ''],
        cocoa,
        cream,
        cocoa,
        pink
      );
    },
    'Welle Eisdiele Eis Sommer Sorbet Himbeere Angebot'
  )
];
const marine = '#113766',
  orange = '#ff5432',
  cobalt = '#1720bb',
  magenta = '#ea306f';
const editorial = [
  poster(
    'club',
    'Limo Club',
    '#ffde57',
    a => {
      const {at, text, shape, label, photo, wide, banner} = a;
      const red = '#bd2914';
      shape('window', 'arch', red, at([16, 8, 68, 72], [5, 7, 43, 86]), {});
      photo('hero', 'lemonade', at([14, 19, 72, 61], [7, 15, 39, 75]), {fit: 'contain', angle: 8});
      text(
        'title',
        'LIMO CLUB',
        at([5, 2, 90, 35], [49, 8, 48, 42]),
        banner ? 26 : 19,
        '#fffada',
        'righteous',
        curve('smile', {effect: 'outline', accent: red, strength: 1.55})
      );
      for (const [i, x, y, r] of [
        [1, 8, 45, 9],
        [2, 14, 39, 4],
        [3, 80, 54, 10],
        [4, 89, 44, 5]
      ]) {
        shape(
          'star' + i,
          'spark',
          wide && i > 2 ? '#ffde57' : red,
          at([x, y, r, r], [x * 0.49 + 1, y, r * 0.54, r * 1.25]),
          {square: true}
        );
      }
      text('event', 'Sundowner', at([4, 78, 92, 12], [48, 52, 49, 21]), banner ? 22 : 14, red, 'lobster', {
        angle: -5
      });
      label('place', 'FR  /  18 UHR     ·     AM KAI', at([4, 91, 92, 6], [49, 78, 48, 9]), red);
    },
    'Mulde Sommer Limonade Getränk Club Party Festival'
  ),
  poster(
    'sound',
    'Lauter leise',
    ink,
    a => {
      const {at, shape, label, photo, text, banner, wide} = a;
      const purple = '#8779fc';
      top(a, 'AUDIO  /  LAB', 'NR. 08', citrus);
      const lens = at([3, 14, 94, 58], [4, 13, 51, 76]);
      shape('ball', 'ellipse', purple, lens);
      const ellipse = at([0, 5, 100, 75], [0, 2, 58, 98]);
      text(
        'title',
        'VOLLER KLANG  /  VOLLER KLANG  /  ',
        ellipse,
        banner ? 16 : 9.6,
        citrus,
        'bebasneue',
        curve('oval', {angle: banner ? -7 : -12})
      );
      photo('hero', 'boombox', at([26, 21, 48, 45], [14, 26, 29, 53]), {fit: 'contain', angle: 7});
      text('line1', 'GUTER TON', at([5, 77, 91, 14], [57, 33, 40, 28]), banner ? 25 : 17, white, 'poster', {
        ...left,
        tracking: -0.02
      });
      label('line2', 'BLUETOOTH  /  24 H AKKU', at([5, 91, 90, 5], [58, 63, 38, 10]), citrus, left);
    },
    'Musik Oval Lautsprecher Technik Black Friday Audio'
  ),
  poster(
    'walk',
    'Auf zum Grat',
    marine,
    a => {
      const {text, shape, full, at, label, wide, banner} = a;
      full('hero', 'hike', {panX: 0.67, brightness: 0.76});
      shape('shade', 'rect', '#101f24', [0, 0, 100, 100], {bleed: true, opacity: 0.32});
      top(a, 'BERG  /  ZEIT', 'SA  08:00', paper);
      text(
        'title',
        'GIPFELTOUR',
        at([4, 11, 92, 36], [4, 11, 71, 41], [4, 12, 56, 40]),
        banner ? 22 : 17,
        cream,
        'barlowcondensed',
        curve('angle', {bold: true})
      );
      shape('pin', 'ellipse', orange, at([47.5, 12, 5, 5], [37, 10, 5, 5], [30, 11, 4, 5]), {square: true});
      text(
        'place',
        'Zum Sonnenaufgang',
        at([5, 73, 90, 12], [4, 64, 67, 16]),
        banner ? 16 : 9,
        paper,
        'fraunces',
        {...left, italic: true}
      );
      label(
        'details',
        '7,8 KM    ·    620 HM    ·    TREFFPUNKT TALSTATION',
        at([5, 87, 90, 7], [4, 82, 80, 9]),
        paper,
        left
      );
    },
    'Vatertag Outdoor Wanderung Berg Fotografie Ausflug Natur Dach'
  ),
  poster(
    'flowers',
    'Blütenpost',
    '#ffdcd4',
    a => {
      const {text, photo, shape, at, wide, label, banner} = a;
      const ruby = '#91143f',
        salmon = '#ff795d';
      top(a, 'FLORA & CO.', '14. MAI', ruby);
      const pos = at([6, 9, 88, 62], [2, 12, 51, 78]);
      shape('edge', 'ellipse', salmon, pos, {square: true, angle: 7});
      text(
        'title',
        'BLUMEN  FÜR  DICH  •  VON  HERZEN  •',
        pos,
        banner ? 9 : 6.7,
        ruby,
        'leaguespartan',
        curve('ring', {square: true, bold: true})
      );
      photo('hero', 'peonies', at([26, 23, 48, 36], [13, 26, 29, 49]), {fit: 'contain', angle: -10});
      text('sub', 'Blütenpost', at([4, 72, 92, 15], [53, 35, 43, 22]), banner ? 22 : 15, ruby, 'fraunces', {
        tracking: -0.05,
        italic: true,
        bold: true
      });
      label('cta', 'HEUTE  NOCH  VORBESTELLEN', at([6, 89, 88, 6], [53, 63, 43, 8]), ruby);
    },
    'Kreis Siegel Blumen Valentinstag Muttertag Geschenk Floristik Pfingstrose'
  ),
  poster(
    'race',
    'City Run',
    cobalt,
    a => {
      const {text, full, shape, label, at, wide, banner} = a;
      const ultra = '#e2ff35';
      full('hero', 'sprint', {panX: 0.58, panY: 0.63});
      shape('shade', 'rect', '#16107c', [0, 0, 100, 100], {opacity: 0.13, bleed: true});
      text(
        'title',
        'CITY RUN',
        at([0, 1, 100, 33], [0, 1, 69, 55]),
        banner ? 34 : 22,
        ultra,
        'racingsansone',
        curve('rise', {tracking: -0.018, angle: -5, effect: 'outline', accent: cobalt, strength: 1})
      );
      shape('tag', 'rect', ultra, at([4, 73, 39, 11], [4, 64, 27, 15]), {group: 'distance', angle: -5});
      text('distance', '5 + 10 KM', at([4, 73, 39, 11], [4, 64, 27, 15]), banner ? 11 : 5.8, ink, 'black', {
        group: 'distance',
        angle: -5
      });
      band(a, 'foot', ink, 88);
      label('brand', 'NORD  /  RUNNERS', at([4, 89, 50, 9], [4, 89, 50, 9]), white, left);
      label('week', '26.04.     10 UHR', at([57, 89, 39, 9], [57, 89, 39, 9]), ultra, right);
    },
    'Aufwind Sport Lauftreff Running Lauf Laufschuh Sneaker Sale'
  ),
  poster(
    'sun',
    'Am Strand',
    '#00454d',
    a => {
      const {text, full, shape, at, label, banner, wide} = a;
      full('hero', 'beach', {panX: 0.7, panY: 0.33});
      shape('filter', 'rect', '#1f201f', [0, 0, 100, 100], {opacity: 0.17, bleed: true});
      top(a, 'TERRA  /  REISEN', '03   —   08', white);
      const fg = '#fff6cd',
        shadow = '#114a51';
      const title = text(
        'title',
        'FERIEN',
        at([4, 18, 92, 39], [4, 8, 76, 48]),
        banner ? 28 : 22,
        fg,
        'lilitaone',
        curve('hill', {effect: 'outline', accent: shadow, strength: 1.2})
      );
      title.letterPath.points = title.letterPath.points.map((value, i) =>
        i % 2 ? Math.round(5000 + (value - 5000) * 0.47) : value
      );
      text('subtitle', 'am Meer', at([5, 51, 90, 17], [31, 51, 62, 20]), banner ? 24 : 16, fg, 'lobster', {
        angle: -8,
        effect: 'shadow',
        accent: shadow
      });
      shape('tag', 'rect', fg, at([22, 83, 56, 10], [21, 81, 58, 13]), {group: 'offer'});
      label('deal', '5  NÄCHTE   /   AB  380 €', at([23, 83, 54, 10], [22, 81, 56, 13]), shadow, {
        group: 'offer'
      });
    },
    'Hügel Sommer Sonne Strand Urlaub Reise Reisebüro'
  )
];
export const letterTemplates = [...shops, ...editorial];

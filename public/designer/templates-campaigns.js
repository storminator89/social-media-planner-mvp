import {template, white, left, right} from './artboard.js';
import {refreshDiscount, nextWeek} from './offers.js';

const butter = '#fff4bf',
  cherry = '#c40b35',
  aqua = '#c0fae4',
  coral = '#fc452c',
  wine = '#4a1523';
const lime = '#edff68',
  ink = '#1d1723',
  linen = '#fffaeb',
  espresso = '#432119';
const micro = {tracking: 0.15, bold: true};
const tight = {tracking: -0.05, leading: 0.92};

// Product ids deliberately match the price editor. Changing the image,
// comparison price or reference price doesn't require editing shapes.
function retailHeader({text, at, banner}, fg, brand) {
  text('brand', brand, at([5, 2, 49, 6], [4, 3, 48, 7]), banner ? 7 : 3.4, fg, 'sans', {...micro, ...left});
  text('week', nextWeek(), at([57, 2, 38, 6], [58, 3, 38, 7]), banner ? 7 : 3.5, fg, 'sans', {
    ...right,
    bold: true
  });
  text('address', '', at([5, 93, 42, 5], [4, 91, 45, 6]), banner ? 5.5 : 3, fg, 'sans', left);
}
function badge(a, fill, color, seal, price, style = 'ellipse') {
  const stamp = {angle: -10, group: 'saving'};
  a.shape('item0-seal', style, fill, seal, {...stamp, square: true});
  a.text('item0-saving', '', price, a.banner ? 14 : a.wide ? 10 : 7.3, color, 'black', {
    ...stamp,
    tracking: -0.065
  });
  refreshDiscount(a.page);
}

export const campaignTemplates = [
  template(
    'scoop',
    'Eiszeit',
    'Gastronomie',
    cherry,
    ({photo, text, shape, label, wide, at, banner}) => {
      shape('pattern', 'checkers', butter, at([-1, 90, 102, 19], [91, -5, 18, 114]), {bleed: true});
      shape('bottom', 'rect', cherry, at([-1, 85, 102, 7], [82, -4, 11, 108]), {bleed: true});
      label('brand', 'PIAZZA GELATO', at([16, 2, 68, 6], [6, 9, 38, 8]), butter, {tracking: 0.24});
      photo('image', 'gelato', at([8, 24, 84, 54], [46, 5, 45, 90], [52, 4, 36, 92]), {
        frame: 'scallop',
        square: true
      });
      text('title', 'Eiszeit', at([4, 6, 92, 25], [2, 18, 45, 32]), wide ? 32 : 27, butter, 'lobster', {
        angle: -6,
        bend: 18,
        tracking: -0.016
      });
      shape('a', 'spark', aqua, at([5, 38, 11, 10], [45, 22, 6, 12]), {square: true});
      shape('b', 'spark', aqua, at([81, 64, 14, 13], [83, 60, 8, 16]), {square: true});
      const sale = {group: 'label', angle: 11};
      shape('label', 'ellipse', aqua, at([68, 27, 26, 13], [33, 54, 18, 17]), sale);
      text('new', 'Neu!', at([69, 27, 24, 13], [34, 54, 16, 17]), banner ? 16 : 9, wine, 'kalam', sale);
      text(
        'flavour',
        'Himbeere & Pistazie',
        at([5, 78, 90, 11], [3, 74, 43, 12]),
        wide ? 7 : 6.7,
        butter,
        'lilitaone'
      );
    },
    {tags: 'Eisdiele Sommer Eiscafé Speisekarte Eis'}
  ),
  template(
    'zest',
    'Limo-Launch',
    'Produkte',
    '#ff5a05',
    ({photo, shape, text, at, wide, banner}) => {
      photo('image', 'soda', at([0, 14, 100, 75], [46, 0, 54, 100]), {bleed: wide});
      shape('top', 'wash', '#ff5a05', at([-1, 11, 102, 19], [38, 0, 17, 100]), {
        angle: 180,
        opacity: wide ? 0 : 1
      });
      shape('base', 'wash', '#922002', at([0, 57, 100, 46], [0, 62, 46, 38]), {opacity: 0.98, bleed: true});
      text('title', 'ZEST!', at([1, 2, 98, 18], [3, 14, 42, 39]), wide ? 45 : 33, linen, 'poster', {
        tracking: -0.03
      });
      if (!wide) shape('plinth', 'rect', '#a42903', [-1, 82, 102, 25], {bleed: true});
      text(
        'flavour',
        'BLUTORANGE',
        at([5, 84, 90, 9], [5, 56, 38, 12]),
        banner ? 13 : 7,
        linen,
        'unbounded',
        {weight: 800, tracking: -0.03}
      );
      text(
        'detail',
        'PRICKELND   /   KALT   /   330 ML',
        at([6, 93, 88, 5], [4, 76, 40, 9]),
        banner ? 6 : 3.2,
        linen,
        'jetbrainsmono',
        {bold: true, tracking: 0.065}
      );
      const mark = {angle: 12, group: 'new'};
      shape('burst', 'burst', lime, at([65, 51, 32, 24], [77, 5, 20, 30]), {...mark, square: true});
      text('launch', 'JETZT\nNEU', at([69, 56, 24, 14], [80, 11, 14, 18]), banner ? 9 : 5.7, ink, 'black', {
        ...mark,
        ...tight
      });
    },
    {tags: 'Limonade Dose Getränk Produktneuheit'}
  ),
  template(
    'sonic',
    'Sound Edition',
    'Produkte',
    '#0a2ebe',
    a => {
      const {at, wide, banner, photo, text, shape} = a;
      photo('item0-photo', 'stereo', at([2, 22, 96, 52], [49, 8, 49, 84]), {square: true, frame: 'oval'});
      shape('fade', 'wash', '#070d45', at([0, 55, 100, 45], [0, 40, 100, 60]), {bleed: true});
      text(
        'brand',
        'ECHO AUDIO®',
        at([6, 3, 50, 5], [4, 5, 30, 7]),
        banner ? 6 : 3.3,
        white,
        'spacegrotesk',
        {...left, ...micro}
      );
      text('title', 'STEREO', at([4, 7, 92, 17], [3, 17, 45, 22]), wide ? 25 : 20, white, 'unbounded', {
        weight: 900,
        ...tight
      });
      text(
        'item0-name',
        'Air 02',
        at([5, 73, 53, 12], [4, 42, 40, 13]),
        wide ? 13 : 10,
        white,
        'spacegrotesk',
        {...left, ...tight, bold: true}
      );
      text(
        'item0-unit',
        'Over-Ear',
        at([5, 85, 52, 7], [4, 56, 40, 8]),
        banner ? 6 : 3.7,
        white,
        'jetbrainsmono',
        left
      );
      text(
        'item0-old',
        '149 €',
        at([61, 72, 33, 7], [4, 67, 13, 12]),
        banner ? 9 : 5.4,
        '#bbcbff',
        'spacegrotesk',
        {strike: true, ...right}
      );
      text(
        'item0-price',
        '99 €',
        at([55, 79, 39, 14], [19, 65, 25, 19]),
        banner ? 21 : 13,
        lime,
        'unbounded',
        {...right, weight: 900, ...tight}
      );
      text('item0-base', '', at([50, 93, 44, 6], [19, 85, 25, 10]), banner ? 5 : 3.1, white, 'sans', right);
      badge(
        a,
        lime,
        '#101733',
        at([68, 21, 28, 21], [70, 6, 23, 30]),
        at([71.5, 27, 21, 9], [73, 14, 17, 14]),
        'burst'
      );
    },
    {tags: 'Technik Angebot Kopfhörer Elektronik Altpreis'}
  ),
  template(
    'sun-oil',
    'Sonnenpflege',
    'Produkte',
    '#f8f2e7',
    a => {
      const {at, wide, banner, photo, text, shape, rule} = a;
      const brown = '#41221a';
      photo('item0-photo', 'serum', at([6, 19, 88, 47], [51, 0, 49, 100]), {
        frame: wide ? 'rect' : 'arch',
        bleed: wide
      });
      text('title', 'Soleil', at([5, 2, 90, 16], [3, 13, 44, 22]), wide ? 24 : 18, brown, 'bodonimoda', {
        tracking: -0.07
      });
      text(
        'item0-name',
        'Botanical Face Oil',
        at([4, 68, 92, 8], [4, 40, 42, 10]),
        banner ? 12 : 6.6,
        brown,
        'cormorantgaramond',
        {weight: 600, tracking: -0.02}
      );
      text(
        'item0-unit',
        'GESICHTSÖL   /   30 ML',
        at([4, 76, 92, 5], [4, 51, 42, 7]),
        banner ? 7 : 2.9,
        brown,
        'josefinsans',
        micro
      );
      rule('rule', brown, wide ? 10 : 19, wide ? 62 : 83, wide ? 30 : 62);
      text('item0-old', '32,00 €', at([11, 85, 32, 8], [6, 66, 16, 10]), banner ? 8 : 4.7, brown, 'sans', {
        strike: true,
        ...right
      });
      text(
        'item0-price',
        '24,00 €',
        at([48, 84, 45, 10], [25, 65, 21, 12]),
        banner ? 13 : 8,
        brown,
        'serif',
        left
      );
      text('item0-base', '800,00 €/l', at([10, 94, 80, 5], [6, 80, 38, 8]), banner ? 5 : 3, brown, 'sans');
      badge(
        a,
        '#72503d',
        linen,
        at([68, 17, 26, 20], [75, 7, 22, 27]),
        at([71, 23, 20, 8], [78, 13.5, 16, 14])
      );
    },
    {tags: 'Beauty Kosmetik Natur Wellness Serum Pflege vorher jetzt'}
  ),
  template(
    'golden',
    'Aperitivo',
    'Gastronomie',
    '#f6e8cd',
    ({at, text, photo, wide, banner, shape, label, inset}) => {
      const fig = '#fc5224';
      photo('drink', 'spritz', at([0, 0, 100, inset ? 58 : 65], [0, 0, 48, 100]), {bleed: true});
      shape('stamp', 'ellipse', fig, at([68, 44, 28, 23], [35, 54, 18, 34]), {square: true});
      text(
        'time',
        '17–20\nUhr',
        at([71, 48, 22, 15], [38, 60, 12, 22]),
        banner ? 10 : 6,
        butter,
        'fraunces',
        {angle: 10, weight: 800, leading: 0.98}
      );
      text('title', 'Aperitivo', at([3, 69, 94, 17], [51, 29, 46, 24]), wide ? 23 : 18, fig, 'youngserif', {
        tracking: -0.057
      });
      text(
        'event',
        'Jeden Freitag auf der Terrasse',
        at([5, 86, 90, 7], [55, 59, 39, 12]),
        banner ? 9 : 4.7,
        espresso,
        'lora',
        {italic: true}
      );
      label('brand', 'BAR LUNA  /  HAFEN 7', at([9, 94, 82, 4], [53, 81, 44, 9]), espresso, {tracking: 0.14});
    },
    {tags: 'Cocktails Restaurant Bar Happy Hour Sundowner Event'}
  ),
  template(
    'tagliatelle',
    'Pasta am Mittag',
    'Gastronomie',
    '#fff7dd',
    ({at, text, photo, shape, wide, banner}) => {
      const red = '#ab2219';
      shape('stripes', 'stripes', '#ffd8bd', [-5, -2, 110, 104], {bleed: true});
      shape('label', 'rect', '#fff7dd', [4, 3, 92, 94], {radius: 2});
      text(
        'brand',
        'TRATTORIA PIA',
        at([15, 6, 70, 6], [6, 14, 41, 8]),
        banner ? 8 : 3.6,
        red,
        'josefinsans',
        micro
      );
      text('title', 'Pasta!', at([5, 11, 90, 18], [4, 22, 46, 29]), wide ? 28 : 20, red, 'lobster', {
        angle: -5,
        tracking: -0.03
      });
      photo('plate', 'pasta', at([9, 29, 82, 48], [49, 10, 43, 80]), {
        frame: 'oval',
        square: true,
        border: 0.009,
        edgeColor: red
      });
      text(
        'meal',
        'Tagliatelle al pomodoro',
        at([9, 79, 82, 8], [6, 55, 41, 12]),
        banner ? 10 : 6.5,
        red,
        'fraunces',
        {weight: 650, tracking: -0.045}
      );
      text(
        'menu',
        'Mo – Fr   /   12–15 Uhr   /   9,50 €',
        at([8, 88, 84, 6], [6, 69, 41, 9]),
        banner ? 7 : 3.65,
        espresso,
        'sans',
        {bold: true}
      );
    },
    {tags: 'Speisekarte Italiener Menü Tagesgericht Gastro Mittagsangebot'}
  ),
  template(
    'ruby',
    'Erdbeerwoche',
    'Vorher & jetzt',
    '#fdf0dc',
    a => {
      const {at, photo, shape, text, wide, banner} = a;
      const green = '#144d3b',
        red = '#bb1231';
      retailHeader(a, green, 'HOFLADEN LINDEN');
      text(
        'title',
        'Zum Anbeißen',
        at([3, 9, 94, 15], [4, 15, 49, 17]),
        wide ? 14 : 12,
        green,
        'youngserif',
        {tracking: -0.05}
      );
      shape('round', 'ellipse', '#f9b9b9', at([7, 24, 86, 38], [51, 15, 44, 67]), {square: true});
      photo('item0-photo', 'berries', at([6, 23, 87, 41], [51, 11, 47, 74]), {fit: 'contain', angle: -8});
      text(
        'item0-name',
        'Erdbeeren',
        at([6, 63, 88, 10], [4, 35, 44, 13]),
        banner ? 16 : 9.1,
        red,
        'fraunces',
        {weight: 850, ...tight}
      );
      text(
        'item0-unit',
        'aus der Region  ·  500 g',
        at([5, 72, 90, 6], [4, 47, 44, 8]),
        banner ? 9 : 4.6,
        green,
        'sans',
        {bold: true}
      );
      text('item0-old', '3,49 €', at([6, 80, 31, 10], [3, 60, 16, 15]), banner ? 12 : 7, red, 'sans', {
        strike: true,
        bold: true
      });
      shape('item0-tag', 'rect', red, at([39, 78, 55, 14], [20, 57, 29, 22]), {radius: 50});
      text(
        'item0-price',
        '2,49 €',
        at([41, 79, 51, 12], [21, 59, 27, 18]),
        banner ? 18 : 12,
        linen,
        'black',
        tight
      );
      text('item0-base', '4,98 €/kg', at([50, 92, 43, 6], [21, 80, 27, 9]), banner ? 7 : 3.9, green);
      badge(a, red, linen, at([68, 28, 28, 21], [76, 12, 20, 30]), at([71, 34, 22, 9], [79, 20, 14, 14]));
    },
    {tags: 'Bauernmarkt Hofladen Supermarkt Obst Saison Erdbeeren'}
  ),
  template(
    'artisan',
    'Brot der Woche',
    'Vorher & jetzt',
    '#2c201a',
    a => {
      const {at, photo, shape, text, wide, banner, rule} = a;
      const gold = '#fab967';
      retailHeader(a, linen, 'BACKSTUBE FRITZ');
      shape('haze', 'haze', '#985332', at([-17, 15, 134, 63], [41, -15, 70, 140]), {bleed: true});
      text('title', 'Ofenfrisch', at([4, 8, 92, 17], [4, 13, 46, 20]), wide ? 19 : 15, gold, 'abrilfatface', {
        tracking: -0.045
      });
      photo('item0-photo', 'bread', at([4, 25, 92, 35], [49, 12, 50, 76]), {fit: 'contain', angle: -7});
      rule('bar', gold, wide ? 6 : 7, wide ? 36 : 61, wide ? 42 : 86);
      text(
        'item0-name',
        'Bauernlaib',
        at([6, 62, 88, 9], [3, 37, 48, 12]),
        banner ? 12 : 7.9,
        linen,
        'lora',
        {weight: 600, tracking: -0.035}
      );
      text(
        'item0-unit',
        'ROGGENSAUERTEIG  /  750 G',
        at([7, 72, 86, 5], [3, 49, 48, 6]),
        banner ? 7 : 3.3,
        gold,
        'sans',
        {tracking: 0.1, bold: true}
      );
      text('item0-old', '4,90 €', at([7, 79, 33, 11], [4, 62, 17, 15]), banner ? 14 : 7.5, linen, 'sans', {
        strike: true,
        bold: true
      });
      shape('item0-tag', 'rect', gold, at([41, 77, 53, 15], [22, 59, 27, 20]), {radius: 8});
      text(
        'item0-price',
        '3,90 €',
        at([42, 77, 51, 15], [23, 59, 25, 20]),
        banner ? 19 : 12.4,
        espresso,
        'youngserif',
        tight
      );
      text('item0-base', '5,20 €/kg', at([49, 92, 45, 6], [21, 80, 29, 9]), banner ? 7 : 3.7, linen);
      badge(
        a,
        gold,
        espresso,
        at([68, 26, 27, 21], [77, 14, 20, 30]),
        at([71, 32, 21, 9], [80, 22, 14, 14]),
        'burst'
      );
    },
    {tags: 'Bäckerei Brot Bäcker Lebensmittel Backwaren Aktion Wochenangebot'}
  )
];

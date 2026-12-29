import {template, white, left, right} from './artboard.js';
import {nextWeek, refreshDiscount} from './offers.js';
import {picturePresets} from './photo-presets.js';

const dark = '#1a1820',
  cream = '#fff4d8';
const lift = picturePresets.shadow.soft[1],
  sticker = picturePresets.shadow.sticker[1];
const bold = {weight: 800, tracking: -0.045};
const title = {tracking: -0.045, leading: 0.98};
function shopHeader({text, at, banner}, name, color) {
  const size = banner ? 6 : 3.4;
  text('brand', name, at([5, 2, 52, 6], [4, 2, 51, 7]), size, color, 'spacegrotesk', {
    ...left,
    bold: true,
    tracking: 0.065
  });
  text('week', nextWeek(), at([57, 2, 38, 6], [57, 2, 39, 7]), size, color, 'spacegrotesk', {
    ...right,
    bold: true
  });
  text('address', '', at([5, 94, 46, 5], [4, 91, 41, 7]), banner ? 5 : 3, color, 'sans', left);
}
function details(a, product, fg, accent = fg, type = 'unbounded') {
  const {text, at, wide, banner} = a;
  const [name, unit, old, price, base = ''] = product;
  text('item0-name', name, at([5, 74, 51, 10], [4, 43, 43, 12]), wide ? 10 : 7.7, fg, 'spacegrotesk', {
    ...bold,
    ...left,
    leading: 0.93
  });
  text('item0-unit', unit, at([5, 84, 53, 8], [4, 55, 43, 9]), banner ? 6 : 3.9, fg, 'spacegrotesk', left);
  text('item0-old', old, at([66, 71, 29, 7], [4, 67, 13, 14]), banner ? 9 : 5.2, fg, 'sans', {
    strike: true,
    ...right
  });
  text('item0-price', price, at([58, 77, 37, 15], [18, 63, 29, 22]), wide ? 18 : 11.5, accent, type, {
    ...right,
    ...title,
    weight: type === 'unbounded' ? 850 : 700
  });
  text('item0-base', base, at([53, 92, 42, 7], [11, 85, 36, 6]), banner ? 5 : 3.3, fg, 'sans', right);
}
function saleSeal(a, bg, fg, style = 'burst') {
  const {at, shape, text, wide, banner} = a;
  const stamp = {angle: -10, group: 'saving'};
  shape('item0-seal', style, bg, at([70, 25, 26, 21], [74, 10, 23, 29]), {...stamp, square: true});
  text(
    'item0-saving',
    '',
    at([73.5, 31.7, 19, 7.6], [77, 18, 17, 13]),
    banner ? 14 : wide ? 9 : 6,
    fg,
    'black',
    {...stamp, tracking: -0.055}
  );
  refreshDiscount(a.page);
}

export const studioTemplates = [
  template(
    'smash',
    'Burger des Tages',
    'Gastronomie',
    '#cb281b',
    a => {
      const {at, wide, text, photo, shape} = a;
      const lemon = '#fff15d';
      shape('paper', 'checkers', cream, at([0, 47, 100, 10], [47, 41, 58, 18]), {
        bleed: true,
        angle: -5,
        opacity: 0.9
      });
      shopHeader(a, 'BUNS & CO.', cream);
      text('title', 'SMASH!', at([4, 6, 92, 24], [3, 12, 43, 29]), wide ? 29 : 25, lemon, 'poster', {
        ...title,
        angle: -3
      });
      photo('item0-photo', 'burger', at([4, 29, 89, 44], [47, 15, 51, 73]), {
        ...sticker,
        shadowWidth: 0.2,
        fit: 'contain',
        angle: -6
      });
      details(a, ['Cheeseburger', 'mit Cheddar', '9,90 €', '6,90 €'], cream, lemon);
      saleSeal(a, lemon, '#a81c11');
    },
    {tags: 'Gastro Speisekarte Restaurant Imbiss Menü Rabatt Angebot Cheeseburger'}
  ),
  template(
    'morning',
    'Frisch aus dem Ofen',
    'Angebote',
    '#f8e9d8',
    a => {
      const {at, wide, shape, text, photo, rule} = a,
        brown = '#502719';
      shape('sunrise', 'ellipse', '#eca16c', at([14, 25, 72, 48], [55, 14, 39, 73]), {square: true});
      shopHeader(a, 'STADTBÄCKEREI', brown);
      text('title', 'Ofenfrisch', at([3, 9, 94, 17], [3, 16, 44, 21]), wide ? 19 : 18, brown, 'bodonimoda', {
        weight: 700,
        ...title
      });
      photo('item0-photo', 'butterroll', at([1, 23, 98, 51], [49, 11, 49, 80]), {
        angle: 12,
        fit: 'contain',
        ...lift,
        shadowOpacity: 0.52,
        shadowColor: '#671f0c',
        shadowAngle: 85,
        shadowBlur: 0.32
      });
      rule('border-line', brown, wide ? 4 : 5, wide ? 39 : 73, wide ? 42 : 52);
      details(a, ['Buttercroissant', 'je Stück', '1,89 €', '1,29 €'], brown, brown, 'fraunces');
      saleSeal(a, brown, cream, 'ellipse');
    },
    {tags: 'Bäcker Frühstück Croissant Gebäck Theke Alter Preis Neuer Preis'}
  ),
  template(
    'pink-shake',
    'Berry Bar',
    'Gastronomie',
    '#ffc9d9',
    a => {
      const {at, wide, text, shape, photo} = a,
        wine = '#8c0639',
        green = '#d8fb65';
      shape('halo', 'flower', green, at([4, 18, 92, 61], [50, 8, 47, 86]), {square: true, angle: 9});
      shopHeader(a, 'CAFÉ FRIDA', wine);
      text('title', 'Berry Bar', at([4, 6, 92, 21], [2, 13, 47, 25]), wide ? 23 : 21, wine, 'lobster', {
        angle: -6,
        tracking: -0.035
      });
      photo('item0-photo', 'smoothie', at([8, 24, 84, 48], [45, 9, 58, 84]), {
        angle: 10,
        fit: 'contain',
        ...picturePresets.shadow.print[1],
        shadowColor: wine,
        shadowDistance: 0.19,
        shadowWidth: 0.05
      });
      shape('spark-one', 'spark', white, at([19, 30, 11, 11], [55, 25, 6, 12]), {square: true});
      shape('spark-two', 'spark', white, at([71, 53, 14, 13], [85, 65, 8, 16]), {square: true});
      details(a, ['Erdbeer-Latte', '400 ml', '5,90 €', '4,50 €', '11,25 €/l'], wine);
      saleSeal(a, wine, white, 'ellipse');
    },
    {tags: 'Kaffee Erdbeeren To Go Café Getränk Drink Erdbeer Milchshake'}
  ),
  template(
    'fruit-pick',
    'Obst der Woche',
    'Angebote',
    '#113f37',
    a => {
      const {at, wide, text, photo, shape} = a,
        lime = '#edff8b';
      shopHeader(a, 'MARKTHALLE', lime);
      text('title', 'MANGO', at([3, 8, 94, 22], [3, 14, 45, 24]), wide ? 25 : 23, lime, 'leaguespartan', {
        weight: 900,
        ...title
      });
      shape('waves', 'orbit', lime, at([-6, 27, 112, 44], [48, 16, 56, 70]), {angle: -14, opacity: 0.42});
      photo('item0-photo', 'mango', at([8, 23, 84, 50], [46, 13, 54, 83]), {
        fit: 'contain',
        ...lift,
        shadowColor: '#001f1f',
        shadowDistance: 0.27,
        shadowOpacity: 0.9,
        shadowBlur: 0.35,
        angle: -9
      });
      details(a, ['Mango', 'je Stück', '2,49 €', '1,49 €'], cream, lime);
      saleSeal(a, '#ffb033', dark);
    },
    {tags: 'Supermarkt Obst Frucht Marktstand Mango Verkauf Sonderangebot Wochenangebot'}
  ),
  template(
    'open-mic',
    'Open Mic',
    'Events',
    '#201045',
    ({full, text, at, wide, label, shape, banner}) => {
      const yellow = '#fff895';
      full('hero', 'speaker', {
        ...picturePresets.duo.pop[1],
        zoom: 1.04,
        panX: 0.31,
        ...picturePresets.shade.south[1],
        shadeColor: '#260549',
        shadeDepth: 0.61,
        shadeAmount: 0.95
      });
      label('brand', 'BÜHNE  /  08', at([5, 3, 44, 6], [4, 4, 36, 9]), yellow, left);
      label('date', 'FREITAG  ·  20 UHR', at([49, 3, 46, 6], [57, 4, 39, 9]), yellow, right);
      text(
        'title',
        'OPEN',
        at([3, 48, 68, 24], [3, 23, 46, 33], [3, 16, 30, 36]),
        wide ? 36 : 28,
        yellow,
        'poster',
        {...left, ...title}
      );
      text(
        'second',
        'MIC',
        at([3, 69, 55, 24], [3, 53, 46, 33], [3, 48, 30, 36]),
        wide ? 36 : 28,
        yellow,
        'poster',
        {...left, ...title}
      );
      shape('star', 'spark', yellow, at([69, 70, 21, 16], [78, 60, 14, 19]), {square: true});
      text(
        'note',
        'EINTRITT FREI',
        at([47, 88, 48, 8], [50, 82, 46, 10]),
        banner ? 8 : 4.3,
        yellow,
        'spacegrotesk',
        {...right, bold: true}
      );
    },
    {tags: 'Bühne Lesung Konzert Live Party Veranstaltung Duotone'}
  ),
  template(
    'seaside',
    'Küstenzeit',
    'Lifestyle',
    '#00677a',
    ({at, wide, full, label, text, banner}) => {
      full('scene', 'coast', {
        ...picturePresets.shade.south[1],
        shadeColor: '#001e29',
        shadeAngle: wide ? 166 : 90,
        shadeDepth: wide ? 0.73 : 0.62
      });
      label('brand', 'AUSZEITEN', at([5, 3, 67, 5], [4, 6, 57, 8]), cream, left);
      label('volume', '№ 07', at([72, 3, 23, 5], [79, 6, 17, 8]), cream, right);
      text('title', 'Küstenzeit', at([4, 61, 92, 20], [3, 42, 70, 28]), wide ? 24 : 18, cream, 'fraunces', {
        ...left,
        weight: 570,
        ...title
      });
      text(
        'note',
        'Drei Tage am Atlantik',
        at([6, 82, 87, 10], [4, 70, 78, 15]),
        banner ? 9 : 5.8,
        cream,
        'spacegrotesk',
        left
      );
    },
    {tags: 'Reiseblog Fotografie Reise Urlaub Magazin Küste Reisebüro'}
  ),
  template(
    'summer-club',
    'Sommerclub',
    'Events',
    '#b3ffd9',
    ({at, wide, shape, photo, text, label}) => {
      const blue = '#102bb8';
      photo('hero', 'beach', at([8, 29, 84, 55], [51, 7, 44, 86]), {
        frame: 'ticket',
        ...picturePresets.duo.sour[1],
        duoLow: blue,
        duoHigh: '#edffb2',
        ...picturePresets.shadow.block[1],
        shadowDistance: 0.16,
        shadowColor: blue,
        angle: -3
      });
      text('title', 'SOMMER', at([3, 2, 94, 19], [3, 8, 45, 26]), wide ? 28 : 20, blue, 'unbounded', {
        ...bold,
        weight: 950
      });
      text('subtitle', 'Club', at([19, 13, 65, 21], [8, 29, 37, 27]), wide ? 26 : 21, '#ff5721', 'pacifico', {
        angle: -7,
        tracking: -0.045
      });
      shape('spark', 'spark', '#ff5721', at([69, 67, 23, 19], [46, 34, 11, 21]), {square: true});
      label('place', 'STADTSTRAND', at([5, 89, 55, 7], [4, 74, 45, 10]), blue, left);
      label('date', '12 JULI  /  15 H', at([58, 89, 37, 7], [4, 62, 43, 9]), blue, wide ? left : right);
    },
    {tags: 'Event Musik Festival Strand Sommerevent Strandbar Tickets'}
  ),
  template(
    'trunk-show',
    'Form & Farbe',
    'Business',
    '#f1ebe2',
    ({at, wide, shape, text, photo, label, banner}) => {
      const forest = '#222e28',
        red = '#bc482a';
      label('brand', 'WERKRAUM', at([5, 3, 45, 6], [4, 4, 35, 7]), forest, left);
      label('date', '20. APRIL', at([51, 3, 44, 6], [60, 4, 36, 7]), forest, right);
      photo('hero', 'clay', at([10, 12, 80, 54], [55, 15, 40, 77]), {
        frame: 'arch',
        ...lift,
        shadowDistance: 0.16,
        shadowBlur: 0.6,
        shadowOpacity: 0.27
      });
      shape('seal', 'ellipse', red, at([62, 49, 32, 25], [44, 41, 19, 33]), {square: true});
      text(
        'sticker',
        'OFFENES\nATELIER',
        at([66, 56, 24, 11], [46, 48, 15, 19]),
        wide ? 6 : 3.8,
        cream,
        'spacegrotesk',
        {angle: -12, bold: true, leading: 1.05}
      );
      text('title', 'Form & Farbe', at([4, 72, 92, 14], [3, 29, 45, 24]), wide ? 16 : 13, forest, 'serif', {
        ...title,
        ...left
      });
      text(
        'note',
        'Keramik aus der Nachbarschaft',
        at([5, 87, 91, 8], [4, 56, 38, 12]),
        banner ? 6 : 4,
        forest,
        'spacegrotesk',
        left
      );
    },
    {tags: 'Keramik Künstler Workshop Eröffnung Handwerk Kunsthandel Ausstellung'}
  )
];

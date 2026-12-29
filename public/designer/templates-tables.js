import {template, white, left, right, citrus} from './artboard.js';
const vanilla = '#fff4d6',
  berry = '#9f142a',
  dark = '#16132b',
  cream = '#fff9eb';
function menu(id, name, bg, draw, tags) {
  return template('table-' + id, name, 'Tabellen', bg, draw, {tags: 'Tabelle Daten Excel Liste ' + tags});
}
export const tableTemplates = [
  menu(
    'market',
    'Marktpreise',
    '#17442e',
    ({text, label, shape, photo, chart, at, banner}) => {
      const lime = '#e3fa94';
      label('brand', 'MARKT AM PARK', at([5, 4, 50, 5], [4, 6, 42, 8]), cream, left);
      label('date', 'KW  23', at([65, 4, 30, 5], [69, 6, 27, 8]), cream, right);
      text('title', 'Frisch', at([4, 10, 54, 15], [3, 15, 37, 21]), banner ? 24 : 19, lime, 'fraunces', {
        bold: true,
        tracking: -0.067,
        ...left
      });
      text('sub', 'vom Feld.', at([4, 24, 56, 15], [3, 35, 39, 22]), banner ? 25 : 16, cream, 'fraunces', {
        bold: true,
        tracking: -0.071,
        ...left
      });
      const sun = at([63, 11, 33, 26], [19, 58, 20, 29]);
      shape('circle', 'ellipse', lime, sun, {square: true});
      photo('hero', 'tomato', at([60, 9, 39, 29], [15, 54, 24, 35]), {fit: 'contain', angle: -13});
      chart('deals', at([4, 42, 92, 47], [45, 20, 52, 68]), {
        chart: 'table',
        cells: [
          ['Artikel', 'Bisher', 'Jetzt'],
          ['Tomaten · 1 kg', '3,49 €', '2,49 €'],
          ['Gurke · Stück', '1,29 €', '0,89 €'],
          ['Äpfel · 1 kg', '2,99 €', '1,99 €'],
          ['Paprika · 1 kg', '4,99 €', '3,49 €']
        ],
        font: 'sans',
        ink: '#16452f',
        paper: cream,
        swatches: ['#17442e', lime, '#ee6543', '#fcd98a', '#62b984', '#833015'],
        emphasis: 1,
        tableStyle: 'lines',
        labelScale: 1.04
      });
      label(
        'terms',
        '03. – 08. JUNI   /   SOLANGE DER VORRAT REICHT',
        at([5, 91, 90, 6], [4, 90, 92, 7]),
        cream
      );
    },
    'Supermarkt Angebote Preisvergleich Obst Gemüse Wochenangebote Prospekt alter Preis neuer Preis'
  ),
  menu(
    'lunch',
    'Wochenkarte',
    '#ffefce',
    ({text, label, photo, chart, at, wide, banner, rule}) => {
      const red = '#9b211b';
      photo('hero', 'pasta', at([5, 4, 90, 29], [3, 6, 38, 88]), {panY: 0.56, radius: 7});
      label('kicker', 'BISTRO  /  MITTAGSTISCH', at([6, 35, 88, 5], [45, 7, 52, 8]), red);
      text(
        'title',
        'Buon appetito!',
        at([4, 40, 92, 13], [44, 16, 53, 19]),
        banner ? 18 : 11.8,
        red,
        'fraunces',
        {italic: true, tracking: -0.047}
      );
      rule('border', red, wide ? 45 : 5, wide ? 36 : 54, wide ? 51 : 90);
      chart('menu', at([5, 55, 90, 34], [45, 38, 51, 43]), {
        chart: 'table',
        cells: [
          ['Tag', 'Mittagstisch', 'Preis'],
          ['Mo', 'Rigatoni al forno', '9,50 €'],
          ['Di', 'Pizza Margherita', '8,90 €'],
          ['Mi', 'Ravioli mit Salbei', '9,90 €'],
          ['Do', 'Risotto mit Pilzen', '9,50 €'],
          ['Fr', 'Lasagne', '10,50 €']
        ],
        ink: red,
        paper: 'transparent',
        legend: false,
        tableStyle: 'lines',
        labelScale: 1.18
      });
      label('hours', 'MO – FR    /    11:30 BIS 14:30 UHR', at([5, 91, 90, 5], [45, 83, 51, 9]), red);
    },
    'Restaurant Küche Gastronomie Speisekarte Lunch Menü Wochenplan'
  ),
  menu(
    'open',
    'Öffnungszeiten',
    '#fdf2d5',
    ({text, label, shape, photo, chart, at, banner}) => {
      const violet = '#4c2686';
      label('brand', 'CAFÉ  —  N° 08', at([6, 4, 88, 6], [3, 5, 44, 8]), violet);
      text('title', 'Kaffeezeit', at([3, 10, 94, 15], [2, 14, 46, 22]), banner ? 24 : 16, violet, 'serif', {
        italic: true,
        tracking: -0.047
      });
      const box = at([15, 27, 70, 37], [5, 37, 39, 56]);
      photo('hero', 'coffee', box, {frame: 'arch', panY: 0.48});
      const sticker = at([67, 25, 24, 20], [33, 31, 16, 30]);
      shape('seal', 'burst', '#ffc256', sticker, {group: 'open', square: true, angle: 16});
      text('note', 'Neu!', sticker, banner ? 12 : 7, violet, 'hand', {group: 'open', angle: 11});
      chart('times', at([7, 67, 86, 22], [51, 19, 45, 60]), {
        chart: 'table',
        cells: [
          ['Tag', 'Öffnungszeit'],
          ['Mo – Fr', '08 – 18 Uhr'],
          ['Samstag', '09 – 19 Uhr'],
          ['Sonntag', '09 – 16 Uhr']
        ],
        ink: violet,
        paper: 'transparent',
        legend: false,
        tableStyle: 'lines',
        labelScale: 1.21
      });
      label('address', 'KIRCHPLATZ  8    /    HAMBURG', at([5, 91, 90, 5], [51, 82, 45, 8]), violet);
    },
    'Café Kaffee Uhrzeit Stunden Öffnung Geschäftszeiten Zeiten Geschäft'
  ),
  menu(
    'club',
    'Lauftreff',
    '#2546e7',
    ({text, label, shape, photo, chart, at, banner}) => {
      label('brand', 'WESTSIDE   /   RUN CLUB', at([6, 3, 88, 6], [4, 5, 46, 8]), white, left);
      text('title', 'RUN WITH US', at([4, 9, 92, 19], [3, 13, 44, 24]), banner ? 26 : 21, citrus, 'poster', {
        tracking: -0.015,
        ...left
      });
      photo('hero', 'sprint', at([5, 30, 90, 31], [3, 38, 42, 53]), {panY: 0.54, radius: 9});
      const strip = at([39, 55, 54, 8], [17, 81, 27, 12]);
      shape('tape', 'rect', citrus, strip, {group: 'tag', angle: -5});
      text('tag', 'ALLE LEVEL', strip, banner ? 8.2 : 4.7, dark, 'mono', {
        bold: true,
        tracking: 0.062,
        group: 'tag',
        angle: -5
      });
      chart('dates', at([6, 68, 88, 24], [49, 19, 47, 63]), {
        chart: 'table',
        cells: [
          ['Tag', 'Gruppe', 'Treffpunkt'],
          ['Di  18:30', '5 km', 'Stadtpark'],
          ['Do  19:00', '8 km', 'Rathaus'],
          ['So  09:00', '12 km', 'Alte Brücke']
        ],
        ink: white,
        paper: 'transparent',
        legend: true,
        tableStyle: 'lines',
        swatches: [citrus, '#ffb08d', '#acadef', '#112970', '#fac364', white]
      });
    },
    'Sport Kursplan Fitness Training Team Termine Woche Sportverein'
  ),
  menu(
    'salon',
    'Studio-Preisliste',
    '#fbe9ef',
    ({text, label, photo, chart, at, banner}) => {
      const raisin = '#50202d';
      label('brand', 'ATELIER  /  LOU', at([5, 3, 90, 6], [44, 10, 52, 9]), raisin);
      photo('hero', 'bloom', at([6, 11, 88, 27], [4, 6, 36, 88]), {panY: 0.38});
      text(
        'title',
        'Preisliste',
        at([6, 40, 88, 15], [43, 19, 55, 21]),
        banner ? 22 : 14,
        raisin,
        'bodonimoda',
        {italic: true, tracking: -0.06}
      );
      chart('prices', at([6, 57, 88, 31], [46, 44, 48, 38]), {
        chart: 'table',
        cells: [
          ['Leistung', 'ab'],
          ['Schneiden & Styling', '48 €'],
          ['Intensivpflege', '25 €'],
          ['Farbe & Gloss', '65 €'],
          ['Hochsteckfrisur', '55 €']
        ],
        font: 'manrope',
        ink: raisin,
        paper: 'transparent',
        legend: false,
        tableStyle: 'lines',
        labelScale: 1.19
      });
      label('period', 'AB MÄRZ   /   TERMINE NACH VEREINBARUNG', at([5, 91, 90, 6], [44, 86, 51, 8]), raisin);
    },
    'Friseur Salon Hair Kosmetik Preise Service Leistung Preistafel'
  ),
  menu(
    'music',
    'Festivalprogramm',
    dark,
    ({text, label, photo, chart, at, banner}) => {
      const melon = '#ff8348',
        periwinkle = '#c1abff';
      label('brand', 'HAFEN  /  OPEN AIR', at([5, 3, 90, 6], [4, 6, 40, 9]), periwinkle, left);
      label('date', '06   /   07', at([60, 3, 35, 6], [62, 6, 34, 9]), white, right);
      text('title', 'LINE UP', at([3, 9, 94, 20], [4, 18, 40, 24]), banner ? 27 : 23, melon, 'black', {
        tracking: -0.069,
        ...left
      });
      photo('hero', 'beats', at([4, 31, 92, 28], [4, 45, 38, 48]), {filter: 'noir', panY: 0.32});
      chart('times', at([4, 62, 92, 34], [46, 19, 50, 74]), {
        chart: 'table',
        cells: [
          ['Zeit', 'Act', 'Bühne'],
          ['16:00', 'Studio West', 'Wiese'],
          ['18:00', 'Mona & Lou', 'Hafen'],
          ['20:30', 'Der Funk', 'Hafen'],
          ['23:00', 'Nachtzug', 'Club']
        ],
        ink: white,
        paper: 'transparent',
        emphasis: 3,
        legend: true,
        swatches: [periwinkle, melon, '#08c7a2', '#84f1af', '#c72364', white],
        tableStyle: 'cards',
        labelScale: 1.2
      });
    },
    'Timetable Party Lineup Konzert Events Zeitplan Programm Bühne'
  ),
  menu(
    'plans',
    'Tarifvergleich',
    '#ebf1ff',
    ({text, label, photo, chart, at, banner}) => {
      const navy = '#0a2355',
        blue = '#2356e1';
      label('brand', 'KLANG  /  ABO', at([5, 4, 59, 5], [4, 8, 36, 7]), blue, left);
      text('title', 'Dein Sound.', at([4, 11, 58, 17], [3, 17, 42, 22]), banner ? 22 : 16, navy, 'sans', {
        bold: true,
        tracking: -0.073,
        ...left
      });
      text('subtitle', 'Dein Tarif.', at([4, 25, 56, 16], [3, 35, 41, 20]), banner ? 22 : 16, blue, 'sans', {
        bold: true,
        tracking: -0.073,
        ...left
      });
      photo('hero', 'headphones', at([65, 3, 33, 39], [3, 56, 35, 38]), {fit: 'contain', angle: 12});
      chart('rates', at([4, 47, 92, 42], [45, 12, 52, 69]), {
        chart: 'table',
        cells: [
          ['Im Monat', 'Solo', 'Familie'],
          ['Profile', '1', '5'],
          ['Downloads', 'Ja', 'Ja'],
          ['Hörbücher', '5 Std.', '20 Std.'],
          ['Preis', '6,99 €', '12,99 €']
        ],
        paper: white,
        ink: navy,
        font: 'inter',
        emphasis: 4,
        tableStyle: 'box',
        swatches: [navy, '#bddaff', blue, vanilla, berry, white]
      });
      label('cta', 'JEDERZEIT  MONATLICH  KÜNDBAR', at([5, 91, 90, 5], [46, 85, 50, 8]), blue);
    },
    'Vergleich Produktvergleich Monatsabo Musik Kosten Abonnements Tarife'
  )
];

import {template, white, left, right, citrus} from './artboard.js';
const dark = '#18132a',
  cream = '#fff6d8',
  pink = '#f9b9cd',
  ice = '#e4e6ff';
function trend(id, title, bg, draw, tags) {
  return template('chart-' + id, title, 'Diagramme', bg, draw, {
    tags: 'Diagramm Infografik Statistik Daten Zahlen Excel ' + tags
  });
}
export const chartTemplates = [
  trend(
    'scoop',
    'Eure Eissorten',
    '#ffd6e5',
    ({chart, text, label, shape, photo, at, banner}) => {
      const plum = '#5e143e';
      label('brand', 'GELATO   /   LA ROSA', at([6, 4, 74, 6], [4, 6, 40, 9]), plum, left);
      text('title', 'Euer', at([5, 12, 57, 15], [3, 15, 37, 23]), banner ? 23 : 19, plum, 'fraunces', {
        bold: true,
        tracking: -0.072,
        ...left
      });
      text('sub', 'Liebling', at([5, 26, 52, 18], [3, 34, 33, 23]), banner ? 24 : 17, plum, 'fraunces', {
        bold: true,
        tracking: -0.071,
        ...left
      });
      shape('circle', 'burst', cream, at([59, 4, 41, 37], [21, 54, 25, 45]), {square: true, angle: -11});
      photo('hero', 'gelato', at([65, 6, 31, 32], [26, 59, 17, 35]), {frame: 'arch', panY: 0.34, angle: 10});
      chart('poll', at([4, 47, 92, 42], [48, 12, 48, 76]), {
        chart: 'ring',
        cells: [
          ['Sorte', 'Stimmen'],
          ['Pistazie', '86'],
          ['Erdbeere', '72'],
          ['Mango', '61'],
          ['Zitrone', '31']
        ],
        paper: cream,
        ink: plum,
        swatches: ['#42754f', '#ce2756', '#ed8527', '#e4c645', '#6633b1', '#2c536d'],
        labelScale: 1.04
      });
      label('footer', 'SOMMERUMFRAGE   /   JUNI', at([5, 91, 90, 6], [4, 77, 22, 15]), plum, left);
    },
    'Ring Eis Eisdiele Umfrage Geschmack Lieblingssorte Sommer Voting Ergebnis'
  ),
  trend(
    'audience',
    'Wo ihr zuhört',
    '#141024',
    ({chart, text, label, photo, at, banner}) => {
      const mint = '#5afab3';
      photo('hero', 'headphones', at([57, 2, 40, 41], [25, 54, 19, 40]), {fit: 'contain', angle: 18});
      label('brand', 'PODCAST   /   STEREO', at([5, 4, 51, 6], [4, 8, 42, 8]), ice, left);
      text('title', 'WO IHR', at([4, 12, 48, 15], [4, 18, 42, 24]), banner ? 26 : 19, white, 'poster', {
        tracking: -0.03,
        ...left
      });
      text('sub', 'ZUHÖRT', at([4, 27, 49, 16], [4, 41, 35, 21]), banner ? 26 : 19, mint, 'poster', {
        tracking: -0.03,
        ...left
      });
      chart('mix', at([5, 44, 90, 44], [48, 9, 49, 81]), {
        chart: 'pie',
        cells: [
          ['Ort', 'Anteil'],
          ['Unterwegs', '45 %'],
          ['Zu Hause', '31 %'],
          ['Beim Sport', '16 %'],
          ['Im Büro', '8 %']
        ],
        paper: 'transparent',
        ink: white,
        swatches: [mint, '#a394ff', '#fc92c5', '#ffc57e', white, '#289779']
      });
      label('footer', 'HÖRERUMFRAGE   /   FOLGE 52', at([5, 91, 90, 6], [4, 76, 19, 17]), ice, left);
    },
    'Kreis Kuchendiagramm Podcast Hörer Community Umfrage Musik Ton Audio'
  ),
  trend(
    'market',
    'Woher es kommt',
    '#e8f4bd',
    ({chart, text, label, photo, at, banner, wide}) => {
      const pine = '#143d28';
      label(
        'brand',
        'MARKT AM PARK    /    FRISCHE',
        at([4, 4, 92, 6], [4, 7, 40, 8]),
        pine,
        wide ? left : {}
      );
      text('title', 'Unser Obst', at([4, 12, 92, 16], [3, 16, 39, 20]), banner ? 21 : 17, pine, 'fraunces', {
        bold: true,
        tracking: -0.066,
        ...(wide ? left : {})
      });
      text(
        'sub',
        'Woher kommt es?',
        at([6, 27, 88, 7], [4, 37, 40, 13]),
        banner ? 11 : 6,
        pine,
        'sans',
        wide ? left : {}
      );
      const fruit = [
        ['apple', [-4, 36, 39, 21], [0, 52, 16, 37]],
        ['grapes', [23, 34, 32, 23], [12, 51, 14, 39]],
        ['orange', [43, 33, 37, 23], [20, 52, 15, 38]],
        ['banana', [66, 32, 35, 25], [31, 50, 14, 40]]
      ];
      for (const [name, box, landscape] of fruit) photo(name, name, at(box, landscape), {fit: 'contain'});
      chart('split', at([5, 57, 90, 31], [46, 14, 50, 66]), {
        chart: 'stack',
        cells: [
          ['Herkunft', 'Anteil'],
          ['Aus der Region', '55 %'],
          ['Übrige EU', '30 %'],
          ['Außerhalb EU', '15 %']
        ],
        paper: '#fffdef',
        ink: pine,
        swatches: ['#187551', '#ffae38', '#9060ac', '#573a20', '#941b3d', white],
        labelScale: 1.13
      });
      label('footer', 'ANTEIL NACH GEWICHT    /    JUNI', at([6, 90, 88, 6], [47, 83, 48, 8]), pine);
    },
    'Herkunft Regional Ernte Obst Einkauf Supermarkt Anteile Prozent Vergleich'
  ),
  trend(
    'hit',
    'Bestseller',
    '#fd622b',
    ({chart, text, label, photo, shape, at, banner}) => {
      label('brand', 'BURGER   /   CLUB', at([5, 3, 69, 6], [4, 4, 42, 10]), dark, left);
      text('title', 'TOP 4', at([4, 10, 51, 23], [3, 13, 39, 29]), banner ? 31 : 23, cream, 'black', {
        tracking: -0.09,
        ...left
      });
      text('sub', 'EURE BESTSELLER', at([5, 32, 53, 8], [4, 43, 38, 10]), banner ? 8 : 5.2, dark, 'sans', {
        bold: true,
        ...left
      });
      shape('shadow', 'ellipse', dark, at([63, 33, 28, 5], [12, 83, 20, 8]), {opacity: 0.33});
      photo('hero', 'burger', at([57, 2, 43, 38], [10, 54, 24, 39]), {fit: 'contain', angle: 8});
      chart('top', at([4, 43, 92, 45], [46, 8, 51, 80]), {
        chart: 'bars',
        cells: [
          ['Burger', 'Bestellungen'],
          ['Smash', '286'],
          ['Classic', '220'],
          ['Veggie', '184'],
          ['BBQ', '165']
        ],
        paper: dark,
        ink: cream,
        font: 'sans',
        swatches: [cream, '#f8ee61', '#c3ddff', '#fa905f', white, pink],
        legend: false,
        emphasis: 1,
        labelScale: 1.22
      });
      label('footer', 'BESTELLUNGEN  /  MAI', at([5, 91, 90, 6], [48, 90, 47, 7]), dark, right);
    },
    'Ranking Top Restaurant Verkauf Balken Burger Imbiss Lieferdienst Bestellungen'
  ),
  trend(
    'climb',
    'Gipfelbuch',
    '#ffeacd',
    ({chart, text, label, photo, shape, at, banner}) => {
      const sky = '#1a3e4d';
      label('brand', 'KLUB   /   HÖHENLUFT', at([5, 3, 90, 6], [4, 5, 39, 9]), sky, left);
      photo('hero', 'hike', at([5, 11, 90, 28], [4, 16, 39, 76]), {panY: 0.38});
      text('title', 'Hoch hinaus.', at([4, 40, 92, 14], [46, 11, 51, 21]), banner ? 22 : 14, sky, 'serif', {
        italic: true,
        tracking: -0.04,
        ...left
      });
      chart('km', at([5, 56, 90, 32], [47, 37, 49, 41]), {
        chart: 'area',
        cells: [
          ['Monat', 'Höhenmeter'],
          ['Mai', '320 m'],
          ['Jun', '480 m'],
          ['Jul', '365 m'],
          ['Aug', '650 m'],
          ['Sep', '790 m']
        ],
        legend: false,
        paper: 'transparent',
        ink: sky,
        swatches: ['#076445', '#5e68cc', '#a9ce56', '#cc4c1a', white, sky],
        labelScale: 1.23
      });
      shape('hairline', 'line', sky, at([5, 90, 90, 0.32], [47, 82, 49, 0.55]));
      label('footer', 'HÖHENMETER   /   MAI BIS SEPTEMBER', at([5, 91, 90, 6], [47, 84, 49, 8]), sky, left);
    },
    'Natur Wandern Sport Fortschritt Tracking Mitglieder Fläche Statistik'
  ),
  trend(
    'growth',
    'Unser Wachstum',
    '#202bc9',
    ({chart, text, label, shape, at, banner, wide}) => {
      label('brand', 'KOLLEKTIV  /  STUDIO', at([6, 4, 88, 5], [4, 7, 39, 8]), ice, left);
      text('title', 'Mehr von', at([4, 10, 92, 15], [3, 18, 40, 21]), banner ? 21 : 17, white, 'sans', {
        bold: true,
        tracking: -0.07,
        ...left
      });
      text('sub', 'euch.', at([4, 24, 66, 15], [3, 37, 40, 22]), banner ? 23 : 17, white, 'sans', {
        bold: true,
        tracking: -0.07,
        ...left
      });
      const sticker = at([64, 22, 31, 20], [23, 50, 21, 29]);
      shape('mark', 'burst', citrus, sticker, {angle: 8, group: 'amount', square: true});
      text('tag', '+ 50 %', sticker, banner ? 8 : 5.4, dark, 'sans', {
        bold: true,
        group: 'amount',
        angle: -10,
        tracking: -0.036
      });
      chart('growth', at([5, 44, 90, 40], [47, 13, 50, 74]), {
        chart: 'line',
        cells: [
          ['Monat', 'Mitglieder'],
          ['Aug', '800'],
          ['Sep', '850'],
          ['Okt', '825'],
          ['Nov', '1040'],
          ['Dez', '1200']
        ],
        paper: 'transparent',
        ink: white,
        swatches: [citrus, ice, cream, pink, white, dark],
        labelScale: 1.21,
        legend: false,
        emphasis: 5
      });
      label(
        'footer',
        'MITGLIEDER    /    AUG – DEZ',
        at([5, 90, 90, 6], [4, 83, 40, 8]),
        ice,
        wide ? left : {}
      );
    },
    'Kurve Linie Follower Abonnenten Monat Wachstum Marketing Community'
  ),
  trend(
    'calendar',
    'Unser Jahr',
    '#fff6db',
    ({chart, text, label, shape, at, banner}) => {
      const red = '#e94539',
        midnight = '#17183e';
      label('brand', 'HAUS  /  FÜR KULTUR', at([5, 3, 67, 6], [4, 5, 41, 10]), midnight, left);
      text('title', 'Unser Jahr', at([4, 11, 92, 15], [4, 18, 38, 21]), banner ? 19 : 15, red, 'fraunces', {
        tracking: -0.06,
        bold: true,
        ...left
      });
      text(
        'subtitle',
        'in Zahlen',
        at([4, 24, 88, 15], [4, 38, 37, 20]),
        banner ? 20 : 15,
        midnight,
        'fraunces',
        {tracking: -0.06, bold: true, ...left}
      );
      shape('divider', 'line', midnight, at([5, 41, 90, 0.35], [4, 67, 36, 0.55]));
      chart('events', at([5, 46, 90, 40], [46, 9, 50, 82]), {
        chart: 'columns',
        cells: [
          ['Quartal', 'Kurse', 'Konzerte'],
          ['Q1', '13', '9'],
          ['Q2', '15', '11'],
          ['Q3', '16', '18'],
          ['Q4', '21', '15']
        ],
        ink: midnight,
        paper: 'transparent',
        swatches: [midnight, red, '#237ab0', '#ffc831', '#ec76a1', dark],
        labelScale: 1.27
      });
      label('period', 'VERANSTALTUNGEN  /  JAN – DEZ', at([5, 91, 90, 6], [4, 75, 38, 13]), midnight, left);
    },
    'Bericht Vergleich Kurse Konzerte Säulen Quartal Rückblick Jahresbericht'
  )
];

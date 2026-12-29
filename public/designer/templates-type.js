import {left, right, white, template, display} from './artboard.js';

const lemon = '#fcf478',
  olive = '#153732',
  cream = '#fdf5db',
  plum = '#4c142e',
  pink = '#f9b9d1';
const ink = '#201d24',
  orange = '#fb5435',
  aqua = '#8dede6',
  royal = '#3026b8';

export const typeTemplates = [
  template('limone', 'Gelateria', 'Produkte', pink, ({text, shape, photo, wide, at, rule}) => {
    shape('sun', 'ellipse', '#fff7a4', at([6, 26, 88, 49], [48, 7, 50, 87]), {square: true});
    shape('spark-a', 'spark', white, at([11, 38, 10, 9], [51, 26, 6, 12]), {square: true});
    shape('spark-b', 'spark', white, at([72, 64, 15, 12], [88, 70, 7, 12]), {square: true});
    text('brand', 'CASA ROSA', at([15, 4, 70, 6], [4, 7, 40, 8]), 5, plum, 'josefinsans', {
      bold: true,
      tracking: 0.22
    });
    text('title', 'Limone', at([4, 8, 92, 27], [2, 17, 46, 29]), wide ? 25 : 24, plum, 'lobster', {
      angle: -6,
      tracking: -0.02
    });
    photo('fruit', 'lemon', at([8, 30, 84, 41], [49, 15, 49, 72]), {fit: 'contain', angle: -8});
    text(
      'description',
      'GELATO DEL MESE',
      at([5, 76, 90, 9], [4, 54, 42, 12]),
      wide ? 10 : 7.8,
      plum,
      'leaguespartan',
      {bold: true, tracking: 0.03}
    );
    rule('rule', plum, wide ? 9 : 20, wide ? 70 : 86, wide ? 32 : 60);
    text(
      'detail',
      'Zitrone  •  Basilikum  •  Meersalz',
      at([7, 88, 86, 7], [5, 76, 40, 9]),
      wide ? 5 : 3.9,
      plum,
      'montserrat'
    );
  }),
  template('fete', 'Kiezfest', 'Events', '#ff652d', ({text, shape, at, wide, label}) => {
    shape('burst', 'burst', lemon, at([-16, 20, 126, 69], [46, -19, 66, 139]), {angle: 12, bleed: true});
    label('host', 'STADTGARTEN', at([5, 3, 53, 7], [4, 3, 46, 8]), ink, left);
    label('date', '18. JULI', at([60, 3, 35, 7], [60, 3, 36, 8]), ink, right);
    text('title', 'KIEZ', at([5, 13, 90, 28], [4, 17, 48, 31]), wide ? 29 : 31, ink, 'bungee', {
      tracking: -0.045,
      angle: -5
    });
    text('second', 'FEST', at([4, 38, 92, 28], [4, 45, 48, 31]), wide ? 29 : 31, ink, 'bungee', {
      tracking: -0.045,
      angle: -5
    });
    text(
      'aside',
      'Eintritt frei!',
      at([17, 63, 79, 16], [54, 32, 41, 26]),
      wide ? 15 : 15,
      royal,
      'kaushanscript',
      {angle: -8}
    );
    text(
      'line',
      'LIVE MUSIK  /  MARKT  /  ESSEN',
      at([5, 87, 90, 9], [4, 83, 48, 10]),
      wide ? 7 : 6.7,
      ink,
      'barlowcondensed',
      {bold: true, tracking: 0.075}
    );
    if (wide)
      text('hours', '14 — 22 UHR', [58, 61, 34, 11], 8, ink, 'barlowcondensed', {bold: true, tracking: 0.1});
  }),
  template('dip', 'Leichte Küche', 'Tipps', lemon, ({text, shape, photo, at, wide, banner}) => {
    shape('ring', 'ring', olive, at([36, 26, 80, 74], [51, -9, 59, 114]), {
      opacity: 0.17,
      square: true,
      bleed: true
    });
    text('num', '03', at([5, 5, 45, 30], [4, 5, 24, 34]), wide ? 36 : 39, olive, 'abrilfatface', display);
    text(
      'tag',
      'FRISCH  /  SCHNELL',
      at([49, 6, 45, 6], [30, 11, 29, 8]),
      banner ? 7 : 3.9,
      olive,
      'jetbrainsmono',
      right
    );
    text('mins', '10 MIN.', at([60, 14, 34, 6], [31, 22, 28, 8]), banner ? 7 : 3.9, olive, 'jetbrainsmono', right);
    photo('hero', 'avocado', at([50, 29, 55, 56], [57, 8, 44, 83]), {fit: 'contain', angle: 8});
    text(
      'title',
      'Ideen für\ndeinen\nDip',
      at([5, 34, 48, 50], [4, 40, 54, 51]),
      wide ? 17 : 13.6,
      olive,
      'fraunces',
      {...display, bold: true, leading: 1.04}
    );
    text('detail', 'REZEPT SPEICHERN', at([6, 88, 67, 8], [66, 87, 30, 9]), wide ? 5 : 4.2, olive, 'poppins', {
      ...left,
      tracking: 0.11,
      bold: true
    });
  }),
  template('vinyl', 'Spätschicht', 'Events', '#171626', ({text, shape, at, wide, label}) => {
    const fuchsia = '#fc73c7';
    const center = wide ? [75, 49] : [50, 49];
    for (let i = 0; i < 9; i++) {
      const n = (wide ? 55 : 89) - i * (wide ? 3.7 : 5.7),
        h = (wide ? 102 : 74) - i * (wide ? 6.86 : 4.74);
      shape('vinyl-' + i, 'ring', aqua, [center[0] - n / 2, center[1] - h / 2, n, h], {
        square: true,
        opacity: 0.08 + i * 0.039
      });
    }
    shape('record', 'ellipse', fuchsia, at([35, 36, 30, 26], [63, 28, 24, 42]), {square: true});
    shape('hole', 'ellipse', ink, at([48, 47, 4, 4], [73, 45, 4, 8]), {square: true});
    text('host', 'BÜHNE NORD', at([5, 3, 50, 6], [4, 5, 54, 9]), 5.5, aqua, 'jetbrainsmono', left);
    text('first', 'NIGHT', at([4, 17, 92, 25], [4, 24, 47, 25]), 25, cream, 'unbounded', {
      ...display,
      bold: true,
      angle: -4
    });
    text('last', 'SHIFT', at([4, 57, 92, 25], [4, 48, 47, 25]), 25, cream, 'unbounded', {
      align: wide ? 'left' : 'right',
      bold: true,
      angle: -4,
      tracking: -0.047
    });
    label('date', 'FR   08.08', at([5, 89, 42, 8], [4, 84, 27, 9]), fuchsia, left);
    label('time', '21:00  —  03:00', at([48, 89, 47, 8], [28, 84, 34, 9]), aqua, right);
  }),
  template('blooms', 'Studio Flora', 'Lifestyle', '#feeef0', ({text, photo, shape, at, full, wide}) => {
    full('hero', 'bloom');
    shape('veil', 'rect', '#380e1a', [0, 0, 100, 100], {opacity: 0.36, bleed: true});
    text('caption', 'STUDIO   /   FLORA', at([8, 6, 84, 7], [7, 6, 86, 8]), 5.1, cream, 'josefinsans', {
      tracking: 0.22
    });
    text('title', 'Fleurs', at([4, 23, 92, 32], [5, 16, 90, 41]), wide ? 38 : 29, cream, 'bodonimoda', {
      tracking: -0.058
    });
    text('subtitle', 'de saison', at([11, 48, 82, 21], [14, 50, 80, 25]), wide ? 21 : 18, cream, 'parisienne', {
      angle: -6
    });
    text('place', 'Blumen aus deiner Region', [6, 85, 88, 8], wide ? 6 : 5, cream, 'lora', {italic: true});
  }),
  template('release', 'Neues Feature', 'Business', royal, ({text, shape, at, wide, label}) => {
    shape('mesh', 'dots', aqua, at([57, 15, 63, 72], [53, 3, 51, 100]), {opacity: 0.35, bleed: true, angle: 14});
    shape('spark', 'spark', aqua, at([27, 38, 84, 56], [55, 4, 45, 93]), {angle: 11, square: true});
    shape('spark2', 'spark', lemon, at([63, 19, 23, 21], [50, 3, 15, 34]), {angle: 11, square: true});
    text('brand', '/studio', at([5, 5, 56, 8], [4, 5, 40, 10]), wide ? 8 : 6.4, white, 'spacegrotesk', {
      ...left,
      bold: true
    });
    text('title', 'NEU\nHIER.', at([5, 20, 76, 45], [4, 23, 50, 53]), wide ? 26 : 25, white, 'leaguespartan', {
      ...display,
      bold: true,
      leading: 0.91
    });
    text('caption', 'Update im Juni', at([6, 71, 41, 11], [4, 78, 43, 9]), wide ? 6 : 4.7, white, 'inter', {
      ...left,
      bold: true
    });
    label('tag', 'RELEASE  /  04', at([6, 88, 51, 7], [4, 88, 42, 8]), aqua, left);
  }),
  template('soft-launch', 'Einladung', 'Events', '#f7edde', ({shape, text, rule, at, wide, label}) => {
    const warm = '#932918';
    shape('flower', 'flower', '#f1b6a4', at([17, 11, 66, 63], [49, -12, 56, 124]), {square: true, angle: -9});
    shape('center', 'ellipse', warm, at([42, 35, 16, 15], [69, 37, 16, 26]), {square: true});
    text('brand', 'HAUS DREI', at([5, 4, 90, 6], [4, 8, 48, 8]), 5, warm, 'raleway', {tracking: 0.23, bold: true});
    text('title', 'Open', at([5, 14, 90, 22], [3, 21, 50, 24]), wide ? 21 : 22, warm, 'youngserif', {
      tracking: -0.047
    });
    text('second', 'House', at([5, 49, 90, 22], [3, 43, 50, 25]), wide ? 21 : 22, warm, 'youngserif', {
      tracking: -0.047
    });
    rule('line', warm, 6, wide ? 75 : 79, wide ? 44 : 88);
    label('when', 'SO  /  09.05.', at([6, 82, 44, 12], [6, 79, 22, 13]), warm, left);
    label('where', '14 BIS 19 UHR', at([50, 82, 44, 12], [28, 79, 22, 13]), warm, right);
  }),
  template('race', 'Lauftreff', 'Community', aqua, ({shape, photo, text, label, at, wide}) => {
    shape('lines', 'stripes', royal, at([-10, 32, 120, 36], [44, 23, 71, 54]), {
      angle: -12,
      opacity: 0.37,
      bleed: true
    });
    text('number', 'SAMSTAG  /  09 UHR', at([5, 4, 90, 8], [4, 5, 48, 8]), 5.7, ink, 'barlowcondensed', {
      tracking: 0.12,
      bold: true,
      ...left
    });
    text('headline', 'RUN', at([4, 10, 92, 29], [3, 14, 47, 30]), wide ? 32 : 39, royal, 'racingsansone', {
      angle: -6,
      tracking: -0.06
    });
    photo('shoe', 'sprint', at([5, 33, 90, 34], [51, 8, 46, 81]), {angle: -6, fit: 'cover', radius: 50});
    text('title', 'CLUB', at([2, 59, 96, 29], [2, 43, 51, 30]), wide ? 31 : 35, royal, 'racingsansone', {
      angle: -6,
      tracking: -0.06
    });
    label('where', 'START  /  AM SEE', at([5, 90, 50, 7], [4, 82, 28, 9]), ink, left);
    label('how', '5 KM', at([68, 90, 27, 7], [30, 82, 20, 9]), ink, right);
  })
];

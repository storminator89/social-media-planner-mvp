import {template, ink, white, paper, left, right, citrus} from './artboard.js';
import {photoFill} from './photo-fill.js';

function motif(id, name, background, draw, tags) {
  return template('mask-' + id, name, 'Fotokunst', background, draw, {
    tags: 'Fotofüllung Fotoschrift Foto Text Maske Bild Schrift ' + tags
  });
}
const fill = (name, panY = 0.5, zoom = 1, panX = 0.5) => ({
  photoFill: {...photoFill('art:' + name), panY, zoom, panX}
});
const type = (name, ...crop) => ({...fill(name, ...crop), tracking: -0.026});
const sea = '#00485c',
  orange = '#ff5429',
  coal = '#1a1822',
  raspberry = '#c12052',
  butter = '#fff4bf';
export const photoTemplates = [
  motif(
    'coast',
    'Meeresluft',
    '#fff9ec',
    ({shape, label, rule, text, at, wide, banner}) => {
      label('brand', 'RIVIERA     /     REISEN', at([5, 3, 68, 5], [5, 4, 50, 8]), sea, left);
      label('date', 'JUNI', at([75, 3, 20, 5], [74, 4, 21, 8]), sea, right);
      rule('top', sea, 5, wide ? 14 : 10, 90);
      text(
        'title',
        'MEER',
        at([3, 11, 94, 34], [3, 15, 51, 59]),
        51,
        sea,
        'poster',
        type('coast', 0.86, 1.05, 0.89)
      );
      text(
        'sub',
        'LUFT',
        at([4, 45, 92, 34], [55, 15, 42, 59]),
        52,
        sea,
        'poster',
        type('coast', 0.08, 1.13, 0.14)
      );
      const seal = at([64, 34, 29, 25], [44, 41, 20, 40], [43, 32, 20, 42]);
      shape('sun', 'burst', orange, seal, {square: true, group: 'date-stamp'});
      text('time', '3 Tage', seal, banner ? 12 : 6.7, white, 'hand', {angle: -11, group: 'date-stamp'});
      rule('base', sea, 5, wide ? 78 : 84, 90);
      text(
        'cta',
        'Ein Wochenende am Wasser',
        at([5, 86, 90, 10], [5, 80, 90, 15]),
        banner ? 12 : 6.7,
        sea,
        'serif',
        {italic: true}
      );
    },
    'Sommer Meer Urlaub Tourismus Reise'
  ),
  motif(
    'heart',
    'Von Herzen',
    '#ffeae1',
    ({shape, text, label, at, wide, banner}) => {
      const berry = '#ab1037';
      label('brand', 'BLUMEN  FÜR  DICH', at([15, 4, 70, 6], [51, 10, 46, 9]), berry);
      shape('heart', 'heart', berry, at([7, 13, 86, 50], [1, 8, 49, 82]), {
        ...fill('motherhug', 0.09),
        square: banner,
        angle: -6
      });
      for (const [i, x, y, r] of [
        [0, 12, 16, 6],
        [1, 81, 8, 10],
        [2, 12, 49, 9],
        [3, 79, 48, 5]
      ]) {
        shape('glint' + i, 'spark', berry, at([x, y, r, r], [x * 0.53, 6 + y * 1.48, r * 0.48, r * 1.5]), {
          square: true,
          angle: 18
        });
      }
      text('title', 'Danke,', at([4, 62, 92, 14], [51, 25, 46, 23]), banner ? 25 : 17, berry, 'fraunces', {
        italic: true,
        tracking: -0.045
      });
      text('sub', 'Mama', at([6, 74, 88, 15], [50, 44, 48, 24]), banner ? 29 : 19, berry, 'fraunces', {
        italic: true,
        tracking: -0.055
      });
      label('cta', 'SONNTAG   ·   AB  9  UHR', at([8, 90, 84, 6], [50, 76, 48, 10]), berry);
    },
    'Muttertag Valentinstag Liebe Herz Floristik'
  ),
  motif(
    'grill',
    'Feuer & Flamme',
    '#151313',
    ({shape, label, text, rule, wide, banner, at}) => {
      const lime = '#ffdb59';
      shape('flame', 'bolt', orange, at([76, 2, 18, 14], [82, 4, 13, 20]), {square: true, angle: 8});
      label('brand', 'WERK 07    /    BBQ', at([6, 3, 63, 7], [5, 5, 70, 9]), lime, left);
      text('title', 'FEUER', at([4, 13, 92, 32], [3, 15, 47, 45]), 49, orange, 'poster', type('coals', 0.31));
      text('sub', 'FREI!', at([4, 43, 92, 30], [51, 15, 45, 45]), 49, lime, 'poster', {tracking: -0.024});
      rule('base', lime, 5, wide ? 66 : 76, 90);
      text('event', 'Grillkurs', at([5, 78, 59, 12], [5, 69, 55, 18]), banner ? 18 : 11, paper, 'black', {
        ...left,
        tracking: -0.05
      });
      label('place', 'AM HAFEN', at([6, 90, 50, 6], [5, 87, 52, 7]), lime, left);
      shape('plate', 'rect', orange, at([67, 81, 28, 12], [67, 73, 28, 18], [67, 73, 22, 18]), {
        angle: -5,
        group: 'stamp'
      });
      text(
        'date',
        '16.08.',
        at([67, 81, 28, 12], [67, 73, 28, 18], [67, 73, 22, 18]),
        banner ? 13 : 7,
        coal,
        'poster',
        {
          angle: -5,
          group: 'stamp'
        }
      );
    },
    'Grillsaison Vatertag Event BBQ Outdoor'
  ),
  motif(
    'garden',
    'Blütenzeit',
    '#faf9dd',
    ({text, label, shape, at, wide, banner}) => {
      const jade = '#054c3b';
      label('brand', 'DIE GÄRTNEREI', at([8, 4, 84, 6], [3, 9, 47, 9]), jade);
      const pos = at([8, 13, 84, 51], [51, 4, 47, 92]);
      shape('petal', 'flower', jade, pos, {...fill('cosmos', 0.15), square: true, angle: 11});
      text('title', 'Es blüht!', at([3, 65, 94, 15], [2, 25, 48, 29]), banner ? 27 : 16, jade, 'youngserif', {
        tracking: -0.054
      });
      text('sub', 'Pflanzentausch', at([6, 82, 88, 6], [3, 60, 46, 9]), banner ? 10 : 4.7, jade, 'sans', {
        bold: true
      });
      label('date', 'SA   /   10 BIS 16 UHR', at([8, 89, 84, 7], [4, 72, 44, 8]), jade);
    },
    'Frühling Pflanzen Natur Blume Sommer Markt'
  ),
  motif(
    'night',
    'Mitternacht',
    '#131724',
    ({label, shape, text, rule, at, wide, banner}) => {
      const gold = '#ffd88a';
      label('brand', 'BAR     /     NO. 7', at([5, 4, 56, 6], [5, 5, 46, 8]), gold, left);
      label('place', 'HAMBURG', at([64, 4, 31, 6], [64, 5, 31, 8]), gold, right);
      text('title', '00', at([3, 9, 94, 39], [3, 13, 43, 56]), 61, gold, 'black', {
        ...type('fireworks', 0.09, 1.18, 0.88),
        tracking: -0.08
      });
      text('sub', '00', at([3, 44, 94, 39], [54, 13, 43, 56]), 61, gold, 'black', {
        ...type('fireworks', 0.135, 1.5, 0.2),
        blend: 'screen',
        tracking: -0.08
      });
      shape('star', 'spark', gold, at([43, 40, 14, 13], [44, 30, 12, 23]), {square: true});
      rule('edge', gold, 6, wide ? 70 : 84, 88);
      text(
        'event',
        'Silvester am Hafen',
        at([4, 85, 92, 12], [3, 73, 94, 21]),
        banner ? 18 : 9.5,
        paper,
        'serif',
        {italic: true}
      );
    },
    'Silvester Neujahr Party Feuerwerk Nacht'
  ),
  motif(
    'brunch',
    'Kaffeepause',
    '#371d16',
    ({text, label, shape, at, wide, banner}) => {
      const pistachio = '#d0e7bb';
      label('brand', 'CAFÉ  HANA', at([5, 4, 90, 7], [51, 9, 47, 9]), pistachio);
      shape('arch', 'arch', butter, at([13, 15, 74, 45], [8, 7, 37, 85]), {
        ...fill('coffee', 0.43, 1.04),
        square: banner
      });
      text('title', 'Kaffee', at([3, 60, 94, 15], [50, 19, 49, 26]), banner ? 29 : 19, paper, 'fraunces', {
        italic: true,
        tracking: -0.05
      });
      text('sub', '& Kuchen', at([3, 73, 94, 15], [50, 43, 49, 23]), banner ? 24 : 16, paper, 'fraunces', {
        italic: true,
        tracking: -0.05
      });
      label('deal', 'IM DUO   /   6,50 €', at([4, 89, 92, 7], [52, 76, 45, 11]), pistachio);
      const seal = at([69, 9, 23, 20], [35, 4, 19, 31]);
      shape('round', 'ellipse', pistachio, seal, {square: true, group: 'deal'});
      text('date', 'So.', seal, banner ? 15 : 9, coal, 'serif', {angle: 14, italic: true, group: 'deal'});
    },
    'Kaffee Kuchen Gastronomie Angebot Brunch'
  ),
  motif(
    'dance',
    'Aufdrehen',
    citrus,
    ({text, label, shape, at, wide, banner}) => {
      label('brand', 'RADIO  /  RHYTHM', at([5, 4, 69, 6], [4, 6, 40, 9]), ink, left);
      label('num', 'EP. 23', at([72, 4, 23, 6], [75, 6, 21, 9]), ink, right);
      shape('disc', 'ellipse', coal, at([14, 12, 72, 56], [57, 16, 38, 77]), {
        square: true,
        ...fill('beats', 0.22, 1.16, 0.52)
      });
      shape('disc-center', 'ellipse', citrus, at([46, 36, 8, 8], [74, 50, 4, 9]), {square: true});
      text('title', 'LAUT', at([3, 59, 94, 28], [3, 15, 53, 53]), banner ? 48 : 36, white, 'poster', {
        tracking: -0.03,
        blend: 'difference'
      });
      text(
        'sub',
        'Neue Sounds am Freitag',
        at([5, 88, 90, 8], [5, 70, 50, 14]),
        banner ? 13 : 6.4,
        ink,
        'sans',
        {bold: true, tracking: -0.04}
      );
    },
    'Musik Podcast Konzert Club Vinyl Pop Platte'
  ),
  motif(
    'ice',
    'Sommer in der Tüte',
    '#ffd9dc',
    ({shape, label, text, photo, at, wide, banner}) => {
      const deep = '#571936';
      label('brand', 'GELATO DOMENICA', at([5, 3, 90, 6], [4, 10, 49, 9]), deep);
      text(
        'title',
        'SOMMER',
        at([3, 10, 94, 22], [2, 22, 55, 34]),
        banner ? 38 : 29,
        raspberry,
        'poster',
        type('gelato', 0.36, 2.4, 0.51)
      );
      shape('circle', 'ellipse', butter, at([12, 32, 76, 54], [55, 9, 43, 82]), {square: true});
      photo('hero', 'sorbet', at([15, 29, 69, 54], [54, 4, 44, 91]), {fit: 'contain', angle: 8});
      const stamp = at([5, 41, 27, 22], [48, 52, 19, 33]);
      shape('sticker', 'burst', raspberry, stamp, {square: true, group: 'price'});
      text('price', '2,50 €', stamp, banner ? 12 : 6, paper, 'black', {
        angle: -12,
        group: 'price',
        tracking: -0.05
      });
      text('sub', 'Sorbet des Tages', at([3, 85, 94, 11], [4, 59, 47, 20]), banner ? 17 : 9, deep, 'serif', {
        italic: true,
        tracking: -0.04
      });
    },
    'Sommer Eis Himbeere Angebot Preis Gastronomie Eisdiele'
  ),
  motif(
    'wild',
    'Raus ins Grüne',
    '#f2edd9',
    ({shape, text, label, rule, at, wide, banner}) => {
      const pine = '#24493d';
      label('brand', 'NORDWIND', at([5, 3, 65, 6], [5, 4, 58, 8]), pine, left);
      label('date', '24.10.', at([75, 3, 20, 6], [74, 4, 21, 8]), pine, right);
      rule('top', pine, 5, wide ? 15 : 11, 90);
      shape('leaf', 'leaf', pine, at([11, 14, 78, 50], [55, 19, 39, 73]), {
        square: true,
        ...fill('foliage', 0.43, 1.1)
      });
      text('title', 'RAUS!', at([4, 63, 92, 20], [2, 21, 54, 38]), banner ? 41 : 26, pine, 'black', {
        tracking: -0.069
      });
      text(
        'sub',
        'Wandern im Herbst',
        at([4, 84, 92, 10], [3, 61, 51, 17]),
        banner ? 14 : 7.6,
        pine,
        'serif',
        {italic: true}
      );
    },
    'Herbst Wandern Ferien Natur Wald Outdoor'
  ),
  motif(
    'hello',
    'Ciao Italia',
    '#f6e8d2',
    ({shape, text, label, rule, at, wide, banner}) => {
      const red = '#ce312c';
      label('brand', 'VIA ROMA   /   08', at([8, 3, 84, 6], [4, 6, 92, 8]), red);
      text(
        'title',
        'CIAO',
        at([4, 10, 92, 34], [4, 15, 45, 52]),
        banner ? 57 : 47,
        red,
        'poster',
        type('alley', 0.25, 1.07)
      );
      text(
        'sub',
        'ITALIA',
        at([4, 43, 92, 34], [51, 15, 45, 52]),
        banner ? 51 : 45,
        red,
        'poster',
        type('beach', 0.52)
      );
      shape('band', 'rect', red, at([27, 38, 46, 10], [37, 46, 26, 15]), {angle: -6, group: 'label'});
      text('place', 'Amalfi', at([27, 38, 46, 10], [37, 46, 26, 15]), banner ? 14 : 9, paper, 'hand', {
        angle: -6,
        group: 'label'
      });
      rule('line', red, 6, wide ? 75 : 81, 88);
      text(
        'cta',
        'Drei Orte für den Sommer',
        at([5, 84, 90, 11], [5, 77, 90, 19]),
        banner ? 16 : 7.7,
        red,
        'serif',
        {italic: true}
      );
    },
    'Reise Italien Sommer Riviera Reisebüro Postkarte'
  )
];

import {template, left} from './artboard.js';
import {seasons, seasonMeta} from './seasons.js';
import {stars, petals} from './season-ornaments.js';

import {actionPosters} from './action-posters.js';

const cream = '#fff7e2',
  lilac = '#d9c9ff';
const compact = {tracking: -0.048, leading: 0.95};
const uppercase = {bold: true, tracking: 0.081};
const events = {
  ...actionPosters,
  christmas: [
    'Lichtermarkt',
    '#082c26',
    a => {
      const {at, wide, shape, photo, text, label, rule} = a;
      const gold = '#eac27a';
      const window = at([11, 10, 78, 56], [52, 6, 43, 88]);
      shape('mat', 'arch', gold, at([10.3, 9.3, 79.4, 57.4], [51.6, 5.3, 43.8, 89.4]));
      photo('hero', 'xmasmarket', window, {frame: 'arch', panY: 0.3});
      stars(a, gold);
      label('brand', 'WINTER AM RATHAUS', at([10, 2, 80, 6], [4, 9, 44, 7]), gold);
      text(
        'title',
        'Lichtermarkt',
        at([2, 59, 96, 23], [2, 22, 47, 26]),
        wide ? 22 : 17,
        cream,
        'parisienne',
        {tracking: -0.035, angle: -5}
      );
      text(
        'date',
        '12. – 13. Dezember',
        at([7, 80, 86, 8], [6, 54, 39, 14]),
        wide ? 8 : 6.4,
        cream,
        'fraunces',
        {weight: 600, tracking: -0.045}
      );
      rule('divider', gold, wide ? 13 : 32, wide ? 73 : 90, wide ? 25 : 36);
      label('place', 'ALTSTADT  ·  AB 15 UHR', at([6, 91, 88, 7], [6, 78, 39, 8]), gold);
    }
  ],
  easter: [
    'Osterbrunch',
    '#fff4d1',
    a => {
      const {at, wide, banner, text, photo, shape} = a;
      const plum = '#462090';
      photo('hero', 'eastereggs', at([0, 41, 100, 59], [46, 0, 54, 100]), {bleed: true});
      const shelf = at([-3, 37, 106, 10], [42, -4, 9, 108]);
      shape('rim', 'rect', '#ff8379', shelf, {angle: wide ? 4 : -3, bleed: true});
      shape('paper', 'rect', '#fff4d1', at([-3, -6, 106, 50], [0, -4, 48, 108]), {
        angle: wide ? 4 : -3,
        bleed: true
      });
      text(
        'brand',
        'CAFÉ HENRIETTE',
        at([6, 2, 75, 7], [5, 6, 37, 7]),
        banner ? 7 : 3.3,
        plum,
        'spacegrotesk',
        {...left, ...uppercase}
      );
      text('title', 'Osterbrunch', at([5, 8, 90, 17], [4, 16, 41, 25]), 16, plum, 'fraunces', {
        ...compact,
        ...left,
        weight: 820
      });
      text(
        'place',
        'Am Markt 8   /   Ab 10 Uhr',
        at([6, 26, 75, 7], [5, 55, 33, 12]),
        banner ? 7 : 4.7,
        plum,
        'spacegrotesk',
        {...left, bold: true}
      );
      text(
        'caption',
        'Jetzt Tisch reservieren',
        at([6, 34, 72, 6], [5, 69, 34, 10]),
        wide ? 5 : 3.9,
        plum,
        'spacegrotesk',
        left
      );
      shape('seal', 'flower', '#ffdc41', at([66, 31, 31, 26], [37, 32, 21, 34]), {
        square: true,
        group: 'dateTag'
      });
      text('date', '28.03.', at([71, 38, 21, 11], [40, 41, 15, 16]), wide ? 7 : 5.7, plum, 'black', {
        angle: 12,
        group: 'dateTag',
        tracking: -0.05
      });
    }
  ],
  carnival: [
    'Kölle Alaaf',
    '#f03288',
    a => {
      const {at, wide, photo, text, shape, banner} = a;
      const ink = '#191445',
        acid = '#e6ff3a';
      photo('hero', 'carnival', at([0, 0, 100, 73], [42, 0, 58, 100]), {bleed: true, panX: 0.49, panY: 0.32});
      shape('pink', 'rect', '#f03288', at([-6, 60, 112, 55], [-5, -8, 57, 116]), {bleed: true, angle: -6});
      shape('ticket', 'rect', acid, at([5, a.inset ? 39 : 4, 50, 7], [4, 8, 32, 9]), {
        angle: -4,
        group: 'ticket'
      });
      text(
        'brand',
        'KARNEVAL IM VEEDEL',
        at([7, a.inset ? 39 : 4, 46, 7], [5, 8, 30, 9]),
        banner ? 7 : 3.3,
        ink,
        'black',
        {angle: -4, group: 'ticket'}
      );
      text('title', 'KÖLLE ALAAF!', at([3, 50, 94, 23], [3, 20, 44, 47]), wide ? 28 : 20, cream, 'poster', {
        ...compact,
        angle: -6,
        effect: 'echo',
        accent: ink,
        strength: 0.8
      });
      text(
        'date',
        '08.02.   /   11:11 UHR',
        at([5, 75, 90, 11], [4, 72, 38, 11]),
        wide ? 8 : 7,
        acid,
        'black',
        {tracking: -0.045}
      );
      text(
        'place',
        'ROSENMONTAG  ·  EINTRITT FREI',
        at([5, 87, 90, 7], [4, 84, 38, 7]),
        banner ? 6 : 3.6,
        ink,
        'spacegrotesk',
        uppercase
      );
    }
  ],
  halloween: [
    'Spuknacht',
    '#150f20',
    a => {
      const {at, wide, text, shape, full, banner} = a;
      const slime = '#e2ff4f';
      full('hero', 'ghost', {
        panX: 0.54,
        shadeColor: '#100c1e',
        shadeAngle: wide ? 180 : 90,
        shadeDepth: wide ? 0.76 : a.inset ? 0.84 : 0.59,
        shadeAmount: 1
      });
      shape('fog', 'haze', '#130d26', at([-20, -30, 140, 80], [-40, -19, 102, 132]), {
        opacity: 0.94,
        bleed: true
      });
      text(
        'brand',
        'KINO IM WALD',
        at([7, 1, 86, 6], [4, 7, 43, 8]),
        banner ? 7 : 3.2,
        lilac,
        'sourcecodepro',
        uppercase
      );
      text('title', 'SPUKNACHT', at([2, 7, 96, 18], [3, 24, 44, 24]), wide ? 18 : 17, slime, 'blackopsone', {
        ...compact,
        angle: -4
      });
      text('date', '31. OKT  /  21:00', at([5, 72, 90, 13], [4, 56, 41, 14]), 9, cream, 'bebasneue', {
        tracking: 0.045,
        effect: 'shadow',
        accent: '#070418',
        strength: 1
      });
      text(
        'place',
        'Freiluftkino am See',
        at([5, 84, 90, 7], [4, 72, 41, 10]),
        wide ? 6 : 4,
        cream,
        'sourcecodepro',
        {bold: true}
      );
      text(
        'caption',
        'KOSTÜME WILLKOMMEN',
        at([7, 92, 86, 5], [4, 84, 41, 7]),
        banner ? 7 : 2.9,
        slime,
        'sourcecodepro',
        uppercase
      );
    }
  ],
  summer: [
    'Riviera Sommerfest',
    '#ffeeba',
    a => {
      const {at, text, shape, wide, photo, banner, rule} = a;
      const red = '#cd351b',
        navy = '#102f6c';
      for (let i = 0; i < 15; i++)
        shape('awning-' + i, 'rect', red, [i * 7 - 1, -1, 3.55, a.inset ? 11 : 3.8], {
          bleed: true,
          group: 'awning'
        });
      text(
        'brand',
        'STRANDBAR  /  LIDO',
        at([6, 5, 88, 6], [4, 10, 42, 8]),
        banner ? 7 : 3.1,
        navy,
        'sourcecodepro',
        uppercase
      );
      photo('hero', 'riviera', at([7, 12, 86, 52], [50, 10, 46, 84]), {
        frame: 'postage',
        angle: -3,
        panY: 0.26
      });
      text('title', 'Sommerfest', at([2, 57, 96, 21], [2, 20, 46, 30]), wide ? 23 : 19, red, 'lobster', {
        ...compact,
        angle: -6,
        effect: 'outline',
        strength: 1,
        accent: '#fff2d6'
      });
      rule('line', navy, wide ? 8 : 12, wide ? 57 : 80, wide ? 35 : 76);
      text(
        'date',
        '17. JULI  ·  AB 16 UHR',
        at([5, 82, 90, 8], [4, 61, 42, 12]),
        wide ? 8 : 5.7,
        navy,
        'leaguespartan',
        {weight: 850}
      );
      text(
        'place',
        'Am Stadtstrand  ·  Eintritt frei',
        at([5, 90, 90, 6], [4, 74, 42, 10]),
        wide ? 6 : 3.6,
        navy,
        'spacegrotesk',
        {bold: true}
      );
    }
  ],
  spring: [
    'Blütenfest',
    '#ffdbed',
    a => {
      const {at, wide, text, photo, shape, banner} = a;
      const rose = '#a21844',
        green = '#125431';
      shape('arch', 'ellipse', green, at([8, 20, 84, 48], [50, 6, 46, 89]), {angle: 7});
      photo('hero', 'cosmos', at([8, 18, 84, 48], [49, 4, 46, 89]), {angle: 7, frame: 'oval'});
      petals(a, '#fff78a', '#e95828');
      text('title', 'Blütenfest', at([3, 0, 94, 19], [2, 20, 45, 29]), wide ? 23 : 19, rose, 'bodonimoda', {
        weight: 780,
        tracking: -0.064
      });
      text('date', '24. April', at([9, 67, 82, 15], [4, 49, 42, 18]), 13, rose, 'dancingscript', {
        weight: 800,
        angle: -6
      });
      text(
        'brand',
        'GÄRTNEREI AM PARK',
        at([4, 83, 92, 7], [4, 8, 42, 7]),
        banner ? 7 : 4.6,
        green,
        'leaguespartan',
        {weight: 850, tracking: 0.045}
      );
      text(
        'place',
        '10 bis 18 Uhr   ·   Eintritt frei',
        at([5, 90, 90, 6], [4, 76, 42, 10]),
        wide ? 5 : 3.8,
        green,
        'spacegrotesk',
        {bold: true}
      );
    }
  ],
  autumn: [
    'Waldzeit',
    '#332011',
    a => {
      const {at, text, shape, wide, full, banner} = a;
      const maize = '#ffdb81';
      full('hero', 'foliage', {
        panX: 0.5,
        shadeColor: '#201307',
        shadeAngle: wide ? 180 : 90,
        shadeDepth: wide ? 0.85 : 0.78,
        shadeAmount: 0.99
      });
      shape('ticket', 'rect', maize, at([6, 5, 53, 7], [5, 10, 32, 10]), {group: 'ticket', radius: 50});
      text(
        'brand',
        'WANDERCLUB  /  08',
        at([8, 5, 49, 7], [7, 10, 28, 10]),
        banner ? 7 : 3.5,
        '#40240a',
        'sourcecodepro',
        {bold: true, group: 'ticket'}
      );
      text('title', 'Waldzeit', at([4, 57, 92, 21], [4, 27, 64, 28]), wide ? 28 : 21, cream, 'youngserif', {
        ...compact,
        ...left
      });
      text(
        'date',
        '10. OKTOBER  ·  09:00',
        at([6, 80, 80, 7], [5, 64, 44, 9]),
        banner ? 9 : 4.6,
        maize,
        'spacegrotesk',
        {...left, ...uppercase}
      );
      text(
        'place',
        'Herbsttour ab Forsthaus Süd',
        at([6, 88, 83, 7], [5, 76, 53, 10]),
        wide ? 6 : 4,
        cream,
        'spacegrotesk',
        left
      );
      shape('arrow', 'arrow', maize, at([84, 85, 11, 7], [87, 78, 8, 11]), {angle: -30});
    }
  ]
};

export const seasonEvents = seasons.map(t => {
  const [name, color, layout] = events[t.id];
  return template(
    t.id + '-event',
    name,
    'Events',
    color,
    layout,
    seasonMeta(t, 'Plakat', 'Termin Einladung Fest Veranstaltung')
  );
});

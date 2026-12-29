import {left} from './artboard.js';
import {diamonds, loveNotes} from './action-ornaments.js';
import {petals} from './season-ornaments.js';

const cream = '#fff7e2',
  navy = '#101e37',
  neon = '#d0fc27';
const tight = {tracking: -0.045, leading: 0.98};
const spacing = {tracking: 0.105, bold: true};
function ribbon(a, pos, label, bg, ink, angle = 0, font = 'spacegrotesk') {
  const group = {group: 'ribbon', angle};
  a.shape('strip', 'rect', bg, pos, group);
  const [x, y, w, h] = pos;
  a.text('date', label, [x + w * 0.035, y, w * 0.93, h], a.banner ? 8 : a.wide ? 4.7 : 4.25, ink, font, {
    ...group,
    bold: true,
    tracking: 0.065
  });
}

export const actionPosters = {
  blackfriday: [
    'Black Friday · Nachtschicht',
    '#101114',
    a => {
      const {at, shape, photo, text, wide, banner} = a;
      const black = '#0d0e0e';
      photo('hero', 'beats', at([0, 0, 100, 65], [46, 0, 54, 100]), {bleed: true, panY: 0.29});
      shape('field', 'rect', black, at([-6, 57, 112, 50], [-6, -20, 55, 142]), {
        angle: wide ? 4 : -4,
        bleed: true
      });
      const sticker = at([4, 3, 18, 15], [3, 3, 14, 17]);
      shape('disc', 'ellipse', black, sticker, {angle: -8, group: 'shop', square: true});
      text('brand', 'VOLT', at([5.5, 7, 15, 7], [5.9, 6.5, 8.2, 10]), wide ? 7 : 5.8, neon, 'unbounded', {
        ...tight,
        weight: 890,
        angle: -8,
        group: 'shop'
      });
      text(
        'title',
        'BLACK FRIDAY',
        at([4, 61, 92, 22], [3, 18, 41, 30]),
        wide ? 24 : 22,
        cream,
        'poster',
        tight
      );
      ribbon(a, at([4, 51, 92, 9], [3, 52, 40, 13]), '26.11. / 18–24 UHR', neon, black, -4, 'jetbrainsmono');
      text(
        'place',
        'LIVE DJ  +  NACHTVERKAUF',
        at([5, 85, 79, 9], [4, 72, 39, 10]),
        banner ? 7 : 4,
        neon,
        'spacegrotesk',
        {...left, ...spacing}
      );
      shape('turn', 'arrow', neon, at([86, 85, 10, 8], [33, 86, 9, 10]), {angle: -38});
    }
  ],
  newyear: [
    'Silvester über der Stadt',
    navy,
    a => {
      const {at, full, wide, text, shape, label, rule} = a;
      const gold = '#ffda8b';
      full('hero', 'fireworks', {
        panX: 0.55,
        panY: 0.45,
        shadeColor: '#061123',
        shadeAmount: 1,
        shadeAngle: wide ? 180 : 90,
        shadeDepth: wide ? 0.79 : 0.69
      });
      shape('shade', 'haze', '#061123', at([-27, 38, 154, 85], [-20, -20, 88, 140]), {
        opacity: 0.82,
        bleed: true
      });
      label('brand', 'DACHTERRASSE  /  LUMEN', at([6, 46, 88, 6], [4, 9, 44, 8]), cream);
      text('title', 'Silvester', at([3, 50, 94, 22], [3, 22, 47, 25]), wide ? 24 : 20, gold, 'bodonimoda', {
        ...tight,
        weight: 760
      });
      text(
        'sub',
        'über der Stadt',
        at([5, 67, 90, 16], [4, 43, 46, 22]),
        wide ? 13 : 11,
        cream,
        'parisienne',
        {angle: -5}
      );
      rule('line', gold, wide ? 10 : 17, wide ? 74 : 86, wide ? 33 : 66);
      text(
        'date',
        '31. DEZEMBER  /  AB 20 UHR',
        at([5, 87, 90, 9], [4, 76, 45, 11]),
        wide ? 6 : 4,
        cream,
        'spacegrotesk',
        spacing
      );
      shape('spark', 'spark', gold, at([48, 84, 4, 4], [25, 71, 3, 6]), {square: true});
    }
  ],
  valentine: [
    'Dinner zu zweit',
    '#8b0c22',
    a => {
      const {at, wide, shape, text, photo, label} = a;
      const blush = '#ffcad7';
      shape('arch', 'heart', blush, at([9, 23, 82, 43], [47, 7, 50, 86]), {angle: -4});
      photo('hero', 'dinner', at([10, 24, 80, 41], [48, 9, 48, 82]), {frame: 'heart', angle: -4, panY: 0.44});
      loveNotes(a, '#ff778a');
      label('brand', 'TRATTORIA  /  VALENTINSTAG', at([7, 3, 86, 7], [4, 9, 41, 8]), cream);
      text(
        'title',
        'Dinner',
        at([3, 8, 94, 15], [3, 19, 42, 26]),
        wide ? 23 : 19,
        cream,
        'abrilfatface',
        tight
      );
      text('sub', 'zu zweit', at([4, 62, 92, 20], [2, 40, 43, 21]), wide ? 17 : 20, blush, 'sacramento', {
        angle: -7
      });
      text(
        'date',
        '14. Februar  ·  19 Uhr',
        at([5, 82, 90, 9], [3, 65, 41, 14]),
        wide ? 7.3 : 6.4,
        cream,
        'fraunces',
        {weight: 600, tracking: -0.03}
      );
      label('place', 'TISCH RESERVIEREN', at([7, 92, 86, 6], [5, 83, 37, 8]), blush);
    }
  ],
  mothersday: [
    'Muttertagsbrunch',
    '#fff0e0',
    a => {
      const {at, wide, text, shape, photo, label} = a;
      const ink = '#501c49';
      shape('mat', 'rect', '#f4bdcc', at([9, 16, 82, 42], [54, 11, 40, 77]), {angle: 4});
      photo('hero', 'motherhug', at([9, 15, 82, 42], [52, 10, 41, 77]), {
        angle: -3,
        panY: 0.25,
        frame: 'postage'
      });
      petals(a, '#ffdc86', '#ae2558');
      text(
        'brand',
        'CAFÉ  /  ROSENGARTEN',
        at([6, 2, 88, 8], [3, 8, 42, 8]),
        wide ? 5 : 3.5,
        ink,
        'spacegrotesk',
        spacing
      );
      text('title', 'Brunch', at([5, 56, 90, 20], [3, 20, 43, 27]), wide ? 22 : 19, ink, 'fraunces', {
        ...tight,
        weight: 720
      });
      text(
        'sub',
        'zum Muttertag',
        at([5, 72, 90, 12], [2, 44, 45, 17]),
        wide ? 13 : 10,
        '#9b1548',
        'dancingscript',
        {angle: -4, weight: 700}
      );
      label('date', 'SONNTAG  /  10 – 14 UHR', at([4, 89, 92, 7], [4, 73, 41, 10]), ink);
    }
  ],
  fathersday: [
    'Vatertag · Gemeinsam hoch',
    '#fbefd5',
    a => {
      const {at, wide, shape, text, photo, banner, rule} = a;
      const green = '#173c32',
        red = '#b5351b';
      photo('hero', 'hike', at(a.inset ? [-6, 31, 118, 51] : [0, 31, 100, 51], [49, 0, 51, 100]), {
        bleed: !a.inset,
        panY: 0.43
      });
      shape('band', 'rect', '#fbefd5', at([0, 0, 100, 32], [0, 0, 49, 100]), {bleed: !a.inset});
      shape('skyline', 'triangle', red, at([4, 3, 7, 5], [4, 7, 5, 7]), {group: 'peaks'});
      shape('peak', 'triangle', green, at([8, 3, 10, 5], [7, 7, 6, 7]), {group: 'peaks'});
      text(
        'brand',
        'GIPFELWERK  /  VATERTAG',
        at([20, 2, 76, 7], [15, 5, 31, 11]),
        banner ? 7 : 3.75,
        green,
        'spacegrotesk',
        {...left, ...spacing}
      );
      text(
        'title',
        'GEMEINSAM HOCH',
        at([4, 10, 92, 19], [4, 20, 41, 26]),
        wide ? 22 : 17,
        green,
        'bebasneue',
        {...left, tracking: -0.032}
      );
      ribbon(a, at([5, 74, 55, 10], [4, 51, 27, 13]), '6 KM / 280 HM', '#ffd352', green, -4, 'jetbrainsmono');
      text(
        'place',
        'Treffpunkt am Bahnhof',
        at([5, 86, 67, 10], [4, 69, 42, 12]),
        wide ? 7 : 5,
        green,
        'oswald',
        {...left, weight: 610}
      );
      rule('line', green, wide ? 4 : 74, wide ? 81 : 86, wide ? 15 : 21);
      text('time', '9 UHR', at([74, 86, 21, 10], [4, 81, 15, 12]), wide ? 7 : 5.5, red, 'oswald', {
        weight: 700
      });
    }
  ],
  school: [
    'Bastelwerkstatt · Schultüten',
    '#ffdc41',
    a => {
      const {at, wide, text, shape, label, photo} = a;
      const blue = '#163fba';
      shape('mat', 'rect', blue, at([13, 26, 74, 37], [54, 10, 40, 77]), {angle: 6});
      photo('hero', 'schoolcone', at([12, 24, 76, 38], [51, 9, 42, 79]), {angle: -5, panY: 0.45});
      for (const [i, [x, y, r]] of [
        [4, 30, 11],
        [78, 54, 17],
        [7, 55, 7]
      ].entries())
        shape(
          'doodle-' + i,
          'star',
          ['#fd4638', '#fff4dd', blue][i],
          at([x, y, r, r], [47 + x * 0.55, y * 1.35 - 9, r * 0.54, r * 1.4]),
          {angle: 22 + i * 18, square: true, group: 'stars'}
        );
      label('brand', 'PAPIER & KLECKS', at([4, 1, 92, 7], [4, 7, 40, 8]), blue);
      text('title', 'Schultüten', at([3, 6, 94, 18], [3, 19, 42, 22]), wide ? 19 : 17, blue, 'lilitaone', {
        ...tight,
        angle: -4
      });
      text('sub', 'selbst gemacht', at([3, 65, 94, 15], [3, 40, 42, 17]), 11, blue, 'kalam', {
        ...tight,
        angle: -4,
        weight: 700
      });
      ribbon(a, at([11, 82, 78, 8], [5, 65, 37, 11]), 'SAMSTAG  /  11 UHR', blue, cream);
      label('place', 'BASTELWERKSTATT  ·  AB 5 JAHREN', at([4, 91, 92, 7], [3, 80, 42, 9]), blue);
    }
  ],
  grill: [
    'Glut & Gemüse',
    '#221510',
    a => {
      const {at, wide, text, full, banner, shape} = a;
      const flame = '#ff7138';
      full('hero', 'coals', {
        shadeColor: '#180c09',
        shadeDepth: wide ? 0.85 : 0.78,
        shadeAmount: 1,
        shadeAngle: wide ? 180 : 90
      });
      shape('shade', 'haze', '#170b06', at([-22, 48, 140, 64], [-20, -30, 93, 155]), {
        opacity: 0.94,
        bleed: true
      });
      ribbon(a, at([6, 41, 62, 9], [4, 9, 31, 11]), 'FREITAG AB 17 UHR', flame, '#1b100d', -5);
      text('title', 'GLUT &', at([5, 52, 90, 17], [4, 24, 42, 21]), wide ? 21 : 18, cream, 'antonsc', {
        ...left,
        ...tight
      });
      text('subtitle', 'GEMÜSE', at([5, 69, 90, 17], [4, 44, 42, 22]), wide ? 22 : 18, flame, 'antonsc', {
        ...left,
        ...tight
      });
      text(
        'brand',
        'GRILLKURS  /  IM MARKTHOF',
        at([6, 88, 84, 9], [4, 75, 41, 10]),
        banner ? 7 : 4,
        cream,
        'spacegrotesk',
        {...left, ...spacing}
      );
      shape('arrow', 'arrow', cream, at([82, 87, 12, 8], [37, 83, 9, 9]), {angle: -38});
    }
  ],
  oktoberfest: [
    'Auf die Wiesn!',
    '#123e84',
    a => {
      const {at, wide, shape, text, photo, label} = a;
      const blue = '#89cafa',
        gold = '#ffcf65';
      diamonds(a, blue, ...at([1, 1, 98, 8], [1, 2, 46, 8]));
      shape('arch', 'arch', gold, at([6, 11, 88, 46], [51, 6, 44, 88]));
      photo('hero', 'wiesn', at([7, 12, 86, 44], [51.6, 7.2, 42.8, 85.6]), {frame: 'arch'});
      text(
        'title',
        'Auf die Wiesn!',
        at([2, 56, 96, 22], [2, 21, 44, 29]),
        wide ? 18 : 15,
        cream,
        'lobster',
        {angle: -5, effect: 'shadow', accent: '#0e2c57', strength: 0.79}
      );
      text(
        'date',
        '18. – 25. September',
        at([5, 77, 90, 10], [3, 54, 42, 14]),
        wide ? 8 : 6.7,
        gold,
        'fraunces',
        {weight: 710, tracking: -0.033}
      );
      label('brand', 'FESTPLATZ  /  BLASMUSIK AB 18 UHR', at([6, 88, 88, 7], [4, 71, 41, 10]), cream);
      shape('heart', 'heart', '#ee5948', at([47, 96, 6, 3], [21, 85, 6, 9]), {square: true});
    }
  ]
};

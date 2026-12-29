import {template} from './artboard.js';
import {seasons, seasonMeta} from './seasons.js';
import {soft, pop, stars, confetti, checker, petals} from './season-ornaments.js';

import {actionStories} from './action-stories.js';

const cream = '#fff8e4',
  night = '#191431';
const tight = {tracking: -0.05, leading: 0.98};
const caps = {tracking: 0.105, bold: true};
function coupon({shape, text, at, banner}, badge, ink, title, value) {
  shape('coupon', 'rect', badge, at([13, 68, 74, 19], [5, 54, 38, 27]), {radius: 9, group: 'voucher'});
  for (const [id, x, l] of [
    ['l', 10, 3],
    ['r', 84, 41]
  ]) {
    shape('cut-' + id, 'ellipse', ink, at([x, 74.5, 6, 6], [l, 63.5, 4, 8]), {
      group: 'voucher',
      square: true
    });
  }
  text('label', title, at([18, 69, 34, 17], [8, 56, 16, 23]), banner ? 7 : 4, ink, 'spacegrotesk', {
    ...caps,
    group: 'voucher'
  });
  text('value', value, at([52, 68, 29, 19], [24, 54, 16, 27]), banner ? 15 : 11, ink, 'fraunces', {
    ...tight,
    weight: 790,
    group: 'voucher'
  });
}
const layouts = {
  ...actionStories,
  christmas: [
    'Zeit zum Schenken',
    'Gutschein Fest Weihnachten Shop Versand Geschenkkarte Geschenkidee',
    '#9d1224',
    a => {
      const {at, wide, text, shape, label, photo, banner} = a;
      const gold = '#ffd689';
      shape('glow', 'haze', '#ff7a56', at([-10, 5, 120, 85], [35, -26, 83, 150]), {opacity: 0.79});
      stars(a, gold);
      photo('present', 'gift', at([13, 23, 74, 45], [46, 12, 51, 78]), {
        ...soft,
        angle: -11,
        shadowColor: '#2b0519'
      });
      label('brand', 'DIE KLEINE MANUFAKTUR', at([5, 1, 90, 7], [4, 6, 42, 8]), gold);
      text('title', 'Für dich', at([4, 7, 92, 22], [2, 15, 44, 37]), wide ? 25 : 22, cream, 'parisienne', {
        angle: -6
      });
      coupon(a, cream, '#9d1224', 'GUTSCHEIN', '50 €');
      text(
        'cta',
        'In der Filiale & online erhältlich',
        at([6, 90, 88, 7], [3, 85, 42, 9]),
        banner ? 7 : 4.1,
        cream,
        'spacegrotesk',
        {weight: 600}
      );
    }
  ],
  easter: [
    'Osternest für zwei',
    'Gewinnspiel Verlosung Schokolade Mitmachen Osternest',
    '#fff19a',
    a => {
      const {at, wide, text, shape, photo, banner} = a;
      const bg = '#fff19a',
        ink = '#45259c';
      photo('back', 'eastereggs', at([0, 0, 100, 100], [42, 0, 58, 100]), {bleed: true});
      shape('backdrop', 'rect', bg, at([6, 5, 88, 91], [-8, -10, 62, 120]), {
        angle: wide ? -5 : -3,
        radius: wide ? 0 : 8
      });
      petals(a, '#ff738c', cream);
      text(
        'brand',
        'KAKAO & CO.   /   GEWINNSPIEL',
        at([10, 8, 80, 7], [4, 9, 42, 9]),
        banner ? 7 : 3.4,
        ink,
        'spacegrotesk',
        caps
      );
      text(
        'title',
        'Osternest\nfür zwei',
        at([8, 15, 84, 29], [3, 20, 45, 38]),
        wide ? 21 : 17,
        ink,
        'lilitaone',
        {...tight, angle: -3}
      );
      photo('bunny', 'bunny', at([22, 43, 56, 31], [51, 15, 44, 73]), {...pop, angle: 7});
      text(
        'copy',
        'Mit wem teilst du deins?',
        at([10, 76, 80, 8], [4, 62, 42, 12]),
        wide ? 7 : 5,
        ink,
        'spacegrotesk',
        {...tight, weight: 750}
      );
      text(
        'cta',
        'Bis 25.03. im Beitrag mitmachen',
        at([10, 84, 80, 7], [4, 75, 42, 10]),
        banner ? 7 : 3.9,
        ink,
        'spacegrotesk'
      );
    }
  ],
  carnival: [
    'Berliner-Duell',
    'Abstimmung Umfrage Duell Lieblingsberliner Krapfen Bäckerei',
    '#ff4e92',
    a => {
      const {at, wide, text, shape, label, photo, banner} = a;
      const red = '#db174f',
        lime = '#e4ff56',
        blue = '#3626ba';
      shape('back', 'rect', blue, at([-9, 47, 120, 68], [49, -10, 62, 120]), {bleed: true, angle: -8});
      shape('glitter', 'burst', lime, at([17, 26, 66, 48], [51, 12, 46, 74]), {square: true, angle: 6});
      confetti(a, [lime, '#ffa827', cream, '#796aff']);
      label('brand', 'KONFETTI BÄCKEREI', at([6, 1, 88, 6], [4, 5, 41, 9]), night);
      text(
        'title',
        'Dein Favorit?',
        at([2, 8, 96, 19], [2, 15, 46, 28]),
        wide ? 19 : 16,
        cream,
        'racingsansone',
        {...tight, angle: -5, effect: 'echo', accent: night, strength: 0.84}
      );
      photo('berliner', 'krapfen', at([10, 25, 79, 46], [48, 13, 51, 75]), {...pop, angle: 6});
      for (const [i, name] of ['Puderzucker', 'Streusel'].entries()) {
        const style = {group: 'choice' + i, angle: i ? 3 : -3};
        const pos = at([4 + i * 48, 73, 44, 12], [5, 46 + i * 15, 36, 13]);
        shape('tag' + i, 'rect', i ? lime : cream, pos, {...style, radius: 11});
        text('choice' + i, name, pos, banner ? 10 : 5.7, i ? blue : red, 'lilitaone', style);
      }
      shape('response', 'rect', blue, at([4, 89, 92, 8], [4, 80, 41, 11]), {radius: 6});
      text(
        'cta',
        'Schreib uns deine Wahl!',
        at([7, 89, 86, 8], [4, 80, 41, 11]),
        banner ? 8 : 4.7,
        cream,
        'spacegrotesk',
        {bold: true}
      );
    }
  ],
  halloween: [
    'Spukrabatt',
    'Code Gutschein Rabattcode Halloween Sale Countdown Aktionscode',
    '#150d20',
    a => {
      const {at, wide, text, shape, label, photo, banner} = a;
      const acid = '#dcff4f',
        orange = '#ff7119',
        lilac = '#d8b8ff';
      shape('flame', 'haze', '#b62505', at([2, 10, 96, 78], [39, -9, 74, 125]), {opacity: 0.9});
      stars(a, lilac);
      photo('pumpkin', 'pumpkin', at([10, 33, 80, 41], [42, 7, 55, 86]), {
        ...soft,
        angle: 9,
        shadowColor: '#08050a'
      });
      label('brand', 'NACHTMARKT   /   NUR AM 31.10.', at([4, 1, 92, 8], [3, 5, 43, 9]), lilac);
      text('value', '−31 %', at([3, 7, 94, 20], [3, 15, 42, 27]), wide ? 24 : 26, acid, 'blackopsone', {
        ...tight,
        angle: -5
      });
      text(
        'title',
        'AUF ALLE KÜRBISSE',
        at([10, 27, 83, 8], [4, 43, 41, 11]),
        wide ? 9 : 6.7,
        cream,
        'barlowcondensed',
        {...caps, weight: 800}
      );
      const stamp = {angle: -3, group: 'discount'};
      shape('ticket', 'rect', orange, at([13, 74, 74, 14], [6, 59, 37, 18]), stamp);
      text(
        'code',
        'CODE  /  BOO31',
        at([15, 74, 70, 14], [7, 59, 35, 18]),
        banner ? 12 : 7.8,
        night,
        'sourcecodepro',
        {...stamp, bold: true, tracking: -0.045}
      );
      text(
        'cta',
        'An der Kasse vorzeigen',
        at([8, 90, 84, 7], [4, 82, 41, 10]),
        banner ? 7 : 4.1,
        lilac,
        'sourcecodepro',
        {bold: true}
      );
    }
  ],
  summer: [
    'Letzte Sommertage',
    'Schlussverkauf Sommersale Sommermode Rabatt Fashion SSV',
    '#fff8e4',
    a => {
      const {at, wide, text, shape, full, banner} = a;
      const red = '#b6291b',
        orange = '#ff612f',
        yellow = '#ffee96',
        ink = '#0d387b';
      full('beach', 'riviera', {panX: 0.46, panY: 0.43});
      const pos = at([6, 56, 88, 39], [3, 8, 44, 84]);
      shape('card', 'rect', cream, pos, {angle: -2, radius: 5});
      text(
        'brand',
        'RIVIERA  /  SUMMER CLUB',
        at([10, 60, 78, 6], [6, 15, 37, 9]),
        banner ? 7 : 3.2,
        ink,
        'jetbrainsmono',
        {...caps, angle: -2}
      );
      text('title', 'Summer Sale', at([4, 65, 91, 16], [4, 25, 41, 26]), wide ? 19 : 15.5, red, 'lobster', {
        ...tight,
        angle: -2
      });
      text(
        'copy',
        'Auf die Sommerkollektion',
        at([9, 82, 81, 6], [6, 55, 38, 10]),
        wide ? 6 : 4.6,
        ink,
        'spacegrotesk',
        {angle: -2, bold: true}
      );
      text(
        'date',
        '20. – 31. AUGUST',
        at([8, 88, 82, 5], [6, 71, 38, 10]),
        banner ? 8 : 3.5,
        ink,
        'spacegrotesk',
        {...caps, angle: -2}
      );
      const angle = 10;
      shape('flash', 'burst', orange, at([59, 30, 39, 32], [68, 47, 27, 47]), {
        angle,
        square: true,
        group: 'deal'
      });
      text('value', '−30 %', at([63, 41, 31, 10], [70, 61, 23, 18]), wide ? 12 : 8.6, yellow, 'black', {
        angle,
        tracking: -0.06,
        group: 'deal'
      });
    }
  ],
  spring: [
    'Sag’s mit Tulpen',
    'Muttertag Blumen Vorbestellung Strauß Blumenladen Aktion Geschenk',
    '#ffd5e4',
    a => {
      const {at, wide, banner, text, shape, photo, label} = a;
      const ink = '#941740',
        cream = '#fff0c1',
        green = '#115937';
      photo('hero', 'cosmos', at([0, 0, 100, 100], [43, 0, 57, 100]), {bleed: true});
      shape('oval', 'ellipse', cream, at([6, 0, 88, 97], [-7, -18, 65, 136]));
      label('brand', 'BLÜTENWERK', at([19, 7, 62, 6], [7, 12, 40, 9]), green);
      text('title', 'Sag’s mit', at([8, 13, 84, 14], [4, 24, 44, 19]), wide ? 16 : 13, ink, 'dancingscript', {
        angle: -5,
        weight: 770
      });
      text('title2', 'Tulpen', at([7, 24, 86, 17], [4, 40, 44, 24]), wide ? 21 : 18, ink, 'bodonimoda', {
        ...tight,
        weight: 760
      });
      photo('bunch', 'tulips', at([21, 41, 58, 33], [50, 11, 45, 78]), {
        ...soft,
        angle: -12,
        shadowColor: '#791131',
        shadowOpacity: 0.45
      });
      text('copy', 'Zum Muttertag', at([14, 74, 72, 8], [4, 66, 44, 10]), wide ? 7 : 5.7, green, 'fraunces', {
        weight: 750
      });
      text(
        'cta',
        'Jetzt vorbestellen',
        at([15, 82, 70, 7], [4, 77, 44, 9]),
        banner ? 7 : 4.2,
        green,
        'spacegrotesk',
        {bold: true}
      );
    }
  ],
  autumn: [
    'Selbst pflücken',
    'Obsthof Pflückaktion Apfelernte Preis pro Kilo Familienausflug',
    '#ffd25c',
    a => {
      const {at, wide, banner, text, shape, label, photo} = a;
      const ink = '#183f24',
        red = '#a32b10';
      checker(a, '#e9742b');
      label('brand', 'OBSTHOF AM HANG', at([5, 1, 90, 7], [3, 5, 44, 8]), ink);
      text(
        'title',
        'Äpfel selber\npflücken',
        at([4, 7, 92, 26], [4, 17, 45, 37]),
        wide ? 16 : 14.5,
        ink,
        'youngserif',
        tight
      );
      photo('fruit', 'apples', at([1, 35, 95, 42], [45, 13, 53, 79]), {
        ...soft,
        angle: 5,
        shadowColor: '#813a00'
      });
      const stamp = {group: 'stamp', angle: -10};
      shape('seal', 'ellipse', ink, at([4, 34, 31, 25], [72, 4, 24, 35]), {...stamp, square: true});
      text('price', '2,50 €', at([7, 38, 25, 11], [74, 10, 20, 15]), wide ? 9 : 7, cream, 'fraunces', {
        ...stamp,
        ...tight,
        weight: 830
      });
      text('unit', 'PRO KG', at([8, 48, 23, 6], [75, 24, 18, 7]), banner ? 6 : 3.2, cream, 'spacegrotesk', {
        ...stamp,
        ...caps
      });
      text(
        'date',
        'SAMSTAG  /  9 – 15 UHR',
        at([5, 78, 90, 10], [4, 58, 41, 15]),
        wide ? 7 : 5.5,
        red,
        'spacegrotesk',
        {...caps}
      );
      text(
        'cta',
        'Korb mitbringen & los geht’s!',
        at([4, 89, 92, 7], [5, 74, 41, 11]),
        banner ? 8 : 4.4,
        ink,
        'spacegrotesk',
        {bold: true}
      );
    }
  ]
};
export const seasonStories = seasons.map(t => {
  const [name, tags, color, draw] = layouts[t.id];
  return template(t.id + '-story', name, 'Aktionen', color, draw, seasonMeta(t, 'Story', tags));
});

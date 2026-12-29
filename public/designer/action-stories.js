import {soft, pop, checker} from './season-ornaments.js';
import {diamonds, notebook, sparks} from './action-ornaments.js';

const cream = '#fff8e4',
  night = '#101224',
  rose = '#ffceda';
const tight = {tracking: -0.045, leading: 0.98};
const mono = {tracking: 0.06, weight: 680};
function tag({text, at, wide, banner, shape}, label, fill, color, angle = 0) {
  const box = at([11, 78, 78, 11], [4, 64, 39, 14]);
  const p = {group: 'action', angle};
  shape('tag', 'rect', fill, box, {...p, radius: 5});
  const [x, y, w, h] = box;
  text('cta', label, [x + 0.04 * w, y, w * 0.92, h], banner ? 7 : wide ? 5.4 : 4.7, color, 'spacegrotesk', {
    ...p,
    ...mono
  });
}
function foot({at, text, banner}, content, ink) {
  text('info', content, at([4, 91, 92, 7], [3, 82, 41, 9]), banner ? 7 : 3.85, ink, 'sans', {weight: 600});
}

export const actionStories = {
  blackfriday: [
    'Black Friday · Letzte Runde',
    'Countdown Ladenschluss Sale Freitag Öffnungszeiten',
    '#101114',
    a => {
      const {at, shape, text, photo, wide, label} = a;
      const lime = '#d4ff39',
        black = '#111214';
      photo('hero', 'bags', at(a.inset ? [-8, 24, 122, 46] : [0, 24, 100, 46], [47, 0, 53, 100]), {
        panY: 0.6,
        bleed: !a.inset
      });
      shape('shade', 'haze', '#0b0b0f', at([-12, 50, 120, 44], [-5, 0, 88, 100]), {opacity: 0.68});
      label('brand', 'VOLT  /  BLACK FRIDAY', at([4, 0, 92, 6], [4, 5, 39, 10]), lime);
      text(
        'title',
        'LETZTE RUNDE',
        at([3, 5, 94, 18], [3, 19, 41, 20]),
        wide ? 18 : 19,
        cream,
        'poster',
        tight
      );
      shape('banner', 'rect', lime, at([-6, 63, 112, 12], [2, 43, 43, 15]), {angle: -4, group: 'deadline'});
      text('time', 'BIS 24 UHR', at([4, 63, 92, 12], [3, 43, 41, 15]), wide ? 12 : 10, black, 'unbounded', {
        ...tight,
        weight: 850,
        angle: -4,
        group: 'deadline'
      });
      text(
        'cta',
        'Heute länger offen',
        at([4, 80, 92, 11], [3, 67, 41, 12]),
        wide ? 8 : 7,
        cream,
        'spacegrotesk',
        {...tight, weight: 650}
      );
      foot(a, 'Im Store und im Onlineshop', lime);
    }
  ],
  newyear: [
    'Ein gutes neues Jahr',
    'Grußkarte Neujahrsgrüße Kunden Danke Team',
    '#091935',
    a => {
      const {at, shape, text, photo, label, wide} = a;
      const gold = '#ffdc8c';
      const box = at([10, 6, 80, 46], [51, 8, 44, 84]);
      shape('frame', 'ellipse', gold, box, {square: true});
      photo('hero', 'cheers', at([11, 7, 78, 44], [51.6, 9, 42.8, 82]), {frame: 'oval', square: true});
      sparks(a, ...at([14, 18, 0.27, 20], [56, 20, 0.17, 28]), gold, 'sparkler');
      sparks(a, ...at([82, 48, 0.26, 17], [91, 68, 0.16, 32]), gold, 'fizz');
      shape('twinkle', 'spark', cream, at([17, 43, 5, 6], [51, 70, 3, 7]), {square: true});
      text('title', 'Frohes', at([3, 53, 94, 17], [2, 22, 44, 23]), wide ? 20 : 16, cream, 'bodonimoda', {
        ...tight,
        weight: 720
      });
      text('sub', 'neues Jahr!', at([4, 66, 92, 18], [4, 42, 41, 17]), wide ? 14 : 15, gold, 'parisienne', {
        angle: -6
      });
      label('brand', 'DANKE FÜR EUER VERTRAUEN', at([5, 90, 90, 7], [4, 73, 40, 9]), cream);
    }
  ],
  valentine: [
    'Post für dich',
    'Liebespost Valentinsgruß Gutschein Geschenk Abholung',
    '#fbd4de',
    a => {
      const {at, text, photo, shape, wide, label} = a;
      const red = '#990623';
      shape('paper', 'rect', red, at([16, 27, 69, 44], [55, 13, 38, 77]), {angle: 7});
      photo('hero', 'letter', at([15, 23, 70, 47], [51, 12, 39, 77]), {angle: -6, frame: 'postage'});
      label('brand', 'AMORE  /  14. FEBRUAR', at([5, 0, 90, 6], [4, 6, 40, 8]), red);
      text(
        'title',
        'Post für dich',
        at([4, 5, 92, 16], [3, 20, 42, 25]),
        wide ? 17 : 15,
        red,
        'abrilfatface',
        tight
      );
      shape('seal', 'heart', red, at([66, 59, 25, 17], [79, 62, 18, 29]), {
        group: 'stamp',
        angle: 12,
        square: true
      });
      text('value', '25 €', at([69, 62, 19, 9], [82, 69, 12, 12]), wide ? 6 : 5.8, cream, 'fraunces', {
        group: 'stamp',
        angle: 12,
        weight: 820
      });
      tag(a, 'LIEBESGUTSCHEIN', red, cream);
      foot(a, 'Mit deiner persönlichen Nachricht', red);
    }
  ],
  mothersday: [
    'Blumen vorbestellen',
    'Floristik Vorbestellung Lieferung Blumenladen Bouquet Pfingstrosen',
    '#532550',
    a => {
      const {at, shape, text, photo, label, wide} = a;
      const peach = '#ffcfad';
      shape('aura', 'haze', '#ca6997', at([-9, 12, 118, 60], [35, -8, 84, 120]));
      shape('back', 'ring', peach, at([20, 20, 60, 55], [52, 6, 42, 80]), {square: true, opacity: 0.65});
      photo('hero', 'peonies', at([7, 24, 86, 41], [45, 7, 54, 86]), {
        ...soft,
        shadowColor: '#1f0123',
        angle: -8
      });
      label('brand', 'BLÜTENWERK  /  MUTTERTAG', at([3, 0, 94, 7], [4, 7, 40, 8]), cream);
      text('title', 'Für Mama', at([3, 6, 94, 18], [2, 18, 45, 24]), wide ? 19 : 18, peach, 'fraunces', {
        ...tight,
        weight: 710
      });
      text(
        'sub',
        'von Herzen',
        at([4, 64, 92, 12], [4, 39, 40, 19]),
        wide ? 13 : 11,
        cream,
        'dancingscript',
        {angle: -7, weight: 700, effect: 'shadow', accent: '#47103b', strength: 0.8}
      );
      tag(a, 'STRAUSS VORBESTELLEN', peach, '#491440');
      foot(a, 'Bis Freitag bestellen, Sonntag abholen', cream);
    }
  ],
  fathersday: [
    'Werkstatt für zwei',
    'Werkstatt Reparatur Workshop Vater Kind Geschenk Zeit',
    '#143831',
    a => {
      const {at, wide, label, shape, photo, text} = a;
      const yellow = '#ffcc65';
      label('brand', 'HOLZ & HAND  /  VATERTAG', at([4, 1, 92, 7], [3, 5, 43, 9]), yellow);
      text('title', 'WERKSTATT', at([3, 8, 94, 15], [3, 18, 43, 19]), wide ? 18 : 16, cream, 'oswald', {
        ...tight,
        weight: 730
      });
      text('sub', 'für zwei', at([3, 21, 94, 12], [3, 35, 43, 17]), wide ? 12 : 11, yellow, 'kaushanscript', {
        angle: -5
      });
      shape('mark', 'sun', '#e77e32', at([15, 31, 70, 43], [46, 7, 51, 86]), {square: true});
      photo('hero', 'toolroll', at([10, 35, 80, 40], [46, 16, 51, 74]), {
        ...soft,
        angle: -5,
        shadowColor: '#051c14'
      });
      tag(a, 'VOGELHAUS BAUEN', yellow, '#163731', -3);
      foot(a, 'Samstag um 10 Uhr · Jetzt anmelden', cream);
    }
  ],
  school: [
    'Schullisten-Service',
    'Einkaufsliste Materialliste Schreibwaren Abholung Service',
    '#fff9e7',
    a => {
      const {at, wide, label, shape, photo, text} = a;
      const blue = '#163fb3';
      notebook(a, '#acc4ef');
      shape('circle', 'ellipse', '#ffdc41', at([16, 29, 69, 46], [55, 7, 36, 83]), {square: true});
      photo('books', 'notebooks', at([13, 32, 55, 40], [48, 18, 34, 64]), {
        ...soft,
        angle: 5,
        shadowOpacity: 0.29
      });
      photo('hero', 'pencils', at([45, 31, 43, 41], [68, 16, 27, 64]), {...pop, angle: 16});
      label('brand', 'PAPIER & KLECKS', at([5, 1, 90, 6], [3, 6, 40, 9]), blue);
      text('title', 'Schulliste', at([3, 6, 94, 16], [3, 20, 41, 20]), 17, blue, 'lilitaone', {
        ...tight,
        angle: -3
      });
      text('sub', 'schon fertig?', at([5, 20, 90, 11], [4, 41, 39, 13]), wide ? 11 : 9, '#b4192a', 'kalam', {
        angle: -3,
        weight: 700
      });
      tag(a, 'LISTE SCHICKEN', blue, cream);
      foot(a, 'Wir packen alles zur Abholung ein.', blue);
    }
  ],
  grill: [
    'Burger oder Mais?',
    'Duell Mitmachen Abstimmung Umfrage Grillmais Burger',
    '#ffcd56',
    a => {
      const {at, label, shape, text, photo, wide} = a;
      const red = '#a8240e';
      label('brand', 'KOHLE & CO.  /  GRILLDUELL', at([5, 1, 90, 7], [4, 6, 40, 9]), night);
      text(
        'title',
        'DEIN FAVORIT?',
        at([3, 8, 94, 19], [3, 19, 43, 28]),
        wide ? 21 : 18,
        red,
        'antonsc',
        tight
      );
      checker(a, '#f98b35', 42);
      photo('burger', 'vegburger', at([2, 28, 54, 34], [45, 10, 37, 48]), {
        ...soft,
        angle: -8,
        shadowColor: '#781f08'
      });
      photo('hero', 'corn', at([48, 38, 51, 38], [64, 48, 36, 44]), {
        ...soft,
        angle: 7,
        shadowColor: '#781f08'
      });
      shape('vs', 'ellipse', red, at([39, 44, 21, 16], [64, 41, 13, 22]), {square: true, group: 'poll'});
      text('or', 'VS', at([42, 47, 15, 10], [66, 45, 9, 14]), wide ? 8 : 7, cream, 'black', {
        angle: -8,
        group: 'poll'
      });
      tag(a, 'BURGER ODER MAIS?', red, cream, -3);
      foot(a, 'Was darf auf deinem Grill nie fehlen?', night);
    }
  ],
  oktoberfest: [
    'Weißwurstfrühstück',
    'Brezn Weißwurst Frühstück Reservierung Bayern',
    '#edf7ff',
    a => {
      const {at, photo, shape, wide, text, label} = a;
      const blue = '#123e80';
      diamonds(a, '#6eb6f4', ...at([-4, 3, 108, 8], [0, 2, 47, 10]));
      shape('plate', 'ellipse', '#b3defc', at([16, 27, 68, 45], [55, 10, 41, 82]), {square: true});
      photo('hero', 'sausages', at([19, 26, 74, 45], [52, 6, 46, 74]), {
        ...soft,
        angle: 10,
        shadowColor: '#472213',
        shadowOpacity: 0.36
      });
      photo('pretzel', 'pretzel', at([4, 48, 42, 27], [45, 49, 26, 44]), {...soft, angle: -12});
      text('title', 'Frühschoppen', at([3, 11, 94, 15], [2, 21, 44, 20]), wide ? 15 : 14, blue, 'lobster', {
        angle: -4
      });
      label('brand', 'ZUM MARKTSTANDL', at([5, 70, 90, 7], [3, 43, 41, 9]), blue);
      tag(a, 'SONNTAG AB 10 UHR', blue, cream);
      foot(a, 'Weißwurst & Brezn · Tisch reservieren', blue);
    }
  ]
};

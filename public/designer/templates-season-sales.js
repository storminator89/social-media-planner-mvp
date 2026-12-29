import {template} from './artboard.js';
import {seasons, seasonMeta} from './seasons.js';
import {soft, pop, stars, confetti, checker, petals, stripes} from './season-ornaments.js';
import {shopHeader, details, saleSeal} from './offer-card.js';

const offers = {
  christmas: {
    name: 'Stollenzeit',
    brand: 'BACKSTUBE № 5',
    dates: '15.12. – 23.12.',
    product: ['Christstollen', '500 g mit Marzipan', '9,99 €', '7,49 €', '14,98 €/kg'],
    seal: 'ellipse',
    price: 'fraunces',
    draw(a, t) {
      const {at, shape, photo, text, wide} = a;
      shape('glow', 'haze', '#2f7c50', at([0, 17, 100, 66], [50, 6, 48, 88]), {opacity: 0.94});
      shape('wreath', 'ring', t.accent, at([13, 15, 74, 63], [53, 12, 39, 76]), {square: true, opacity: 0.5});
      stars(a, t.accent);
      text('title', 'Stollenzeit', at([4, 8, 92, 18], [3, 12, 46, 25]), wide ? 18 : 16, t.ink, 'fraunces', {
        weight: 740,
        tracking: -0.067
      });
      photo('item0-photo', 'stollen', at([6, 28, 85, 43], [46, 13, 51, 78]), {
        ...soft,
        angle: -5,
        shadowColor: '#001f0e'
      });
    }
  },
  easter: {
    name: 'Schokohase im Angebot',
    brand: 'KAKAO & CO.',
    dates: '22.03. – 27.03.',
    product: ['Schokohase', 'Vollmilch · 150 g', '4,49 €', '2,99 €', '19,93 €/kg'],
    seal: 'flower',
    sealBg: '#fdedf1',
    sealInk: '#93134e',
    draw(a, t) {
      const {at, shape, photo, text, wide} = a;
      shape('egg', 'ellipse', t.accent, at([18, 23, 60, 47], [54, 9, 38, 83]), {angle: 17});
      petals(a, '#ff8159', '#fff1d2');
      text('title', 'Ei, wie fein!', at([3, 8, 94, 17], [2, 11, 45, 28]), wide ? 24 : 19, t.ink, 'cookie', {
        angle: -5
      });
      photo('item0-photo', 'bunny', at([16, 23, 66, 50], [50, 4, 43, 91]), {
        ...soft,
        angle: 5,
        shadowColor: '#95294c'
      });
    }
  },
  carnival: {
    name: 'Jeck & süß',
    brand: 'KONFETTI BÄCKEREI',
    dates: '04.02. – 09.02.',
    product: ['Berliner', '2 Stück mit Füllung', '3,80 €', '2,80 €'],
    draw(a, t) {
      const {at, shape, text, photo, wide} = a;
      shape('pow', 'burst', '#f63587', at([8, 19, 80, 54], [49, 8, 45, 84]), {angle: 15, square: true});
      confetti(a, [t.accent, '#ff97d3', '#59e2ff']);
      text('title', 'JECK & SÜSS', at([4, 7, 92, 20], [3, 13, 44, 26]), wide ? 22 : 14, t.accent, 'bungee', {
        angle: -4,
        tracking: -0.052
      });
      photo('item0-photo', 'krapfen', at([5, 27, 84, 46], [42, 13, 54, 76]), {...pop, angle: -12});
    }
  },
  halloween: {
    name: 'Kürbisalarm',
    brand: 'KÜRBISHOF',
    dates: '25.10. – 31.10.',
    product: ['Schnitzkürbis', 'Groß · je Stück', '6,99 €', '4,99 €'],
    sealBg: '#caff40',
    sealInk: '#211235',
    draw(a, t) {
      const {at, shape, photo, text, wide} = a;
      shape('moon', 'ellipse', '#9251e1', at([18, 20, 64, 52], [53, 6, 43, 84]), {square: true});
      stars(a, '#ceff40');
      text(
        'title',
        'KÜRBISALARM',
        at([3, 6, 94, 21], [3, 12, 44, 28]),
        wide ? 19 : 16,
        t.accent,
        'blackopsone',
        {tracking: -0.042}
      );
      photo('item0-photo', 'pumpkin', at([13, 24, 71, 47], [45, 11, 50, 79]), {
        ...soft,
        angle: -9,
        shadowColor: '#07021b',
        shadowOpacity: 0.85
      });
    }
  },
  summer: {
    name: 'Ciao, Gelato!',
    brand: 'KIOSK AM SEE',
    dates: '12.07. – 18.07.',
    product: ['Zwei Kugeln', 'In der Waffel', '3,60 €', '2,50 €'],
    sealBg: '#f83922',
    sealInk: '#fff9e2',
    draw(a, t) {
      const {at, shape, text, photo, wide} = a;
      shape('lemon', 'sun', '#ffcd38', at([11, 18, 77, 57], [47, 11, 48, 79]), {square: true});
      stripes(a, '#fa6744');
      text('title', 'Ciao, Gelato!', at([3, 8, 94, 17], [3, 12, 43, 24]), wide ? 22 : 17, t.ink, 'lobster', {
        angle: -4
      });
      photo('item0-photo', 'sorbet', at([18, 22, 63, 54], [48, 7, 41, 88]), {...pop, angle: 11});
    }
  },
  spring: {
    name: 'Tulpenzeit',
    brand: 'BLÜTENWERK',
    dates: '15.03. – 20.03.',
    product: ['Frische Tulpen', '12 Stiele · je Bund', '12,90 €', '8,90 €'],
    seal: 'ellipse',
    sealBg: '#ae1038',
    sealInk: '#fff9e2',
    price: 'fraunces',
    draw(a, t) {
      const {at, shape, photo, text, wide} = a;
      shape('bloom', 'flower', '#ff9caf', at([11, 19, 77, 55], [49, 9, 44, 85]), {angle: -9, square: true});
      text('title', 'Tulpenzeit', at([3, 6, 94, 19], [3, 11, 44, 27]), wide ? 23 : 19, t.ink, 'bodonimoda', {
        tracking: -0.067,
        weight: 730
      });
      photo('item0-photo', 'tulips', at([10, 26, 74, 46], [42, 12, 53, 82]), {
        ...soft,
        angle: -14,
        shadowColor: '#9d1739',
        shadowOpacity: 0.32
      });
    }
  },
  autumn: {
    name: 'Frisch geerntet',
    brand: 'OBSTHOF AM HANG',
    dates: '04.10. – 09.10.',
    product: ['Elstar-Äpfel', '2 kg · aus der Region', '5,99 €', '3,99 €', '2,00 €/kg'],
    sealBg: '#256239',
    sealInk: '#fff3df',
    draw(a, t) {
      const {at, shape, photo, text, wide} = a;
      shape('sunshine', 'ellipse', '#f8ad39', at([17, 25, 66, 45], [55, 11, 40, 78]), {square: true});
      checker(a, '#e46330');
      text(
        'title',
        'Frisch geerntet',
        at([4, 8, 92, 17], [3, 11, 44, 27]),
        wide ? 16 : 12,
        t.ink,
        'youngserif',
        {tracking: -0.055}
      );
      photo('item0-photo', 'apples', at([3, 26, 86, 46], [44, 12, 52, 78]), {
        ...soft,
        angle: -3,
        shadowColor: '#61250d'
      });
    }
  }
};
export const seasonSales = seasons.map(t => {
  const p = offers[t.id];
  return template(
    t.id + '-offer',
    p.name,
    'Angebote',
    t.paper,
    a => {
      if (a.inset) {
        const [mark, color] = {
          christmas: ['spark', t.accent],
          easter: ['flower', '#ff8159'],
          carnival: ['burst', t.accent],
          halloween: ['spark', t.ink],
          summer: ['sun', '#ffae00'],
          spring: ['flower', '#ff83b4'],
          autumn: ['checkers', t.accent]
        }[t.id];
        const trim = {group: 'edges', square: true, bleed: true, opacity: 0.38};
        a.shape('corner-a', mark, color, [-15, -13, 46, 24], {...trim, angle: 18});
        a.shape('corner-b', mark, color, [59, 84, 53, 29], {...trim, angle: -9});
        a.shape('corner-c', mark, color, [32, 89, 13, 7], {...trim, angle: -3});
        a.shape('corner-d', mark, color, [83, 1, 16, 10], {...trim, angle: -15});
      }
      shopHeader(a, p.brand, t.ink, p.dates);
      p.draw(a, t);
      const accent = ['christmas', 'carnival', 'halloween'].includes(t.id) ? t.accent : t.ink;
      details(a, p.product, t.ink, accent, p.price);
      saleSeal(a, p.sealBg || t.accent, p.sealInk || t.paper, p.seal);
    },
    seasonMeta(t, 'Angebot', 'Aktion Rabatt Ware Supermarkt Preis Aktionswoche ' + p.product[0])
  );
});

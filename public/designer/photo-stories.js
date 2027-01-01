import {stockPhotos} from '../workflows/design-model.mjs';
import {template, left, right, display} from './artboard.js';
import {normalizeLayer} from './layers.js';
import {edge} from './edition-shared.js';
import {frameStockPhoto} from './photo-focus.js';

const cream = '#fff7e6',
  brown = '#381e17',
  night = '#18221e';
const deck = {...left, weight: 650, tracking: 0.058};
const aside = {...right, weight: 570};

function story(key, name, paper, tags, draw) {
  return template(
    'foto-' + key,
    name,
    'Fotografie',
    paper,
    (a) => {
      const shot = (rect, sides = '', style = {}) => {
        const photo = a.photo('hero', key, rect, style);
        if (sides) edge(a, photo, sides);
        // Keep at least the head and shoulders on shallow cover banners. Use the
        // center strip of a channel cover for faces, even on a cropped phone.
        if (a.banner) {
          const channel = a.box([0, 0, 100, 100], false, true).w > a.box([0, 0, 100, 100]).w;
          if (channel) {
            const lift = ['markttag', 'projektteam', 'kaffeezeit', 'laufrunde'].includes(key) ? 0.8 : 0.4;
            photo.h *= 1 + lift;
          }
          const max = ['radmacher', 'bauatelier', 'backstube'].includes(key) ? 1.07 : 1.5;
          if (photo.w > photo.h * max) {
            const room = photo.w - photo.h * max;
            photo.x += room * (channel ? 0.5 : photo.x > photo.w / 2 ? 0.24 : 0.74);
            photo.w -= room;
          }
          normalizeLayer(photo);
        }
        return frameStockPhoto(photo);
      };
      draw(a, shot);
    },
    {tags: stockPhotos[key] + ' Fotoreportage natürlich realistisch ' + tags}
  );
}

function coffee(a, shot) {
  const {text, at, wide, banner} = a;
  shot(at([0, 0, 100, 100], [42, 0, 58, 100], [48, 0, 46, 100]), banner ? '' : wide ? 'trb' : 'lrtb', {
    shadeColor: '#211411',
    shadeDepth: wide ? 0.32 : a.inset ? 0.97 : 0.68,
    shadeAmount: 1,
    shadeAngle: wide ? 180 : 117
  });
  text(
    'brand',
    'CAFÉ NORA',
    at([6, 56, 55, 6], [5, 12, 34, 8]),
    banner ? 6.6 : wide ? 4.7 : 3.35,
    cream,
    'manrope',
    deck
  );
  text(
    'title',
    'Auf einen\nKaffee?',
    at([5, 61, 70, 27], [4.6, 24, 39, 49]),
    banner ? 25 : wide ? 17 : 14,
    cream,
    'playfairdisplay',
    {...display, leading: 1, weight: 560}
  );
  text(
    'sub',
    'Sonntags ab 9 Uhr',
    at([6, 90, 75, 6], [5, 78, 35, 10]),
    banner ? 7.8 : wide ? 5.6 : 4.1,
    cream,
    'manrope',
    {...left, weight: 520}
  );
}

function workshop(a, shot) {
  const {text, at, banner, wide, shape} = a;
  const red = '#b42c17';
  shot(
    at(a.inset ? [0, 0, 100, 67] : [9, 9.4, 82, 69], [0, 0, 45, 100], [4, 0, 36, 100]),
    banner ? '' : wide ? 'ltb' : a.inset ? 'ltr' : ''
  );
  text(
    'brand',
    'WERKSTATT 08',
    at([9, a.inset ? 69 : 1.8, 41, 5.7], [51, 8, 45, 9], [46, 5, 45, 10]),
    banner ? 6.6 : wide ? 4.7 : 3.65,
    night,
    'jetbrainsmono',
    deck
  );
  text(
    'title',
    'RAD-CHECK',
    at([8.2, 79.5, 53.8, 18.5], [50, 25, 45.5, 34], [45.5, 19, 51, 42]),
    banner ? 39 : wide ? 24 : 16,
    red,
    'poster',
    {...left, tracking: -0.024}
  );
  shape('line', 'line', night, at([66.5, 93, 24.5, 0.22], [51, 65, 44, 0.32], [46, 68, 50, 0.44]));
  text(
    'sub',
    'Licht & Bremsen',
    at([63.5, 80, 27.5, 12], [51, 69, 44, 11], [46, 71, 50, 12]),
    banner ? 8 : wide ? 6.1 : 3.8,
    night,
    'sans',
    {...(wide ? left : right), weight: 620}
  );
  text(
    'time',
    'Sa. 10–16 Uhr',
    at([52, a.inset ? 69 : 1.8, 39, 5.7], [51, 81, 44, 11], [46, 83, 50, 12]),
    banner ? 7 : wide ? 5.2 : 3.85,
    night,
    'sans',
    {...(wide ? left : right), weight: 570}
  );
}

function running(a, shot) {
  const {text, at, banner, wide} = a;
  const lime = '#eefab4';
  shot(at([0, 0, 100, 100], [43, 0, 57, 100], [51, 0, 42, 100]), banner ? '' : wide ? 'trb' : 'ltrb', {
    shadeColor: '#102c29',
    shadeAngle: wide ? 180 : 90,
    shadeAmount: 1,
    shadeDepth: wide ? 0.41 : a.inset ? 0.96 : 0.74
  });
  text(
    'brand',
    'LAUFTREFF AM SEE',
    at([5, 61, 82, 6], [5, 8, 36, 10], [5, 8, 45, 10]),
    banner ? 7 : wide ? 4.5 : 3.7,
    cream,
    'manrope',
    deck
  );
  text(
    'title',
    'Lauf mit.',
    at([4, 67, 91, 20], [4.5, 24, 38, 35], [4, 18, 45, 45]),
    banner ? 36 : 20.5,
    lime,
    'manrope',
    {...display, weight: 820, italic: true, tracking: -0.045}
  );
  text(
    'time',
    'Sonntag · 9 Uhr',
    at([5, 88, 59, 8], [5, 65, 35, 11], [5, 67, 42, 11]),
    banner ? 8.5 : wide ? 6.25 : 4.8,
    cream,
    'manrope',
    {...left, weight: 600}
  );
  text(
    'sub',
    '5 km',
    at([65, 87.6, 29, 8.5], [5, 77, 35, 13], [5, 78, 42, 13]),
    banner ? 9 : 6,
    cream,
    'manrope',
    {...(wide ? left : right), weight: 730}
  );
}

function flowerMarket(a, shot) {
  const {text, shape, at, wide, banner} = a;
  const plum = '#6e2225';
  text(
    'brand',
    'AM KIRCHPLATZ',
    at([5, a.inset ? 61 : 2, 55, 6], [5, 11, 42, 9]),
    banner ? 6.5 : wide ? 4.7 : 3.45,
    plum,
    'figtree',
    deck
  );
  text(
    'time',
    'Sa. 8–14 Uhr',
    at([61, a.inset ? 61 : 2, 34, 6], [5, 75, 42, 11]),
    banner ? 8.5 : wide ? 5.5 : 4.3,
    plum,
    'figtree',
    {...aside, ...(wide ? left : {})}
  );
  shot(
    at(a.inset ? [0, 0, 100, 59] : [5, 9.5, 90, 59.5], [51.5, 6, 44.5, 88], [52, 4, 39, 92]),
    a.inset ? 'ltr' : ''
  );
  text(
    'title',
    'Markttag',
    at([3, 69, 94, 18], [4.4, 22, 42.2, 29]),
    banner ? 31 : wide ? 22 : 17.6,
    plum,
    'fraunces',
    {align: wide ? 'left' : 'center', tracking: -0.064, weight: 470}
  );
  shape('line', 'line', plum, at([5, 89.7, 90, 0.17], [5, 68, 39, 0.22]));
  text(
    'sub',
    'Blumen, Brot und Zeit zum Plaudern',
    at([5, 90.5, 90, 7], [5, 51, 41, 16]),
    banner ? 7.1 : wide ? 4.75 : 4.15,
    plum,
    'figtree',
    {weight: 520, align: wide ? 'left' : 'center'}
  );
}

function breadClass(a, shot) {
  const {text, at, banner, wide} = a;
  const clay = '#943917';
  shot(at([45, 0, 55, 100], [49, 0, 51, 100], [51, 0, 33, 100]), banner ? '' : 'trb');
  text(
    'brand',
    'KORN & KRUME',
    at([4.5, 4, 37, 7], [5, 6, 34, 9]),
    banner ? 6.1 : wide ? 4.55 : 3,
    brown,
    'sourcesans3',
    deck
  );
  text(
    'title',
    'Brot\nbacken',
    at([4, 24, 38, 27], [4.5, 20, 36, 43], [4.5, 19, 42, 46]),
    banner ? 25 : wide ? 18 : 12.2,
    clay,
    'lora',
    {...display, weight: 590, tracking: -0.055}
  );
  text(
    'sub',
    'Sauerteigkurs\nfür Einsteiger',
    at([4.5, 53, 36.5, 13], [5, 64, 34, 16]),
    banner ? 7.7 : wide ? 5.6 : 4.65,
    brown,
    'sourcesans3',
    {...left, leading: 1.1, weight: 540}
  );
  text(
    'time',
    'Sa. 10–14 Uhr',
    at([4.5, 89, 36.5, 7], [5, 84, 36, 10]),
    banner ? 7 : wide ? 5.15 : 4,
    brown,
    'sourcesans3',
    {...left, weight: 680}
  );
}

function architect(a, shot) {
  const {text, shape, at, banner, wide} = a;
  const ink = '#202326';
  shot(at([23, 11, 72, 76], [4, 6, 43, 88], [4, 3, 36, 94]), a.inset ? 'r' : '');
  text(
    'brand',
    'FORM BÜRO',
    at([5, 1.7, 45, 7], [52, 6, 43, 9], [45, 5, 40, 10]),
    banner ? 6 : wide ? 5 : 3.6,
    ink,
    'inter',
    {...deck, weight: 720}
  );
  const title = text(
    'title',
    'Offenes Atelier',
    at([3, 11, 17, 76], [51.5, 22, 43, 37], [44.5, 23, 50, 37]),
    banner ? 25 : wide ? 16.3 : 14,
    ink,
    'inter',
    {...display, weight: 420, tracking: -0.06}
  );
  // Typeset along the spine of the photograph. The text is still one normal
  // editable layer, so a change of format can also return it to horizontal.
  if (!wide) {
    const {x, y, w, h} = title;
    Object.assign(title, {angle: -90, w: h, h: w, x: x + (w - h) / 2, y: y + (h - w) / 2});
    normalizeLayer(title);
  }
  shape('rule', 'line', ink, at([5, 89.6, 90, 0.18], [52, 64, 43, 0.24], [45, 63, 49, 0.33]));
  text(
    'sub',
    'Vom Modell zum Haus',
    at([5, 91, 90, 7], [52, 68, 43, 11], [45, 66, 49, 13]),
    banner ? 8.1 : wide ? 5.5 : 4.6,
    ink,
    'inter',
    {...left, weight: 570}
  );
  text(
    'time',
    'Fr. 16–20 Uhr',
    at([52, 1.7, 43, 7], [52, 80, 43, 11], [45, 79, 49, 13]),
    banner ? 7.4 : wide ? 5 : 3.9,
    ink,
    'inter',
    wide ? left : right
  );
}

function office(a, shot) {
  const {text, at, wide, banner} = a;
  const ink = '#142d38';
  shot(at([0, 32, 100, 68], [45, 0, 55, 100], [49, 0, 43, 100]), banner ? '' : wide ? 'trb' : 'lrb');
  text(
    'brand',
    'WERKRAUM',
    at([5, 1.5, 48, 6.5], [5, 9, 36, 10]),
    banner ? 6.8 : wide ? 4.5 : 3.5,
    ink,
    'inter',
    deck
  );
  text(
    'time',
    'Mi. 17 Uhr',
    at([56, 1.5, 39, 6.5], [5, 79, 34, 10]),
    banner ? 7.9 : wide ? 5.6 : 3.9,
    ink,
    'inter',
    wide ? left : right
  );
  text(
    'title',
    'KI im Alltag',
    at([4.4, 8, 91, 14], [4.7, 24, 37, 32], [4.7, 20, 40, 35]),
    banner ? 25 : wide ? 16 : 14.5,
    ink,
    'manrope',
    {...display, weight: 750, tracking: -0.038}
  );
  text(
    'sub',
    'Sprechstunde für kleine Teams',
    at([5, 22, 90, 7], [5, 56.5, 33, 17], [5, 56, 39, 18]),
    banner ? 7.7 : wide ? 5.7 : 4.35,
    ink,
    'inter',
    {...left, weight: 480}
  );
}

function pasta(a, shot) {
  const {text, at, wide, banner} = a;
  const wine = '#531e13';
  shot(at([0, 0, 100, 71], [0, 0, 56, 100], [4, 0, 45, 100]), banner ? '' : wide ? 'ltb' : 'ltr');
  text(
    'brand',
    'OSTERIA LINA',
    at([4.7, 72.5, 48, 6], [60, 9, 34, 9], [54, 8, 40, 9]),
    banner ? 6.3 : wide ? 4.8 : 3.35,
    wine,
    'sourcesans3',
    deck
  );
  text(
    'title',
    'Pilzpasta',
    at([4.2, 78, 58, 17.6], [59.3, 24, 36, 30], [53.5, 22, 42, 30]),
    banner ? 26 : wide ? 16.8 : 15.8,
    wine,
    'bodonimoda',
    {...display, italic: true, weight: 600}
  );
  text(
    'price',
    '12,50 €',
    at([65.5, 80, 29.5, 14], [60, 70, 35, 21], [54, 70, 41, 21]),
    banner ? 16 : wide ? 11 : 7.1,
    wine,
    'sourcesans3',
    {align: wide ? 'left' : 'right', weight: 580, tracking: -0.032}
  );
  text(
    'sub',
    'Mittags · 12–15 Uhr',
    at([55, 72.5, 40, 6], [60, 55, 35, 11], [54, 54, 41, 12]),
    banner ? 7.5 : wide ? 5.1 : 3.8,
    wine,
    'sourcesans3',
    {...(wide ? left : right), weight: 530}
  );
}

function grocer(a, shot) {
  const {text, at, wide, banner} = a;
  shot(at([0, 0, 100, 74], [46, 0, 54, 100], [50, 0, 40, 100]), banner ? '' : wide ? 'trb' : 'ltr');
  text(
    'title',
    'Frisch vom Hof',
    at([3, 74, 94, 16], [5, 25, 37, 38], [5, 24, 42, 37]),
    banner ? 24 : wide ? 17.6 : 13.2,
    cream,
    'sourceserif4',
    {weight: 480, leading: 0.97, align: wide ? 'left' : 'center', tracking: -0.058}
  );
  text(
    'brand',
    'HOF LINDENAU',
    at([5, 90.5, 42, 6.5], [5, 8, 37, 10]),
    banner ? 6.4 : wide ? 4.9 : 3.4,
    cream,
    'manrope',
    deck
  );
  text(
    'sub',
    'Do. bis Sa. · 9–17 Uhr',
    at([48, 90.5, 47, 6.5], [5, 77, 36, 12]),
    banner ? 7.8 : wide ? 5.4 : 3.8,
    cream,
    'manrope',
    {...(wide ? left : right), weight: 570}
  );
}

export const photoStories = [
  story('kaffeezeit', 'Auf einen Kaffee?', '#211411', 'Genuss Kaffee Porträt Sonntag', coffee),
  story('radmacher', 'Rad-Check', '#eee9db', 'Service Aktion Fahrradladen Reparatur Porträt', workshop),
  story('laufrunde', 'Lauf mit', '#102c29', 'Laufgruppe Fitness Training Joggen', running),
  story('markttag', 'Markttag', '#f4e1d4', 'Marktstand Blumen Paar regional Wochenende', flowerMarket),
  story('backstube', 'Brot backen', '#f5eede', 'Kurs Sauerteig Brot Workshop Handwerk', breadClass),
  story('bauatelier', 'Offenes Atelier', '#f1f0eb', 'Architektur Büro Modell Tag der offenen Tür', architect),
  story('projektteam', 'KI im Alltag', '#dae7f0', 'Business Seminar KI Workshop Beratung', office),
  story('pilzpasta', 'Pilzpasta', '#fcf2d4', 'Mittagskarte Tagesgericht Gastronomie Pasta', pasta),
  story('hofladen', 'Frisch vom Hof', '#153b2a', 'Biohof Landwirtschaft Öffnungszeiten Porträt', grocer)
];

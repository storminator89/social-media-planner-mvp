import {template, white, paper, left, right, citrus} from './artboard.js';
const vanilla = '#fff5d8',
  pink = '#ffb6cc';
function poster(name, title, bg, draw, tags) {
  return template('qr-' + name, title, 'QR-Code', bg, draw, {tags: 'QR Code QRCode Link ' + tags});
}
// Bleeding bands on Story covers follow the same safe-area edge as the copy.
function edge(box, inset, y) {
  return inset ? (100 * box([0, y, 100, 1]).y) / box([0, 0, 100, 100], false, true).h : y;
}
export const codeTemplates = [
  poster(
    'market',
    'Wochenprospekt',
    vanilla,
    ({qr, shape, label, text, photo, wide, banner, at, box, inset}) => {
      const grass = '#18572f';
      shape('bar', 'rect', grass, at([0, 0, 100, edge(box, inset, 69)], [0, 0, 100, 100]), {bleed: true});
      label('brand', 'MARKTHALLE', at([6, 3, 56, 6], [4, 6, 40, 9]), vanilla, left);
      label('date', 'KW  23', at([68, 3, 26, 6], [69, 6, 27, 9]), vanilla, right);
      text('title', 'Frisch', at([4, 8, 92, 21], [4, 21, 36, 24]), banner ? 28 : 23, white, 'fraunces', {
        bold: true,
        tracking: -0.067,
        ...left
      });
      text('sub', 'gespart!', at([4, 25, 92, 21], [4, 43, 35, 24]), banner ? 30 : 23, '#d7f358', 'fraunces', {
        bold: true,
        tracking: -0.067,
        ...left
      });
      const circle = at([12, 44, 76, 31], [43, 20, 30, 72]);
      shape('plate', 'ellipse', '#e2f693', circle, {square: true});
      photo('hero', 'tomato', at([3, 43, 52, 32], [41, 34, 20, 55]), {fit: 'contain', angle: -12});
      photo('hero2', 'peppers', at([44, 43, 54, 32], [54, 20, 21, 57]), {fit: 'contain', angle: 12});
      shape('ticket', 'rect', vanilla, at([3, 76, 94, 23], [75, 20, 23, 75]), {radius: 8});
      qr('link', at([67, 75, 29, 23], [77, 27, 19, 40]), {qrInk: grass, qrPaper: vanilla});
      text('cta', 'Alle Angebote', at([6, 78, 59, 9], [76, 68, 21, 10]), banner ? 9 : 7.8, grass, 'sans', {
        bold: true,
        tracking: -0.045,
        align: wide ? 'center' : 'left'
      });
      text(
        'period',
        'Jetzt durchblättern',
        at([6, 87, 60, 7], [76, 78, 21, 10]),
        banner ? 7 : 4.7,
        grass,
        'sans',
        {align: wide ? 'center' : 'left'}
      );
    },
    'Blättern Supermarkt Prospekt Aktionen Wochenangebote Gemüse Markt Rabatt'
  ),
  poster(
    'menu',
    'Die Speisekarte',
    paper,
    ({qr, shape, label, text, photo, box, inset, at, banner}) => {
      const red = '#9d231b',
        cream = '#fff7e2';
      const boundary = edge(box, inset, 54);
      photo('hero', 'pasta', at([0, 0, 100, boundary + 2], [52, 0, 48, 100]), {bleed: true});
      shape('band', 'rect', cream, at([0, boundary, 100, 100 - boundary], [0, 0, 53, 100]), {bleed: true});
      shape('ribbon', 'rect', red, at([0, boundary, 100, 1.3], [0, 0, 53, 2]), {bleed: true});
      shape('hairline', 'rect', red, at([0, boundary + 2, 100, 0.42], [0, 3, 53, 0.65]), {bleed: true});
      label('brand', 'OSTERIA   /   N° 21', at([6, 60, 82, 6], [4, 10, 46, 9]), red, left);
      text('title', 'A tavola!', at([5, 67, 61, 13], [4, 18, 47, 25]), banner ? 25 : 14, red, 'serif', {
        italic: true,
        tracking: -0.038,
        ...left
      });
      text('cta', 'Zur Speisekarte', at([6, 82, 59, 7], [4, 54, 25, 12]), banner ? 10 : 5.7, red, 'sans', {
        tracking: -0.03,
        bold: true,
        ...left
      });
      text(
        'address',
        'Täglich ab 12 Uhr',
        at([6, 90, 58, 5], [4, 67, 26, 10]),
        banner ? 8 : 4.1,
        red,
        'sans',
        left
      );
      qr('link', at([66, 69, 30, 25], [30, 49, 21, 41]), {qrInk: red, qrPaper: cream, pattern: 'rounded'});
    },
    'Menü Gastronomie Preise Restaurant Pasta Karte Bestellung Italien'
  ),
  poster(
    'sound',
    'Konzerttickets',
    '#181029',
    ({qr, shape, label, text, box, inset, full, at, wide, banner}) => {
      const lilac = '#bbb1ff',
        deep = '#181029';
      full('crowd', 'beats', {panY: 0.3, filter: 'noir'});
      const boundary = edge(box, inset, 57);
      shape('band', 'rect', deep, at([0, boundary, 100, 100 - boundary], [0, 0, 48, 100]), {bleed: true});
      shape('line', 'rect', citrus, at([0, boundary, 100, 2.45], [47, 0, 2, 100]), {bleed: true});
      const tag = at([4, 5, 39, 9], [53, 6, 22, 12]);
      shape('pink', 'rect', lilac, tag, {angle: -4, group: 'when'});
      text('date', 'FR / 20:00', tag, banner ? 9 : 4.8, deep, 'mono', {
        bold: true,
        angle: -4,
        group: 'when'
      });
      text('title', 'NACHT', at([4, 62, 60, 14], [4, 8, 39, 24]), banner ? 31 : 20, citrus, 'poster', {
        tracking: -0.024,
        ...left
      });
      text('sub', 'SCHICHT', at([4, 76, 60, 14], [4, 31, 40, 24]), banner ? 31 : 20, white, 'poster', {
        tracking: -0.024,
        ...left
      });
      label('place', 'HALLE 03', at([5, 91, 57, 6], [5, 68, 18, 11]), lilac, left);
      qr('link', at([67, 64, 28, 24], [25, 57, 19, 36]), {qrInk: deep, qrPaper: lilac});
      text('cta', 'Tickets', at([65, 89, 32, 7], [4, 79, 20, 10]), banner ? 10 : 5, lilac, 'sans', {
        bold: true,
        align: wide ? 'left' : 'center'
      });
    },
    'Konzert Live Musik Event Eintritt Club Festival Party Karten'
  ),
  poster(
    'gift',
    'Eine kleine Auszeit',
    pink,
    ({qr, shape, label, text, photo, at, banner}) => {
      const cherry = '#9d173c';
      label('brand', 'MAISON  /  LILI', at([5, 4, 91, 5], [5, 7, 90, 8]), cherry);
      text('title', 'Für dich', at([5, 10, 90, 16], [3, 15, 50, 23]), banner ? 24 : 17, cherry, 'fraunces', {
        italic: true,
        tracking: -0.05
      });
      shape('flower', 'flower', cherry, at([13, 26, 74, 43], [53, 15, 41, 75]), {square: true, angle: 12});
      photo('hero', 'gift', at([16, 26, 69, 44], [56, 18, 37, 71]), {fit: 'contain', angle: -13});
      shape('coupon', 'ticket', vanilla, at([3, 69, 94, 28], [3, 41, 49, 53]));
      text('price', '25 €', at([10, 72, 48, 13], [6, 47, 24, 21]), banner ? 18 : 13, cherry, 'black', {
        tracking: -0.055
      });
      label('cta', 'GUTSCHEIN', at([9, 86, 50, 6], [6, 73, 24, 8]), cherry);
      qr('link', at([59, 71, 29, 24], [30, 47, 19, 40]), {qrInk: cherry, qrPaper: vanilla, pattern: 'dots'});
    },
    'Gutschein Geschenk Shop Shopping Valentinstag Weihnachten'
  ),
  poster(
    'jobs',
    'Wir suchen dich',
    '#223fb2',
    ({qr, shape, label, text, photo, at, banner}) => {
      const blue = '#223fb2';
      label('brand', 'STUDIO   /   KÖLN', at([5, 3, 90, 7], [4, 4, 46, 9]), white, left);
      text('title', 'HEY, DU!', at([3, 9, 94, 19], [3, 13, 51, 25]), banner ? 23 : 19, vanilla, 'black', {
        tracking: -0.065,
        ...left
      });
      const poster = at([6, 29, 88, 41], [55, 6, 40, 88]);
      photo('hero', 'speaker', poster, {frame: 'arch', panY: 0.18});
      const sticker = at([4, 28, 26, 23], [75, 2, 23, 29]);
      shape('seal', 'burst', citrus, sticker, {square: true, angle: -11, group: 'job'});
      text('job', 'Job!', sticker, banner ? 12 : 7.6, blue, 'hand', {angle: -15, group: 'job'});
      text('role', 'Designerin', at([5, 74, 59, 9], [4, 45, 24, 11]), banner ? 11 : 8, white, 'sans', {
        ...left,
        tracking: -0.04,
        bold: true
      });
      text(
        'sub',
        'Vollzeit · m/w/d',
        at([5, 83, 59, 6], [4, 59, 24, 12]),
        banner ? 8 : 4.7,
        white,
        'sans',
        left
      );
      label('cta', 'JETZT BEWERBEN', at([5, 91, 59, 6], [4, 77, 27, 11]), citrus, left);
      qr('link', at([65, 72, 30, 25], [31, 45, 20, 43]), {qrInk: blue, qrPaper: white, pattern: 'rounded'});
    },
    'Karriere Recruiting Einstieg Stellenanzeige Bewerbung Mitarbeitende'
  ),
  poster(
    'hotel',
    'Zeit zu zweit',
    '#f7edd6',
    ({qr, shape, label, text, photo, rule, at, wide, banner}) => {
      const cocoa = '#2a2514';
      photo('hero', 'riviera', at([5, 13, 90, 38], [4, 8, 47, 84]), {panY: 0.56});
      rule('edge', cocoa, wide ? 56 : 5, wide ? 43 : 53, wide ? 40 : 90);
      label('brand', 'PORTO   /   SUITES', at([5, 3, 90, 7], [55, 8, 42, 8]), cocoa);
      text('title', 'Ans Meer', at([5, 55, 90, 13], [54, 17, 44, 21]), banner ? 23 : 14, cocoa, 'serif', {
        italic: true,
        tracking: -0.04
      });
      text('title2', '2 Nächte', at([6, 71, 56, 9], [56, 49, 20, 12]), banner ? 11 : 7, cocoa, 'sans', {
        bold: true,
        tracking: -0.038,
        ...left
      });
      text('price', 'ab 149 €', at([6, 80, 56, 7], [56, 61, 19, 11]), banner ? 9 : 5.7, cocoa, 'sans', left);
      label('cta', 'ZIMMER BUCHEN', at([6, 90, 54, 6], [56, 77, 21, 11]), cocoa, left);
      qr('link', at([64, 70, 30, 25], [77, 48, 19, 40]), {qrInk: cocoa, qrPaper: '#f7edd6'});
    },
    'Reservieren Hotel Urlaub Reise Aktion Reisebüro Sommer Übernachtung Buchen'
  )
];

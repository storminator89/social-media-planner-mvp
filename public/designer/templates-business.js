import {blue, citrus, crimson, ink, left, right, white, template, display, paper} from './artboard.js';
const lilac = '#c2baff',
  mint = '#99e7cb',
  rose = '#ffaccf',
  red = '#ff6237';
export const businessTemplates = [
  template('job', 'Stellenanzeige', 'Business', blue, ({shape, label, text, at, banner}) => {
    shape('shape', 'flower', rose, at([49, 42, 66, 61], [54, 2, 57, 96]), {square: true, bleed: true});
    shape('icon', 'arrow', blue, at([67, 59, 25, 24], [69, 32, 24, 36]), {square: true, angle: -35, bleed: true});
    label('brand', 'NORD   /   KREATIV', [5, 4, 68, 7], white, left);
    text(
      'title',
      'Komm ins\nTeam.',
      at([4, 18, 93, 33], [4, 21, 63, 46]),
      banner ? 24 : 16,
      white,
      'black',
      display
    );
    text(
      'position',
      'Art Direction\n(m/w/d)',
      at([5, 59, 50, 16], [5, 68, 49, 22]),
      banner ? 10 : 6.5,
      citrus,
      'sans',
      {...left, bold: true}
    );
    text('place', 'Hamburg  /  Hybrid', at([5, 87, 56, 7], [59, 85, 36, 9]), banner ? 6 : 4, white, 'mono', left);
  }),
  template('tips', 'Drei Tipps', 'Tipps', lilac, ({shape, text, label, at, banner}) => {
    label('brand', 'KURZ ERKLÄRT', [5, 4, 62, 7], ink, left);
    text('number', '3', at([0, 5, 50, 55], [1, 14, 39, 75]), banner ? 70 : 74, ink, 'black', {tracking: -0.09});
    shape('standout', 'spark', citrus, at([48, 19, 40, 33], [32, 5, 15, 21]), {square: true});
    text(
      'tip',
      'Tipps für\nbessere Fotos',
      at([5, 60, 90, 25], [45, 30, 51, 39]),
      banner ? 19 : 12,
      ink,
      'black',
      display
    );
    text('hint', 'Zum Speichern', at([6, 89, 55, 7], [46, 75, 38, 10]), banner ? 8 : 4.7, ink, 'sans', {
      ...left,
      bold: true
    });
    shape('arrow', 'arrow', ink, at([78, 87, 16, 8], [86, 73, 9, 13]));
  }),
  template('signal', 'Neues Produkt', 'Business', '#1b1638', ({shape, text, label, at, banner}) => {
    shape('blur', 'haze', '#654af2', [8, -58, 150, 154], {bleed: true});
    shape('orb', 'orbit', lilac, at([18, -23, 106, 82], [47, -19, 77, 126]), {
      square: true,
      angle: -26,
      bleed: true
    });
    label('brand', 'NEU IM STUDIO', [6, 5, 72, 8], white, left);
    text(
      'title',
      'Ein Ort für\nalle Ideen.',
      at([5, 51, 90, 31], [4, 31, 62, 43]),
      banner ? 24 : 15,
      white,
      'black',
      display
    );
    text('link', 'Jetzt ausprobieren', at([6, 85, 74, 8], [5, 79, 52, 10]), banner ? 9 : 5, citrus, 'sans', {
      ...left,
      bold: true
    });
    shape('arrow', 'arrow', citrus, at([79, 83, 14, 10], [82, 73, 11, 18]), {angle: -35, square: true});
  }),
  template('goal', 'Meilenstein', 'Community', ink, ({shape, label, text, at, banner}) => {
    shape('orbit', 'ring', blue, at([-20, -17, 140, 130], [-15, -57, 130, 198]), {bleed: true, angle: -25});
    text('num', '10.000', at([4, 32, 92, 27], [5, 24, 90, 36]), banner ? 35 : 25, paper, 'black', {
      tracking: -0.06
    });
    text('line', 'Danke euch!', at([7, 56, 86, 17], [8, 58, 84, 21]), banner ? 16 : 12, citrus, 'hand', {
      angle: -6
    });
    shape('star', 'spark', rose, at([60, 13, 22, 17], [64, 7, 18, 18]), {square: true});
    label('brand', 'MENSCHEN IN DER COMMUNITY', [4, 83, 92, 8], white);
  }),
  template('quiz', 'Entweder oder', 'Community', '#fc9638', ({shape, label, text, at, banner}) => {
    label('head', 'EURE MEINUNG', [7, 7, 86, 7], ink);
    text(
      'title',
      'Team früh oder\nTeam spät?',
      at([5, 20, 90, 29], [5, 19, 90, 35]),
      banner ? 17 : 12,
      ink,
      'black',
      {tracking: -0.055}
    );
    for (const [i, name] of ['Frühaufsteher', 'Nachteule'].entries()) {
      const box = at([7, 58 + 16 * i, 86, 12], [5 + 47 * i, 66, 43, 17]);
      shape('bg' + i, 'rect', i ? ink : paper, box, {radius: 47, group: 'poll' + i});
      text('option' + i, name, box, banner ? 11 : 5.7, i ? paper : ink, 'sans', {bold: true, group: 'poll' + i});
    }
  }),
  template('recap', 'Monatsrückblick', 'Business', '#ddf1ec', ({text, label, shape, at, banner}) => {
    const fg = '#06443f';
    label('brand', 'STUDIO   /   RÜCKBLICK', [5, 6, 76, 6], fg, left);
    text('metric', '+32 %', at([4, 19, 92, 29], [4, 21, 60, 41]), banner ? 35 : 26, fg, 'black', {
      ...left,
      tracking: -0.06
    });
    text(
      'name',
      'Mehr Anmeldungen\nim letzten Monat',
      at([5, 48, 90, 17], [5, 64, 55, 25]),
      banner ? 10 : 7.7,
      fg,
      'sans',
      {...left, bold: true}
    );
    for (let i = 0; i < 5; i++) {
      const n = [9, 14, 12, 17, 22][i];
      shape(
        'bar' + i,
        'rect',
        i === 4 ? '#128b6e' : '#8bd2b9',
        at([6 + i * 18, 93 - n, 16, n], [62 + i * 7, 90 - 3 * n, 6, 3 * n]),
        {radius: 8}
      );
    }
  }),
  template('open', 'Öffnungszeiten', 'Business', '#ffdc90', ({label, rule, text, at, banner, shape}) => {
    const fg = '#562a2b';
    label('brand', 'GUTEN MORGEN', [6, 5, 68, 7], fg, left);
    shape('icon', 'sun', red, [78, 4, 17, 14], {square: true});
    text('title', 'Wir sind da.', at([5, 18, 90, 19], [5, 16, 75, 24]), banner ? 20 : 14, fg, 'serif', display);
    for (const [i, [day, time]] of [
      ['Mo – Fr', '8 – 19 Uhr'],
      ['Samstag', '9 – 17 Uhr'],
      ['Sonntag', 'Geschlossen']
    ].entries()) {
      const y = 43 + i * 15;
      rule('line' + i, fg, 6, y, 88);
      text('day' + i, day, [6, y + 2, 43, 10], banner ? 8 : 5.1, fg, 'sans', left);
      text('time' + i, time, [48, y + 2, 46, 10], banner ? 8 : 5.1, fg, 'sans', {...right, bold: true});
    }
  }),
  template('brief', 'Kurznachricht', 'Business', paper, ({shape, rule, text, label, at, banner}) => {
    label('brand', 'TAGESNOTIZ', [5, 4, 59, 7], ink, left);
    label('time', '08:00', [65, 4, 30, 7], ink, right);
    rule('hr', ink, 5, 13, 90);
    shape('tag', 'rect', crimson, at([5, 22, 36, 11], [5, 18, 27, 13]), {group: 'tag'});
    text('kind', 'UPDATE', at([6, 22, 34, 11], [6, 18, 25, 13]), banner ? 9 : 5.8, white, 'black', {group: 'tag'});
    text(
      'headline',
      'Was sich ab\nJuni ändert',
      at([4, 36, 92, 34], [4, 33, 92, 41]),
      banner ? 20 : 15,
      ink,
      'serif',
      display
    );
    rule('foot-rule', ink, 5, 78, 90);
    text('issue', 'Alle Neuigkeiten im Überblick', [5, 80, 85, 13], banner ? 9 : 4.6, ink, 'sans', {
      ...left,
      bold: true
    });
  }),
  template('checklist', 'Checkliste', 'Tipps', '#f5eefe', ({label, text, shape, banner}) => {
    label('brand', 'VOR DEM POSTEN', [6, 4, 75, 6], blue, left);
    text('headline', 'Checkliste', [5, 11, 90, 17], banner ? 16 : 14, ink, 'black', display);
    for (const [i, value] of [
      'Bildformat prüfen',
      'Alt-Text ergänzen',
      'Kanal auswählen',
      'Zeit festlegen'
    ].entries()) {
      const y = 32 + 15 * i;
      shape('point' + i, 'rect', blue, [6, y, 10, 10], {
        square: true,
        radius: 20,
        outline: true,
        group: 'point' + i
      });
      text('tip' + i, value, [20, y, 76, 10], banner ? 9 : 6, ink, 'sans', {
        ...left,
        bold: true,
        group: 'point' + i
      });
    }
  }),
  template('demo', 'Video-Titelbild', 'Tipps', '#f2e54b', ({photo, shape, text, label, at, banner}) => {
    photo('hero', 'speaker', at([0, 0, 100, 51], [51, 0, 49, 100]), {saturation: 0, panY: 0.28, bleed: true});
    text(
      'headline',
      'SO GEHT\nDESIGN',
      at([5, 56, 90, 32], [5, 10, 45, 63]),
      banner ? 30 : 24,
      ink,
      'poster',
      left
    );
    label('sub', 'IN FÜNF MINUTEN', at([6, 90, 86, 6], [5, 80, 45, 11]), ink, left);
    shape('mark', 'spark', crimson, at([66, 41, 26, 21], [38, 23, 23, 33]), {square: true});
  }),
  template('stamp', 'Monogramm', 'Profil', blue, ({text, shape, at, banner}) => {
    shape('base', 'flower', lilac, at([6, 6, 88, 88], [20, 5, 60, 90]), {square: true, angle: -9});
    text('symbol', 'Aa', [12, 18, 76, 61], banner ? 42 : 40, ink, 'serif', {tracking: -0.09, angle: -8});
  }),
  template('studio-mark', 'Studio-Logo', 'Profil', rose, ({text, shape, at, banner}) => {
    shape('sun', 'sun', crimson, at([20, 13, 60, 58], [27, 8, 46, 55]), {square: true});
    text('brand', 'sonne.', [9, 51, 82, 30], banner ? 21 : 21, ink, 'black', {tracking: -0.08});
  }),
  template('headline', 'Profilbanner', 'Profil', '#262339', ({text, shape, label, at, banner, wide}) => {
    shape('orbit', 'orbit', mint, at([22, 0, 72, 60], [62, -12, 47, 126]), {square: true, angle: 15, bleed: true});
    text(
      'name',
      'Studio Nord',
      at([4, 57, 92, 17], [13, 25, 56, 27], [18, 26, 52, 28]),
      banner ? 28 : 13,
      white,
      'black',
      {tracking: -0.04}
    );
    label(
      'description',
      'FORM   /   FARBE   /   RAUM',
      at([6, 77, 88, 8], [12, 57, 58, 11], [18, 58, 52, 11]),
      mint
    );
  })
];

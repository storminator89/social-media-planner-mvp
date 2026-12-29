import {blue, citrus, crimson, ink, left, right, white, template, display, paper} from './artboard.js';
const plum = '#402241',
  pink = '#ffb7d4',
  red = '#eb4829',
  navy = '#141953',
  cream = '#f8edd3',
  lemon = '#fff48a';

export const editorialTemplates = [
  template('voice', 'Podcast-Gast', 'Events', '#ff5933', ({photo, shape, label, text, at, wide, banner}) => {
    photo('hero', 'speaker', at([0, 24, 100, 76], [49, 0, 51, 100], [64, 0, 36, 100]), {bleed: true, panY: 0.28});
    shape('band', 'rect', '#ff5933', at([0, 0, 100, 27], [0, 0, 50, 100], [0, 0, 64, 100]), {bleed: true});
    label('series', 'DAS GESPRÄCH', at([5, 2, 68, 6], [5, 7, 40, 9]), ink, left);
    text(
      'headline',
      'KOPFSACHE',
      at([4, 8, 92, 17], [4, 20, 43, 26], [4, 21, 52, 34]),
      banner ? 34 : 22,
      cream,
      'poster',
      left
    );
    text(
      'guest',
      'Mit Mira Lind',
      at([8, 87, 64, 9], [5, 54, 40, 12], [5, 60, 37, 18]),
      banner ? 12 : 8.6,
      cream,
      'hand',
      {angle: -5, ...left}
    );
    const stamp = at([69, 70, 30, 26], [5, 69, 20, 29], [46, 52, 16, 43]);
    shape('sun', 'burst', lemon, stamp, {square: true, group: 'date'});
    text('ep', '#08', stamp, banner ? 14 : 7.7, ink, 'black', {angle: 12, group: 'date'});
  }),
  template('escape', 'Reisetagebuch', 'Lifestyle', '#083638', ({full, label, text, shape, at, wide, banner}) => {
    full('hero', 'coast');
    shape('shade', 'wash', '#041d24', [0, 0, 100, 100], {bleed: true, opacity: 0.8});
    label('edition', 'SÜDEN   /   REISEN', at([6, 5, 75, 6], [5, 8, 46, 6]), white, left);
    text(
      'place',
      'Sardegna',
      at([4, 69, 92, 16], [4, 56, 68, 26], [6, 42, 60, 32]),
      banner ? 35 : 20,
      paper,
      'serif',
      {...display, italic: true}
    );
    text('sub', 'Drei Tage am Meer', at([6, 85, 80, 8], [5, 82, 60, 9]), banner ? 8 : 4.7, white, 'sans', left);
    shape('flower', 'sun', lemon, at([77, 3, 18, 16], [82, 8, 13, 22]), {square: true});
  }),
  template('studio', 'Aus dem Atelier', 'Lifestyle', '#351508', ({full, shape, label, text, at, wide, banner}) => {
    full('hero', 'clay');
    shape('light', 'wash', '#230e04', [0, 0, 100, 100], {bleed: true, opacity: 0.88});
    label('series', 'OFFENES ATELIER', [5, 6, 62, 7], cream, left);
    text(
      'title',
      'Von Hand\ngeformt.',
      at([5, 49, 89, 31], [4, 40, 64, 41], [4, 25, 54, 52]),
      banner ? 27 : 16,
      cream,
      'serif',
      display
    );
    text('date', 'Samstag, 14 Uhr   /   Werkstatt 7', [6, 85, 87, 8], banner ? 8 : 4.1, cream, 'sans', {
      ...left,
      bold: true
    });
    shape('badge', 'arrow', cream, at([77, 64, 16, 13], [81, 65, 13, 20]), {square: true, angle: -35});
  }),
  template('festival', 'Sommerfest', 'Events', '#fcba34', ({shape, label, text, at, banner}) => {
    const fg = '#2f3279';
    shape('flower', 'flower', red, at([45, -8, 70, 68], [49, -10, 62, 120]), {
      square: true,
      bleed: true,
      angle: 18
    });
    shape('eye', 'ellipse', pink, at([45, -8, 70, 68], [49, -10, 62, 120]), {
      square: true,
      bleed: true,
      opacity: 0.17
    });
    shape('orbit', 'ring', fg, at([65, 13, 30, 26], [65, 27, 30, 46]), {square: true, bleed: true});
    label('location', 'AM FLUSSUFER', [5, 4, 50, 7], fg, left);
    text('what', 'Sommer\nim Park', at([4, 34, 93, 39], [4, 23, 61, 49]), banner ? 24 : 19, fg, 'black', {
      ...display,
      leading: 0.95
    });
    text('day', '21. Juni', at([5, 76, 45, 17], [5, 76, 29, 17]), banner ? 13 : 10, fg, 'hand', {
      ...left,
      angle: -6
    });
    text('time', '15–22 Uhr', [53, 80, 40, 9], banner ? 7 : 5, fg, 'sans', {...right, bold: true});
  }),
  template('workshop', 'Workshop', 'Events', '#8c9bea', ({shape, label, text, at, banner, rule}) => {
    shape('stamp', 'orbit', navy, at([14, 18, 72, 48], [55, 2, 44, 95]), {square: true, angle: -26});
    label('name', 'WORKSHOP   Nº 01', [6, 5, 72, 7], navy, left);
    rule('hr', navy, 6, 14, 88);
    text(
      'title',
      'Ideen werden\nBilder.',
      at([5, 62, 91, 23], [5, 22, 57, 38]),
      banner ? 21 : 13.6,
      navy,
      'black',
      display
    );
    text(
      'time',
      '12. Mai   /   18:00   /   Online',
      at([6, 88, 88, 8], [6, 76, 51, 12]),
      banner ? 8 : 4.4,
      navy,
      'sans',
      {...left, bold: true}
    );
    shape('asterisk', 'spark', lemon, at([41, 35, 18, 14], [69, 35, 16, 29]), {square: true});
  }),
  template('live', 'Heute live', 'Events', '#231139', ({photo, shape, text, label, at, wide, banner}) => {
    photo('person', 'speaker', at([9, 13, 82, 63], [53, 3, 43, 94]), {radius: 50, square: true, saturation: 0});
    shape('ring', 'ellipse', '#c299ff', at([6, 16, 88, 59], [51, 5, 47, 90]), {outline: true, angle: -21});
    shape('dot', 'ellipse', '#ff583d', at([5, 4, 6, 5], [5, 8, 4, 7]), {square: true, group: 'live'});
    label('live', 'LIVE', at([13, 4, 40, 5], [10, 8, 39, 7]), white, {...left, group: 'live'});
    text(
      'headline',
      'Fragt mich\nalles.',
      at([5, 65, 88, 22], [4, 22, 49, 43]),
      banner ? 21 : 14,
      citrus,
      'black',
      display
    );
    text(
      'host',
      'Do, 19 Uhr   /   Mit Liv',
      at([6, 90, 88, 6], [5, 76, 46, 12]),
      banner ? 9 : 4.7,
      white,
      'sans',
      {...left, bold: true}
    );
  }),
  template('bloom-note', 'Kleine Pause', 'Zitate', '#f7e7d2', ({full, shape, text, label, at, banner}) => {
    full('hero', 'bloom');
    shape('wash', 'wash', plum, [0, 0, 100, 100], {bleed: true, opacity: 0.72});
    text(
      'quote',
      'Auch Pausen\nbrauchen Platz.',
      at([6, 58, 87, 26], [5, 40, 82, 39]),
      banner ? 19 : 12,
      white,
      'serif',
      display
    );
    label('brand', 'GEDANKEN   /   04', [7, 87, 84, 7], paper, left);
  }),
  template('testimonial', 'Kundenstimme', 'Zitate', '#e6e1ff', ({text, photo, shape, at, banner}) => {
    const fg = '#382966';
    shape('quote', 'quote', fg, at([7, 6, 16, 15], [6, 7, 11, 16]));
    text(
      'review',
      '„Aus unserer Idee ist ein echtes Lieblingsstück geworden.“',
      at([7, 24, 86, 47], [6, 25, 86, 43]),
      banner ? 14 : 9.8,
      fg,
      'serif',
      {...left, leading: 1.04}
    );
    photo('person', 'speaker', at([7, 76, 22, 18], [6, 72, 12, 22]), {radius: 50, square: true});
    text('client', 'Lea Bauer', at([33, 77, 60, 7], [20, 73, 55, 9]), banner ? 8 : 5.7, fg, 'sans', {
      ...left,
      bold: true
    });
    text('business', 'Atelier Mitte', at([33, 84, 60, 7], [20, 82, 55, 9]), banner ? 7 : 4, fg, 'sans', left);
  }),
  template('quiet', 'Gedanke des Tages', 'Zitate', '#113e34', ({text, shape, label, at, banner}) => {
    shape('sun', 'sun', '#ffdd8a', at([38, 8, 24, 19], [42, 6, 16, 24]), {square: true});
    text(
      'line',
      'Weniger müssen.\nMehr wollen.',
      at([5, 31, 90, 34], [7, 32, 86, 37]),
      banner ? 18 : 11.5,
      '#fffada',
      'serif',
      {tracking: -0.03, leading: 1.12}
    );
    text('signature', 'Notiz an mich', [15, 71, 70, 14], banner ? 12 : 8.3, '#ffdd8a', 'hand', {angle: -4});
  }),
  template('go', 'Mutmacher', 'Zitate', citrus, ({text, shape, label, at, banner}) => {
    label('brand', 'KLEINER ANSTOSS', [6, 6, 72, 7], ink, left);
    shape('shape', 'scribble', pink, at([11, 23, 87, 60], [31, 8, 64, 87]), {angle: -12});
    text(
      'line',
      'MACH MAL.\nKÖNNTE JA\nGUT WERDEN.',
      at([5, 16, 90, 63], [5, 14, 90, 68]),
      banner ? 20 : 17,
      ink,
      'poster',
      {...left, leading: 1.14}
    );
    shape('arrow', 'arrow', ink, at([77, 79, 16, 15], [83, 66, 12, 24]), {square: true, angle: -32});
  }),
  template('travel', 'Städteporträt', 'Lifestyle', cream, ({photo, text, shape, label, at, banner}) => {
    photo('island', 'coast', at([5, 15, 90, 58], [46, 0, 54, 100]), {radius: 1.5});
    label('edition', 'FERNWEH', at([5, 5, 65, 7], [4, 7, 40, 8]), navy, left);
    text('no', 'Nº 04', at([74, 5, 21, 7], [24, 7, 18, 8]), banner ? 8 : 4.2, navy, 'serif', right);
    text('title', 'Cala Luna', at([5, 74, 90, 15], [3, 32, 40, 23]), banner ? 23 : 14, navy, 'serif', {
      tracking: -0.04
    });
    text(
      'subtitle',
      'Ein Tag an der Ostküste',
      at([6, 88, 88, 7], [3, 58, 40, 11]),
      banner ? 9 : 4.7,
      navy,
      'sans',
      {italic: true}
    );
    shape('sun', 'sun', '#f8be4c', at([68, 9, 29, 25], [35, 66, 20, 33]), {square: true, angle: -7});
  }),
  template('brunch', 'Sonntagsbrunch', 'Events', '#ffd3e0', ({text, photo, shape, label, at, banner}) => {
    const burgundy = '#7a132e';
    photo('place', 'coffee', at([8, 26, 84, 51], [51, 5, 45, 90]), {radius: 50, square: true});
    label('series', 'CAFÉ SECHS   /   SONNTAG', at([6, 5, 88, 6], [4, 10, 46, 10]), burgundy);
    text('headline', 'Brunch!', at([4, 10, 92, 19], [3, 24, 49, 29]), banner ? 29 : 19, burgundy, 'serif', {
      tracking: -0.04,
      italic: true
    });
    text('start', '10 bis 15 Uhr', at([5, 80, 90, 12], [5, 57, 44, 15]), banner ? 14 : 9, burgundy, 'hand', {
      angle: -5
    });
    shape('detail', 'spark', '#e73b26', at([70, 56, 23, 25], [77, 63, 18, 33]), {square: true});
  })
];

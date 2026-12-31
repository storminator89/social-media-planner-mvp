import {curved} from './freistil-shared.js';

// Small cut-outs and patches for reuse outside their original templates.
// The library creates fresh layer/group identities on every drop.
export function freistilPieces({recipe, shape, photo, type, rect, dot, sparkles}) {
  const blue = '#102599',
    acid = '#eaff46',
    plum = '#4a0643',
    rose = '#ff96cb',
    cream = '#fff0ce',
    red = '#f3330c',
    ink = '#141119';
  function cut(name, x, y, width, angle = 0) {
    return photo(name, x, y, width, width, 'rect', {fit: 'contain', angle});
  }
  function patch(caption, x, y, w, fg, bg, angle = -6) {
    return [
      rect(bg, x, y, w, 70, 0, angle),
      type(caption, fg, 'leaguespartan', 48, x + 6, y + 3, w - 12, 64, {angle, tracking: -0.05, weight: 790})
    ];
  }
  return [
    recipe('free-wow', 'Dackel · Wow!', 'Hund Dackel Chrom Ballon Haustier 3d Sticker', () => [
      shape('ellipse', rose, 0, 88, 453, 200, -10),
      cut('palmdog', 25, -23, 409, -6),
      ...sparkles(blue, 21, 32, 55),
      ...patch('WOW!', 236, 259, 155, blue, acid, 9)
    ]),
    recipe(
      'free-vacation',
      'Ciao! · Zitrone',
      'Urlaub Sommer Reise Hotel Zitrone Ferien Pool Miniatur 3d',
      () => [
        dot('#8be4dd', 0, 20, 395),
        cut('citronpool', 24, -16, 348, 6),
        type('Ciao!', red, 'lobster', 112, -5, 284, 286, 122, {angle: -14, tracking: -0.04})
      ]
    ),
    recipe('free-daisy', 'Gute Laune', 'Plüsch Blume Smile Kinder Happy Spaß 3d', () => [
      shape('sun', rose, 3, 7, 379),
      cut('popflower', 35, 27, 317, 10),
      ...patch('GUTE LAUNE', 76, 297, 246, acid, plum)
    ]),
    recipe('free-song', 'Lieblingssong', 'Mix Musik Tape Kassette DJ Playlist Konzert 3d', () => [
      cut('tapespin', 9, 0, 368, 11),
      ...patch('AUF REPEAT', 0, 200, 248, cream, ink, -9),
      ...sparkles(red, 318, 257, 49)
    ]),
    recipe('free-corn', 'Popcornmond', 'Kino Filmabend Nacht Sterne Film', () => [
      dot(ink, 0, 0, 453),
      photo('nightcorn', 39, 39, 375, 375, 'oval', {zoom: 1.55, panY: 0.45}),
      type(
        'FILM AB!   ·   FILM AB!   ·   FILM AB!   ·',
        cream,
        'barlowcondensed',
        57,
        -2,
        -2,
        457,
        457,
        curved('ring', {tracking: 0.045})
      ),
      ...sparkles('#fcdc7d', 310, 86, 42)
    ]),
    recipe('free-flora', 'Galeriepass', 'Kunst Eintritt Ausstellung Blume Mohn Ticket', () => [
      shape('ticket', cream, 0, 0, 473, 223),
      photo('poppyhead', 45, 21, 176, 176, 'oval', {panY: 0.5}),
      type('KUNST', blue, 'poster', 83, 226, 32, 202, 99),
      rect(red, 230, 139, 193, 5),
      type('EINTRITT FREI', red, 'spacegrotesk', 29, 225, 147, 198, 49)
    ]),
    recipe('free-tomato', 'Vom Markt', 'Risodruck Gemüse Obst Frisch Italien Tomate Kiosk Hofladen', () => [
      shape('scallop', cream, 0, 0, 371, 371, -5),
      photo('tomatoprint', 36, 32, 296, 296, 'oval', {panY: 0.68, angle: -5}),
      ...patch('VOM MARKT', 49, 270, 267, cream, '#133b2a', 6)
    ]),
    recipe('free-jump', 'Beweg dich', 'Tanz Breakdance Sport Aufkleber Hip Hop Musik', () => [
      shape('burst', acid, 0, 0, 403, 403),
      photo('jumpzine', 33, 32, 339, 339, 'oval', {panY: 0.45}),
      ...patch('LET’S GO!', 143, 293, 211, ink, acid, -13)
    ]),
    recipe('free-sole', 'Neu im Regal', 'Sale Mode Sneaker Schuhe Fashion Verkauf Release Produkt', () => [
      shape('ellipse', plum, 1, 112, 476, 190, -19),
      cut('violetsole', 35, -20, 390, 16),
      ...patch('NEU!', 19, 66, 138, plum, acid, -12),
      ...sparkles(rose, 350, 236, 63)
    ]),
    recipe('free-sweet', 'Süße Früchtchen', 'Pfirsich Früchte Peach Obst Angebot', () => [
      dot(cream, 12, 10, 377),
      cut('peachfloat', 51, 35, 311),
      type('SÜSS & SAFTIG', plum, 'paytoneone', 48, 6, 6, 393, 111, curved('arch', {tracking: -0.03})),
      ...sparkles(red, 296, 242, 65)
    ]),
    recipe('free-scent', 'Für dich', 'Geschenk Duft Parfum Wellness Beauty', () => [
      shape('heart', rose, 0, 36, 440, 350, -10),
      cut('balmglass', 76, -8, 291, 9),
      type('Für dich', plum, 'lobster', 83, 31, 255, 353, 110, {angle: -7})
    ]),
    recipe('free-grocery', 'Frisch da', 'Gemüse Supermarkt Wochenangebot Einkauf Korb Lebensmittel', () => [
      shape('flower', acid, 0, 0, 406, 406),
      cut('tillbasket', 16, -3, 383, -6),
      ...patch('FRISCH DA', 83, 298, 258, cream, '#183b27', 7)
    ])
  ];
}

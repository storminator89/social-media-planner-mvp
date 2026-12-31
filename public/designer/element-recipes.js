// Recipes use ordinary Takt layers. The canvas, PNG, snapshots and library
// thumbnails share one renderer. No remote graphics or rasterised labels.
import {illustratedPieces} from './illustration-art.js';
import {freistilPieces} from './freistil-pieces.js';
import {voucherRecipes} from './voucher-recipes.js';
import {createLayer, rotateItems, union} from './layers.js';
import {strokeGeometry} from './stroke-geometry.js';
const paper = '#fff9e9',
  ink = '#1d1932',
  red = '#cf193f',
  lemon = '#ffda47',
  plum = '#502053',
  green = '#075342',
  leaf = '#ccf381',
  sky = '#9ee5f8',
  iris = '#4931ad',
  tea = '#fcb89e',
  pink = '#ff9ab9';
const shape = (shape, color, x, y, w, h = w, angle = 0, props = {}) =>
  createLayer('shape', {x, y, w, h}, {shape, color, angle, ...props});
const rect = (color, x, y, w, h, r = 0, angle = 0) => shape('rect', color, x, y, w, h, angle, {radius: r});
const dot = (color, x, y, d) => shape('ellipse', color, x, y, d);
function type(text, color, font, size, x, y, w, h, extras = {}) {
  return createLayer('text', {x, y, w, h}, {text, color, font, size, bold: true, ...extras});
}
function line(color, width, points, brush = 'pen', smooth = true) {
  const box = strokeGeometry(
    points.map(([x, y]) => ({x, y})),
    brush,
    width,
    smooth
  );
  return createLayer('shape', box, {shape: 'ink', color});
}
function tilt(angle, items) {
  const {x, y, w, h} = union(items);
  return rotateItems(items, {x: x + w / 2, y: y + h / 2}, angle);
}
function sparkles(color, x, y, r) {
  return [shape('spark', color, x, y, r), shape('spark', color, x + r * 0.66, y - r * 0.16, r * 0.42)];
}
function recipe(id, name, tags, create) {
  return {id, name, tags, create};
}
const prices = [
  recipe(
    'sale-duo',
    'Vorher & jetzt',
    'preis preise alt neuer streichpreis statt rabatt angebot wochenaktion',
    () => [
      rect(ink, 8, 10, 492, 244, 10),
      rect(lemon, 0, 0, 492, 244, 10),
      rect(red, 24, -19, 168, 62, 12, -4),
      type('ANGEBOT', paper, 'black', 27, 31, -13, 154, 50, {angle: -4}),
      type('4,99 €', ink, 'spacegrotesk', 52, 24, 66, 182, 84, {strike: true}),
      type('2,99 €', red, 'poster', 98, 206, 45, 260, 134),
      rect(ink, 30, 179, 428, 3),
      type('JE 500 G', ink, 'spacegrotesk', 31, 30, 186, 435, 49)
    ]
  ),
  recipe('sale-star', 'Rabattstern', 'preis prozent % rabatt angebot sale rot siegel aktion', () =>
    tilt(-9, [
      shape('burst', ink, 9, 10, 400),
      shape('burst', red, 0, 0, 400),
      dot(paper, 68, 68, 264),
      dot(red, 74, 74, 252),
      type('−30 %', paper, 'poster', 84, 66, 133, 268, 131)
    ])
  ),
  recipe('sale-ticket', 'Gutschein', 'rabatt coupon code ticket gutschein shop preis', () =>
    tilt(-6, [
      rect(iris, 0, 0, 520, 230, 9),
      rect(leaf, 18, 18, 484, 194, 5),
      line(
        iris,
        5,
        [
          [385, 15],
          [385, 218]
        ],
        'dashes'
      ),
      type('GUTSCHEIN', iris, 'spacegrotesk', 32, 40, 38, 309, 41, {tracking: 0.08}),
      type('10 €', iris, 'black', 106, 31, 76, 325, 126),
      type('DANKE', iris, 'poster', 41, 353, 83, 180, 66, {angle: -90})
    ])
  ),
  recipe('sale-three', 'Drei für zwei', 'gratis aktion menge menge sparen rabatt preis 3 für 2', () => [
    shape('flower', plum, 0, 0, 424),
    dot(tea, 60, 60, 304),
    type('3 für 2', plum, 'lilitaone', 82, 74, 137, 276, 116, {angle: -7}),
    type('NUR HEUTE', plum, 'outfit', 28, 114, 234, 217, 46, {angle: -7})
  ]),
  recipe('sale-kilo', 'Kilopreis', 'preis grundpreis kg markt kilo gemüse frisch', () => [
    rect(green, 0, 0, 410, 262, 16),
    rect(leaf, 10, 10, 390, 242, 14),
    type('1,99 €', green, 'black', 106, 16, 6, 378, 167),
    rect(green, 117, 166, 176, 66, 45),
    type('PRO KG', paper, 'sans', 29, 123, 167, 164, 64)
  ]),
  recipe('sale-until', 'Nur bis Samstag', 'aktion befristet woche datum wochenangebot', () => [
    rect(red, 0, 0, 424, 242, 10),
    rect(paper, 8, 75, 408, 159, 9),
    rect(ink, 68, -19, 27, 65, 48),
    rect(ink, 330, -19, 27, 65, 48),
    type('NUR BIS', paper, 'outfit', 30, 113, 14, 198, 51, {tracking: 0.11}),
    type('SAMSTAG', ink, 'poster', 83, 17, 85, 390, 128)
  ]),
  recipe('sale-deal', 'Blitzangebot', 'aktion rabatt preis blitz deal sale sonderangebot', () =>
    tilt(-5, [
      rect(ink, 0, 0, 494, 176, 6),
      shape('bolt', lemon, -20, -31, 159, 240, 6),
      type('BLITZDEAL', lemon, 'poster', 81, 128, 16, 344, 144)
    ])
  ),
  recipe('sale-free', 'Gratis dazu', 'aktion extra geschenk gratis zugabe', () => [
    shape('heart', red, 12, 10, 368, 330, -9),
    shape('heart', pink, 0, 0, 368, 330, -9),
    type('GRATIS', plum, 'lilitaone', 81, 35, 83, 282, 110, {angle: -10}),
    type('dazu', plum, 'pacifico', 51, 83, 161, 205, 88, {angle: -10})
  ]),
  recipe('sale-half', 'Zweiter Artikel', 'aktion prozent rabatt % preis mengenrabatt', () => [
    rect(iris, 0, 0, 424, 265, 14),
    rect(lemon, 0, 174, 424, 92, 14),
    type('−50 %', paper, 'bungee', 107, 10, 14, 404, 138),
    type('AUF DEN 2. ARTIKEL', ink, 'spacegrotesk', 32, 15, 190, 394, 58)
  ]),
  recipe('sale-ab', 'Ab-Preis', 'angebot ab preis einstieg gelb', () =>
    tilt(-7, [
      shape('ticket', lemon, 0, 0, 490, 190),
      dot(ink, 58, 79, 32),
      type('ab', ink, 'kalam', 42, 91, 56, 80, 74),
      type('9,90 €', ink, 'black', 79, 172, 26, 300, 134)
    ])
  ),
  recipe('sale-bulk', 'Familienpack', 'vorteilspack preis menge angebot großpackung', () => [
    rect(green, 0, 0, 460, 292, 10),
    rect(paper, 10, 70, 440, 212, 7),
    type('FAMILIENPACK', paper, 'outfit', 35, 24, 9, 412, 53, {tracking: 0.045}),
    type('1 KG', green, 'poster', 75, 23, 96, 151, 154),
    rect(green, 187, 94, 4, 162),
    type('5,49 €', green, 'poster', 92, 206, 100, 229, 144)
  ]),
  recipe('sale-special', 'Wochenhit', 'preis woche angebot aktion rot knaller sparpreis supermarkt', () =>
    tilt(-5, [shape('ribbon', red, 0, 0, 546, 157), type('WOCHENHIT', paper, 'poster', 68, 70, 14, 406, 129)])
  )
];
const labels = [
  recipe('label-here', 'Hier entlang', 'ort adresse standort hier ortsmarke pfeil pin', () => [
    shape('pin', red, 0, 0, 180, 228, -12),
    dot(paper, 48, 50, 68),
    rect(ink, 139, 92, 336, 99, 44, -4),
    type('HIER LANG', paper, 'outfit', 47, 154, 103, 309, 76, {angle: -4})
  ]),
  recipe('label-new', 'Neu im Regal', 'neu produkt neuheit badge aktion', () =>
    tilt(-8, [
      shape('bubble', ink, 10, 12, 448, 307),
      shape('bubble', lemon, 0, 0, 448, 307),
      type('NEU!', ink, 'bungee', 99, 31, 20, 386, 139),
      type('im Regal', ink, 'kalam', 56, 47, 135, 354, 90)
    ])
  ),
  recipe('label-organic', 'Bio-Siegel', 'bio grün lebensmittel blatt pflanze natur', () => [
    dot(green, 0, 0, 408),
    shape('ellipse', leaf, 20, 20, 368, 368, 0, {outline: true}),
    shape('leaf', leaf, 185, 57, 116, 94, 5),
    shape('leaf', paper, 115, 78, 86, 74, -90),
    type('BIO', paper, 'fraunces', 128, 44, 124, 320, 171),
    type('AUS DER REGION', leaf, 'outfit', 24, 66, 286, 276, 50)
  ]),
  recipe('label-heart', 'Lieblingsstück', 'herz liebling handschrift liebe geschenk', () =>
    tilt(-5, [
      rect(pink, 10, 10, 490, 141, 48),
      rect(plum, 0, 0, 490, 141, 48),
      shape('heart', pink, 28, 40, 66, 61, -15),
      type('Lieblingsstück', paper, 'pacifico', 48, 97, 5, 368, 119)
    ])
  ),
  recipe('label-today', 'Heute frisch', 'markt blume obst gemüse frisch regional etikett', () => [
    shape('arch', green, 0, 0, 370, 370),
    shape('flower', lemon, 126, 37, 120),
    dot(green, 162, 73, 48),
    type('Heute', paper, 'kalam', 57, 31, 149, 308, 83),
    type('FRISCH', leaf, 'black', 65, 24, 222, 322, 108)
  ]),
  recipe('label-back', 'Wieder da', 'vorrätig zurück lager klassiker', () =>
    tilt(-6, [
      rect(iris, 0, 0, 472, 168, 12),
      shape('rect', paper, 12, 12, 448, 144, 0, {outline: true, radius: 8}),
      type('WIEDER DA', paper, 'barlowcondensed', 79, 21, 24, 430, 119)
    ])
  ),
  recipe('label-recipe', 'Rezeptidee', 'rezepte idee tipp küche essen kochen', () => [
    rect(tea, 16, 6, 480, 166, 45),
    rect(ink, 0, 0, 480, 166, 45),
    type('Rezeptidee', paper, 'lobster', 74, 20, 17, 370, 122),
    ...sparkles(lemon, 389, 39, 66)
  ]),
  recipe('label-news', 'Nicht verpassen', 'neu ankündigung news event memo haftnotiz', () =>
    tilt(-6, [
      rect(lemon, 0, 0, 355, 298),
      rect(tea, 82, -21, 184, 47, 0, 5),
      type('Nicht', ink, 'kalam', 65, 28, 48, 299, 94),
      type('verpassen!', ink, 'kalam', 55, 14, 132, 327, 76),
      line(
        red,
        12,
        [
          [31, 232],
          [225, 209],
          [313, 228]
        ],
        'brush'
      )
    ])
  ),
  recipe('label-swipe', 'Weiterwischen', 'swipe karussell pfeil story weiter lesen', () => [
    rect(ink, 0, 0, 522, 120, 49),
    type('Weiterwischen', paper, 'sans', 45, 19, 12, 365, 92),
    dot(leaf, 410, 10, 100),
    shape('arrow', ink, 429, 35, 62, 50)
  ]),
  recipe('label-summer', 'Sommertipp', 'sonne brille sommer urlaub gute laune', () =>
    tilt(-6, [
      shape('sun', lemon, 109, 0, 230),
      dot(ink, 184, 95, 20),
      dot(ink, 244, 95, 20),
      line(ink, 9, [
        [194, 139],
        [224, 164],
        [252, 139]
      ]),
      type('Sommertipp', ink, 'lilitaone', 73, 0, 195, 452, 113)
    ])
  ),
  recipe('label-winter', 'Frohes Fest', 'winter weihnachten gruss gruß advent', () => [
    shape('ribbon', green, 0, 75, 510, 190),
    shape('star', lemon, 213, 0, 84),
    type('Frohes Fest', paper, 'courgette', 56, 65, 112, 380, 112)
  ]),
  recipe('label-hours', 'Öffnungszeiten', 'öffnungszeiten offen morgen uhr laden geschäft', () => [
    rect(ink, 10, 8, 497, 263, 16),
    rect(sky, 0, 0, 497, 263, 16),
    type('HEUTE GEÖFFNET', ink, 'spacegrotesk', 38, 35, 22, 427, 61, {tracking: 0.045}),
    rect(ink, 31, 97, 435, 4),
    type('8 – 20 Uhr', ink, 'poster', 80, 35, 109, 427, 133)
  ])
];
const doodles = [
  recipe('pen-loop', 'Schleifenpfeil', 'pfeil kurve hand linie schleife rechts', () => [
    line(
      ink,
      14,
      [
        [16, 256],
        [116, 171],
        [170, 153],
        [232, 188],
        [257, 253],
        [202, 278],
        [141, 219],
        [147, 122],
        [229, 31],
        [340, 39],
        [413, 80]
      ],
      'arrow'
    )
  ]),
  recipe('pen-dash', 'Gepunkteter Weg', 'weg route punkt linie reisen pfad gestrichelt', () => [
    line(
      iris,
      16,
      [
        [20, 29],
        [108, 180],
        [240, 195],
        [300, 50],
        [420, 60],
        [479, 183]
      ],
      'dots'
    ),
    dot(pink, -3, 6, 46),
    shape('pin', iris, 423, 80, 111, 118),
    dot(paper, 459, 101, 39)
  ]),
  recipe('pen-underscore', 'Pinselstrich', 'pinsel unterstreichen marker hand linie gelb', () => [
    line(
      lemon,
      43,
      [
        [8, 75],
        [114, 37],
        [336, 29],
        [441, 43],
        [118, 83],
        [304, 77],
        [388, 82]
      ],
      'brush'
    ),
    line(ink, 8, [
      [0, 84],
      [100, 39],
      [357, 24],
      [462, 49]
    ])
  ]),
  recipe('pen-oval', 'Eingekreist', 'hand oval markieren kreis kringel rot', () => [
    line(
      red,
      12,
      [
        [334, 50],
        [112, 31],
        [19, 96],
        [7, 178],
        [144, 226],
        [337, 233],
        [429, 173],
        [446, 62],
        [326, 21],
        [127, 24],
        [38, 58]
      ],
      'brush'
    )
  ]),
  recipe('pen-emphasis', 'Ausrufezeichen', 'aufmerksamkeit strahlen deko notiz', () => [
    line(
      ink,
      23,
      [
        [31, 135],
        [1, 14]
      ],
      'brush'
    ),
    line(
      ink,
      24,
      [
        [79, 152],
        [159, 13]
      ],
      'brush'
    ),
    line(
      ink,
      22,
      [
        [115, 186],
        [231, 116]
      ],
      'brush'
    )
  ]),
  recipe('pen-check', 'Abgehakt', 'haken herz check ja erledigt liste', () => [
    dot(leaf, 0, 20, 309),
    line(
      green,
      42,
      [
        [69, 175],
        [143, 247],
        [343, 9]
      ],
      'pen',
      false
    )
  ]),
  recipe('pen-wave', 'Wellenlinie', 'welle linie bunt buntstift rand trennung', () => [
    line(iris, 20, [
      [14, 67],
      [65, 0],
      [129, 95],
      [193, -4],
      [257, 95],
      [321, -4],
      [385, 95],
      [449, -4],
      [505, 66]
    ]),
    line(pink, 14, [
      [18, 102],
      [65, 34],
      [129, 129],
      [193, 30],
      [257, 129],
      [321, 30],
      [385, 129],
      [449, 30],
      [501, 100]
    ])
  ]),
  recipe('pen-stars', 'Sternenglanz', 'funkeln funken sterne sterne himmel magie glitzer', () => [
    shape('spark', iris, 0, 91, 188, 207, -13),
    shape('spark', pink, 174, 3, 121, 139, 8),
    shape('spark', lemon, 207, 168, 91, 102, 12)
  ]),
  recipe('pen-flower', 'Gute Laune', 'smiley blume lächeln frühling gesicht retro', () => [
    shape('flower', ink, 9, 10, 373),
    shape('flower', pink, 0, 0, 373),
    dot(lemon, 86, 86, 200),
    dot(ink, 140, 145, 22),
    dot(ink, 212, 145, 22),
    line(ink, 10, [
      [137, 205],
      [186, 266],
      [234, 205]
    ])
  ]),
  recipe('pen-heart', 'Mit Liebe', 'herz valentinstag liebe muttertag liebe deko rosa', () => [
    shape('heart', pink, 28, 44, 280, 234, -12),
    line(plum, 14, [
      [200, 266],
      [20, 166],
      [4, 64],
      [59, 20],
      [121, 53],
      [144, 82],
      [153, 28],
      [224, -2],
      [299, 54],
      [259, 173],
      [186, 270],
      [168, 299]
    ])
  ]),
  recipe('pen-leaf', 'Zweig', 'blatt pflanze zweig grün deko natur bio', () => [
    line(green, 8, [
      [19, 339],
      [144, 151],
      [279, 40]
    ]),
    shape('leaf', green, 73, 54, 112, 147, -35),
    shape('leaf', green, 13, 170, 89, 108, -54),
    shape('leaf', '#70ae63', 116, 116, 153, 129, 20),
    shape('leaf', '#70ae63', 56, 237, 131, 109, 24),
    shape('leaf', green, 193, 6, 119, 122, 1)
  ]),
  recipe('pen-flash', 'Blitz', 'blitz energie power gelb comics', () => [
    shape('bolt', ink, 11, 10, 291, 378, 9),
    shape('bolt', lemon, 0, 0, 291, 378, 9),
    ...sparkles(red, 1, 39, 64)
  ])
];
function photo(name, x, y, w, h, frame = 'rect', extra = {}) {
  return createLayer('photo', {x, y, w, h}, {source: 'art:' + name, frame, ...extra});
}
const frames = [
  recipe('frame-trip', 'Urlaubsfoto', 'polaroid foto rahmen reise strand tape', () =>
    tilt(-6, [
      rect(ink, 8, 9, 353, 410),
      rect(paper, 0, 0, 353, 410),
      photo('coast', 16, 16, 321, 304),
      rect(tea, 103, -13, 149, 43, 0, 7),
      type('Endlich Meer', ink, 'hand', 57, 11, 324, 331, 76)
    ])
  ),
  recipe('frame-fresh', 'Vom Markt', 'bild rahmen foto markt obst frisch preis', () => [
    rect(green, 0, 0, 389, 402, 14),
    photo('apples', 12, 12, 365, 301, 'rect', {radius: 12}),
    type('Vom Markt', paper, 'youngserif', 47, 10, 311, 369, 94),
    shape('heart', red, 280, 267, 95, 85, 11)
  ]),
  recipe('frame-cafe', 'Kaffeepause', 'bild foto rahmen café getränke frühstück', () => [
    shape('burst', ink, 8, 8, 428),
    shape('burst', tea, 0, 0, 428),
    photo('coffee', 54, 54, 320, 320, 'oval'),
    ...tilt(-9, [
      rect(ink, 42, 313, 342, 83, 44),
      type('Kaffeepause', paper, 'lobster', 52, 48, 314, 330, 81)
    ])
  ]),
  recipe('frame-bloom', 'Blumenpost', 'bild foto rahmen blüte blume muttertag frühling', () => [
    shape('flower', plum, 0, 0, 417),
    photo('cosmos', 28, 28, 361, 361, 'petals'),
    shape('heart', pink, 264, 284, 137, 123, 17)
  ]),
  recipe('frame-duo', 'Fotostreifen', 'bild rahmen film fotostreifen collage urlaub', () =>
    tilt(7, [
      rect(ink, 0, 0, 264, 438, 3),
      photo('beach', 18, 18, 228, 169),
      photo('spritz', 18, 203, 228, 169),
      type('SOMMER', paper, 'mono', 26, 18, 374, 228, 60, {tracking: 0.16})
    ])
  ),
  recipe('frame-portrait', 'Team', 'foto rahmen person mitarbeiter portrait porträt', () => [
    shape('arch', iris, 13, 15, 337, 391),
    photo('speaker', 0, 0, 337, 391, 'arch'),
    ...sparkles(lemon, 237, 2, 102),
    rect(leaf, -24, 324, 328, 97, 46, -7),
    type('Hallo, Mia!', ink, 'outfit', 50, -15, 325, 310, 95, {angle: -7})
  ]),
  recipe(
    'frame-coupon',
    'Das Angebot',
    'foto rahmen etikett preisschild supermarkt neuer preis angebot',
    () => [
      rect(ink, 6, 10, 400, 398, 13),
      rect(lemon, 0, 0, 400, 398, 13),
      photo('burger', 11, 11, 378, 274, 'rect', {radius: 15}),
      type('BURGER', ink, 'poster', 49, 19, 287, 156, 111),
      rect(red, 184, 275, 197, 106, 16, -6),
      type('5,99 €', paper, 'poster', 62, 189, 272, 188, 107, {angle: -6})
    ]
  ),
  recipe('frame-note', 'Postkarte', 'foto rahmen reise briefmarke urlaub', () =>
    tilt(-5, [
      rect('#f1d8ae', 0, 0, 406, 396, 4),
      photo('alley', 18, 18, 370, 288, 'postage'),
      type('Grüße aus Italien', green, 'hand', 46, 21, 316, 364, 66)
    ])
  ),
  recipe('frame-sneaker', 'Sneaker Drop', 'foto rahmen neon mode fashion produkt sport schuh', () => [
    shape('diamond', iris, 8, 2, 446, 390),
    photo('sprint', 38, 35, 391, 315, 'diamond'),
    ...tilt(-8, [
      rect(leaf, 98, 285, 335, 81, 1),
      type('NEUER DROP', ink, 'racingsansone', 46, 104, 286, 322, 77)
    ])
  ]),
  recipe('frame-couple', 'Zu zweit', 'foto rahmen paar valentinstag liebe herz', () =>
    tilt(6, [
      shape('heart', pink, 0, 0, 421, 378),
      photo('bloom', 16, 14, 388, 341, 'heart'),
      rect(plum, 43, 222, 336, 88, 45, -11),
      type('Für dich', paper, 'pacifico', 50, 55, 216, 312, 91, {angle: -11})
    ])
  ),
  recipe('frame-choice', 'Duo', 'foto rahmen vergleich auswahl abstimmung community', () => [
    photo('gelato', 0, 0, 228, 314, 'arch'),
    photo('smoothie', 252, 0, 228, 314, 'arch'),
    dot(lemon, 185, 108, 110),
    type('oder', ink, 'kalam', 42, 187, 115, 106, 94),
    type('A', ink, 'black', 64, 14, 315, 200, 89),
    type('B', ink, 'black', 64, 266, 315, 200, 89)
  ]),
  recipe('frame-vinyl', 'Playlist', 'foto rahmen platte musik neu album playlist', () => [
    dot(ink, 151, 6, 296),
    shape('ellipse', '#615e78', 175, 30, 248, 248, 0, {outline: true}),
    dot(pink, 244, 99, 110),
    dot(ink, 283, 138, 32),
    rect(iris, 0, 0, 294, 311),
    photo('stereo', 10, 10, 274, 213),
    type('ZUM REINHÖREN', paper, 'bebasneue', 44, 6, 228, 282, 76)
  ])
];
export const elementRecipes = Object.freeze([
  ...prices.map(r => ({...r, category: 'Preise'})),
  ...freistilPieces({recipe, shape, photo, type, rect, dot, sparkles}).map(r => ({
    ...r,
    category: 'Freistil'
  })),
  ...illustratedPieces,
  ...labels.map(r => ({...r, category: 'Sticker'})),
  ...voucherRecipes({recipe, shape, rect, dot, type, tilt}).map(r => ({...r, category: 'Gutscheine'})),
  ...doodles.map(r => ({...r, category: 'Deko'})),
  ...frames.map(r => ({...r, category: 'Fotos'}))
]);

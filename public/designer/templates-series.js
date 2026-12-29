import {template, white, left, right, display} from './artboard.js';
import {marketExamples, refreshDiscount, nextWeek} from './offers.js';

// Every slide has a stable template id so that the editor can reflow
// individual (also reordered and duplicated) pages long after creation.
function series(id, name, tags, plans) {
  const [cover, ...slides] = plans.map(([color, draw], i) =>
    template(i ? id + '-' + (i + 1) : id, name, 'Karussell', color, area => draw(area, i, plans.length))
  );
  return {...cover, tags, slides};
}
const sea = '#074e54',
  shell = '#fffaed',
  peach = '#ffc2a3',
  hibiscus = '#cb223e',
  coast = '#fcec8b';
const tomato = '#b9271a',
  vanilla = '#fff4d6',
  leaf = '#053c25';
const electric = '#4324b2',
  citrus = '#e2ff67',
  night = '#161330';
function folio(a, no, count, color, brand) {
  const {text, at, banner} = a;
  text('brand', brand, at([6, 3, 68, 6], [4, 4, 43, 8]), banner ? 7 : 3.4, color, 'sans', {
    ...left,
    tracking: 0.13,
    weight: 750
  });
  text(
    'folio',
    `0${no + 1}  /  0${count}`,
    at([71, 3, 23, 6], [77, 4, 19, 8]),
    banner ? 7 : 3.5,
    color,
    'jetbrainsmono',
    right
  );
}
function coastSlide(title, tag, copy, shot, fg) {
  return (a, i, n) => {
    const {at, text, photo, wide, banner, rule, shape} = a;
    folio(a, i, n, fg, 'COSTA  /  REISETAGEBUCH');
    rule('rule', fg, wide ? 4 : 6, wide ? 14 : 10, wide ? 92 : 88);
    photo('image', shot, at([6, 14, 88, 49], [51, 19, 45, 75]), {
      frame: i === 2 ? 'rect' : 'postage',
      angle: i === 2 ? 0 : i % 2 ? 2 : -2
    });
    const stamp = {angle: -8, group: 'when'};
    shape('tag', 'rect', fg, at([7, 55, 37, 8], [4, 23, 24, 10]), {...stamp, radius: 8});
    text(
      'time',
      tag,
      at([8, 55, 35, 8], [5, 23, 22, 10]),
      banner ? 7 : 4,
      fg === shell ? sea : shell,
      'mono',
      {...stamp, bold: true}
    );
    text('title', title, at([6, 65, 88, 12], [4, 41, 43, 19]), wide ? 14 : 10, fg, 'fraunces', {
      ...display,
      weight: 700
    });
    text('copy', copy, at([6, 78, 88, 17], [4, 62, 43, 26]), banner ? 7 : 4.7, fg, 'sans', {
      ...left,
      leading: 1.2,
      valign: 'top'
    });
  };
}
const journey = series(
  'weekend',
  '48 Stunden am Meer',
  'Reise Urlaub Reisebüro Strand Reisetipps Italien Fotostrecke',
  [
    [
      sea,
      (a, i, n) => {
        const {photo, text, at, wide, banner, shape} = a;
        folio(a, i, n, shell, 'COSTA  /  REISETAGEBUCH');
        photo('image', 'beach', at([5, 12, 90, 54], [51, 16, 45, 79]), {frame: 'arch'});
        text('title', '48 Stunden', at([3, 64, 94, 15], [3, 23, 44, 23]), wide ? 19 : 15, shell, 'fraunces', {
          weight: 630,
          tracking: -0.067
        });
        text(
          'sub',
          'am Meer',
          at([13, 75, 74, 15], [5, 40, 41, 21]),
          wide ? 18 : 14,
          coast,
          'dancingscript',
          {angle: -6, weight: 750}
        );
        text(
          'cta',
          'DREI LIEBLINGSORTE',
          at([6, 91, 77, 5], [5, 75, 32, 8]),
          banner ? 7 : 3.2,
          shell,
          'sans',
          {...left, tracking: 0.16, bold: true}
        );
        shape('arrow', 'arrow', coast, at([84, 90, 10, 7], [37, 74, 7, 10]));
      }
    ],
    [
      peach,
      coastSlide(
        'Durch die Gassen',
        'SA  09.30',
        'Vor dem Frühstück einmal durch die Altstadt. Hinter der grünen Tür duftet es schon nach Espresso.',
        'alley',
        sea
      )
    ],
    [
      shell,
      coastSlide(
        'An den Tisch',
        'SA  13.00',
        'Mittags teilen wir uns Tagliatelle im Schatten. Nach dem Essen geht es zu Fuß hinunter zur Bucht.',
        'pasta',
        hibiscus
      )
    ],
    [
      sea,
      coastSlide(
        'Auf den Sommer',
        'SO  18.00',
        'Der letzte Abend gehört der kleinen Bar am Hafen. Mit wem würdest du hier anstoßen?',
        'spritz',
        shell
      )
    ]
  ]
);

function recipeStep(tag, title, copy, source, fg) {
  return (a, i, n) => {
    const {text, photo, shape, at, wide, banner} = a;
    folio(a, i, n, fg, 'CUCINA  /  2 PORTIONEN');
    const card = at([11, 13, 78, 37], [55, 17, 40, 65]);
    shape('spot', 'ellipse', i === 2 ? '#fee378' : '#ffce87', card, {square: true});
    photo('food', source, at([9, 13, 82, 38], [53, 15, 44, 68]), {fit: 'contain', angle: -6});
    text('step', tag, at([7, 51, 86, 6], [5, 25, 42, 9]), banner ? 7 : 3.5, fg, 'jetbrainsmono', {
      ...left,
      bold: true,
      tracking: 0.1
    });
    text('title', title, at([6, 57, 88, 12], [4, 34, 45, 17]), wide ? 14 : 10, fg, 'youngserif', display);
    text('copy', copy, at([7, 71, 86, 24], [5, 53, 43, 39]), banner ? 7 : 4.8, fg, 'sans', {
      ...left,
      leading: 1.18,
      valign: 'top'
    });
    shape('check', 'checkers', fg, [0, 96, 100, 14], {bleed: true});
  };
}
const kitchen = series(
  'recipe',
  'Pasta in 20 Minuten',
  'Rezept Kochen Restaurant Nudeln italienisch Tomaten Food Zutaten Schritt für Schritt',
  [
    [
      vanilla,
      (a, i, n) => {
        const {shape, text, photo, at, wide, banner} = a;
        folio(a, i, n, tomato, 'CUCINA  /  2 PORTIONEN');
        text('title', 'Pasta', at([2, 10, 96, 28], [3, 17, 46, 34]), wide ? 32 : 30, tomato, 'lobster', {
          angle: -6
        });
        photo('meal', 'pasta', at([4, 38, 92, 54], [50, 15, 47, 80]), {frame: 'scallop', square: true});
        const tag = {angle: 6, group: 'strip'};
        shape('tag', 'rect', leaf, at([28, 34, 60, 10], [6, 52, 40, 14]), {...tag, radius: 7});
        text(
          'time',
          'IN 20 MINUTEN',
          at([29, 34, 58, 10], [8, 52, 36, 14]),
          banner ? 9 : 5,
          vanilla,
          'sans',
          {...tag, weight: 870, tracking: 0.045}
        );
        shape('check', 'checkers', tomato, [0, 96, 100, 14], {bleed: true});
      }
    ],
    [
      tomato,
      recipeStep(
        '01   /   ZUTATEN',
        'Das brauchst du',
        '200 g Tagliatelle, 300 g Kirschtomaten, 1 Knoblauchzehe, 2 EL Olivenöl, Salz und eine Handvoll Basilikum.',
        'tomato',
        vanilla
      )
    ],
    [
      vanilla,
      recipeStep(
        '02   /   SAUCE',
        'Kurz anbraten',
        'Knoblauch im Öl anschwitzen. Halbierte Tomaten salzen und 10 Minuten einkochen. Inzwischen Pasta in Salzwasser kochen.',
        'tomato',
        leaf
      )
    ],
    [
      leaf,
      (a, i, n) => {
        const {at, text, photo, wide, banner} = a;
        folio(a, i, n, vanilla, 'CUCINA  /  2 PORTIONEN');
        photo('plate', 'pasta', at([6, 13, 88, 46], [50, 17, 46, 76]), {radius: 3, zoom: 1.25});
        text(
          'title',
          'Buon appetito!',
          at([6, 60, 88, 14], [4, 25, 42, 20]),
          wide ? 16 : 11,
          vanilla,
          'lobster',
          {angle: -3}
        );
        text(
          'body',
          'Pasta mit der Sauce und einem Schuss Nudelwasser schwenken. Basilikum darüberzupfen und sofort servieren.',
          at([7, 76, 86, 20], [5, 52, 40, 35]),
          banner ? 7 : 4.6,
          vanilla,
          'sans',
          {leading: 1.17, valign: 'top'}
        );
      }
    ]
  ]
);

function lesson(shot, title, copy, fg, style) {
  return (a, i, n) => {
    const {at, shape, photo, text, wide, banner} = a;
    folio(a, i, n, fg, 'STUDIO  /  PRODUKTFOTOS');
    photo('image', shot, at([6, 13, 88, 45], [55, 17, 41, 75]), {frame: style, radius: 3});
    shape('badge', 'ellipse', fg, at([6, 49, 21, 17], [4, 16, 12, 19]), {square: true});
    text(
      'number',
      '0' + i,
      at([8, 52, 17, 11], [5, 20, 10, 11]),
      banner ? 9 : 7,
      fg === night ? white : night,
      'spacegrotesk',
      {weight: 700, tracking: -0.06}
    );
    text('title', title, at([6, 67, 88, 12], [4, 37, 45, 19]), wide ? 14 : 10, fg, 'leaguespartan', {
      ...display,
      weight: 860
    });
    text('copy', copy, at([6, 80, 87, 17], [4, 59, 44, 29]), banner ? 8 : 4.6, fg, 'sans', {
      ...left,
      leading: 1.2,
      valign: 'top'
    });
  };
}
const studio = series(
  'better-photos',
  'Bessere Produktfotos',
  'Fotografie Tipps lernen Kamera Unternehmen Studio Produkte Ratgeber',
  [
    [
      electric,
      (a, i, n) => {
        const {text, shape, photo, at, wide, banner} = a;
        folio(a, i, n, white, 'STUDIO  /  PRODUKTFOTOS');
        text(
          'title',
          '3 Tipps für',
          at([5, 10, 90, 14], [4, 15, 44, 18]),
          wide ? 17 : 13,
          white,
          'leaguespartan',
          {...display, weight: 800}
        );
        text(
          'line',
          'bessere',
          at([5, 22, 90, 15], [4, 31, 44, 21]),
          wide ? 22 : 16,
          citrus,
          'leaguespartan',
          {...display, weight: 850}
        );
        text(
          'bottom',
          'Produktfotos',
          at([5, 36, 91, 12], [4, 49, 46, 18]),
          wide ? 14 : 12,
          white,
          'leaguespartan',
          {...display, weight: 800}
        );
        photo('picture', 'soda', at([5, 51, 69, 44], [53, 21, 41, 66]), {angle: -5, frame: 'squircle'});
        shape('burst', 'spark', citrus, at([64, 58, 33, 28], [77, 56, 20, 33]), {square: true, angle: 14});
        text('cta', 'ZUM SPEICHERN', at([61, 90, 34, 6], [4, 80, 42, 9]), banner ? 7 : 3.3, white, 'sans', {
          align: wide ? 'left' : 'right',
          tracking: 0.06,
          weight: 800
        });
      }
    ],
    [
      citrus,
      lesson(
        'serum',
        'Licht von der Seite',
        'Rücke den Tisch ans Fenster. Weißer Karton auf der Schattenseite hellt die Konturen sanft auf.',
        night,
        'arch'
      )
    ],
    [
      night,
      lesson(
        'stereo',
        'Eine starke Farbe',
        'Lege ein weißes Produkt auf einfarbigen Karton. Schon die erste Aufnahme zeigt, welche Fläche es braucht.',
        white,
        'rect'
      )
    ],
    [
      electric,
      lesson(
        'gelato',
        'Näher ran',
        'Zeig ein Detail zum Anfassen. Streiflicht macht kleine Strukturen wie die Waffel oder die Pistazien sichtbar.',
        citrus,
        'scallop'
      )
    ]
  ]
);

function weekly(index, base, fg, spot) {
  return [
    base,
    (a, i, n) => {
      const {at, text, shape, photo, wide, banner, page} = a;
      const product = marketExamples[index];
      const sticker = {group: 'saving', angle: -11};
      text('brand', 'MARKTHALLE', at([5, 2, 49, 6], [4, 3, 48, 7]), banner ? 7 : 3.5, fg, 'sans', {
        ...left,
        weight: 820,
        tracking: 0.14
      });
      text('week', nextWeek(), at([57, 2, 38, 6], [58, 3, 38, 7]), banner ? 7 : 3.6, fg, 'sans', {
        ...right,
        bold: true
      });
      text('title', 'Wochenlieblinge', at([4, 9, 92, 12], [4, 14, 44, 17]), wide ? 12 : 11, fg, 'lilitaone', {
        tracking: -0.04
      });
      shape('sun', 'burst', spot, at([1, 22, 98, 40], [50, 12, 49, 72]), {square: true});
      photo('item0-photo', product.source, at([5, 21, 90, 44], [49, 12, 47, 75]), {
        fit: 'contain',
        angle: -6
      });
      shape('item0-seal', 'ellipse', night, at([69, 23, 27, 22], [74, 12, 22, 32]), {
        ...sticker,
        square: true
      });
      text('item0-saving', '', at([72, 29, 21, 10], [77, 21, 16, 14]), banner ? 14 : 7.5, white, 'black', {
        ...sticker,
        tracking: -0.05
      });
      text('item0-name', product.name, at([5, 64, 90, 9], [4, 34, 44, 13]), banner ? 17 : 9, fg, 'outfit', {
        weight: 850,
        tracking: -0.05
      });
      text('item0-unit', product.unit, at([5, 73, 90, 5], [4, 47, 44, 7]), banner ? 8 : 4.2, fg, 'sans', {
        bold: true
      });
      text('item0-old', product.old, at([4, 79, 31, 12], [4, 60, 15, 13]), banner ? 14 : 7.1, fg, 'sans', {
        strike: true,
        bold: true
      });
      shape('item0-tag', 'rect', night, at([36, 78, 58, 14], [20, 57, 28, 21]), {radius: 14});
      text(
        'item0-price',
        product.price,
        at([38, 79, 54, 12], [21, 58, 26, 19]),
        banner ? 19 : 12,
        white,
        'black',
        {tracking: -0.04}
      );
      text('item0-base', product.base, at([47, 92, 47, 7], [20, 78, 28, 10]), banner ? 7 : 3.7, fg, 'sans');
      text('address', '', at([4, 92, 39, 7], [4, 89, 44, 8]), banner ? 6 : 3, fg, 'sans', left);
      text('number', `${i + 1} / ${n}`, at([3, 55, 13, 6], [85, 89, 11, 7]), banner ? 6 : 3, fg, 'mono', {
        ...left,
        bold: true
      });
      refreshDiscount(page);
    }
  ];
}
const market = series(
  'shop-series',
  'Vier Wochenlieblinge',
  'Supermarkt Angebote Lebensmittel Wochenangebote Preisliste Prospekt Karussell Rabatt Aktion',
  [
    weekly(0, '#ffecbb', '#811731', '#ffb8a8'),
    weekly(1, '#cff2cb', leaf, '#fff479'),
    weekly(2, '#fccedd', '#672141', '#faedb4'),
    weekly(11, '#ffdf89', '#662616', '#fff5d5')
  ]
);

export const seriesTemplates = [journey, kitchen, studio, market];

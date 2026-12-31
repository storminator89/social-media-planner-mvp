import {template, left, right} from './artboard.js';
import {seasons, seasonMeta} from './seasons.js';
import {pop, soft, stars, checker, petals, confetti} from './season-ornaments.js';

import {actionGuides} from './action-guides.js';

const cream = '#fff8e6',
  night = '#17142f';
const dense = {tracking: -0.045, leading: 0.98};
const mono = {tracking: 0.07, bold: true};
const guide = {
  ...actionGuides,
  christmas: {
    name: 'Apfelpunsch für zwei',
    brand: 'WINTERKÜCHE',
    title: 'Apfelpunsch',
    sub: 'für zwei',
    lead: 'REZEPT  /  15 MIN.',
    cover: 'punch',
    frame: 'arch',
    badge: 'spark',
    accent: '#ffcf69',
    back: '#9e1927',
    pages: [
      [
        'apples',
        'ZUTATEN',
        'Für zwei Tassen',
        '400 ml Apfelsaft, eine Bio-Orange, ein halber Apfel, eine Zimtstange und ein Sternanis.'
      ],
      [
        'spices',
        'VORBEREITEN',
        'Obst schneiden',
        'Orange und Apfel waschen. Eine Hälfte der Orange auspressen, den Rest und den Apfel in Scheiben schneiden.'
      ],
      [
        'punch',
        '10 MINUTEN',
        'Ziehen lassen',
        'Säfte, Obst und Gewürze im Topf erhitzen. 10 Minuten ziehen lassen, Gewürze entfernen und warm servieren.'
      ]
    ]
  },
  easter: {
    name: 'Punkte für das Osternest',
    brand: 'OSTERWERKSTATT',
    title: 'Punkt für Punkt',
    sub: 'ins Osternest',
    lead: 'BASTELIDEE  /  3 SCHRITTE',
    cover: 'eastereggs',
    frame: 'scallop',
    badge: 'flower',
    accent: '#ffed65',
    back: '#f65f54',
    pages: [
      [
        'eggs',
        'MATERIAL',
        'Alles bereit?',
        'Leere Deko-Eier, einen Eierkarton, einen feinen Pinsel und Farben in Flieder, Koralle und Gelb bereitlegen.'
      ],
      [
        'eggpaint',
        'MUSTER',
        'Punkte tupfen',
        'Das Ei in den Karton stellen und kleine Punkte auftupfen. Erst trocknen lassen, dann drehen und die zweite Seite verzieren.'
      ],
      [
        'eastereggs',
        'DEKORATION',
        'Ab ins Nest',
        'Lege eine flache Schale mit Papierstreifen aus. Setze die fertigen Eier hinein und ergänze ein paar Frühlingsblüten.'
      ]
    ]
  },
  carnival: {
    name: 'Drei Ideen für die Karnevalsparty',
    brand: 'KONFETTI CLUB',
    title: 'PARTY',
    sub: 'mit Konfetti',
    lead: '3 IDEEN FÜR DEINE FEIER',
    cover: 'carnival',
    frame: 'ticket',
    badge: 'burst',
    accent: '#d8ff3b',
    back: '#fb659a',
    pages: [
      [
        'krapfen',
        'AM BUFFET',
        'Berliner-Bar',
        'Stell Mini-Berliner mit verschiedenen Füllungen auf den Tisch. Kleine Fähnchen verraten, was drinsteckt.'
      ],
      [
        'mask',
        'VOR DER KAMERA',
        'Maskenball',
        'Häng einen glitzernden Vorhang auf. Mit Masken und einer Sofortbildkamera wird daraus eure Fotowand.'
      ],
      [
        'carnival',
        'ZUM FINALE',
        'Kostümpreis',
        'Lass deine Gäste das kreativste Gruppenkostüm wählen. Für die Gewinner gibt’s goldene Papierkronen.'
      ]
    ]
  },
  halloween: {
    name: 'Drei Spiele für die Spuknacht',
    brand: 'GRUSELCLUB',
    title: 'SPUKNACHT',
    sub: 'für Mutige',
    lead: '3 SPIELE FÜR HALLOWEEN',
    cover: 'lanterns',
    frame: 'arch',
    badge: 'burst',
    accent: '#dcff4f',
    back: '#ff7429',
    pages: [
      [
        'pumpkin',
        'SPIEL 01',
        'Kürbisquiz',
        'Wie schwer ist der Kürbis? Alle geben einen Tipp ab. Dann kommt der Kürbis auf die Waage. Wer war am nächsten dran?'
      ],
      [
        'ghost',
        'SPIEL 02',
        'Geisterstopp',
        'Alle tanzen wie Gespenster. Sobald die Musik stoppt, erstarren alle. Wer zuckt, darf das nächste Lied aussuchen.'
      ],
      [
        'lanterns',
        'SPIEL 03',
        'Lichterjagd',
        'Verstecke kleine LED-Lichter im Raum. Wer findet die meisten, bevor die Sanduhr abläuft?'
      ]
    ]
  },
  summer: {
    name: 'Strandtag ohne Stress',
    brand: 'RIVIERA  /  GUIDE',
    title: 'Ein Tag',
    sub: 'am Strand',
    lead: 'PACKLISTE  /  3 TIPPS',
    cover: 'riviera',
    frame: 'postage',
    badge: 'sun',
    accent: '#ffda56',
    back: '#fa6644',
    pages: [
      [
        'sorbet',
        'FÜR DEN HUNGER',
        'Ab in die Kühlbox',
        'Pack gefrorene Trauben, belegte Brote und eine Flasche Wasser ein. Lass noch Platz für ein Eis an der Promenade.'
      ],
      [
        'beachbag',
        'IN DIE TASCHE',
        'Alles dabei?',
        'Sonnencreme, Sonnenbrille, Hut, ein großes Handtuch und ein gutes Buch. Die nassen Badesachen kommen in einen Extrabeutel.'
      ],
      [
        'beach',
        'AM WASSER',
        'Dein Platz',
        'Such dir ein schattiges Plätzchen. Präge dir eine auffällige Strandhütte als Treffpunkt ein, bevor alle losziehen.'
      ]
    ]
  },
  spring: {
    name: 'Tulpen länger frisch halten',
    brand: 'BLÜTENWERK',
    title: 'Tulpenliebe',
    sub: 'für länger',
    lead: 'BLUMENPFLEGE  /  3 TIPPS',
    cover: 'vase',
    frame: 'oval',
    badge: 'flower',
    accent: '#ff9ab3',
    back: '#ffed96',
    pages: [
      [
        'tulips',
        'DER ANSCHNITT',
        'Frisch kürzen',
        'Schneide die Stiele mit einem scharfen Messer gerade an. Entferne alle Blätter, die später im Wasser stehen würden.'
      ],
      [
        'vase',
        'DIE VASE',
        'Wenig Wasser',
        'Stell den Strauß in eine saubere, hohe Vase. Wenige Zentimeter frisches Wasser reichen. Prüfe den Wasserstand täglich.'
      ],
      [
        'cosmos',
        'DER STANDORT',
        'Kühl und hell',
        'Meide direkte Mittagssonne, Heizkörper und reifes Obst. Über Nacht mag es dein Strauß besonders kühl.'
      ]
    ]
  },
  autumn: {
    name: 'Apfel-Crumble vom Hof',
    brand: 'AUS DER HOFKÜCHE',
    title: 'Apfel-Crumble',
    sub: 'wie bei Oma',
    lead: 'REZEPT  /  4 PORTIONEN',
    cover: 'crumble',
    frame: 'squircle',
    badge: 'sun',
    accent: '#fdb339',
    back: '#ffb440',
    pages: [
      [
        'apples',
        'DIE FÜLLUNG',
        'Vier Äpfel',
        'Waschen, entkernen und würfeln. Mit 1 EL Zitronensaft und 1 TL Zimt mischen und in eine gefettete Auflaufform geben.'
      ],
      [
        'dough',
        'DIE STREUSEL',
        'Mit den Händen',
        '100 g Mehl, 40 g Haferflocken, 60 g Zucker und 90 g kalte Butter zu groben Streuseln verreiben. Auf den Äpfeln verteilen.'
      ],
      [
        'crumble',
        'IM OFEN',
        'Goldbraun backen',
        'Bei 180 °C Ober- und Unterhitze etwa 30 Minuten backen. Kurz abkühlen lassen und noch warm mit Vanilleeis servieren.'
      ]
    ]
  }
};
function header(a, g, page, fg) {
  const {text, at, banner, wide, rule} = a;
  const pos = at([6, 2, 65, 6], [4, 2, 61, 8]);
  text('brand', g.brand, pos, banner ? 6 : 3.3, fg, 'spacegrotesk', {...left, ...mono});
  text(
    'folio',
    '0' + page + '  /  04',
    at([72, 2, 22, 6], [68, 2, 28, 8]),
    banner ? 6 : a.inset ? 2.92 : 3.3,
    fg,
    'jetbrainsmono',
    right
  );
  rule('line', fg, wide ? 4 : 6, wide ? 11 : 9, wide ? 92 : 88);
}
function jacket(a, t, g) {
  const {text, at, photo, wide, shape, banner} = a;
  const tilt = ['carnival', 'summer', 'easter'].includes(t.id) ? -3 : 0;
  let slot = at([6, 13, 88, 50], [51, 17, 45, 77]);
  if (t.id === 'spring') slot = at([13, 13, 74, 49], [51, 17, 45, 77]);
  if (t.id === 'christmas') slot = at([11, 12, 78, 50], [51, 17, 45, 77]);
  header(a, g, 1, t.ink);
  photo('hero', g.cover, slot, {
    frame: g.frame,
    angle: tilt,
    panY: t.id === 'carnival' ? 0.37 : g.cover === 'beats' ? 0.17 : 0.5
  });
  if (t.id === 'christmas') stars(a, g.accent);
  if (t.id === 'spring') petals(a, '#fffa8a', '#fb5029');
  if (t.id === 'carnival') confetti(a, [t.accent, '#d7c6ff', '#ff7488']);
  const style = {angle: tilt || -4, group: 'tab'};
  const pos = at([8, 57, 58, 7], [5, 21, 34, 10]);
  shape('tab', 'rect', g.accent, pos, {...style, radius: 5});
  text('hint', g.lead, pos, banner ? 7 : 3.15, night, 'spacegrotesk', {...mono, ...style});
  text('title', g.title, at([4, 65, 92, 16], [3, 35, 44, 23]), wide ? 19 : 15, t.ink, t.display, {
    ...dense,
    weight: 800
  });
  text('subtitle', g.sub, at([8, 78, 84, 17], [5, 56, 40, 22]), wide ? 16 : 13, t.ink, t.script, {
    ...dense,
    angle: -5,
    weight: 700
  });
  shape('arrow', 'arrow', t.ink, at([83, 89, 10, 6], [35, 80, 10, 10]));
}
function spread(a, t, g, [source, tag, title, copy], i, bg, fg) {
  const {at, wide, banner, text, photo, shape} = a;
  const cutout = i === 0;
  const last = i === 2;
  const badge = last ? g.accent : fg;
  const labelColor = last ? night : bg;
  header(a, g, i + 2, fg);
  if (cutout) {
    if (t.id === 'autumn') checker(a, '#f88729', 36);
    if (t.id === 'carnival') confetti(a, [g.accent, cream, '#291da7'], true);
    const shapeColor = t.id === 'spring' ? '#ff8fa8' : t.id === 'autumn' ? '#ffc458' : g.accent;
    shape('mark', g.badge, shapeColor, at([12, 10, 76, 45], [48, 15, 48, 80]), {square: true, angle: -9});
    photo('hero', source, at([7, 13, 86, 40], [45, 17, 54, 75]), {
      ...(['summer', 'carnival'].includes(t.id) ? pop : soft),
      angle: t.id === 'spring' ? -8 : 5
    });
  } else {
    photo('hero', source, at([6, 13, 88, 40], [51, 16, 45, 78]), {
      frame: source === 'motherhug' ? 'arch' : last ? g.frame : 'rect',
      angle: last ? -2 : 0,
      panY: {carnival: 0.35, ghost: 0.32, beats: 0.16, motherhug: 0.17, fireworks: 0.19}[source] ?? 0.5
    });
  }
  const pos = at([6, 56, 42, 7], [4, 20, 27, 10]);
  const tagStyle = {group: 'tag', angle: last ? -3 : 0};
  shape('tab', 'rect', badge, pos, {...tagStyle, radius: 4});
  text('tag', tag, pos, banner ? 7 : 3.5, labelColor, 'spacegrotesk', {...tagStyle, ...mono});
  text('title', title, at([5, 64, 90, 13], [4, 34, 44, 22]), wide ? 14 : 10, fg, t.display, {
    ...dense,
    ...left,
    weight: 740
  });
  text('copy', copy, at([6, 78, 88, 18], [4, 58, 43, 33]), banner ? 8 : wide ? 6 : 4.7, fg, 'sans', {
    ...left,
    leading: 1.24,
    valign: 'top',
    weight: 500
  });
}
export const seasonSeries = seasons.map(t => {
  const g = guide[t.id];
  const options = seasonMeta(t, 'Karussell', g.lead + ' Anleitung Tipps');
  const id = t.id + '-series';
  const cover = template(id, g.name, 'Karussell', t.paper, a => jacket(a, t, g), options);
  const dark = ['christmas', 'carnival', 'halloween'].includes(t.id);
  const colors = [
    [g.back, t.id === 'christmas' ? cream : night],
    [t.ink, t.paper],
    [t.paper, t.ink]
  ];
  if (dark) colors[1] = [cream, t.paper];
  const slides = g.pages.map((content, i) => {
    const [bg, fg] = colors[i];
    return template(
      id + '-' + (i + 2),
      g.name,
      'Karussell',
      bg,
      a => spread(a, t, g, content, i, bg, fg),
      options
    );
  });
  return {...cover, slides};
});

import {template, white, left, right, display} from './artboard.js';
import {gridBox} from './grids.js';

const cream = '#fff4db',
  sun = '#ffde57',
  blue = '#1638df',
  ink = '#141520',
  mint = '#bff5dd',
  berry = '#841743';
const strong = {tracking: -0.05, weight: 880};
const smallcaps = {weight: 740, tracking: 0.13};
const poster = {tracking: -0.035, leading: 0.95};
const board = template(
  'postcards',
  'Sommer in vier Bildern',
  'Lifestyle',
  '#fff8ec',
  a => {
    const {photo, text, at, shape, wide, banner} = a;
    const {w: width, h: height} = a.box([0, 0, 100, 100], false, true);
    ['beach', 'alley', 'pasta', 'spritz'].forEach((source, slot) => {
      const grid = {layout: 'film', id: 'summer', slot, gap: 1.6, inset: 2};
      const image = photo('cell' + slot, source, [0, 0, 100, 100], {grid});
      Object.assign(image, gridBox(grid, {width, height}));
    });
    const tag = {group: 'sticker', angle: -6};
    shape('seal', 'ellipse', cream, at([16, 35, 68, 31], [29, 27, 42, 46]), tag);
    text(
      'title',
      'Ciao Bella!',
      at([19, 40, 62, 15], [31, 34, 38, 19]),
      wide ? 14 : 11,
      '#cc3024',
      'lobster',
      tag
    );
    text(
      'event',
      'SOMMER-TAGEBUCH',
      at([23, 54, 54, 6], [33, 54, 34, 8]),
      banner ? 7 : 2.9,
      '#932515',
      'sans',
      {...tag, ...smallcaps}
    );
  },
  {tags: 'Collage Urlaub Italien Fotos Reise Erinnerungen Moodboard'}
);

export const storyTemplates = [
  board,
  template(
    'afterfive',
    'Studio-Session',
    'Events',
    '#201432',
    ({shape, text, label, wide, at, banner}) => {
      const tangerine = '#ff7234',
        lavender = '#d6b7ff';
      shape('haze', 'haze', '#a10781', [-35, 18, 124, 94], {bleed: true});
      shape('haze2', 'haze', '#ef522a', [40, -31, 97, 104], {bleed: true});
      shape('whirl', 'orbit', lavender, at([-9, 12, 119, 78], [49, 0, 54, 100]), {
        square: true,
        angle: 18,
        opacity: wide ? 0.56 : 0.26
      });
      label('host', 'STUDIO B', at([6, 3, 44, 6], [4, 4, 36, 9]), white, left);
      label('date', '18. OKT  /  20 UHR', at([49, 3, 45, 6], [53, 4, 43, 9]), white, right);
      text('title', 'AFTER', at([4, 18, 92, 25], [3, 15, 48, 30]), wide ? 33 : 26, white, 'poster', {
        ...poster,
        effect: 'hollow',
        strength: 1.25
      });
      text('second', 'FIVE', at([4, 40, 92, 32], [3, 43, 48, 36]), wide ? 40 : 32, cream, 'poster', poster);
      text(
        'edition',
        'Live Set',
        at([41, 63, 53, 18], [52, 36, 43, 30]),
        wide ? 18 : 13,
        tangerine,
        'kaushanscript',
        {angle: -12}
      );
      text(
        'description',
        'NILA   +   KAI   +   ELEKTRA',
        at([5, 85, 90, 8], [4, 82, 42, 10]),
        banner ? 8 : 4.7,
        white,
        'spacegrotesk',
        smallcaps
      );
    },
    {tags: 'Musik DJ Konzert Party Club Feier Einladung Afterwork'}
  ),
  template(
    'team',
    'Neue Kolleginnen & Kollegen',
    'Business',
    mint,
    ({text, photo, shape, at, wide, banner}) => {
      text('brand', 'NORD  /  STUDIO', at([6, 4, 68, 7], [4, 4, 36, 8]), banner ? 7 : 3.4, ink, 'sans', {
        ...smallcaps,
        ...left
      });
      shape('star', 'spark', ink, at([79, 3, 14, 10], [40, 4, 7, 10]), {square: true});
      text('title', 'Komm ins', at([5, 13, 91, 15], [4, 20, 43, 18]), wide ? 18 : 15, ink, 'leaguespartan', {
        ...strong,
        ...left
      });
      text('team', 'Team!', at([5, 25, 91, 20], [4, 36, 43, 26]), wide ? 24 : 21, ink, 'leaguespartan', {
        ...strong,
        ...left,
        effect: 'echo',
        accent: '#ffffff'
      });
      photo('portrait', 'speaker', at([6, 46, 87, 38], [52, 4, 45, 92]), {frame: 'ticket', panY: 0.29});
      const stamp = {angle: -8, group: 'job'};
      shape('label', 'rect', blue, at([9, 78, 83, 10], [37, 71, 55, 14]), {...stamp, radius: 14});
      text(
        'role',
        'Social Media Manager (m/w/d)',
        at([11, 78, 79, 10], [39, 71, 51, 14]),
        banner ? 8 : 4.7,
        white,
        'sans',
        {...stamp, bold: true}
      );
      text(
        'place',
        'Hamburg   •   32–40 Std.   •   Hybrid',
        at([6, 92, 88, 6], [4, 61, 40, 10]),
        banner ? 7 : 4.1,
        ink,
        'sans',
        {...left, weight: 650}
      );
    },
    {tags: 'Personal Recruiting offene Stelle Jobs Team Stellenanzeige Karriere'}
  ),
  template(
    'opening',
    'Neueröffnung',
    'Aktionen',
    '#fbda64',
    ({text, photo, shape, at, wide, banner, label}) => {
      const red = '#a72419';
      photo('entrance', 'alley', at([9, 15, 82, 49], [53, 7, 43, 86]), {frame: 'arch'});
      label('brand', 'FLORA  •  HAUS FÜR BLUMEN', at([6, 3, 88, 7], [3, 8, 47, 9]), red, {tracking: 0.16});
      shape('flower', 'flower', '#ff9ac1', at([3, 40, 29, 25], [42, 50, 21, 32]), {square: true, angle: -10});
      text('date', '11.5.', at([6, 46, 23, 12], [44, 58, 17, 16]), banner ? 12 : 7.4, red, 'lilitaone', {
        angle: -10
      });
      text('title', 'Jetzt offen!', at([2, 65, 96, 19], [3, 22, 47, 29]), wide ? 21 : 17, red, 'lobster', {
        angle: -5,
        tracking: -0.03
      });
      text(
        'hours',
        'Ab 10 Uhr mit Kaffee & Musik',
        at([5, 85, 90, 6], [3, 56, 42, 11]),
        banner ? 8 : 4.5,
        red,
        'fraunces',
        {weight: 700}
      );
      text(
        'address',
        'KIRCHPLATZ 3  /  BREMEN',
        at([5, 92, 90, 5], [3, 76, 45, 9]),
        banner ? 7 : 3.3,
        red,
        'sans',
        smallcaps
      );
    },
    {tags: 'Geschäft Neueröffnung Blumenladen Einladung lokal'}
  ),
  template(
    'earth',
    'Töpferabend',
    'Events',
    '#efeadc',
    ({photo, shape, text, rule, at, wide, banner}) => {
      const earth = '#562813';
      photo('hands', 'clay', at([6, 12, 88, 43], [3, 5, 45, 90]), {
        frame: 'pebble',
        filter: 'amber',
        intensity: 0.43
      });
      text(
        'brand',
        'FORM  /  KERAMIKSTUDIO',
        at([6, 2, 88, 7], [54, 8, 42, 9]),
        banner ? 7 : 3.5,
        earth,
        'sans',
        {...left, tracking: 0.13, bold: true}
      );
      text(
        'title',
        'Ton in',
        at([5, 54, 91, 14], [53, 23, 44, 18]),
        wide ? 18 : 15,
        earth,
        'cormorantgaramond',
        {...display, weight: 630}
      );
      text(
        'second',
        'deinen Händen',
        at([5, 65, 91, 14], [53, 40, 44, 16]),
        wide ? 13 : 12,
        earth,
        'cormorantgaramond',
        {...display, weight: 630, italic: true}
      );
      rule('rule', earth, wide ? 54 : 6, wide ? 61 : 81, wide ? 41 : 88);
      text(
        'date',
        'Mittwoch, 18–21 Uhr',
        at([6, 83, 83, 7], [54, 66, 34, 9]),
        banner ? 8 : 4.8,
        earth,
        'sans',
        {...left, weight: 670}
      );
      text(
        'location',
        'Töpferkurs für Einsteiger',
        at([6, 90, 79, 6], [54, 76, 35, 9]),
        banner ? 7 : 4,
        earth,
        'sans',
        left
      );
      shape('arrow', 'arrow', earth, at([81, 85, 12, 8], [88, 70, 7, 10]), {angle: -40});
    },
    {tags: 'Kurs Workshop Keramik Kunsthandwerk Atelier Handwerk'}
  ),
  template(
    'paper-note',
    'Kleine Erinnerung',
    'Zitate',
    cream,
    ({at, shape, text, full, wide, banner}) => {
      full('sky', 'coast', {filter: 'quiet', intensity: 0.75});
      const note = {group: 'paper', angle: -5};
      shape('card', 'rect', '#fff8ce', at([11, 17, 78, 67], [22, 10, 56, 80]), {...note, radius: 1});
      shape('tape', 'stripes', '#fffff2', at([33, 12, 30, 10], [39, 6, 20, 12]), {...note, opacity: 0.84});
      text(
        'line',
        'Kleine Erinnerung',
        at([16, 25, 67, 7], [25, 21, 48, 9]),
        banner ? 8 : 3.9,
        berry,
        'jetbrainsmono',
        {...note, tracking: 0.04}
      );
      text(
        'message',
        'Du darfst\ndir Zeit\nlassen.',
        at([16, 34, 69, 39], [25, 32, 50, 43]),
        wide ? 14 : 12,
        blue,
        'hand',
        {angle: -6, leading: 1.01, marks: [{from: 14, to: 18, style: {font: 'kaushanscript', color: berry}}]}
      );
      shape('heart', 'heart', berry, at([44, 73, 9, 7], [47, 78, 6, 8]), {...note, square: true});
    },
    {tags: 'Zitat Motivation Handlettering Notiz Achtsamkeit Pause'}
  ),
  template(
    'poll',
    'Kaffee oder Eis?',
    'Community',
    '#fce0c7',
    ({text, photo, shape, at, wide, banner}) => {
      label('brand', 'BARISTA  /  UMFRAGE', at([4, 3, 92, 7], [4, 3, 45, 9]));
      function label(id, t, pos) {
        text(id, t, pos, banner ? 7 : 3.5, ink, 'sans', smallcaps);
      }
      text(
        'question',
        'Deine Wahl?',
        at([3, 12, 94, 15], [4, 18, 42, 23]),
        wide ? 15 : 14,
        ink,
        'youngserif',
        {tracking: -0.05}
      );
      photo('a', 'coffee', at([4, 33, 45, 42], [51, 9, 22, 70]), {frame: 'arch'});
      photo('b', 'gelato', at([51, 33, 45, 42], [75, 9, 22, 70]), {frame: 'arch'});
      const chip = at([40, 49, 20, 15], [68, 47, 12, 20]);
      shape('chip', 'ellipse', sun, chip, {square: true});
      text('or', 'oder', chip, wide ? 6.6 : 5.7, ink, 'lobster', {angle: -8});
      text(
        'label1',
        'A   Kaffee',
        at([6, 76, 40, 8], [51, 82, 22, 10]),
        banner ? 8 : 5.6,
        ink,
        'sans',
        strong
      );
      text(
        'label2',
        'B   Gelato',
        at([54, 76, 40, 8], [75, 82, 22, 10]),
        banner ? 8 : 5.6,
        ink,
        'sans',
        strong
      );
      text(
        'cta',
        'A oder B? Schreib es in die Kommentare.',
        at([5, 88, 90, 8], [6, 55, 38, 23]),
        banner ? 7 : 4.2,
        ink,
        'sans',
        {weight: 580, leading: 1.12}
      );
    },
    {tags: 'Umfrage Community Engagement Voting Cafe Kaffee Eis'}
  ),
  template(
    'workday',
    'Webinar für Gründer',
    'Business',
    '#0d1637',
    ({shape, text, photo, wide, banner, at}) => {
      const glow = '#a3ffeb';
      shape('glow', 'haze', '#2a49b3', [12, -20, 118, 123], {bleed: true});
      text(
        'brand',
        'WERKRAUM  /  LIVE',
        at([6, 4, 72, 6], [4, 6, 47, 9]),
        banner ? 7 : 3.8,
        glow,
        'jetbrainsmono',
        {...left, bold: true}
      );
      text(
        'title',
        'Vom Plan',
        at([5, 15, 91, 14], [4, 23, 51, 19]),
        wide ? 17 : 14.5,
        white,
        'spacegrotesk',
        {...display, weight: 700}
      );
      text(
        'second',
        'zum Launch.',
        at([5, 28, 92, 14], [4, 40, 52, 19]),
        wide ? 16 : 13,
        glow,
        'spacegrotesk',
        {...display, weight: 700}
      );
      photo('host', 'speaker', at([46, 45, 50, 39], [58, 9, 39, 81]), {
        frame: 'oval',
        square: true,
        filter: 'noir'
      });
      shape('star', 'spark', glow, at([76, 70, 19, 16], [78, 64, 16, 24]), {square: true, angle: 15});
      text('date', '24.09.', at([6, 50, 38, 12], [4, 68, 20, 12]), wide ? 11 : 10, white, 'spacegrotesk', {
        ...strong,
        ...left
      });
      text(
        'time',
        '18.00 UHR',
        at([6, 62, 38, 6], [26, 68, 24, 12]),
        banner ? 8 : 4.3,
        glow,
        'jetbrainsmono',
        left
      );
      text(
        'caption',
        'Online-Workshop mit Leila König',
        at([5, 86, 90, 9], [4, 82, 49, 10]),
        banner ? 8 : 4.9,
        white,
        'sans',
        {...left, bold: true}
      );
    },
    {tags: 'Webinar Vortrag Onlinekurs Gründung Workshop LinkedIn'}
  )
];

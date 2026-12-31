import {left} from './artboard.js';
import {edge, tight} from './edition-shared.js';
import {curved} from './freistil-shared.js';

function cover(b) {
  const {at, wide, shape, text, fg, entry, figure, mast, strap, action, accent} = b;
  mast({box: at([5, 2, 70, 7], [4, 4, 36, 9]), face: 'jetbrainsmono'});
  shape('folio', 'ellipse', accent, at([87, 2, 8, 7], [89, 4, 6, 9]), {square: true});
  shape('rule', 'line', fg, at([5, 9, 90, 0.2], [4, 15, 37, 0.3]));
  text('title', entry.title, at([3, 10, 94, 17], [3, 18, 42, 30]), wide ? 22 : 17, fg, 'bodonimoda', {
    ...left,
    weight: 730,
    tracking: -0.075
  });
  const box = at([6, 29, 60, 44], [51, 6, 36, 84]);
  shape('shade', 'rect', fg, box, {opacity: 0.075});
  figure(at([6, 27.5, 88, 49], [45.5, 8, 50.5, 84]));
  strap({
    box: at([5, 77, 90, 10], [4, 49, 36, 19]),
    face: 'sourceserif4',
    fs: 6.3,
    align: 'left',
    italic: true
  });
  shape('barcode', 'stripes', fg, at([5, 90, 16, 6], [4, 77, 9, 10]));
  action({box: at([24, 89, 71, 8], [14, 75, 27, 15]), align: 'right'});
}
function podium(b) {
  const {at, wide, text, shape, fg, paper, accent, entry, figure, mast, strap, tag} = b;
  const plinth = at([0, 61, 100, 10], [49, 67, 51, 10]);
  const base = at([0, 66, 100, 34], [49, 72, 51, 28]);
  edge(b, shape('podium', 'rect', paper, base), wide ? 'rb' : 'lrb');
  shape('plinth', 'ellipse', paper, plinth);
  shape('spotlight', 'ellipse', fg, at([13, 62, 74, 6], [54, 67, 40, 9]), {opacity: 0.13});
  mast({alignment: wide ? 'left' : 'center'});
  text('title', entry.title, at([3, 9, 94, 17], [4, 16, 42, 26]), wide ? 19 : 16, fg, 'outfit', {
    ...tight,
    weight: 870,
    align: wide ? 'left' : 'center'
  });
  figure(at([7, 24 + b.clearance, 86, 42 - b.clearance], [48, 7, 48, 66]));
  strap({box: at([5, 72, 90, 10], [4, 44, 37, 19]), color: wide ? fg : '#15142b', fs: 6});
  tag(at([12, 84, 76, 11], [4, 72, 39, 16]), {radius: 50});
}
function sport(b) {
  const {at, mast, text, shape, entry, figure, strap, action, bg, fg, wide} = b;
  const base = at([2, 10, 96, 59], [46, 0, 54, 100]);
  edge(b, shape('track', 'rect', b.paper, base), wide ? 'rtb' : 'lr');
  for (let i = 0; i < 5; i++) {
    const block = at([76 + i * 5, 25, 2.1, 31], [84 + i * 3, 27, 1.3, 46]);
    shape('trail' + i, 'rect', fg, block, {opacity: 0.24, angle: 18, group: 'tracks'});
  }
  mast({box: at([5, 1.5, 71, 7], [4, 4, 25, 10])});
  shape('beacon', 'arrow', fg, at([80, 3, 14, 4], [32, 7, 9, 5]));
  figure(at([4, 13, 91, 48], [49, 7, 46, 85]));
  const slab = at([3, 57, 94, 18], [3, 20, 40, 24]);
  shape('flag', 'rect', fg, slab, {angle: -4, group: 'race'});
  text(
    'title',
    entry.title.toLocaleUpperCase('de'),
    at([6, 58, 88, 16], [5, 21, 36, 22]),
    wide ? 19 : 14.5,
    bg,
    'racingsansone',
    {angle: -4, group: 'race', tracking: -0.047}
  );
  strap({align: 'left', face: 'leaguespartan', box: at([5, 79, 90, 9], [4, 48, 36, 19]), fs: 6.2});
  action({box: at([5, 89, 90, 8], [4, 74, 37, 16]), align: 'left'});
}
function sweet(b) {
  const {at, shape, paper, fg, bg, text, entry, figure, mast, strap, tag, wide} = b;
  shape('burst', 'scallop', paper, at([8, 14, 84, 49], [47, 7, 49, 86]), {angle: -3});
  mast({alignment: wide ? 'left' : 'center', box: at([5, 2, 90, 6], [5, 4, 37, 10])});
  figure(at([9, 17, 82, 44], [50, 15, 43, 71]));
  for (let i = 0; i < 2; i++) {
    shape(
      'cherry' + i,
      'heart',
      fg,
      at(i ? [10, 16, 11, 8] : [80, 41, 12, 10], i ? [46, 20, 7, 11] : [89, 60, 7, 12]),
      {angle: i ? -14 : 13, square: true}
    );
  }
  text('title', entry.title, at([5, 60, 90, 17], [3, 17, 41, 27]), wide ? 20 : 16.5, fg, 'lilitaone', {
    tracking: -0.035,
    angle: -5,
    align: wide ? 'left' : 'center'
  });
  strap({box: at([4, 77, 92, 8], [5, 48, 36, 17]), fs: 5.7, face: 'outfit'});
  tag(at([13, 87, 74, 10], [5, 72, 35, 16]), {fill: fg, ink: bg, radius: 36});
}

function press(b) {
  const {at, shape, fg, text, entry, wide, figure, mast, strap, action} = b;
  const lines = at([9, 30, 82, 90], [16, 73, 83, 91]);
  for (let i = 0; i < 4; i++)
    shape(
      'line' + i,
      'rect',
      fg,
      at([5, lines[i], 90, i === 0 ? 0.8 : 0.26], [4, lines[i], 92, i === 0 ? 1 : 0.4]),
      {group: 'grid'}
    );
  mast({box: at([5, 2, 74, 6], [4, 3, 65, 11]), fs: 3.75, face: 'jetbrainsmono'});
  shape('cross', 'spark', fg, at([88, 2, 7, 6], [91, 4, 5, 10]), {square: true});
  text('title', entry.title, at([4, 11, 92, 17], [3.5, 20, 42, 23]), wide ? 18 : 15.5, fg, 'spacegrotesk', {
    ...tight,
    ...left,
    weight: 750
  });
  figure(at([4, 33, 92, 46], [47, 19, 49, 51]));
  strap({box: at([5, 82, 90, 8], [4, 46, 38, 19]), align: 'left', fs: 5.5});
  shape('tick', 'stripes', fg, at([78, 92, 17, 4], [73, 76, 23, 4]));
  action({box: at([5, 91, 70, 7], [4, 74, 65, 8]), align: 'left'});
}
function bloom(b) {
  const {at, wide, fg, accent, paper, text, entry, shape, figure, mast, action, strap} = b;
  shape('flower', 'flower', paper, at([1, 23, 98, 51], [42, 5, 57, 90]), {angle: 18});
  mast({box: at([5, 1, 90, 7], [5, 5, 35, 9]), alignment: wide ? 'left' : 'center'});
  text('title', entry.title, at([4, 8, 92, 17], [4, 17, 37, 27]), wide ? 17 : 15, fg, 'fraunces', {
    ...tight,
    weight: 830,
    italic: true,
    align: wide ? 'left' : 'center'
  });
  for (let i = 0; i < 3; i++)
    shape(
      'petal' + i,
      'leaf',
      accent,
      at(
        [
          [12, 32, 12, 7],
          [17, 60, 7, 10],
          [81, 41, 9, 10]
        ],
        [
          [48, 24, 5, 13],
          [49, 66, 4, 12],
          [88, 33, 6, 12]
        ]
      )[i],
      {angle: i === 1 ? 97 : 11, opacity: 0.87}
    );
  figure(at([17, 26, 66, 45], [51, 12, 41, 76]));
  strap({box: at([4, 75, 92, 10], [5, 48, 35, 18]), face: 'sourceserif4', fs: 6.45});
  shape('rule', 'line', fg, at([17, 87, 66, 0.26], [5, 70, 25, 0.4]));
  action({box: at([5, 88, 90, 9], [5, 74, 37, 17]), align: wide ? 'left' : 'center'});
}
function night(b) {
  const {at, wide, fg, bg, text, shape, entry, figure, mast, strap, tag} = b;
  const pool = at([3, 27, 94, 39], [46, 14, 52, 72]);
  for (let i = 0; i < 3; i++)
    shape('beam' + i, 'ellipse', fg, pool, {
      outline: true,
      angle: (i - 1) * (wide ? 18 : 22),
      opacity: 0.32,
      group: 'beams'
    });
  mast({box: at([5, 1, 90, 7], [5, 4, 39, 10]), alignment: wide ? 'left' : 'center'});
  text('title', entry.title, at([4, 8, 92, 15], [4, 15, 38, 25]), wide ? 18 : 15.5, fg, 'leaguespartan', {
    ...tight,
    weight: 880,
    align: wide ? 'left' : 'center'
  });
  figure(at([3, 26, 94, 42], [50, 14, 44, 71]));
  shape('twinkle', 'spark', fg, at([80, 31, 11, 9], [83, 10, 8, 12]), {square: true});
  shape('shine', 'spark', fg, at([11, 52, 10, 10], [46, 62, 7, 10]), {square: true});
  strap({box: at([5, 72, 90, 10], [5, 45, 34, 19]), face: 'outfit', fs: 6});
  tag(at([15, 86, 70, 10], [5, 74, 35, 16]), {fill: fg, ink: bg, radius: 50});
}
function banner(b) {
  const {at, mast, strap, tag, entry, shape, fg, text, figure, wide, paper} = b;
  mast({box: at([4, 2, 92, 6], [4, 5, 39, 9]), alignment: 'center'});
  shape('curtain', 'arch', paper, at([8, 26, 84, 43], [49, 9, 47, 83]));
  text(
    'title',
    entry.title,
    at([4, 6, 92, 25], [3, 18, 41, 26]),
    wide ? 18 : 16,
    fg,
    'lilitaone',
    curved('arch', {tracking: -0.03})
  );
  figure(at([6, 32, 88, 35], [49, 18, 45, 69]));
  strap({box: at([4, 73, 92, 10], [5, 46, 37, 16]), align: 'center', face: 'outfit', fs: 6.25});
  tag(at([11, 86, 78, 11], [5, 72, 37, 17]), {angle: -3});
}
export const specialPrints = {cover, podium, sport, sweet, press, bloom, night, banner};

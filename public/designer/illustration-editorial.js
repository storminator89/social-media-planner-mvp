import {left, right} from './artboard.js';
import {tight} from './edition-shared.js';
import {curved} from './freistil-shared.js';

function arch(b) {
  const {at, shape, wide, fg, accent, paper, text, entry, figure, mast, strap, foot} = b;
  shape('porch', 'arch', paper, at([13, 24, 74, 46], [51, 5, 43, 91]));
  mast({alignment: wide ? 'left' : 'center'});
  text(
    'title',
    entry.title,
    at([4, 8, 92, 24], [4, 16, 42, 28]),
    wide ? 18 : 16.5,
    fg,
    'fraunces',
    curved('arch', {weight: 820, tracking: -0.05})
  );
  figure(at([12, 30, 76, 38], [52, 17, 41, 70]));
  const sparks = at(
    [
      [8, 25, 9, 10],
      [82, 56, 11, 8]
    ],
    [
      [47, 17, 7, 9],
      [90, 66, 8, 13]
    ]
  );
  sparks.forEach((box, i) => shape('star-' + i, 'spark', accent, box, {square: true, angle: i ? 7 : -9}));
  strap({box: at([5, 72, 90, 10], [4, 45, 38, 19])});
  foot();
}
function serif(b) {
  const {at, text, shape, wide, fg, banner, bg, entry, figure, mast, strap, tag} = b;
  mast({box: at([5, 2, 81, 6], [4, 3, 41, 10])});
  shape('spark', 'spark', fg, at([89, 2, 6, 6], [89, 4, 7, 11]), {square: true});
  shape('hairline', 'line', fg, at([5, 10, 90, 0.18], [4, 15, 40, 0.27]));
  text('title', entry.title, at([4, 11, 92, 18], [3.5, 18, 42, 26]), wide ? 18 : 16, fg, 'bodonimoda', {
    ...left,
    ...tight,
    weight: 570
  });
  figure(at([3, 30, 94, 40], [48, 11, 49, 81]));
  strap({
    box: at([5, 71, 90, 12], [4, 43, 40, 17]),
    align: 'left',
    face: 'sourceserif4',
    fs: 6.7,
    italic: true
  });
  tag(at([5, 86, 75, 10], [4, 72, 37, 16]), {fill: fg, ink: bg, radius: 50});
  shape('seal', 'ellipse', fg, at([83, 86, 12, 10], [42, 72, 8, 16]), {square: true, outline: true});
  shape('endmark', 'spark', fg, at([86, 88.5, 6, 5], [44, 76, 4, 8]), {square: true});
}
function float(b) {
  const {at, shape, text, fg, entry, figure, wide, action, mast, strap, accent, paper} = b;
  const cloud = at([11, 9, 78, 50], [48, 6, 48, 88]);
  shape('halo', 'flower', paper, cloud, {angle: -9});
  for (let i = 0; i < 3; i++)
    shape(
      'trail-' + i,
      'spark',
      fg,
      at(
        [
          [7, 34, 10, 10],
          [72, 9, 7, 8],
          [82, 20, 11, 12]
        ],
        [
          [49, 65, 6, 13],
          [83, 6, 6, 10],
          [89, 14, 7, 13]
        ]
      )[i],
      {square: true}
    );
  figure(at([10, 12, 80, 43], [48, 10, 48, 78]));
  mast({alignment: wide ? 'left' : 'center', box: at([5, 2, 90, 6], [4, 4, 37, 9])});
  text('title', entry.title, at([4, 56, 92, 18], [4, 20, 40, 26]), wide ? 18.5 : 15.5, fg, 'fraunces', {
    italic: true,
    weight: 750,
    ...tight,
    align: wide ? 'left' : 'center'
  });
  strap({box: at([4, 75, 92, 8], [4, 48, 37, 17])});
  shape('bar', 'line', fg, at([34, 86, 32, 0.31], [4, 72, 20, 0.43]));
  action({box: at([6, 88, 88, 9], [4, 76, 35, 16]), color: fg, align: wide ? 'left' : 'center'});
}
function frame(b) {
  const {at, text, shape, wide, fg, paper, entry, figure, mast, strap, action, banner} = b;
  shape('slip', 'rect', fg, [2, 1.7, 96, 96.6], {outline: true});
  shape('scale', 'rect', paper, at([6, 11, 88, 46], [48, 7, 47, 86]));
  mast({box: at([6, 3, 88, 6], [6, 7, 38, 8])});
  figure(at([10, 14, 80, 40], [51, 11, 41, 78]));
  text('title', entry.title, at([5.5, 58, 89, 17], [5, 18, 39, 26]), wide ? 18 : 15, fg, 'serif', {
    ...tight,
    ...left
  });
  strap({align: 'left', box: at([6, 76, 88, 8], [6, 46, 36, 16]), fs: 4.7});
  shape('rule', 'line', fg, at([6, 86, 88, 0.19], [6, 69, 36, 0.26]));
  action({box: at([6, 87, 88, 8], [6, 71, 36, 15]), align: 'left'});
}
function split(b) {
  const {wide, at, text, shape, fg, paper, entry, figure, mast, strap, action, field} = b;
  field(at([0, 0, 100, 51], [48, 0, 52, 100]), paper, wide ? 'rtb' : 'ltr');
  shape('ticks', 'stripes', fg, at([7, 5, 17, 4], [4, 68, 16, 5]));
  figure(at([6, 5, 88, 42], [50, 9, 47, 82]));
  mast({box: at([6, 53, 88, 7], [4, 4, 40, 11])});
  text('title', entry.title, at([5, 60, 90, 16], [3, 18, 42, 27]), wide ? 20 : 15.5, fg, 'spacegrotesk', {
    ...tight,
    ...left,
    weight: 750
  });
  strap({align: 'left', box: at([6, 77, 88, 8], [4, 46, 38, 16]), fs: 5.1});
  action({box: at([6, 87, 76, 10], [4, 75, 30, 15]), align: 'left'});
  shape('arrow', 'arrow', fg, at([82, 90, 12, 4], [37, 80, 7, 5]));
}
function round(b) {
  const {at, wide, shape, text, fg, paper, entry, figure, mast, strap, tag} = b;
  shape('medal', 'ellipse', paper, at([9, 13, 82, 57], [50, 6, 45, 88]), {square: true});
  text(
    'title',
    entry.title,
    at([5, 3, 90, 26], [4, 10, 41, 29]),
    wide ? 18 : 16,
    fg,
    'lilitaone',
    curved('arch', {tracking: -0.019})
  );
  figure(at([11, 24, 78, 40], [50, 13, 45, 73]));
  mast({box: at([5, 65, 90, 8], [4, 41, 42, 8]), alignment: 'center', fs: 3.6, face: 'jetbrainsmono'});
  strap({box: at([5, 73, 90, 10], [5, 50, 40, 15]), align: 'center', face: 'outfit', fs: 6.25});
  tag(at([16, 86, 68, 11], [7, 72, 36, 18]), {radius: 50});
}
export const editorialPrints = {arch, serif, float, frame, split, round};

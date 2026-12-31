import {left, right} from './artboard.js';
import {mono, tight} from './edition-shared.js';

function block(b) {
  const {at, shape, text, fg, wide, entry, figure, mast, strap, action, field, accent, onAccent} = b;
  field(at([0, 72, 100, 28], [0, 70, 100, 30]), accent, 'lbr');
  mast({box: at([5, 2, 68, 6], [4, 3, 61, 9])});
  shape('meter', 'stripes', fg, at([76, 3, 19, 4], [27, 5, 14, 5]));
  text(
    'title',
    entry.title.toLocaleUpperCase('de'),
    at([4, 8, 92, 22], [3, 15, 45, 43]),
    wide ? 28 : 20,
    fg,
    'poster',
    {tracking: -0.032, align: wide ? 'left' : 'center'}
  );
  figure(at([5, 28 + b.clearance, 90, 42 - b.clearance], [48, 6, 48, 60]));
  strap({
    box: at([5, 73, 90, 12.5], [4, 74, 44, 21]),
    color: onAccent,
    face: 'leaguespartan',
    align: 'left',
    fs: 7.5
  });
  shape('plate', 'rect', onAccent, at([5, 86.8, 90, 0.28], [51, 76, 0.22, 17]));
  action({box: at([5, 88, 90, 9], [55, 74, 41, 20]), color: onAccent, align: wide ? 'right' : 'left'});
}
function tilt(b) {
  const {at, shape, text, fg, wide, entry, figure, mast, strap, foot, paper} = b;
  const upper = at([6, 12, 88, 18], [4, 17, 42, 26]);
  for (let i = 0; i < 3; i++)
    shape('stripe' + i, 'rect', paper, at([-19, 34 + i * 9.5, 138, 7.6], [53, 14 + i * 23, 70, 14]), {
      angle: wide ? -8 : -11,
      group: 'speed'
    });
  mast();
  figure(at([7, 30, 86, 39], [49, 8, 48, 81]));
  text('title', entry.title, upper, wide ? 20 : 18, fg, 'racingsansone', {
    angle: -6,
    ...tight,
    align: wide ? 'left' : 'center'
  });
  strap({box: at([5, 71, 90, 12], [4, 48, 41, 19]), align: 'left', fs: 6.25, face: 'spacegrotesk'});
  foot();
}
function stamp(b) {
  const {at, shape, text, fg, wide, entry, figure, mast, strap, tag, paper, accent, onAccent} = b;
  const card = at([8, 17, 84, 53], [51, 10, 42, 80]);
  shape('print', 'scallop', paper, card, {angle: 5});
  figure(at([13, 22, 74, 43], [54, 16, 36, 68]));
  mast({box: at([6, 3, 89, 6], [5, 4, 36, 9]), alignment: wide ? 'left' : 'center'});
  text('title', entry.title, at([4, 7, 92, 15], [4, 15, 41, 26]), wide ? 17 : 14.5, fg, 'lilitaone', {
    tracking: -0.02,
    angle: -3,
    align: wide ? 'left' : 'center'
  });
  strap({box: at([6, 73, 88, 9], [5, 44, 38, 19])});
  tag(at([13, 85, 74, 11], [5, 73, 37, 15]), {angle: -2});
  shape('mark', 'spark', accent, at([76, 56, 17, 15], [79, 66, 15, 22]), {square: true});
  shape('center', 'ellipse', onAccent, at([82, 61.25, 5, 4.5], [84.25, 73.75, 4.5, 6.5]), {square: true});
}
function stack(b) {
  const {at, text, shape, fg, bg, entry, wide, figure, mast, strap, tag, field, paper} = b;
  field(at([0, 36, 100, 27], [46, 0, 23, 100]), paper, wide ? 'tb' : 'lr');
  shape('sun', 'ellipse', fg, at([85, 3, 10, 8], [88, 6, 9, 13]), {square: true});
  mast({box: at([4, 3, 75, 7], [4, 5, 40, 9])});
  text('title', entry.title, at([3, 10, 94, 19], [3, 17, 40, 28]), wide ? 21 : 18, fg, 'leaguespartan', {
    ...left,
    ...tight,
    weight: 860
  });
  figure(at([5, 26, 90, 45], [48, 9, 50, 82]));
  strap({box: at([5, 72, 90, 11], [4, 47, 38, 15]), face: 'fraunces', align: 'left', fs: 6.5});
  tag(at([4, 85, 92, 12], [4, 72, 38, 19]), {fill: fg, ink: bg});
}
function ticket(b) {
  const {at, shape, text, fg, entry, wide, figure, action, strap, mast, paper, accent, onAccent} = b;
  const backdrop = at([4, 3, 92, 94], [3, 4, 94, 92]);
  shape('ticket', 'rect', paper, backdrop, {radius: 3, group: 'pass'});
  for (let i = 0; i < 2; i++)
    shape('notch' + i, 'ellipse', b.bg, at([i ? 92 : 0, 74, 8, 8], [i ? 94 : 0, 64, 6, 9]), {
      square: true,
      group: 'pass'
    });
  const ink = '#1c1c2a';
  mast({box: at([9, 6, 82, 6], [6, 9, 38, 9]), color: ink, face: 'jetbrainsmono'});
  shape('barcode', 'stripes', ink, at([73, 6, 18, 5], [27, 9, 14, 7]));
  text(
    'title',
    entry.title.toLocaleUpperCase('de'),
    at([8, 13, 84, 15], [6, 20, 40, 24]),
    wide ? 21 : 14.5,
    ink,
    'barlowcondensed',
    {...left, weight: 840, tracking: -0.035}
  );
  figure(at([10, 29, 80, 36], [51, 12, 38, 74]));
  strap({box: at([10, 66, 80, 10], [6, 46, 36, 17]), align: 'left', color: ink, fs: 5.2});
  shape('perforation', 'line', ink, at([9, 78, 82, 0.26], [6, 68, 36, 0.36]));
  action({
    box: at([9, 80, 82, 12], [6, 71, 35, 17]),
    align: 'left',
    color: ink,
    face: 'spacegrotesk',
    props: {weight: 770}
  });
}
function ribbon(b) {
  const {at, text, shape, wide, fg, entry, figure, mast, action, strap, accent, onAccent} = b;
  mast({alignment: wide ? 'left' : 'center'});
  text('title', entry.title, at([3, 8, 94, 20], [3, 17, 41, 25]), wide ? 19 : 16, fg, 'fraunces', {
    ...tight,
    weight: 850,
    align: wide ? 'left' : 'center'
  });
  figure(at(entry.id === 'teamshake' ? [4, 28, 92, 38.5] : [4, 28, 92, 42], [47, 6, 49, 86]));
  shape('tape', 'rect', accent, at([5, 69, 90, 13], [4, 45, 39, 20]), {angle: -5, group: 'note'});
  strap({
    group: 'note',
    color: onAccent,
    box: at([8, 70, 84, 11], [6, 46, 35, 18]),
    angle: -5,
    align: 'center',
    face: 'leaguespartan',
    fs: 6.2
  });
  action({box: at([6, 87, 88, 9], [4, 76, 38, 17]), align: wide ? 'left' : 'center'});
}
function zine(b) {
  const {at, wide, shape, text, entry, fg, figure, mast, strap, tag, accent, paper} = b;
  shape('burst', 'burst', paper, at([4, 27.5, 92, 45], [46, 5, 53, 90]), {angle: 11});
  mast({box: at([5, 2, 75, 7], [4, 5, 39, 8])});
  shape('bars', 'stripes', fg, at([81, 3, 14, 5], [31, 5, 11, 6]), {angle: 6});
  text(
    'title',
    entry.title.toLocaleUpperCase('de'),
    at([4, 10, 92, 18], [3.5, 18, 41, 26]),
    wide ? 22 : 17,
    fg,
    'poster',
    {angle: -4, tracking: -0.023, align: wide ? 'left' : 'center'}
  );
  figure(at([7, 29, 86, 42], [48, 12, 47, 73]));
  strap({box: at([5, 74, 90, 9], [4, 47, 38, 17]), face: 'spacegrotesk', align: 'left', fs: 6});
  tag(at([5, 85, 82, 11], [4, 72, 37, 19]), {angle: 2});
}
function orbit(b) {
  const {at, wide, shape, text, entry, fg, figure, mast, strap, tag, accent, paper} = b;
  for (let i = 0; i < 2; i++)
    shape('orbit' + i, 'ellipse', fg, at([2, 31 + i * 4, 96, 24], [44, 27 + i * 5, 54, 34]), {
      angle: -22,
      outline: true,
      group: 'tracks'
    });
  shape('glow', 'ellipse', paper, at([16, 23, 68, 46], [49, 9, 45, 80]), {square: true});
  shape('star', 'spark', fg, at([78, 18, 15, 13], [47, 9, 8, 14]), {square: true});
  figure(at([7, 24, 86, 43], [50, 15, 43, 70]));
  text('title', entry.title, at([4, 6, 92, 16], [3, 19, 40, 25]), wide ? 18 : 14, fg, 'spacegrotesk', {
    ...tight,
    weight: 740,
    align: wide ? 'left' : 'center'
  });
  mast({alignment: wide ? 'left' : 'center', box: at([6, 67, 88, 6], [4, 5, 40, 9])});
  strap({box: at([4, 74, 92, 9], [4, 47, 38, 18])});
  tag(at([16, 86, 68, 11], [4, 73, 36, 16]), {radius: 50});
}
export const posterPrints = {block, tilt, stamp, stack, ticket, ribbon, zine, orbit};

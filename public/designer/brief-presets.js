// Coordinates are expressed in the placement's safe artboard. Consistent
// element names allow the usual layer, resizing and "Auf Seiten" tools.
function journal(a, f) {
  const {at, wide, shape, rule} = a;
  f.byline(at([6, 3, 68, 6], [4, 4, 36, 9]), at([77, 3, 17, 6], [80, 4, 15, 9]));
  rule('top-rule', f.ink, wide ? 4 : 6, wide ? 16 : 11, wide ? 91 : 88);
  const box = at([6, 14, 88, 41], [4, 21, 42, 71]);
  if (f.photo) f.photo(box);
  else {
    shape('ink-field', 'rect', f.accent, box);
    shape('sun', 'ellipse', f.soft, at([25, 15, 49, 39], [10, 23, 30, 67]), {square: true});
    shape('linework', 'stripes', f.paper, at([6, 35, 88, 20], [4, 54, 42, 38]));
  }
  f.title(at([6, 57, 88, f.body ? 22 : 37], [50, 19, 45, f.body ? 40 : 71]), wide ? 18 : 15, {
    tracking: -0.045,
    leading: 1,
    valign: 'middle'
  });
  if (f.body) {
    rule('foot-rule', f.ink, wide ? 50 : 6, wide ? 63 : 81, wide ? 45 : 88);
    f.detail(at([6, 83, 87, 13], [50, 66, 45, 27]), wide ? 5 : 4.7);
  }
}
function punch(a, f) {
  const {at, shape, wide} = a;
  f.byline(at([6, 3, 66, 6], [4, 4, 33, 8]), at([74, 3, 20, 6], [36, 4, 12, 8]));
  f.title(at([5, 10, 90, 25], [4, 16, 44, f.body ? 42 : 70]), wide ? 21 : 23, {
    align: 'center',
    tracking: -0.035,
    leading: 1.04
  });
  const pos = at([5, 37, 90, f.body ? 41 : 58], [53, 6, 43, 88]);
  if (f.photo) f.photo(pos, {radius: 3});
  else {
    shape('window', 'rect', f.ink, pos, {radius: 3});
    shape('flower', 'flower', f.accent, at([10, 39, 45, 37], [57, 8, 36, 56]), {square: true, angle: -12});
    shape('wheel', 'ring', f.soft, at([46, 42, 42, 34], [60, 49, 33, 41]), {square: true});
  }
  shape('seal', 'burst', f.soft, at([72, 36, 24, 19], [49, 23, 14, 30]), {square: true, angle: 14});
  shape('spark', 'spark', f.onSoft, at([78, 40.5, 12, 10], [52.5, 30.5, 7, 15]), {square: true, angle: 12});
  if (f.body)
    f.detail(at([6, 80, 88, 17], [4, 63, 44, 28]), wide ? 5.8 : 5.3, {align: 'center', weight: 700});
}
function focus(a, f) {
  const {wide, at, shape, inset} = a;
  if (f.photo) {
    a.full('hero', f.source, {
      shadeColor: f.paper,
      shadeAmount: 1,
      shadeAngle: wide ? 180 : 90,
      shadeDepth: wide ? 0.98 : inset ? 0.98 : 0.95
    });
    shape('veil', 'rect', f.paper, [0, 0, 100, 100], {bleed: true, opacity: 0.32});
  } else {
    shape('aurora', 'haze', f.accent, at([-43, -52, 185, 112], [48, -35, 96, 164]), {
      bleed: true,
      opacity: 0.99
    });
    shape('saturn', 'orbit', f.soft, at([8, -3, 98, 52], [53, -4, 52, 98]), {bleed: true, angle: 18});
  }
  f.byline(at([7, 84, 63, 9], [5, 81, 39, 11]), at([73, 84, 20, 9], [44, 81, 14, 11]));
  const y = f.body ? (wide ? 10 : 33) : wide ? 14 : 38;
  f.title(at([7, y, 86, f.body ? 24 : 40], [5, y, 52, f.body ? 34 : 57]), wide ? 17 : 15, {
    tracking: -0.048,
    leading: 0.98,
    valign: 'bottom'
  });
  if (f.body) f.detail(at([7, 60, 86, 17], [5, 49, 51, 23]), wide ? 5.7 : 4.8, {valign: 'top'});
  a.rule('baseline', f.ink, wide ? 5 : 7, wide ? 78 : 81, wide ? 53 : 86, {opacity: 0.78});
}
function postcard(a, f) {
  const {at, shape, wide} = a;
  shape('dots', 'dots', f.accent, at([4, 1, 92, 7], [2, 5, 4, 90]), {opacity: 0.55});
  const pos = at([10, 11, 80, 39], [10, 12, 37, 76]);
  shape('slip', 'rect', f.accent, at([11, 12, 80, 39], [11, 14, 37, 76]), {angle: 4});
  shape('mat', 'rect', f.soft, pos, {angle: -4});
  if (f.photo) f.photo(pos, {angle: -4, frame: 'postage'});
  else {
    shape('heart', 'heart', f.accent, at([25, 17, 50, 27], [14, 20, 29, 60]), {angle: -9, square: true});
    shape('shine', 'spark', f.paper, at([56, 19, 10, 9], [30, 22, 10, 16]), {square: true});
  }
  shape('tape', 'rect', f.ink, at([37, 9, 25, 5], [21, 8, 12, 9]), {opacity: 0.7, angle: 7});
  f.title(at([6, 53, 88, f.body ? 20 : 33], [51, 8, 46, f.body ? 38 : 64]), wide ? 15.5 : 15, {
    align: 'center',
    angle: -2,
    tracking: -0.025,
    leading: 1.1
  });
  if (f.body) f.detail(at([8, 74, 84, 13], [52, 50, 44, 22]), wide ? 5.3 : 4.1, {align: 'center'});
  f.byline(at([9, 90, 59, 6], [54, 79, 26, 10]), at([70, 90, 21, 6], [83, 79, 10, 10]));
}
function frame(a, f) {
  const {at, wide, shape} = a;
  shape('capsule', 'rect', f.soft, at([4, 4, 92, 92], [3, 6, 94, 88]), {radius: 6});
  f.byline(at([9, 6, 57, 7], [7, 10, 31, 9]), at([70, 6, 21, 7], [39, 10, 11, 9]), f.onSoft);
  const box = at([9, 15, 82, 35], [55, 11, 39, 78]);
  if (f.photo) f.photo(box, {radius: 50});
  else {
    shape('tone', 'rect', f.accent, box, {radius: 50});
    shape('lens', 'ellipse', f.paper, at([12, 16, 48, 33], [56, 13, 37, 73]), {square: true});
    shape('bolt', 'bolt', f.ink, at([39, 18, 23, 29], [64, 23, 20, 54]), {angle: 9});
  }
  f.title(at([9, 52, 82, f.body ? 21 : 37], [7, 22, 43, f.body ? 36 : 60]), wide ? 15 : 13, {
    tracking: -0.05,
    weight: 800,
    leading: 1.04,
    color: f.onSoft
  });
  if (f.body) f.detail(at([9, 76, 82, 14], [7, 63, 42, 20]), wide ? 5.5 : 4.7, {color: f.onSoft});
}
function split(a, f) {
  const {at, wide, shape} = a;
  const box = at([0, 0, 100, 44], [48, 0, 52, 100]);
  if (f.photo) f.photo(box, {bleed: true});
  else {
    shape('mat', 'rect', f.accent, box, {bleed: true});
    shape('checks', 'checkers', f.soft, box, {bleed: true});
    shape('orbit', 'ellipse', f.paper, at([21, 4, 58, 36], [55, 14, 38, 72]), {square: true});
    shape('diagonal', 'arrow', f.ink, at([35, 15, 30, 13], [64, 36, 21, 26]), {angle: -38});
  }
  shape('chip', 'rect', f.paper, at([0, 41, 100, 59], [0, 0, 51, 100]), {bleed: true});
  shape('marker', 'rect', f.accent, at([5, 41, 35, 2], [5, 0, 21, 4]), {bleed: a.inset});
  const y = a.inset ? 48 : 45;
  f.title(at([5, y, 85, f.body ? 23 : 38], [5, 9, 41, f.body ? 40 : 66]), wide ? 19 : 15, {
    weight: 750,
    tracking: -0.045,
    leading: 1.02
  });
  if (f.body) f.detail(at([5, y + 25, 85, 13], [5, 53, 41, 21]), wide ? 5.4 : 4.8);
  f.byline(at([5, 87, 61, 8], [5, 81, 29, 12]), at([68, 87, 22, 8], [35, 81, 12, 12]));
}
export const briefPresets = [
  ['journal', 'Magazin', journal, ['#fbf2df', '#24251d', '#bc4835', '#f8c127'], ['fraunces', 'sans']],
  ['punch', 'Plakat', punch, ['#fa512d', '#321d1b', '#ff9769', '#fcf473'], ['poster', 'outfit']],
  ['focus', 'Abendlicht', focus, ['#0f2030', '#faf7e9', '#b778ff', '#ffc783'], ['manrope', 'manrope']],
  [
    'postcard',
    'Postkarte',
    postcard,
    ['#ffebef', '#5c1f36', '#d53548', '#ff8eb6'],
    ['kaushanscript', 'quicksand']
  ],
  ['frame', 'Studio', frame, ['#20262a', '#fffdea', '#fc7b43', '#d4f87e'], ['leaguespartan', 'inter']],
  ['split', 'Rubrik', split, ['#2825af', '#ffffff', '#ff7139', '#ffb79b'], ['spacegrotesk', 'inter']]
].map(([id, name, draw, colors, fonts]) => ({id, name, draw, colors, fonts}));

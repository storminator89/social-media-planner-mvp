const ivory = '#fff5de';
function drafting(b) {
  const {at, wide, shape, stock, ground, liner, headline, figure, detail, index} = b;
  const blue = '#163da1',
    light = '#a0eaff',
    orange = '#ffae42';
  ground('#102f75', [blue, '#0d2f77'], [1000, 0, 0, 1000]);
  const box = at([6, 29, 88, 41], [50, 7, 45, 86]);
  const [x, y, w, h] = box;
  for (let i = 1; i < 9; i++) {
    const vertical = i % 2 === 0;
    shape(
      'guide-' + i,
      'line',
      light,
      vertical ? [x, y + (h * i) / 10, w, 0.24] : [x + (w * i) / 10, y, 0.24, h],
      {opacity: 0.48, group: 'drawing-grid'}
    );
  }
  shape('compass', 'ellipse', light, at([12, 27, 76, 45], [54, 8, 36, 82]), {
    outline: true,
    opacity: 0.5,
    square: true
  });
  stock('plan-border', ivory, box, '', {outline: true, opacity: 0.78});
  for (const [i, [u, v]] of [
    [x, y],
    [x + w, y],
    [x + w, y + h],
    [x, y + h]
  ].entries())
    shape('anchor-' + i, 'rect', orange, [u - 1.6, v - 1.6, 3.2, 3.2], {square: true, group: 'drawing-grid'});
  liner(light, at([5, 2.4, 68, 6.6], [4, 4, 43, 9]), 'left', {face: 'jetbrainsmono'});
  shape('measure', 'stripes', orange, at([75, 3, 20, 5], [5, 68, 10, 2]));
  headline(at([5, 9, 90, 16.3], [4, 17, 42, 26]), 'barlowcondensed', ivory, 18.3, {
    align: 'left',
    weight: 850,
    tracking: -0.034
  });
  figure(at([12, 32, 76, 35], [53, 12, 39, 76]));
  detail(ivory, at([5, 73, 90, 9.3], [4, 47, 38, 19]), 'left', 'spacegrotesk', 6.3);
  index(orange, 84.8);
}
function spot(b) {
  const {at, wide, shape, stock, ground, halo, liner, headline, figure, detail, action} = b;
  const black = '#19152d',
    apricot = '#ffb262',
    gold = '#ffd890',
    plum = '#4b2140';
  ground('#100d22', [plum, '#170e29'], [0, 500, 1000, 500]);
  for (let i = 0; i < 5; i++) {
    const l = wide ? 49 + i * 10 : i * 20;
    shape('beamline-' + i, 'rect', '#9b4e56', [l, 0, wide ? 3.5 : 6, 100], {
      bleed: true,
      opacity: 0.14,
      group: 'curtain-folds'
    });
  }
  halo('radiance', apricot, at([-16, -6, 132, 90], [36, -11, 78, 123]), 90);
  shape('spotlight-beam', 'triangle', gold, at([15, -7, 70, 62], [51, -6, 44, 86]), {opacity: 0.31});
  stock('floor', black, at([0, 55, 100, 45], [48, 80, 52, 20]), wide ? 'br' : 'lrb');
  shape('lit-floor', 'ellipse', gold, at([10, 49, 80, 12], [50, 73, 46, 15]), {opacity: 0.94});
  shape('pedestal', 'ellipse', '#ae533f', at([32, 52, 36, 4.5], [58, 79, 31, 5]), {opacity: 0.73});
  figure(at([12, 9.6, 76, 46], [51, 6, 45, 75]));
  stock('caption', black, at([26, 2, 48, 7], [4, 5, 39, 11]), '', {radius: 50});
  liner(ivory, at([28, 2.4, 44, 6], [5, 5, 37, 11]), 'center', {face: 'josefinsans'});
  headline(at([5, 62, 90, 15.2], [4, 18, 40, 26]), 'bodonimoda', gold, 16.8, {
    weight: 580,
    align: 'center',
    tracking: -0.046
  });
  detail(ivory, at([6, 78, 88, 8.5], [5, 47, 38, 18]), 'center', 'josefinsans', 5.8);
  shape('dash', 'line', apricot, at([42, 88, 16, 0.21], [18, 69, 13, 0.4]));
  action({box: at([5, 89.5, 90, 8], [4, 73, 40, 14]), color: apricot});
}
function cameo(b) {
  const {at, wide, shape, stock, ground, liner, headline, detail, figure, action} = b;
  const wine = '#49132b',
    rose = '#e59f98',
    red = '#8b2426',
    blush = '#ffd8c6';
  ground(blush, ['#faead8', rose], [0, 0, 1000, 1000]);
  shape('oval-mount', 'ellipse', wine, at([8, 10, 84, 55], [51, 6, 44, 88]));
  shape('cameo-frame', 'ellipse', ivory, at([10, 11.3, 80, 52.4], [52, 7.6, 42, 84.8]), {outline: true});
  shape('plate-inset', 'ellipse', '#f9b7a0', at([13, 13.3, 74, 48.4], [53.5, 10, 39, 80]));
  const corners = at(
    [
      [9, 15],
      [91, 15],
      [9, 60],
      [91, 60]
    ],
    [
      [52, 9],
      [94, 9],
      [52, 91],
      [94, 91]
    ]
  );
  corners.forEach(([x, y], i) => {
    shape('pin-' + i, 'petal', red, [x - 4, y - 4, 8, 8], {square: true, angle: 24, group: 'jewels'});
    shape('pinpoint-' + i, 'diamond', ivory, [x - 1.9, y - 1.9, 3.8, 3.8], {square: true, group: 'jewels'});
  });
  liner(wine, at([12, 1.6, 76, 6.5], [4, 5, 40, 11]), 'center', {face: 'bodonimoda'});
  figure(at([15, 17, 70, 42], [55, 14, 36, 70]));
  headline(at([5, 65.6, 90, 14.7], [4, 17, 40, 26]), 'playfairdisplay', wine, 16.6, {
    weight: 750,
    align: 'center',
    tracking: -0.053,
    italic: true
  });
  detail(wine, at([6, 80.8, 88, 7.5], [4, 46, 40, 17]), 'center', 'sourceserif4', 5.6);
  stock('band', wine, at([0, 90, 100, 10], [0, 72, 48, 17]), wide ? 'l' : b.inset ? 'lr' : 'lrb');
  action({box: at([8, 91, 84, 8], [5, 72, 38, 17]), color: ivory, face: 'josefinsans'});
}
export const craftPapers = {drafting, spot, cameo};

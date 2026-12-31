const vanilla = '#fff1cb';

function cantina(b) {
  const {at, wide, shape, stock, ground, liner, headline, figure, action, detail} = b;
  const chili = '#b51b1d',
    tomato = '#f95231',
    leaf = '#064530',
    salt = '#fff1bf';
  ground(chili);
  const [x, y, w, h] = at([-10, 5, 120, 94], [42, -4, 65, 112]);
  shape('chili-rays', 'sun', tomato, [x, y, w, h], {angle: 6});
  shape('platter', 'ellipse', salt, at([14, 30, 72, 48], [51, 9, 44, 82]), {angle: -9});
  shape('rim', 'ellipse', leaf, at([16.4, 32, 67.2, 44], [52.5, 12, 41, 76]), {outline: true, angle: -9});
  stock('billboard', chili, at([0, 0, 100, 30], [0, 0, 48, 100]), wide ? 'ltb' : 'ltr');
  for (const [i, left] of (wide ? [50, 91] : [3, 85]).entries()) {
    shape('salsa-' + i, 'checkers', salt, wide ? [left, 3, 7, 9] : [left, 1.8, 12, 8.5], {
      opacity: 0.95,
      group: 'tiles'
    });
  }
  liner(salt, at([19, 2, 62, 7.6], [5, 4, 36, 9]), 'center', {face: 'bungee'});
  headline(at([5, 10.6, 90, 18.3], [3, 15, 42, 26]), 'alfaslabone', salt, 19.5, {
    weight: 400,
    align: 'center',
    tracking: -0.034,
    angle: -3
  });
  figure(at([6, 32, 88, 40], [50, 15, 47, 70]));
  stock('counter', leaf, at([0, 75, 100, 25], [3, 67, 42, 23]), wide ? '' : 'lrb');
  detail(vanilla, at([4, 76.8, 92, 9], [3, 44, 42, 18]), 'center', 'leaguespartan', wide ? 5.5 : 7.1);
  action({color: '#e4ff62', box: at([5, 86, 90, 10], [4, 68, 40, 20]), face: 'bungee'});
}
function roaster(b) {
  const {at, wide, shape, stock, ground, figure, liner, headline, detail, action} = b;
  const roast = '#361b1c',
    latte = '#efb86e',
    copper = '#bb5436',
    marine = '#153034';
  ground(marine);
  const [x, y, w, h] = at([14, 6, 72, 58], [53, 6, 39, 88]);
  for (let i = 0; i < 4; i++) {
    const k = i * (wide ? 0.83 : 1.52);
    shape('curve-' + i, 'arch', i === 3 ? latte : i % 2 ? marine : copper, [x + k, y + k, w - 2 * k, h - k], {
      group: 'coffee-portico'
    });
  }
  const margin = wide ? 3 : 7;
  shape('inlay', 'arch', vanilla, [x + margin, y + 6, w - 2 * margin, h - 6]);
  for (const [i, l] of (wide ? [50, 94] : [4, 89]).entries()) {
    shape('rib-' + i, 'stripes', latte, wide ? [l, 46, 1.8, 48] : [l, 29, 7, 35], {group: 'roast-trim'});
  }
  stock('brass', latte, at([0, 62, 100, 38], [48, 94, 52, 6]), wide ? 'br' : 'lrb');
  stock('mahogany', roast, at([0, 62.9, 100, 37.1], [48, 95.3, 52, 4.7]), wide ? 'br' : 'lrb');
  liner(wide ? latte : roast, at([24, 16, 52, 6.6], [5, 5, 38, 10]), 'center', {
    face: 'josefinsans',
    fs: 4.15
  });
  figure(at([15, 24.5, 70, 35.6], [58, 22, 29, 60]));
  headline(at([4.3, 64.7, 91.4, 14], [4, 17, 40, 26]), 'fraunces', latte, 16.9, {
    weight: 550,
    align: 'center',
    tracking: -0.046
  });
  detail(vanilla, at([4, 79, 92, 8], [5, 44, 38, 18]), 'center', 'sourceserif4', 5.45);
  for (const [i, u] of (wide ? [4, 42] : [5, 90]).entries()) {
    shape('bean-' + i, 'diamond', latte, wide ? [u, 76, 2, 4] : [u, 90, 5, 4], {group: 'roast-trim'});
  }
  action({color: latte, box: at([12, 87.6, 76, 8.5], [7, 70, 34, 16]), face: 'jetbrainsmono'});
}
function parlour(b) {
  const {at, wide, shape, stock, ground, figure, liner, headline, detail, tag} = b;
  const jam = '#6c1737',
    strawberry = '#e5586c',
    custard = '#fff5ce',
    pastel = '#ffd5d1';
  ground(pastel);
  stock('awning', custard, at([0, 0, 100, 7], [49, 0, 51, 10]), wide ? 'tr' : 'ltr');
  for (let i = 0; i < 9; i++) {
    const x = wide ? 49 + (i * 51) / 9 : (i * 100) / 9,
      w = wide ? 51 / 9 : 100 / 9;
    const panel = i % 2 ? custard : strawberry;
    if (i % 2 === 0)
      stock(
        'awning-fold-' + i,
        panel,
        [x, 0, w, wide ? 10 : 7],
        't' + (i === 0 && !wide ? 'l' : i === 8 ? 'r' : ''),
        {group: 'awning-roof'}
      );
    shape('scallop-' + i, 'ellipse', panel, [x, wide ? 6 : 3.4, w, wide ? 9 : 7], {group: 'awning-roof'});
  }
  liner(jam, at([6, 11.4, 88, 6.3], [5, 5, 38, 10]), 'center', {face: 'nunito', fs: 4.3});
  headline(at([4, 18, 92, 14], [4, 16, 40, 26]), 'lobster', jam, 17.4, {
    weight: 400,
    align: 'center',
    tracking: -0.015
  });
  shape('cafe-window', 'ellipse', custard, at([20, 34, 60, 44], [53, 17, 42, 73]));
  shape('teacup-shadow', 'ellipse', '#dd7770', at([24, 69, 46, 6], [59, 77, 29, 8]), {opacity: 0.65});
  figure(at([11, 33, 78, 40], [51, 16, 46, 66]));
  for (const [i, [x, y, w]] of at(
    [
      [10, 45, 9],
      [80, 57, 12]
    ],
    [
      [52, 31, 5],
      [89, 65, 6]
    ]
  ).entries()) {
    shape('sweetheart-' + i, 'heart', strawberry, [x, y, w, w * (wide ? 1.7 : 1)], {
      square: true,
      angle: i ? 15 : -18
    });
  }
  detail(jam, at([6, 76, 88, 8.1], [4, 45, 40, 19]), 'center', 'nunito', 6.3);
  tag(at([17, 86.4, 66, 9.5], [5, 72, 38, 15]), {fill: jam, ink: vanilla, radius: 14});
}
function circus(b) {
  const {at, wide, shape, stock, ground, figure, liner, headline, detail, action} = b;
  const ruby = '#9f1825',
    royal = '#171d5c',
    saffron = '#ffba35';
  ground(ruby);
  shape('canvas', 'stripes', '#ea5142', [0, 0, 100, 100], {bleed: true});
  const [x, y, w, h] = at([7, 3, 86, 94], [3, 5, 94, 90]);
  stock('broadsheet', saffron, [x, y, w, h], '', {radius: 3.5});
  stock('playbill', royal, [x + 0.75, y + 0.68, w - 1.5, h - 1.36], '', {radius: 3.1});
  const [a, c, u, v] = at([14, 28, 72, 43], [49, 12, 44, 76]);
  shape('ringmaster', 'arch', saffron, [a, c, u, v]);
  shape('stage', 'arch', vanilla, [a + 1.4, c + 1.4, u - 2.8, v - 1.4]);
  for (const [i, [p, q, d]] of at(
    [
      [15, 6.2, 6.4],
      [78, 6.2, 6.4],
      [13, 30, 5.7],
      [81.3, 30, 5.7]
    ],
    [
      [6, 10, 4],
      [41, 10, 4],
      [50, 15, 4],
      [88, 15, 4]
    ]
  ).entries()) {
    shape('star-' + i, 'star', saffron, [p, q, d, d * (wide ? 1.8 : 0.9)], {
      square: true,
      angle: i % 2 ? 12 : -12,
      group: 'stars'
    });
  }
  liner(saffron, at([24, 5.8, 52, 7], [11, 8, 29, 10]), 'center', {face: 'bungee'});
  headline(at([10.5, 13, 79, 14.5], [6.5, 20, 38, 24]), 'alfaslabone', vanilla, 15, {
    weight: 400,
    align: 'center',
    tracking: -0.039
  });
  figure(at([12, 31, 76, 38], [50, 17, 42, 66]));
  detail(vanilla, at([10, 72, 80, 8.4], [6, 46, 39, 16]), 'center', 'outfit', 5.5);
  shape('admit', 'ticket', saffron, at([16, 82, 68, 10], [8, 69, 35, 16]));
  action({
    color: royal,
    box: at([19, 83, 62, 8], [11, 71.5, 30, 11]),
    face: 'spacegrotesk',
    props: {tracking: 0.01}
  });
}
export const cityPapers = {cantina, roaster, parlour, circus};

const paper = '#fff6dc';
function jungle(b) {
  const {at, wide, shape, ground, stock, liner, headline, figure, action, detail} = b;
  const ink = '#0b3229',
    mint = '#adf29d',
    melon = '#ff8358';
  ground(ink, ['#215341', '#0d3d2c']);
  stock('door', mint, at([9, 11, 82, 66], [48, 7, 48, 86]), '', {radius: 43});
  shape('orange', 'ellipse', '#ffe48c', at([19, 14, 62, 54], [54, 13, 38, 70]), {square: true});
  const garden = [
    [0, 37, 29, 30, -67],
    [9, 27, 19, 23, -25],
    [2, 47, 37, 31, -81],
    [67, 34, 32, 28, 2],
    [77, 21, 22, 22, 12],
    [64, 48, 35, 27, 17]
  ];
  garden.forEach(([x, y, w, h, angle], i) => {
    const box = wide ? [44 + x * 0.56, (y - 17) * 1.48, w * 0.6, h * 1.1] : [x, y, w, h];
    shape('frond-' + i, 'leaf', ['#448735', '#397c36', '#123d2e'][i % 3], box, {angle, group: 'garden'});
  });
  if (!wide) stock('jungle-foot', ink, [0, 57, 100, 43], 'lrb');
  figure(at([11, 12, 78, 43.8], [48, 10, 49, 81]));
  liner(paper, at([9, 2, 82, 7], [4, 5, 39, 11]), wide ? 'left' : 'center', {face: 'spacegrotesk', fs: 3.55});
  headline(at([4.5, 58.4, 91, 15.2], [4, 20, 41, 23]), 'youngserif', mint, 17.4, {
    weight: 400,
    tracking: -0.05
  });
  detail(paper, at([6, 74.5, 88, 9], [4, 46, 41, 17]), undefined, 'outfit', 5.8);
  const [x, y, w, h] = at([23, 86.2, 54, 10], [4, 72, 37, 17]);
  shape('pass', 'ticket', melon, [x, y, w, h], {group: 'when'});
  shape('pin-hole', 'ellipse', ink, [x + 0.101 * w, y + 0.35 * h, w * 0.05, h * 0.3], {
    square: true,
    group: 'when'
  });
  action({box: [x + 0.17 * w, y, 0.77 * w, h], color: ink, props: {group: 'when'}});
}
function breeze(b) {
  const {at, wide, shape, ground, stock, liner, headline, figure, tag, detail} = b;
  const deep = '#16206c',
    lemon = '#fff031',
    sky = '#9ae8ff';
  ground(sky, ['#c8f7ff', '#fdf7cd']);
  for (let i = 0; i < 3; i++)
    shape('gust-' + i, 'wave', '#fffefa', at([75 + i * 1.1, 29 + 2.6 * i, 17, 1.8], [89, 10 + i * 3, 9, 2]), {
      angle: -14,
      group: 'wind'
    });
  const clouds = [
    [-14, 41, 39, 15],
    [-3, 37, 23, 15],
    [7, 44, 32, 12],
    [65, 51, 51, 14],
    [69, 48, 21, 12],
    [81, 43, 19, 18]
  ];
  for (const [i, [x, y, w, h]] of clouds.entries()) {
    shape(
      'cloud-' + i,
      'ellipse',
      '#fffcf2',
      wide ? [48 + x * 0.56, y - 10, w * 0.56, h * 1.53] : [x, y, w, h],
      {group: i < 3 ? 'near-cloud' : 'high-cloud'}
    );
  }
  shape('green-field', 'ellipse', '#73c983', at([-16, 58, 101, 44], [22, 76, 92, 42]), {angle: 7});
  shape('green-crest', 'ellipse', '#348968', at([27, 60, 106, 38], [59, 73, 71, 63]), {angle: -6});
  stock('grass', deep, at([0, 72, 100, 28], [0, 0, 47, 100]), wide ? 'ltb' : 'lrb');
  liner(wide ? paper : deep, at([7, 1.8, 86, 6.6], [5, 4, 36, 9]), 'center', {face: 'nunito'});
  headline(at([4.5, 9, 91, 17], [4, 18, 39, 28]), 'lilitaone', wide ? sky : deep, 17.8, {
    weight: 400,
    angle: wide ? 0 : -3,
    align: 'center',
    tracking: -0.025
  });
  figure(at([8, 27, 84, 43.5], [49, 8, 47, 76]));
  detail(paper, at([6, 73, 88, 9.5], [5, 46, 37, 17]), 'center', 'nunito', 6);
  tag(at([18, 85, 64, 10.8], [5, 71, 37, 17]), {fill: lemon, ink: deep, radius: 50});
}
function greenhouse(b) {
  const {at, wide, shape, stock, ground, figure, liner, headline, detail, action} = b;
  const cypress = '#12362a',
    clay = '#99d7db',
    celery = '#ecf3a5';
  ground(cypress);
  const [x, y, w, h] = at([9, 6.5, 82, 64], [49, 6, 47, 88]);
  shape('glass', 'arch', celery, [x, y, w, h]);
  shape('window', 'arch', clay, [x + 3, y + 3, w - 6, h - 3]);
  const frame = {group: 'greenhouse'};
  // Uprights and the half-round fanlight of a glasshouse.
  for (let i = 1; i < 6; i++)
    stock('frame-' + i, celery, [x + (i * w) / 6 - 0.23, y + h * 0.41, 0.46, h * 0.59], '', frame);
  stock('sill', celery, [x + 0.65, y + h * 0.42, w - 1.3, 0.6], '', frame);
  for (let i = 0; i < 4; i++)
    shape(
      'pane-' + i,
      'rect',
      celery,
      [
        x + w * (0.32 + i * 0.12),
        y + h * (i === 0 || i === 3 ? 0.15 : 0.07),
        0.45,
        h * (i === 0 || i === 3 ? 0.31 : 0.37)
      ],
      {angle: [-55, -22, 22, 55][i], ...frame}
    );
  stock('shelf', paper, [x - 3, y + h - 5, w + 6, 5]);
  if (!wide) stock('bench', paper, [0, 70.2, 100, 29.8], 'lrb');
  figure(at([10, 16, 80, 51], [50, 15, 45, 73]));
  stock('plant-id', cypress, at([24, 4, 52, 11], [4, 6, 38, 10]), '', {radius: 50});
  liner(celery, at([27, 6, 46, 8], [4, 6, 38, 10]), 'center', {face: 'jetbrainsmono', fs: 3.5});
  headline(at([4, 71.5, 92, 11.1], [4, 19, 41, 26]), 'fraunces', wide ? paper : cypress, 15, {
    align: 'center',
    tracking: -0.048
  });
  detail(wide ? paper : cypress, at([7, 83, 86, 7], [5, 47, 39, 16]), 'center', 'spacegrotesk', 5.1);
  action({box: at([5, 90.4, 90, 7.8], [4, 72, 41, 15]), color: wide ? celery : '#8c361a'});
}
function cliff(b) {
  const {at, wide, ground, shape, stock, figure, liner, headline, detail, action} = b;
  const clay = '#ff6337',
    night = '#232128',
    salt = '#fff1cc',
    dark = '#712c2d';
  ground(salt);
  const crags = [
    [0, 37, 52, 31],
    [15, 26, 57, 42],
    [41, 34, 51, 35],
    [66, 29, 35, 39]
  ];
  for (const [i, [x, y, w, h]] of crags.entries())
    shape(
      'peak-' + i,
      'triangle',
      i % 2 ? '#de723f' : '#a8402c',
      at([x - 3, y, w, h], [45 + x * 0.55, (y - 26) * 1.5 + 10, w * 0.63, h * 2]),
      {group: 'rock-range'}
    );
  const walls = [
    [-23, 42, 52, 45, -29],
    [81, 36, 36, 56, 31],
    [-30, 55, 81, 40, 25],
    [49, 57, 80, 41, -14]
  ];
  walls.forEach(([x, y, w, h, angle], i) =>
    shape(
      'face-' + i,
      'rect',
      i < 2 ? dark : night,
      wide ? [49 + x * 0.54, y + 9, w * 0.51, h * 1.6] : [x, y, w, h],
      {angle, group: 'rock-range'}
    )
  );
  stock('shelf', night, at([0, 69, 100, 31], [0, 0, 47, 100]), wide ? 'ltb' : 'lrb');
  liner(wide ? salt : night, at([6, 2.4, 62, 7], [4, 5, 37, 9]), 'left');
  shape('belay', 'stripes', clay, at([70, 3, 25, 4.7], [51, 5, 14, 5]), {angle: 0});
  headline(at([4, 10, 92, 16], [4, 17, 40, 26]), 'blackopsone', wide ? salt : night, 18, {
    weight: 400,
    align: 'left',
    tracking: -0.046
  });
  figure(at([9, 27, 82, 42], [47, 11, 52, 75]));
  detail(salt, at([6, 72, 88, 10], [4, 47, 38, 17]), 'left', 'outfit', 6);
  stock('climb-date', clay, at([5.5, 84.6, 64, 11.5], [4, 70, 37, 17]));
  action({box: at([7, 85, 61, 10.5], [5, 70, 35, 17]), color: night});
  if (wide) stock('rock-edge', night, [44, 97, 56, 3], 'br');
  if (!wide) shape('summit-arrow', 'arrow', paper, [80, 85, 14, 8], {angle: -45});
}
export const outdoorsPapers = {jungle, breeze, greenhouse, cliff};

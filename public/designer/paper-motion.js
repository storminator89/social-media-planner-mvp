function court(b) {
  const {at, wide, shape, stock, ground, liner, headline, figure, action, detail} = b;
  const rubber = '#082956',
    lime = '#edff74',
    felt = '#25b98d',
    blue = '#104fac',
    white = '#fffcde';
  ground(rubber);
  const [x, y, w, h] = at([3, 3, 94, 94], [48, 5, 49, 90]);
  stock('floor', felt, [x, y, w, h]);
  stock('baseline', white, [x + 1.3, y + 1, w - 2.6, h - 2]);
  stock('center-court', felt, [x + 2.3, y + 2, w - 4.6, h - 4]);
  const middle = y + h / 2;

  stock('centre', white, [x + w / 2 - 0.4, y + 2, 0.8, h - 4]);
  stock('net', rubber, [x - 1, middle - 1, w + 2, 2.4]);
  for (const [i, l] of [x - 1.6, x + w - 1.3].entries()) {
    stock('post-' + i, white, [l, middle - 3.5, 2.8, 7], '', {group: 'net-posts'});
  }
  if (!wide) {
    stock('heading', rubber, [0, 0, 100, 27.5], 'ltr');
    stock('foot', blue, [0, 72.5, 100, 27.5], 'lrb');
  }
  shape('badge', 'ellipse', lime, at([21, 29, 58, 42], [55, 14, 35, 72]), {square: true});
  liner(lime, at([14, 2.6, 72, 6.6], [5, 4, 36, 9]), 'center', {face: 'spacegrotesk', fs: 4.2});
  headline(at([5, 9, 90, 17], [3, 15, 42, 26]), 'unbounded', white, 16.3, {
    weight: 800,
    align: 'center',
    tracking: -0.046
  });
  figure(at([7, 29, 86, 42], [47, 11, 52, 77]));
  detail(white, at([4, 74.9, 92, 9.3], [4, 43, 40, 19]), 'center', 'leaguespartan', 6.5);
  stock('registration', lime, at([17, 85.3, 66, 10.6], [5, 71, 38, 16]), '', {radius: 17});
  action({
    color: rubber,
    box: at([19, 86.1, 62, 9], [7, 72, 34, 14]),
    face: 'spacegrotesk',
    props: {weight: 860}
  });
}
function relay(b) {
  const {at, wide, shape, stock, ground, liner, headline, figure, detail, action} = b;
  const marine = '#112c48',
    paper = '#fff3d9',
    rust = '#1675c9',
    lime = '#e6fe69',
    aqua = '#8bdada';
  ground(aqua, [paper], [0, 0, 1000, 1000]);
  const [x, y, w, h] = at([-72, 41, 162, 94], [-6, 28, 104, 144]);
  shape('track', 'ellipse', rust, [x, y, w, h]);
  for (let i = 0; i < 5; i++) {
    const n = 1 + i * 3.1;
    shape('lane-' + i, 'ellipse', paper, [x + n, y + n, w - 2 * n, h - 2 * n], {group: 'sprint-lanes'});
    shape(
      'clay-' + i,
      'ellipse',
      i === 4 ? marine : rust,
      [x + n + 0.64, y + n + 0.64, w - 2 * n - 1.28, h - 2 * n - 1.28],
      {group: 'sprint-lanes'}
    );
  }
  stock('panel', marine, at([0, 72, 100, 28], [0, 0, 48, 100]), wide ? 'ltb' : 'lrb');
  shape('stopwatch', 'stripes', wide ? lime : marine, at([69, 3.8, 24, 4], [33, 7, 11, 4]), {angle: -5});
  liner(wide ? lime : marine, at([5, 2, 61, 7.3], [4, 4, 27, 9]), 'left');
  headline(at([3.5, 9.4, 93, 17.1], [3.5, 16.5, 40, 25]), 'racingsansone', wide ? paper : marine, 21.5, {
    align: 'left',
    weight: 400,
    angle: -5,
    tracking: -0.052
  });
  figure(at([8, 28.5, 84, 42], [48, 9, 51, 78]));
  detail(paper, at([5, 74, 90, 9], [4, 45, 41, 20]), 'left', 'spacegrotesk', 6.45);
  stock('whistle', lime, at([5, 85, 58, 10], [4, 72, 28, 16]));
  action({color: marine, box: at([7, 85.7, 54, 8.6], [5, 72, 26, 16]), face: 'bungee'});
  for (let i = 0; i < 3; i++)
    shape('fast-' + i, 'arrow', lime, at([67 + i * 8.6, 86.8, 9, 6.5], [35 + i * 3, 77, 4, 6]), {
      group: 'direction'
    });
}
function manifest(b) {
  const {at, wide, shape, stock, ground, liner, headline, figure, detail, index} = b;
  const ink = '#16111f',
    paper = '#fff6d8',
    punch = '#fa4534',
    violet = '#493abc',
    acid = '#eaff50';
  ground(acid);
  shape('screen', 'dots', punch, at([-9, 25, 48, 53], [51, -6, 32, 74]), {angle: 18});
  shape('screen-dark', 'dots', violet, at([49, 25, 46, 57], [73, 22, 32, 77]), {angle: -14});
  shape('callout', 'triangle', violet, at([-10, 18, 70, 62], [42, 0, 39, 92]), {angle: 87});
  shape('sound', 'diamond', paper, at([19, 21, 79, 61], [55, 6, 40, 86]), {angle: -12});
  stock('base', ink, at([0, 71.5, 100, 28.5], [0, 0, 48, 100]), wide ? 'ltb' : 'lrb');
  const [x, y, w, h] = at([3.3, 11, 93.4, 15.7], [3, 19, 41, 24]);
  stock('sticker', wide ? acid : ink, [x, y, w, h], '', {angle: -5});
  liner(wide ? paper : ink, at([5, 2, 60, 7], [4, 4, 36, 9]), 'left', {face: 'jetbrainsmono'});
  headline([x + w * 0.018, y + 0.7, w * 0.96, h - 1.4], 'antonsc', wide ? ink : acid, 17.5, {
    weight: 400,
    align: 'center',
    angle: -5,
    tracking: 0
  });
  figure(at([10, 31, 80, 39], [50, 8, 47, 83]));
  detail(paper, at([5, 73.6, 90, 9], [4, 46, 40, 18]), 'left', 'leaguespartan', wide ? 4.7 : 6.44);
  if (!wide) index(acid, 85.5);
  else {
    stock('tape-edge', acid, [4, 71, 40, 0.35]);
    b.action({color: acid, align: 'left', box: [4, 73, 40, 15], face: 'spacegrotesk'});
  }
}
export const motionPapers = {court, relay, manifest};

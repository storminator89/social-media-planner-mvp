const nebula = '#281759',
  ice = '#f3f6ff',
  ink = '#101737';

function cosmos(b) {
  const {at, wide, shape, stock, ground, glints, halo, liner, headline, figure, action, detail} = b;
  const lime = '#e3ff7e',
    lilac = '#ceacff';
  ground(ink, ['#423286', nebula], [0, 0, 1000, 940]);
  const view = at([11, 26, 78, 48], [49, 8, 47, 83]);
  halo('galaxy', '#835eee', at([-12, -8, 124, 111], [41, -12, 62, 132]));
  shape('airlock', 'ellipse', '#514ab1', view, {angle: -14});
  shape('airlock-rim', 'ellipse', lilac, view, {angle: -14, outline: true});
  shape('viewport', 'ellipse', '#132363', at([15, 29.3, 70, 41.4], [51.8, 14, 41.4, 71]), {angle: -14});
  shape('world', 'ellipse', '#fc69aa', at([80, 28, 12, 10], [89, 10, 6, 11]), {square: true});
  shape('world-rings', 'ellipse', ice, at([76, 31, 20, 3.8], [87, 13, 10, 4]), {angle: -21, outline: true});
  glints(
    ice,
    at(
      [
        [14, 29, 4.6],
        [7, 51, 3.5],
        [21, 66, 2.4],
        [91, 56, 4.5],
        [77, 21, 2.9],
        [83, 73, 3.1],
        [71, 33, 1.8]
      ],
      [
        [51, 11, 3.2],
        [48, 42, 3.4],
        [50, 83, 2],
        [92, 70, 2.8],
        [66, 7, 2.5],
        [85, 87, 3.1]
      ]
    )
  );
  liner(lilac, at([12, 2, 76, 6.6], [4, 5, 39, 9]), 'center', {face: 'spacegrotesk', fs: 4.25});
  headline(at([5, 8, 90, 16.3], [4, 17, 40, 26]), 'lilitaone', lime, 18.3, {
    weight: 400,
    align: 'center',
    tracking: -0.02,
    effect: 'echo',
    accent: '#592988',
    angle: -3
  });
  figure(at([11, 28.2, 78, 43.2], [51, 9, 44, 79]));
  detail(ice, at([5, 75, 90, 9.3], [4, 45, 40, 18]), 'center', 'nunito', 5.9);
  stock('seat', lime, at([18, 86.2, 64, 9.3], [5, 72, 38, 16]), '', {radius: 17});
  action({color: ink, box: at([20, 87, 60, 8], [6, 72, 36, 16]), face: 'spacegrotesk', props: {weight: 850}});
}
function ascent(b) {
  const {at, wide, shape, stock, ground, liner, headline, figure, detail, action} = b;
  const lapis = '#142353',
    blue = '#6a94f3',
    haze = '#c4eeff',
    thrust = '#ffc653',
    night = '#061432';
  ground(night, [lapis, '#3662d5', blue], [500, 0, 500, 980]);
  shape('orbital-sun', 'ellipse', thrust, at([25, 32, 55, 34], [58, 17, 30, 58]), {square: true});
  for (const [i, [x, y, l]] of [
    [4, 38, 28],
    [69, 32, 27],
    [66, 59, 13],
    [25, 32, 17],
    [15, 63, 21],
    [70, 48, 32]
  ].entries()) {
    shape(
      'meteor-' + i,
      'line',
      ice,
      at([x, y, l, 0.37], [47 + x * 0.52, 8 + (y - 28) * 1.95, l * 0.49, 0.48]),
      {angle: -38, opacity: i % 2 ? 0.72 : 0.38, group: 'flight'}
    );
  }
  const [a, c] = wide ? [0.53, 47] : [1, 0];
  for (const [i, [x, y, w]] of [
    [-13, 59, 30],
    [2, 57, 38],
    [23, 62, 24],
    [41, 65, 21],
    [55, 60, 37],
    [79, 55, 35]
  ].entries()) {
    shape(
      'launch-' + i,
      'ellipse',
      i % 2 ? haze : ice,
      [x * a + c, wide ? y + 18 : y, w * a, wide ? 32 : 22],
      {group: 'launch-cloud'}
    );
  }
  stock('cloud-base', ice, at([0, 69, 100, 31], [45, 89, 55, 11]), wide ? 'br' : 'lrb');
  stock('flyer', night, at([0, 72, 100, 28], [0, 0, 46, 100]), wide ? 'ltb' : 'lrb');
  liner(thrust, at([5, 2.3, 62, 6.6], [4, 5, 40, 10]), 'left');
  shape('flight-code', 'stripes', thrust, at([74, 3.2, 21, 4.5], [49, 3, 14, 6]));
  headline(at([4.3, 9, 91, 16], [4, 17, 39, 24]), 'spacegrotesk', ice, 17, {
    weight: 700,
    align: 'left',
    tracking: -0.065
  });
  figure(at([6, 26, 88, 44.5], [47, 7, 52, 80]));
  detail(ice, at([5, 73.4, 90, 9.8], [4, 44, 39, 18]), 'left', 'spacegrotesk', 5.65);
  stock('launch-label', thrust, at([5, 84.6, 69, 11], [4, 68, 38, 18]));
  action({
    color: night,
    box: at([6, 85.6, 67, 9], [5, 69, 36, 16]),
    face: 'spacegrotesk',
    props: {weight: 800}
  });
  if (!wide) shape('blast', 'arrow', thrust, [79, 85, 14, 8], {angle: -38});
}
export const skyPapers = {cosmos, ascent};

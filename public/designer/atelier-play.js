const ink = '#160f33',
  white = '#fdf7e0',
  lime = '#cbff48';
function felt(b) {
  const {at, wide, headline, liner, figure, action, detail, shape, stock, light} = b;
  const gold = '#ffda88';
  light('shade', '#021b13', wide ? 'left' : 'bottom', 92, wide ? 73 : 50);
  if (!wide) light('card', '#112c19', 'top', 78, 40);
  stock('rule', gold, at([4, 3.8, 92, 92.4], [2, 4, 46, 92]), '', {outline: true, opacity: 0.81, radius: 2});
  liner(gold, at([15, 6.6, 70, 6.6], [5, 7, 40, 9]), 'center', {face: 'bitter'});
  headline(at([7, 13.7, 86, 14.4], [5, 20, 40, 24]), 'youngserif', white, 16.3, {
    align: 'center',
    tracking: -0.038
  });
  figure(at([10, 30.4, 80, 40.5], [50, 10, 48, 80]));
  detail(white, at([8, 72, 84, 10], [5, 46, 40, 19]), 'center', 'lora', 5.3);
  for (const [id, x] of [
    ['1', 15],
    ['2', 78]
  ])
    shape('pips-' + id, 'diamond', gold, at([x, 84.5, 7, 6], [id === '1' ? 6 : 40, 74, 4, 7]), {
      square: true
    });
  action({box: at([24, 83, 52, 9], [10, 70, 30, 15]), color: gold, face: 'jetbrainsmono'});
}
function cabinet(b) {
  const {at, wide, headline, light, shape, liner, figure, stock, detail, action} = b;
  const joy = b.entry.style === 'ink',
    glow = joy ? lime : '#fff663';
  light('night', ink, wide ? 'left' : 'top', 88, wide ? 75 : 52);
  if (!wide) light('floor', ink, 'bottom', 95, 52);
  stock('brand-strip', ink, at([23, 3.8, 54, 7.2], [3, 5, 39, 12]));
  liner(white, at([25, 4, 50, 6.8], [5, 5, 35, 12]), 'center', {face: 'silkscreen', fs: 3.75});
  headline(at([5.4, 12.9, 89.2, 15.2], [3.1, 20, 43.8, 21]), joy ? 'silkscreen' : 'bungee', glow, 17.4, {
    effect: 'echo',
    accent: '#ca2383',
    tracking: -0.032
  });
  figure(at([5, 31.8, 90, 39.1], [50, 10, 48, 80]));
  detail(white, at([5, 73.2, 90, 10.7], [4, 47, 42, 19]), undefined, 'spacegrotesk', 5.4);
  const slot = at([18, 86, 64, 10], [4, 73, 37, 17]);
  stock('play', glow, slot);
  shape('play-icon', 'triangle', ink, at([22, 88.4, 6, 5.3], [6, 77.5, 4.7, 8]), {angle: 90, square: true});
  action({box: at([30, 86.7, 48, 8.6], [12, 73, 27, 17]), color: ink, face: 'silkscreen'});
}
function checker(b) {
  const {at, wide, headline, stock, shape, figure, detail, liner, light, action} = b;
  const plum = b.entry.style === 'plum',
    paper = plum ? '#ffe9db' : '#fff885',
    text = plum ? '#1f113c' : '#15205e';
  light('fill', paper, wide ? 'left' : 'top', 93, wide ? 74 : 58);
  liner(text, at([5, 3.5, 67, 6], [4, 5, 29, 12]), 'left');
  shape('chessboard', 'checkers', text, at([72, 3.4, 23, 6.3], [35.5, 6, 9, 9.7]));
  headline(at([4.5, 11, 91, 16.4], [3.9, 17, 42, 26]), plum ? 'abrilfatface' : 'lilitaone', text, 20, {
    align: 'left',
    tracking: -0.034
  });
  stock('base', text, at([0, 72, 100, 28], [0, 45, 48, 55]), wide ? 'lb' : 'lrb');
  shape('eclipse', 'ellipse', paper, at([36, 32, 55, 33], [64, 14, 31, 60]), {square: true});
  figure(at([7, 30.2, 86, 39.8], [51, 8, 47, 84]));
  detail(paper, at([5, 73.4, 90, 11.3], [4, 48, 40, 18]), 'left', 'spacegrotesk', 5.4);
  action({box: at([5, 86, 71, 9.7], [4, 72, 31, 19]), color: white, align: 'left'});
  shape('arrow', 'arrow', paper, at([80, 88, 15, 6], [36, 78, 8, 7.6]));
}
function lanes(b) {
  const {at, wide, headline, liner, shape, figure, detail, tag, light} = b;
  light('space', ink, wide ? 'left' : 'bottom', 97, wide ? 73 : 55);
  if (!wide) light('ceiling', ink, 'top', 73, 27);
  liner(white, at([10, 6, 80, 6.7], [4, 6, 41, 10]), undefined, {face: 'spacegrotesk'});
  shape('trail', 'ellipse', '#31fefa', at([11, 21, 78, 29], [51, 12, 47, 65]), {outline: true, angle: -14});
  figure(at([8, 14, 84, 35.8], [50, 14, 48, 75]));
  headline(at([6, 50.9, 88, 19.5], [3.6, 16, 43.6, 26]), 'racingsansone', white, 24, {
    effect: 'echo',
    accent: '#ff006f',
    angle: -6,
    tracking: -0.029
  });
  detail(white, at([5, 73, 90, 10.4], [4, 47, 41, 18]), undefined, 'outfit', 6);
  tag(at([24, 86, 52, 10.2], [4, 74, 36, 16]), {fill: '#62faf1', ink, radius: 50});
}
function score(b) {
  const {at, wide, stock, figure, headline, action, detail, shape, liner, spectrum} = b;
  const type = '#061e22',
    yellow = '#ffe146';
  spectrum(type, 32);
  stock('head', type, at([0, 0, 100, 11], [0, 0, 49, 100]), wide ? 'ltb' : 'ltr');
  liner(yellow, at([6, 2.1, 88, 7], [4, 7, 41, 10]), 'left', {face: 'jetbrainsmono'});
  shape('ticks', 'stripes', yellow, at([75, 3, 20, 5], [67, 7, 24, 7]));
  figure(at([12, 13, 76, 42.6], [51, 10, 46, 80]));
  if (!wide) stock('base', yellow, [0, 57.5, 100, 42.5], 'lrb');
  headline(at([4.5, 59.2, 91, 17], [4, 20, 42, 26]), 'blackopsone', wide ? yellow : type, 20.1, {
    align: 'left',
    tracking: -0.04
  });
  detail(wide ? white : type, at([5, 76, 90, 9.4], [4, 47, 41, 19]), 'left', 'sora', 5.45);
  shape('rule', 'line', wide ? white : type, at([5, 86.4, 90, 0.32], [4, 69, 41, 0.63]));
  action({box: at([5, 87.6, 90, 9.7], [4, 74, 41, 17]), color: wide ? yellow : type, align: 'left'});
}
export const playPrints = {felt, cabinet, checker, lanes, score};
export const playNames = {
  felt: 'Spieltisch',
  cabinet: 'Spielhalle',
  checker: 'Spielfeld',
  lanes: 'Bowling',
  score: 'Anpfiff'
};

const cream = '#fff8e0',
  forest = '#0e2b23',
  melt = '#fdbe60';
function ember(b) {
  const {at, wide, headline, liner, detail, figure, action, shape, light} = b;
  const gold = '#ffdc96';
  light('fire', '#0d0e24', wide ? 'left' : 'bottom', 99, wide ? 72 : 62);
  light('tent', '#081532', 'top', 83, 25);
  liner(cream, at([16, 4, 68, 6.4], [4, 7, 43, 9]), 'center', {face: 'josefinsans'});
  figure(at([11, 13, 78, 40], [50, 8, 47, 83]));
  headline(at([6, 54, 88, 16.3], [4, 19, 42, 26]), 'bitter', gold, 17.4, {
    align: 'center',
    weight: 750,
    tracking: -0.041
  });
  detail(cream, at([7, 71, 86, 10], [4, 46, 42, 15]), 'center', 'sourceserif4', 5.7);
  shape('ticket', 'ticket', gold, at([18, 84.6, 64, 10.5], [6, 70, 38, 19]));
  action({box: at([23, 85.3, 54, 9.3], [9, 72, 32, 15]), color: forest, face: 'jetbrainsmono'});
}
function current(b) {
  const {at, wide, headline, detail, figure, light, shape, liner, index} = b;
  const deep = '#051f37',
    neon = b.entry.style === 'ink' ? '#ffcd70' : '#a0fff0';
  light('shade', deep, wide ? 'left' : 'top', 96, wide ? 77 : 49);
  if (!wide) light('bottom', deep, 'bottom', 98, 49);
  liner(cream, at([6, 3.8, 56, 6], [4, 4, 41, 9]), 'left');
  shape('stripes', 'stripes', neon, at([69, 4.4, 25, 5], [64, 7, 26, 8]), {angle: -4});
  headline(at([3.6, 11.8, 92.8, 17.6], [3.6, 17, 43, 26]), 'racingsansone', neon, 19.5, {
    angle: -4,
    align: 'left',
    tracking: -0.032
  });
  figure(at([8, 32, 84, 38.7], [51, 10, 46, 80]));
  detail(cream, at([5, 73.4, 90, 10.8], [4, 46, 41, 20]), 'left', 'spacegrotesk', 5.9);
  index(neon);
}
function ridge(b) {
  const {at, wide, liner, headline, detail, shape, figure, action, light, stock} = b;
  const sea = b.entry.style === 'sky',
    ink = sea ? '#072b64' : '#432218',
    paper = sea ? '#c3eeff' : '#fff0c8';
  light('mist', paper, wide ? 'left' : 'top', 94, wide ? 76 : 49);
  liner(ink, at([7, 3.5, 86, 7], [4, 6, 42, 10]), undefined, {face: 'spacegrotesk'});
  headline(at([5, 10.9, 90, 17.4], [3.5, 19, 43, 23]), sea ? 'leaguespartan' : 'black', ink, 18.3, {
    tracking: -0.052
  });
  stock('base', ink, at([0, 72, 100, 28], [0, 43.3, 48, 56.7]), wide ? 'lb' : 'lrb');
  shape('sun', 'ellipse', sea ? '#fffbd7' : '#ffc95a', at([17, 32, 66, 40], [52, 7, 44, 86]), {square: true});
  figure(at([7, 30.5, 86, 39.5], [51, 10, 46, 80]));
  detail(paper, at([4, 74.9, 92, 9.4], [4, 48, 40, 17]), undefined, 'outfit', 5.7);
  action({
    box: at([7, 85.7, 86, 9.6], [4, 70, 39, 18]),
    color: paper,
    face: 'jetbrainsmono',
    align: wide ? 'left' : 'center'
  });
}
function rock(b) {
  const {at, wide, shape, stock, figure, liner, headline, detail, tag} = b;
  const ink = '#1f213a';
  stock('stripe', ink, at([0, 0, 100, 10], [0, 0, 48, 16]), 'ltr');
  liner(cream, at([4, 1.7, 65, 6.8], [4, 2.4, 39, 11]), 'left', {face: 'jetbrainsmono'});
  shape('expedition', 'triangle', melt, at([81, 2, 12, 6], [88, 3.3, 8, 8.8]), {square: true});
  stock('label', cream, at([0, 58, 100, 42], [0, 16, 48, 84]), wide ? 'lb' : 'lrb');
  figure(at([4.3, 11.5, 91.4, 45.8], [50, 18, 48, 76]));
  headline(at([4.2, 59.7, 53.5, 23.1], [4, 19, 42, 26]), 'poster', ink, 22, {
    align: 'left',
    tracking: -0.026
  });
  detail(ink, at([4.6, 84, 91, 10], [4, 47, 39, 18]), 'left', 'spacegrotesk', 6);
  tag(at([61.8, 66, 33, 10.5], [4, 73, 37, 17]), {fill: '#ffd437', ink, angle: -6});
}
function summit(b) {
  const {at, wide, liner, figure, headline, light, detail, shape, action} = b;
  const snow = '#f9fbfe';
  light('night', '#021a36', wide ? 'left' : 'top', 80, wide ? 77 : 27);
  if (!wide) light('mountain', '#00172f', 'bottom', 99, 46);
  liner(snow, at([5, 5, 64, 6.8], [4, 6, 43, 11]), 'left', {face: 'raleway'});
  headline(at([4.6, 12.4, 90.8, 17.5], [4, 18, 43, 26]), 'josefinsans', snow, 18.6, {
    weight: 550,
    align: 'left',
    tracking: -0.043
  });
  shape('dawn', 'ellipse', '#ffce7b', at([24, 29.3, 52, 43.2], [51, 7, 47, 85]), {square: true});
  figure(at([5, 30.7, 90, 40], [49, 12, 49, 78]));
  detail(snow, at([5, 74, 90, 9.4], [4, 47, 41, 19]), 'left', 'lora', 5.7);
  action({box: at([5, 86, 90, 10], [4, 74, 42, 16]), color: '#fff29f', align: 'left'});
}
function fieldguide(b) {
  const {at, wide, figure, liner, stock, shape, headline, detail, action} = b;
  stock('note', cream, at([6, 44, 88, 52], [0, 0, 47, 100]), wide ? 'ltb' : '');
  stock('mark', forest, at([7, 4.3, 49, 7.5], [4, 7, 34, 11]));
  liner(cream, at([9, 4.5, 45, 7], [6, 7, 30, 11]), 'center', {face: 'jetbrainsmono'});
  figure(at([5.7, 14, 88.6, 38], [51, 12, 47, 76]));
  headline(at([10.3, 54.2, 79.4, 13.8], [4, 21, 39, 23]), 'barlowcondensed', forest, 16.8, {
    align: 'left',
    tracking: -0.023
  });
  detail(forest, at([11, 69, 78, 11], [4, 46, 39, 19]), 'left', 'manrope', 5.15);
  shape('line', 'line', forest, at([11, 81, 78, 0.25], [4, 68, 39, 0.52]));
  action({box: at([11, 82, 60, 11], [4, 73, 32, 15]), color: forest, align: 'left'});
  shape('north', 'arrow', forest, at([78, 85, 11, 5.4], [37, 75, 6, 9]), {angle: -44});
}
function mapfold(b) {
  const {at, wide, stock, figure, headline, liner, detail, action, line} = b;
  stock('sign', forest, at([13, 5, 74, 25], [0, 0, 47, 100]), wide ? 'ltb' : '', {angle: wide ? 0 : -2});
  liner(cream, at([17, 7.2, 66, 6.5], [4, 6, 39, 10]), undefined, {face: 'jetbrainsmono'});
  headline(at([15, 14, 70, 13.5], [4, 19, 39, 23]), 'oswald', cream, 15.2, {tracking: -0.019});
  figure(at([7, 32, 86, 38], [51, 9, 46, 82]));
  if (!wide) stock('caption', cream, [5, 72, 90, 24]);
  detail(wide ? cream : forest, at([8, 73.3, 84, 10.3], [4, 45, 39, 21]), undefined, 'bitter', 5.2);
  line('path', wide ? cream : forest, at([10, 84.9, 80, 0.24], [4, 69, 39, 0.52]));
  action({
    box: at([11, 86, 78, 8.3], [4, 74, 39, 14]),
    color: wide ? cream : forest,
    align: wide ? 'left' : 'center'
  });
}
export const outdoorsPrints = {ember, current, ridge, rock, summit, fieldguide, mapfold};
export const outdoorsNames = {
  ember: 'Glut',
  current: 'Strömung',
  ridge: 'Gipfel',
  rock: 'Steilwand',
  summit: 'Höhenluft',
  fieldguide: 'Feldbuch',
  mapfold: 'Faltkarte'
};

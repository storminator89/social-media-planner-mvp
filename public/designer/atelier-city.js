const cream = '#fff8e5',
  navy = '#111845';
function metro(b) {
  const {at, wide, headline, liner, shape, stock, figure, action, detail, bg} = b;
  const ink = navy;
  stock('timetable', ink, at([0, 0, 100, 26.8], [0, 0, 48, 100]), wide ? 'ltb' : 'ltr');
  if (!wide) stock('station', bg, [0, 73.4, 100, 26.6], 'lrb');
  shape('route', 'ellipse', bg, at([5, 4, 5.2, 4.2], [4, 6, 5, 9]), {square: true});
  liner(bg, at([13, 2.1, 82, 7.7], [10, 5, 32, 11]), 'left', {face: 'inter'});
  headline(at([4.3, 9.3, 91.4, 15.2], [3.6, 17, 42, 23]), 'leaguespartan', cream, 18, {
    align: 'left',
    tracking: -0.047
  });
  figure(at([7, 29, 86, 42.4], [51, 9, 47, 82]));
  detail(wide ? cream : ink, at([5, 75.2, 90, 9], [4, 44, 41, 20]), 'left', 'inter', 5.45);
  shape('edge', 'line', wide ? bg : ink, at([5, 85.6, 90, 0.32], [4, 68, 41, 0.52]));
  action({box: at([5, 86.4, 72, 10.4], [4, 73, 30, 15]), color: wide ? bg : ink, align: 'left'});
  shape('arrow', 'arrow', wide ? bg : ink, at([81, 89, 13, 6], [36, 77, 8, 7]));
}
function street(b) {
  const {at, wide, headline, stock, shape, figure, detail, liner, tag, light} = b;
  const yellow = '#fff34f',
    ink = '#300b5a';
  light('paper', ink, wide ? 'left' : 'bottom', 88, wide ? 69 : 48);
  stock('mark', ink, at([6, 7, 43, 7.8], [4, 7, 36, 12]), '', {angle: -3});
  liner(yellow, at([9, 7.5, 37, 6.6], [7, 7, 30, 12]), 'center', {face: 'jetbrainsmono'});
  shape('shine', 'spark', yellow, at([68, 6, 24, 21], [74, 4, 18, 30]), {square: true, angle: 12});
  figure(at([5, 15, 90, 39.6], [51, 10, 47, 80]));
  stock('paper-band', yellow, at([6, 56, 88, 16.9], [3, 22, 44, 24]), '', {angle: -4});
  headline(at([8, 56.9, 84, 15], [4, 22, 42, 23.5]), 'poster', ink, 16.1, {
    angle: -4,
    align: 'center',
    tracking: -0.024
  });
  detail(cream, at([7, 75.4, 86, 9.1], [4, 49, 42, 16]), undefined, 'outfit', 5.8);
  tag(at([24, 86.6, 52, 9], [4, 72, 37, 15]), {fill: ink, ink: yellow, angle: 2});
}
function museum(b) {
  const {at, wide, liner, headline, shape, stock, figure, action, detail} = b;
  const red = '#c32515',
    ivory = '#fff9ea',
    ink = '#150e17';
  stock('stock', ivory, at([0, 0, 100, 28.6], [0, 0, 48, 100]), wide ? 'ltb' : 'ltr');
  if (!wide) stock('cut', red, [0, 72, 100, 28], 'lrb');
  shape('corner', 'rect', red, at([81, 4, 14, 7], [37, 5.8, 7, 8.5]));
  liner(ink, at([5, 4, 69, 6.9], [4, 4, 30, 12]), 'left', {face: 'inter', fs: 4});
  headline(at([4.6, 11.3, 91, 16], [3.8, 17, 42, 24]), 'manrope', ink, 15.8, {
    weight: 760,
    align: 'left',
    tracking: -0.066
  });
  figure(at([10, 31.2, 80, 38.5], [49.5, 9, 49, 82]));
  detail(wide ? red : ivory, at([5, 73.2, 90, 11.5], [4, 48, 40, 16]), 'left', 'manrope', 7.4);
  action({
    box: at([5, 85.8, 67, 10.6], [4, 72, 36, 16]),
    align: 'left',
    color: wide ? ink : ivory,
    face: 'jetbrainsmono'
  });
  shape('angle', 'arrow', wide ? ink : ivory, at([83, 87, 12, 6], [37, 76, 7, 6]), {angle: -38});
}
function cinema(b) {
  const {at, wide, headline, liner, detail, light, shape, figure, action} = b;
  const gold = '#ffda79',
    ink = '#29051a';
  light('night', ink, wide ? 'left' : 'bottom', 98, wide ? 74 : 54);
  light('shade', ink, 'top', 71, 33);
  liner(gold, at([17, 5.7, 66, 8], [6, 7, 37, 10]), 'center', {face: 'josefinsans', fs: 4.7});
  headline(at([7, 14.4, 86, 15.3], [4, 20, 42, 25]), 'abrilfatface', cream, 18.3, {
    align: 'center',
    tracking: -0.031,
    weight: 400
  });
  figure(at([10, 31.3, 80, 39.4], [52, 10, 45, 80]));
  detail(cream, at([6.7, 71.8, 86.6, 10.5], [5, 46, 40, 19]), 'center', 'sourceserif4', 5.7);
  shape('stub', 'ticket', gold, at([16, 84.5, 68, 10.5], [6, 70, 37, 19]), {angle: -2});
  action({box: at([19, 85.5, 62, 8.5], [8, 71, 33, 17]), color: ink, props: {angle: -2}});
}
function quay(b) {
  const {at, wide, liner, headline, light, detail, figure, shape, stock, tag} = b;
  const blue = '#102f68',
    red = '#bc1823';
  light('sunlight', cream, wide ? 'left' : 'top', 95, wide ? 72 : 50);
  stock('wharf', cream, at([0, 65, 100, 35], [0, 45, 48, 55]), wide ? 'lb' : 'lrb');
  for (const [id, y] of [
    ['1', 66.8],
    ['2', 69.3]
  ])
    shape('rope-' + id, 'line', red, at([0, y, 100, 0.66], [0, id === '1' ? 45 : 47, 48, 0.67]));
  liner(blue, at([5, 4.4, 90, 6.8], [4, 7, 41, 8.7]), undefined, {face: 'spacegrotesk', fs: 4.2});
  headline(at([5, 11.3, 90, 15.9], [3.7, 18, 42, 24]), 'bitter', blue, 18.8, {tracking: -0.05, weight: 860});
  figure(at([5, 28, 90, 37], [50, 8, 49, 84]));
  detail(blue, at([5, 71, 90, 11], [4, 51, 40, 16]), undefined, 'lora', 5.6);
  tag(at([24, 84.1, 52, 11.1], [4, 73, 36, 16]), {fill: blue, ink: cream});
}
export const cityPrints = {metro, street, museum, cinema, quay};
export const cityNames = {
  metro: 'Haltestelle',
  street: 'Straßenplakat',
  museum: 'Galerie',
  cinema: 'Lichtspielhaus',
  quay: 'Hafenkante'
};

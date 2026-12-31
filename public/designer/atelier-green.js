const mint = '#c5ffe1',
  deep = '#0b322c',
  offWhite = '#fffbed',
  lime = '#edff63';
function gridpower(b) {
  const {at, wide, liner, headline, figure, detail, light, shape, index, stock} = b;
  const blue = '#102758';
  light('sunlight', blue, wide ? 'left' : 'top', 96, wide ? 73 : 51);
  liner(offWhite, at([5, 4, 70, 6], [4, 6, 40, 9]), 'left');
  shape('source', 'sun', lime, at([84, 2, 12, 9.3], [81, 6, 12, 16]), {square: true});
  headline(at([4.3, 12.4, 91.4, 14.4], [4, 18, 42, 25]), 'manrope', lime, 16.3, {align: 'left', weight: 820});
  if (!wide) stock('base', offWhite, [0, 68.3, 100, 31.7], 'lrb');
  figure(at([7, 29, 86, 42.4], [51, 8, 47, 84]));
  detail(wide ? offWhite : blue, at([5, 73.4, 90, 11], [4, 46, 41, 20]), 'left', 'manrope', 5.75);
  index(wide ? lime : blue);
}
function mobility(b) {
  const {at, wide, liner, figure, headline, shape, detail, tag, light, stock} = b;
  light('green', mint, wide ? 'left' : 'top', 95, wide ? 72 : 54);
  liner(deep, at([5, 4, 60, 7], [4, 6, 38, 10]), 'left', {face: 'spacegrotesk'});
  shape('electric', 'bolt', deep, at([79, 2, 18, 11], [50.5, 5, 7, 14]), {angle: 10, square: true});
  headline(at([4.7, 13.2, 90.6, 15.2], [4, 20, 42, 22]), 'unbounded', deep, 16.3, {
    align: 'left',
    tracking: -0.062
  });
  shape('disc', 'ellipse', lime, at([8, 30.5, 53, 37], [50, 19, 37, 62]), {square: true});
  figure(at([7, 29.3, 86, 41.7], [51, 8, 47, 84]));
  stock('paper', deep, at([0, 72, 100, 28], [0, 46, 48, 54]), wide ? 'lb' : 'lrb');
  detail(mint, at([5, 73.3, 90, 10.6], [4, 48, 40, 19]), 'left', 'inter', 5.6);
  tag(at([5, 85.5, 64, 10.4], [4, 72, 37, 17]), {fill: lime, ink: deep, radius: 50});
  if (!wide) shape('arrow', 'arrow', mint, [82, 87.6, 12.5, 5.7], {angle: -36});
}
function leaflet(b) {
  const {at, wide, liner, figure, headline, detail, action, shape, light, stock} = b;
  const aqua = b.entry.style === 'mint',
    paper = aqua ? '#d7f0fa' : '#ffedd2',
    ink = aqua ? '#063151' : deep;
  light('air', paper, wide ? 'left' : 'top', 88, wide ? 66 : 34);
  stock('page', paper, at([5, 51.3, 90, 44.5], [1.6, 3, 46, 94]), '', {radius: 6});
  stock('sign', ink, at([22, 4, 56, 7.9], [5, 7, 38, 13]), '', {radius: 50});
  liner(paper, at([24, 4.4, 52, 7.1], [7, 7, 34, 13]), 'center', {face: 'outfit', fs: 3.85});
  figure(at([10, 14, 80, 40.5], [51, 8, 47, 84]));
  headline(at([9, 55.8, 82, 13.7], [5, 21, 38, 21]), 'fraunces', ink, 16.3, {
    tracking: -0.04,
    weight: 730,
    align: 'center'
  });
  detail(ink, at([10, 70.6, 80, 11], [6, 44, 36, 19]), 'center', 'nunito', 5.6);
  shape('seed', 'leaf', ink, at([14, 85.8, 6, 6], [21.5, 65, 6, 10]), {angle: 27, square: true});
  action({box: at([21, 84.6, 58, 8.3], [6, 75, 37, 16]), color: ink, face: 'jetbrainsmono'});
  if (!wide) shape('leaf', 'leaf', ink, [80, 85.8, 6, 6], {angle: -32, square: true});
}
function seam(b) {
  const {at, wide, headline, liner, light, stock, detail, figure, shape, action} = b;
  const denim = '#091d37',
    stitch = '#ffb68a';
  light('denim', denim, wide ? 'left' : 'bottom', 92, wide ? 71 : 57);
  if (!wide) light('head', denim, 'top', 87, 46);
  stock('brand-label', stitch, at([5, 4, 43, 8], [4, 5, 39, 12]), '', {angle: wide ? 0 : -2});
  liner(denim, at([7, 4.5, 39, 7], [6, 5, 35, 12]), 'center', {face: 'spacegrotesk'});
  shape('yarn', 'stripes', stitch, at([68, 4.5, 27, 6], [65, 9, 26, 10]));
  headline(at([4.6, 13.7, 90.8, 15.3], [4, 19, 42, 25]), 'bitter', offWhite, 17.1, {
    align: 'left',
    weight: 780
  });
  figure(at([9, 30.4, 82, 40.2], [51, 9, 47, 82]));
  stock('care', offWhite, at([4, 73.3, 92, 22.4], [3.3, 48, 43.4, 45]), '', {angle: wide ? 0 : 1});
  detail(denim, at([7, 74.9, 86, 10], [5, 51, 40, 18]), 'center', 'spacegrotesk', 5.45);
  action({box: at([7, 85.4, 86, 8.7], [6, 71, 38, 17]), color: denim, face: 'jetbrainsmono'});
}
function lightsout(b) {
  const {at, wide, liner, headline, light, detail, tag, shape, figure} = b;
  light('night', '#030e22', wide ? 'left' : 'bottom', 96, wide ? 71 : 59);
  liner(mint, at([7, 3.8, 86, 7], [4, 5, 40, 10]), undefined, {face: 'spacegrotesk'});
  headline(at([5.2, 11.4, 89.6, 17], [3.8, 16, 42, 26]), 'outfit', lime, 21.2, {
    weight: 660,
    tracking: -0.059
  });
  shape('moon', 'ring', mint, at([9, 32, 82, 38], [52, 10, 44, 80]), {square: true, opacity: 0.18});
  figure(at([7, 30.8, 86, 41.2], [51, 9, 47, 82]));
  detail(offWhite, at([5, 73.7, 90, 9.8], [4, 47, 41, 17]), undefined, 'outfit', 5.45);
  tag(at([19, 86.2, 62, 9.6], [4, 73, 36, 16]), {fill: lime, ink: deep, radius: 40});
}
export const greenPrints = {gridpower, mobility, leaflet, seam, lightsout};
export const greenNames = {
  gridpower: 'Solar',
  mobility: 'Ladestation',
  leaflet: 'Blattwerk',
  seam: 'Webkante',
  lightsout: 'Nachtmodus'
};

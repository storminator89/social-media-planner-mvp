const milk = '#fff0cc',
  plum = '#591331';
function vellum(b) {
  const {at, wide, headline, liner, stock, figure, action, shape, detail} = b;
  const ink = b.entry.style === 'mint' ? '#153831' : plum;
  const paper = b.entry.id === 'swanpair' ? '#ffced2' : '#fff6df';
  stock('paper', paper, at([11, 6, 78, 88], [2, 4, 46, 92]), '', {opacity: 0.89, radius: 1.9});
  stock('gilt', ink, at([13, 7.7, 74, 84.6], [3, 6, 44, 88]), '', {
    outline: true,
    opacity: 0.58,
    radius: 1.7
  });
  liner(ink, at([17, 11, 66, 6.6], [7, 10, 36, 9]), 'center', {face: 'josefinsans', fs: 3.85});
  figure(at([16, 19, 68, 31.9], [50, 8, 48, 84]));
  headline(at([16, 51, 68, 16.9], [5, 20, 40, 25]), 'cormorantgaramond', ink, 18.3, {
    align: 'center',
    tracking: -0.029,
    weight: 680
  });
  detail(ink, at([17, 67.3, 66, 10.4], [6, 46, 38, 19]), 'center', 'lora', 5.3);
  for (const [id, x] of [
    ['1', 19],
    ['2', 76]
  ])
    shape('accent-' + id, 'diamond', ink, at([x, 82, 5, 4.1], [id === '1' ? 6 : 41, 74, 3, 6]), {
      square: true
    });
  action({
    box: at([25, 80, 50, 8.8], [9, 70, 32, 14]),
    color: ink,
    face: 'josefinsans',
    props: {weight: 700}
  });
}
function velour(b) {
  const {at, wide, light, headline, liner, figure, action, detail, line, shape, spectrum} = b;
  const gold = b.entry.style === 'sky' ? '#ffd19d' : '#ffd584',
    ink = b.entry.style === 'sky' ? '#001b39' : '#310416';
  light('crown', ink, wide ? 'left' : 'top', 96, wide ? 72 : 43);
  if (!wide) light('bottom', ink, 'bottom', 96, 43);
  spectrum(ink, 12);
  liner(gold, at([5, 4, 90, 7], [4, 6, 43, 10]), undefined, {face: 'josefinsans'});
  headline(at([4.4, 11.7, 91.2, 16.1], [4, 19, 43, 25]), 'bodonimoda', milk, 17.8, {
    weight: 550,
    tracking: -0.048
  });
  figure(at([11, 29.3, 78, 41.8], [51, 9, 47, 82]));
  detail(milk, at([6, 71.9, 88, 10.1], [4, 46, 42, 18]), undefined, 'cormorantgaramond', 6.9);
  shape('gem', 'spark', gold, at([47.6, 82.6, 4.8, 4.2], [21, 66, 4, 7]), {square: true});
  line('line-a', gold, at([17, 84.6, 27.5, 0.18], [4, 69.5, 15, 0.3]));
  line('line-b', gold, at([55.5, 84.6, 27.5, 0.18], [27, 69.5, 15, 0.3]));
  action({box: at([9, 87, 82, 8.5], [4, 74, 40, 16]), align: 'center', face: 'josefinsans', color: gold});
}
function icing(b) {
  const {at, wide, headline, shape, light, figure, liner, action, detail} = b;
  const red = '#800931',
    pink = '#ffead8';
  light('light', pink, wide ? 'left' : 'top', 96, wide ? 67 : 44);
  if (!wide) light('light-base', pink, 'bottom', 97, 49);
  if (!wide) shape('trimmings', 'scallop', red, [0, 88, 100, 16]);
  liner(red, at([16, 4, 68, 6.8], [4, 6, 43, 10]), undefined, {face: 'spacegrotesk', fs: 3.6});
  headline(at([4.4, 12, 91.2, 15.2], [4, 19, 43, 26]), 'cookie', red, 23, {
    angle: -2,
    weight: 400,
    tracking: -0.008
  });
  shape('pedestal', 'ellipse', red, at([24, 67, 52, 4], [58, 82, 32, 8]), {opacity: 0.56});
  figure(at([6, 29.2, 88, 40], [50.3, 6, 48, 80]));
  detail(red, at([5, 73.2, 90, 10], [4, 47, 43, 18]), undefined, 'lora', 5.6);
  action({
    box: at([15, 90.4, 70, 7.5], [4, 72, 37, 15]),
    color: wide ? red : pink,
    face: 'josefinsans',
    align: wide ? 'left' : 'center'
  });
}
function envelope(b) {
  const {at, wide, light, liner, headline, detail, figure, action, line, stock} = b;
  const ink = '#660a22';
  if (wide) stock('note', milk, [3, 7, 44, 86], '', {opacity: 0.92});
  else light('paper', milk, 'left', 39, 90);
  liner(ink, at([14, 10, 72, 7.7], [7, 10, 36, 11]), 'center', {face: 'josefinsans'});
  headline(at([12.7, 18.1, 74.6, 15.7], [6, 21, 38, 23]), 'parisienne', ink, 18.8, {
    weight: 400,
    align: 'center',
    tracking: -0.01
  });
  figure(at([13, 34, 74, 30], [50, 9, 49, 82]));
  detail(ink, at([11.5, 65.6, 77, 9.5], [7, 46, 36, 18]), 'center', 'sourceserif4', 5.5);
  line('line', ink, at([17, 76.9, 40, 0.2], [12, 67, 26, 0.36]));
  action({box: at([12, 77.3, 48, 8.2], [7, 69, 36, 15]), align: 'center', color: ink, face: 'josefinsans'});
}
function disco(b) {
  const {at, wide, figure, liner, detail, headline, stock, shape, tag, light} = b;
  const blue = '#561168',
    pink = '#ffe5f7',
    acid = '#f3fe4a';
  light('rose', pink, wide ? 'left' : 'top', 96, wide ? 77 : 45);
  liner(blue, at([12, 4, 76, 6.8], [4, 6, 43, 11]), undefined, {face: 'spacegrotesk'});
  headline(at([6, 11.2, 88, 16.8], [4, 18, 42, 25]), 'righteous', blue, 19.5, {
    effect: 'echo',
    accent: acid,
    angle: wide ? 0 : -6,
    tracking: -0.033
  });
  stock('stock', blue, at([0, 72, 100, 28], [0, 45, 48, 55]), wide ? 'lb' : 'lrb');
  shape('shine', 'spark', acid, at([72, 28, 21, 16.7], [72, 10, 18, 30]), {angle: 12, square: true});
  figure(at([11, 31, 78, 40], [50, 9, 48, 82]));
  detail(pink, at([5, 73.4, 90, 10], [4, 48, 40, 18]), undefined, 'outfit', 5.9);
  tag(at([24, 85, 52, 10], [4, 73, 36, 17]), {fill: acid, ink: blue, angle: -3, radius: 50});
}
export const weddingPrints = {vellum, velour, icing, envelope, disco};
export const weddingNames = {
  vellum: 'Pergament',
  velour: 'Samt',
  icing: 'Zuckerguss',
  envelope: 'Briefpapier',
  disco: 'Diskokugel'
};

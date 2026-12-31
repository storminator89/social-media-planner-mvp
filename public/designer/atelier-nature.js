const ivory = '#fff7e2',
  navy = '#122859',
  rose = '#ffb8cd';
function park(b) {
  const {at, wide, shape, figure, headline, liner, detail, light, action, stock, bg, fg} = b;
  const lime = bg,
    ink = fg;
  light('horizon', ivory, wide ? 'left' : 'top', 85, wide ? 73 : 55);
  if (!wide) {
    stock('lawn', lime, [0, 68, 100, 32], 'lrb');
    shape('hills', 'scallop', lime, [0, 63, 100, 15.2]);
  } else stock('lawn', lime, [0, 0, 49, 100], 'ltb');
  stock('ribbon', ink, at([21, 3.8, 58, 7.3], [4, 7, 30, 11]), '', {radius: 50});
  liner(lime, at([24, 4.2, 52, 6.6], [5, 7, 28, 11]), 'center', {face: 'nunito'});
  headline(at([5, 12.5, 90, 17], [3, 21, 42, 23]), 'lilitaone', ink, 21.4, {
    effect: 'echo',
    accent: ivory,
    angle: wide ? 0 : -3,
    tracking: -0.02
  });
  figure(at([5, 33.65, 90, 37], [50.5, 9, 47.5, 82]));
  detail(ink, at([4, 72.8, 92, 10.7], [4, 47, 41, 20]), undefined, 'nunito', 6.5);
  action({box: at([16, 85, 68, 10], [4, 72, 37, 18]), color: ink, align: wide ? 'left' : 'center'});
  for (const [id, x] of [
    ['1', 10],
    ['2', 82.5]
  ])
    shape(
      'flower' + id,
      'flower',
      ink,
      at([x, 86, 8, 7.5], [id === '1' ? 51 : 88, id === '1' ? 8 : 82, 6, 9]),
      {square: true}
    );
}
function reef(b) {
  const {at, wide, liner, headline, tag, detail, light, shape, figure} = b;
  const aqua = '#8cffff';
  light('ocean', '#03224d', wide ? 'left' : 'bottom', 99, wide ? 72 : 62);
  light('sky', '#062353', 'top', 96, b.inset ? 42 : 27);
  liner(ivory, at([7, 3.5, 86, 7], [4, 4, 43, 11]), 'left');
  for (const [id, x, y, r] of [
    ['a', 14, 34, 8],
    ['b', 10, 28, 4.2],
    ['c', 80, 12, 10.6],
    ['d', 78, 8, 4.1]
  ])
    shape('bubble-' + id, 'ellipse', aqua, at([x, y, r, r], [x * 0.5 + 49, y * 1.6, r * 0.63, r * 1.37]), {
      outline: true,
      opacity: 0.75,
      square: true
    });
  figure(at([8, 12.9, 84, 38.6], [51, 8, 47, 84]));
  headline(at([5.2, 53.8, 89.6, 16.3], [4, 18, 42, 24]), 'righteous', aqua, 18.3, {tracking: -0.035});
  detail(ivory, at([5.6, 71, 88.8, 10], [4, 46, 42, 17]), undefined, 'manrope');
  tag(at([25, 84, 50, 11.2], [4, 74, 37, 15]), {fill: aqua, ink: navy, radius: 45});
}
function parade(b) {
  const {at, wide, light, liner, headline, shape, detail, tag, figure} = b;
  const ink = '#47103f',
    pink = '#ff70ac',
    lemon = '#fff583';
  light('dusk', ink, wide ? 'left' : 'top', 91, wide ? 72 : 47);
  if (!wide) light('soil', ink, 'bottom', 96, 39);
  liner(ivory, at([10, 4, 80, 6.4], [4, 6, 41, 9]), undefined, {face: 'spacegrotesk'});
  headline(at([4.3, 11, 91.4, 17.4], [3.5, 18, 43, 24]), 'abrilfatface', lemon, 21.1, {
    weight: 400,
    tracking: -0.04,
    angle: wide ? 0 : -3
  });
  shape('corolla', 'flower', lemon, at([20, 31, 60, 39], [53, 10, 42, 77]), {
    square: true,
    angle: 13,
    opacity: 0.91
  });
  figure(at([9, 29.3, 82, 42], [50.3, 7, 48, 86]));
  detail(ivory, at([5, 72.7, 90, 9.3], [4, 45, 43, 18]), undefined, 'outfit', 5.9);
  tag(at([19, 84.6, 62, 10], [4, 73, 39, 16]), {fill: pink, ink, angle: -2, radius: 2});
}
function paddock(b) {
  const {at, wide, light, stock, figure, liner, headline, detail, action, shape} = b;
  const ink = '#4e1b21',
    cream = '#ffecd4';
  light('dawn', ink, wide ? 'left' : 'bottom', 99, wide ? 75 : b.inset ? 80 : 68);
  if (!wide) light('timber', '#321620', 'bottom', 72, b.inset ? 75 : 62);
  stock('label', ink, at([0, 0, 50, 10], [0, 0, 44, 16]), 'lt');
  liner(cream, at([5, 1.3, 43, 7.5], [4, 3.2, 36, 9]), 'left', {face: 'lora', fs: 3.85});
  if (!wide) stock('foot', ink, [0, 80, 100, 20], 'lrb');
  figure(at([8, 11.5, 84, 40.2], [49, 8, 49, 84]));
  headline(at([4.7, 54, 90.6, 15.8], [4, 18, 42, 27]), 'youngserif', cream, 17.5, {tracking: -0.039});
  detail(ivory, at([5, 70, 90, 8.8], [4, 48, 42, 18]), undefined, 'lora', 5.6);
  for (const [id, y] of [
    ['a', 82.2],
    ['b', 96.5]
  ])
    shape('rule-' + id, 'line', cream, at([5, y, 90, 0.33], [4, id === 'a' ? 72 : 92, 40, 0.44]));
  action({box: at([12, 84, 76, 11.4], [6, 74, 36, 17]), color: cream, face: 'bitter'});
}
function stamen(b) {
  const {at, wide, liner, light, detail, headline, figure, shape, stock, action} = b;
  const ink = '#141e1d',
    yellow = '#ffd000';
  light('veil', '#fffc8e', wide ? 'left' : 'top', 96, wide ? 73 : 54);
  stock('foot', yellow, at([0, 72, 100, 28], [0, 44, 47, 56]), wide ? 'lb' : 'lrb');
  shape('sun', 'sun', yellow, at([73, 1.8, 21, 9.3], [56, 6, 18, 28]), {square: true, angle: 7});
  liner(ink, at([4, 3.3, 56, 7], [4, 5, 39, 11]), 'left', {face: 'montserrat'});
  headline(at([4.2, 12.5, 92, 16.2], [3.6, 19, 43, 23]), 'paytoneone', ink, 19.5, {
    align: 'left',
    tracking: -0.039
  });
  figure(at([8, 30.7, 84, 39.3], [51, 10, 48, 80]));
  detail(ink, at([5, 74, 90, 9.8], [4, 49, 39, 17.5]), 'left', 'outfit', 5.6);
  shape('edge', 'line', ink, at([5, 85, 90, 0.32], [4, 68.6, 39, 0.52]));
  action({box: at([5, 87, 72, 9.8], [4, 73, 33, 16]), color: ink, align: 'left'});
  shape('seal', 'hex', ink, at([86, 87, 9, 8.5], [37, 75, 6, 12]), {square: true});
}
export const naturePrints = {park, reef, parade, paddock, stamen};
export const natureNames = {
  park: 'Spielwiese',
  reef: 'Tauchen',
  parade: 'Tropenhaus',
  paddock: 'Landpartie',
  stamen: 'Honig'
};

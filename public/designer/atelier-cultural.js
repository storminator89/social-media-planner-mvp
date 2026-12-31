const milk = '#fffaec',
  violet = '#241745',
  sky = '#99f3de';
function care(b) {
  const {headline, liner, figure, detail, light, at, wide, shape, tag} = b;
  const pink = '#ffd3d6',
    ruby = '#730b30';
  light('shade', '#590819', wide ? 'left' : 'bottom', 98, wide ? 70 : 63);
  light('ribbon', '#60081c', 'top', 65, 24);
  liner(milk, at([20, 3.8, 60, 6], [4, 6, 40, 9]), wide ? 'left' : 'center', {face: 'montserrat', fs: 3.75});
  shape('pulse', 'ring', pink, at([23, 13.2, 54, 39], [54, 8, 42, 84]), {square: true, opacity: 0.36});
  figure(at([7, 10.8, 86, 42.5], [49.8, 8, 49, 84]));
  headline(at([5, 55, 90, 16.3], [4, 16, 43, 26.8]), 'fraunces', pink, 18.3, {tracking: -0.034, weight: 720});
  detail(milk, at([6, 72, 88, 9], [4, 46, 43, 18]), undefined, 'manrope');
  tag(at([21, 84.6, 58, 10.5], [4, 73, 41, 16]), {fill: pink, ink: ruby, radius: 36});
}
function clinical(b) {
  const {at, wide, stock, shape, figure, headline, liner, detail, tag} = b;
  const navy = '#102466',
    lime = '#dfff69';
  stock('foam', milk, at([0, 0, 100, 30.7], [0, 0, 48.5, 100]), wide ? 'ltb' : 'ltr');
  if (!wide) shape('bubbles', 'scallop', milk, [0, 20, 100, 13]);
  stock('sign', navy, at([5, 4, 50, 7], [4, 6, 33, 12]), '', {radius: 45});
  liner(milk, at([7, 4.1, 46, 6.8], [5, 6.2, 31, 11.6]), 'center', {face: 'nunito'});
  shape('star', 'spark', navy, at([86, 3.6, 9, 7.5], [39, 6, 6, 10]), {square: true});
  shape('inner', 'spark', '#23a597', at([80, 7.5, 4, 3.8], [43.5, 14, 3, 5]), {square: true});
  headline(at([4.3, 11.6, 91, 16.5], [4, 21, 42, 23]), 'lilitaone', navy, 20, {align: 'left'});
  figure(at([5, 34.3, 90, 38], [51, 9, 46, 82]));
  if (!wide) stock('base', navy, [0, 74.4, 100, 25.6], 'lrb');
  detail(wide ? navy : milk, at([5.5, 75.2, 89, 10.1], [4, 49, 41, 17]), 'left', 'nunito', 5.55);
  tag(at([5.5, 86, 58, 10], [4, 73, 38, 16]), {radius: 50, fill: lime, ink: navy});
  if (!wide) shape('smile', 'arrow', milk, [79, 88, 15.3, 5.6]);
}
function midnight(b) {
  const {headline, liner, figure, at, line, detail, action, shape, wide, light, entry} = b;
  const glow = entry.style === 'lagoon' ? '#f7d985' : entry.style === 'sand' ? '#fff5b4' : '#c6ebff';
  light('stage', '#080f21', wide ? 'left' : 'bottom', 98, wide ? 67 : 60);
  if (!wide) light('head', '#090e22', 'top', 72, 26);
  liner(milk, at([18, 3.4, 64, 7], [6, 6, 36, 9]), 'center', {face: 'josefinsans', fs: 4.25});
  for (const [id, x, y, s] of [
    ['1', 10, 24, 7],
    ['2', 83, 35, 6],
    ['3', 76, 17, 4.6]
  ])
    shape('star-' + id, 'spark', glow, at([x, y, s, s], [50 + x * 0.5, y * 1.6, s * 0.65, s * 1.28]), {
      square: true
    });
  figure(at([9, 12.7, 82, 39], [50, 8, 48, 84]));
  headline(
    at([4, 53, 92, 17.6], [3.5, 21, 42, 25]),
    entry.style === 'sand' ? 'librebaskerville' : 'serif',
    glow,
    17.4,
    {align: 'center', tracking: -0.045}
  );
  detail(milk, at([7, 71.5, 86, 10], [5, 47, 39, 19]), 'center', 'lora', 5.4);
  const row = at([18, 85.5, 64, 10], [7, 74, 35, 15]);
  line('bar', glow, [row[0], row[1], row[2], 0.24]);
  action({box: row, color: glow, face: 'josefinsans', props: {weight: 700}});
  line('base', glow, [row[0], row[1] + row[3], row[2], 0.24]);
}
function specimen(b) {
  const {at, wide, headline, figure, detail, liner, light, shape, tag, bg, stock} = b;
  light('prism', milk, wide ? 'left' : 'top', 92, wide ? 64 : 48);
  liner(violet, at([5, 3.4, 65, 6.7], [4, 5, 39, 11]), 'left', {face: 'jetbrainsmono'});
  shape('grid', 'dots', violet, at([76, 3, 18, 6], [70, 6, 26, 10]));
  headline(at([4.5, 10, 91, 16.1], [3.5, 18, 43, 24]), 'unbounded', violet, 15.9, {
    align: 'left',
    weight: 820
  });
  if (!wide) stock('base', violet, [0, 75, 100, 25], 'lrb');
  else stock('side', violet, [0, 45, 48, 55], 'lb');
  shape('drop', 'ellipse', milk, at([8, 31, 65, 40], [50, 11, 45, 72]), {square: true, opacity: 0.41});
  figure(at([1.5, 27.5, 91, 45], [51, 10, 46, 80]));
  tag(at([44, 68.6, 51, 10.6], [4, 71, 39, 16]), {fill: bg, ink: violet, radius: 1, angle: wide ? 0 : -6});
  detail(milk, at([5, 82, 90, 12], [4, 48, 41, 18]), 'left', 'sora', 5.3);
}
function ritual(b) {
  const {at, wide, headline, figure, action, liner, detail, stock, light} = b;
  const ink = '#18332f';
  light('foreground', ink, wide ? 'left' : 'bottom', 92, wide ? 71 : 40);
  stock('egg', milk, at([12, 6, 76, 45], [1, 1.8, 47, 96]), '', {radius: 24, opacity: 0.93});
  liner(ink, at([20, 9.3, 60, 7], [5, 7, 39, 11]), 'center', {face: 'josefinsans', fs: 4.1});
  headline(at([15, 17, 70, 17.5], [5, 20, 39, 25]), 'cormorantgaramond', ink, 19.5, {
    align: 'center',
    weight: 700,
    tracking: -0.048
  });
  detail(ink, at([19, 35, 62, 11.4], [5, 47, 39, 18]), 'center', 'lora', 5.3);
  figure(at([8, 52.3, 84, 33.2], [51, 8, 47, 84]));
  action({box: at([5, 87.6, 90, 9], [7, 70, 35, 16]), color: wide ? ink : milk, face: 'josefinsans'});
}
function modern(b) {
  const {at, wide, headline, stock, shape, figure, action, liner, detail, fg, bg} = b;
  stock('column', fg, at([0, 59, 100, 41], [0, 0, 50, 100]), wide ? 'ltb' : 'lrb');
  stock('stamp', bg, at([0, 0, 57, 10.4], [0, 0, 48, 14]), 'lt');
  liner(fg, at([4, 1.7, 50, 7], [4, 2, 41, 10]), 'left', {face: 'inter'});
  shape('eclipse', 'ellipse', bg, at([59, 10, 35, 30], [71, 27, 24, 50]), {square: true});
  figure(at([8, 12.8, 84, 46], [52, 6, 46, 88]));
  headline(at([4, 60, 92, 16.9], [4, 20, 42, 24]), 'outfit', bg, 20, {align: 'left', weight: 700});
  detail(milk, at([5, 77.1, 90, 8.5], [4, 46, 42, 18]), 'left', 'inter', 5.2);
  action({box: at([5, 87.1, 71, 9.5], [4, 72, 32, 14]), color: bg, align: 'left'});
  shape('out', 'arrow', bg, at([79, 89, 15, 5.5], [37, 75, 9, 7]));
}
function interior(b) {
  const {at, wide, headline, liner, figure, detail, action, stock, line} = b;
  const ink = '#411a11';
  stock('page', milk, at([0, 0, 100, 29], [0, 0, 47, 100]), wide ? 'ltb' : 'ltr');
  liner(ink, at([12, 3, 76, 6], [6, 4, 36, 10]), 'center', {face: 'raleway'});
  line('fine', ink, at([5, 10, 90, 0.18], [5, 16, 37, 0.34]));
  headline(at([3.5, 10.6, 93, 17], [3, 19, 41, 26]), 'bodonimoda', ink, 18.2, {
    align: 'center',
    weight: 610,
    tracking: -0.045
  });
  figure(at([10, 31.2, 80, 43], [49, 8, 50, 84]));
  if (!wide) stock('legend', milk, [0, 76, 100, 24], 'lrb');
  detail(ink, at([5, 77.8, 90, 9.6], [5, 49, 37, 18]), 'center', 'cormorantgaramond', 6.9);
  action({box: at([5, 87.8, 90, 8.7], [6, 74, 35, 15]), color: ink, face: 'raleway'});
}
function observatory(b) {
  const {at, wide, liner, headline, shape, figure, action, detail, light} = b;
  light('night', '#030e26', wide ? 'left' : 'bottom', 95, wide ? 67 : 63);
  liner(sky, undefined, 'left', {face: 'orbitron'});
  shape('orbit', 'ellipse', sky, at([6, 18, 88, 30], [49, 22, 50, 56]), {
    angle: -13,
    opacity: 0.66,
    outline: true
  });
  figure(at([10, 14, 80, 38], [52, 11, 43, 78]));
  headline(at([4, 56.5, 92, 15.5], [4, 17, 42, 25]), 'orbitron', milk, 15.6, {weight: 830, tracking: -0.043});
  detail(milk, at([4, 73, 92, 8.8], [4, 46, 42, 16]), undefined, 'spacegrotesk', 5.5);
  shape('line', 'line', sky, at([4, 85.1, 92, 0.28], [4, 68, 42, 0.49]));
  action({
    color: sky,
    box: at([5, 86, 90, 10], [4, 73, 42, 15]),
    align: wide ? 'left' : 'center',
    face: 'orbitron'
  });
}
export const culturalPrints = {care, clinical, midnight, specimen, ritual, modern, interior, observatory};
export const culturalNames = {
  care: 'Herzstück',
  clinical: 'Frische',
  midnight: 'Mitternacht',
  specimen: 'Labor',
  ritual: 'Stille',
  modern: 'Forum',
  interior: 'Einrichtung',
  observatory: 'Sternwarte'
};

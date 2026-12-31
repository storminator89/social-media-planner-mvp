import {outdoorsPrints, outdoorsNames} from './atelier-outdoors.js';
import {cityPrints, cityNames} from './atelier-city.js';
import {playPrints, playNames} from './atelier-play.js';
import {greenPrints, greenNames} from './atelier-green.js';
import {naturePrints, natureNames} from './atelier-nature.js';
import {weddingPrints, weddingNames} from './atelier-wedding.js';
import {culturalPrints, culturalNames} from './atelier-cultural.js';
import {studioSet} from './atelier-scene.js';
import {tight} from './edition-shared.js';

const cream = '#fff8e4',
  night = '#14142b',
  chartreuse = '#ecff61';

// Helpers for the small recurring typographic elements. Each composition
// defines its own reading order, horizon and scale of the illustration.
export function publication(board) {
  const b = studioSet(board);
  const {entry, text, stock, at, wide, banner, shape} = b;
  const start = wide ? 'left' : 'center';
  function headline(box, font, ink, fs = 17, props = {}) {
    text('title', entry.title, box, banner ? fs * 1.52 : wide ? fs * 1.23 : fs, ink, font, {
      ...tight,
      weight: 780,
      align: start,
      ...props
    });
  }
  function liner(ink, spot = at([5, 2.4, 90, 6.6], [4, 4, 43, 9]), alignment = start, props = {}) {
    b.mast({color: ink, box: spot, alignment, ...props});
  }
  function detail(
    ink,
    box = at([4, 73, 92, 9.3], [4, 45, 42, 19]),
    align = start,
    face = 'spacegrotesk',
    fs = 5.45
  ) {
    b.strap({color: ink, box, align, face, fs});
  }
  function line(id, ink, box) {
    shape(id, 'line', ink, box);
  }
  function index(ink, top = 86.4) {
    line('line', ink, at([5, top, 90, 0.22], [4, 71, 41, 0.35]));
    b.action({box: at([5, top + 0.9, 69, 9.5], [4, 75, 31, 16]), align: 'left', color: ink});
    shape('arrow', 'arrow', ink, at([81, top + 3.3, 14, 4.7], [37, 80, 8, 6]));
  }
  return {...b, headline, liner, detail, line, index, start};
}

function japan(b) {
  const {headline, liner, detail, at, wide, shape, figure, stock, action, spectrum} = b;
  const ink = '#143719',
    lemon = '#eaf89a';
  spectrum(ink, 17);
  stock('page', lemon, at([13, 5, 74, 89], [0, 0, 49, 100]), wide ? 'ltb' : '', {radius: wide ? 0 : 1});
  stock('page-edge', ink, at([16, 7.6, 68, 84], [2, 4, 45, 92]), '', {outline: true});
  liner(ink, at([20, 9, 60, 6.5], [5, 7, 39, 9]), 'center', {face: 'jetbrainsmono'});
  headline(at([20, 16, 60, 15], [4, 20, 41, 21]), 'youngserif', ink, 16, {align: 'center', tracking: -0.056});
  figure(at([3, 31.4, 94, 37], [50, 8, 49, 84]));
  detail(ink, at([20, 70, 60, 9], [5, 47, 39, 15]), 'center', 'sourceserif4');
  action({box: at([19.5, 80, 61, 8.6], [6, 72, 37, 11]), color: ink});
  shape('stamp', 'spark', '#bc321c', at([62.4, 34, 9, 7], [84, 11, 6, 9]), {square: true, angle: -9});
}
function resort(b) {
  const {at, wide, light, shape, headline, figure, action, detail, liner, stock} = b;
  const red = '#8b072c';
  light('sunbeam', cream, wide ? 'left' : 'top', 97, wide ? 58 : b.inset ? 57 : 48);
  if (wide) stock('stock', cream, [0, 0, 48, 100], 'ltb', {opacity: 0.87});
  else stock('stock', cream, [4.9, 74, 90.2, 21.8], '', {radius: 3.2});
  liner(red, at([20, 3.8, 60, 6.3], [4, 6, 42, 8]));
  headline(at([4, 10, 92, 19], [3, 18, 42, 24]), 'lobster', red, 20.3, {
    angle: -4,
    tracking: -0.02,
    weight: 400
  });
  shape('star-a', 'spark', cream, at([15, 40, 9, 8], [54, 13, 6, 10]), {square: true, angle: -11});
  shape('star-b', 'spark', red, at([79, 58, 11, 8], [89, 74, 5, 11]), {square: true});
  figure(at([10, 31.3, 80, 41], [51, 10, 46, 80]));
  detail(red, at([7, 75.2, 86, 9.5], [4.5, 50, 40, 16]), wide ? 'left' : 'center', 'spacegrotesk', 5.9);
  action({color: red, box: at([9, 85, 82, 8.5], [4.5, 73, 40, 13]), align: wide ? 'left' : 'center'});
}
function inflated(b) {
  const {at, wide, headline, shape, stock, figure, tag, detail, liner, light} = b;
  const rug = b.entry.id === 'knottedrug';
  const ink = '#361367',
    acid = '#f5fb71';
  light('candy-light', rug ? '#ffc9ac' : '#dfbaff', wide ? 'left' : 'bottom', rug ? 99 : 88, wide ? 72 : 62);
  if (rug && !wide) light('top-candy', ink, 'top', 84, 50);
  stock('pill', ink, at([29, 3.2, 42, 6.8], [4, 6, 33, 11]), '', {radius: 50});
  liner(cream, at([32, 3.3, 36, 6.6], [6, 6, 29, 11]), 'center');
  headline(at([3, 10.6, 94, 18.3], [3.6, 20, 43, 25]), 'lilitaone', rug && !wide ? cream : ink, 20.4, {
    effect: 'echo',
    accent: rug && !wide ? ink : cream,
    tracking: -0.033
  });
  shape('star', 'spark', acid, at([75, 31, 13, 11], [41.2, 5, 6, 9]), {angle: 12, square: true});
  figure(at([6, 30, 88, 40], [50, 7, 48, 86]));
  if (rug && !wide) stock('footer', '#ffd1b2', [0, 71.8, 100, 28.2], 'lrb');
  detail(ink, at([6, 72.7, 88, 9.4], [4, 48, 43, 16]), wide ? 'left' : 'center', 'nunito', rug ? 5.25 : 5.9);
  tag(at([20, 85, 60, 10], [4, 73, 38, 16]), {angle: -2, radius: 50, fill: acid, ink});
}
function nocturne(b) {
  const {at, wide, headline, light, liner, figure, index, detail, shape} = b;
  light('head-light', '#031328', wide ? 'left' : 'top', 90, wide ? 70 : 40);
  light('floor-light', '#061223', 'bottom', 99, wide ? 43 : 48);
  const neon = '#d6ff4e';
  liner(cream, undefined, 'left');
  headline(at([4.3, 10.5, 92, 17.4], [3.5, 16, 43, 25]), 'bodonimoda', neon, 17.5, {
    align: 'left',
    tracking: -0.052,
    weight: 700
  });
  shape('orbit', 'ellipse', neon, at([10, 33, 80, 32], [50, 19, 49, 58]), {angle: -12, outline: true});
  figure(at([8, 30.5, 84, 40], [50, 8, 48, 84]));
  detail(cream, at([5, 73, 90, 10], [4, 43, 42, 17]), 'left');
  index(neon);
}
function topgear(b) {
  const {at, wide, headline, light, liner, figure, shape, stock, detail, action} = b;
  const lime = '#f3fc79';
  light('speed-light', '#0a1125', wide ? 'left' : 'top', 96, wide ? 66 : 48);
  stock('finish', night, at([0, 72, 100, 28], [0, 66, 100, 34]), 'lrb');
  shape('race', 'checkers', lime, at([70, 4, 25, 5.6], [36, 5, 9, 7]));
  liner(lime, at([4, 2, 61, 9], [4, 4, 31, 9]), 'left');
  headline(at([2.4, 10, 95.2, 19.5], [3.5, 15, 44, 26]), 'racingsansone', cream, 20.4, {
    align: 'left',
    tracking: -0.045
  });
  shape('streak', 'stripes', lime, at([3, 52, 94, 5.2], [50, 48, 47, 12]), {angle: -7, opacity: 0.91});
  figure(at([5, 31, 90, 39.4], [50, 6, 47, 86]));
  detail(cream, at([5, 73.4, 90, 10], [4, 43, 42, 20]), 'left', 'spacegrotesk', 5.7);
  action({box: at([5, 84.8, 69, 11], [4, 70, 35, 22]), color: lime, align: 'left'});
  shape('go', 'arrow', lime, at([81, 87, 14, 5.2], [39, 77, 8, 7]));
}
function factory(b) {
  const {at, wide, light, shape, headline, figure, detail, index, liner, stock} = b;

  light('roof', night, wide ? 'left' : 'top', 94, wide ? 62 : 48);
  stock('paper', chartreuse, at([3, 67.1, 94, 30.8], [0, 0, 48.5, 100]), wide ? 'ltb' : '');
  liner(wide ? night : cream, at([4, 2.5, 64, 7.2], [4, 3.3, 32, 8.5]), 'left');
  shape('index', 'stripes', wide ? night : cream, at([74, 3.7, 22, 4.8], [35, 4.7, 9, 6.4]));
  headline(at([3, 10, 94, 16.3], [3.5, 16, 41, 24]), 'poster', wide ? night : cream, 17.4, {
    align: 'left',
    tracking: -0.012
  });
  shape('focus', 'ellipse', wide ? chartreuse : cream, at([20, 27.7, 61, 38.5], [53, 12, 43, 76]), {
    square: true
  });
  figure(at([9, 28.3, 82, 36.4], [51, 9, 47, 82]));
  detail(night, at([6, 69.4, 88, 13], [4, 42, 40, 20]), 'left', 'barlowcondensed', 6.6);
  index(night, 84);
}
function construct(b) {
  const {at, wide, shape, headline, figure, detail, liner, table, tag, stock} = b;
  const safety = '#ff5a0f';
  table(cream, 69, 48);
  stock('top', night, at([0, 0, 100, 11], [0, 0, 48, 16]), wide ? 'lt' : 'ltr');
  liner(cream, at([5, 1.8, 62, 7.6], [4, 3.1, 35, 9]), 'left');
  shape('mark', 'stripes', safety, at([69, 3.1, 26, 4.8], [36, 4, 9, 7]));
  if (!wide) stock('date-plate', cream, [0, 11, 100, 16.5], 'lr');
  headline(at([4, 11.8, 92, 14.7], [3.7, 19, 41, 23]), 'barlowcondensed', night, 17.6, {
    weight: 830,
    align: 'left'
  });
  figure(at([4, 29.3, 82, 37.3], [51, 10, 47, 81]));
  detail(night, at([4.3, 70.6, 91, 9.3], [4, 46, 39, 18]), 'left');
  tag(at([4.3, 83.5, 64, 11.5], [4, 71, 34, 18]), {fill: night, ink: cream});
  shape('part', 'bolt', safety, at([81, 82, 13, 14], [40, 75, 5.5, 10]), {square: true, angle: 8});
}
function signal(b) {
  const {at, wide, light, liner, headline, figure, shape, detail, action, stock} = b;
  const lemon = '#ffef57';
  light('floor', '#0a1452', wide ? 'left' : 'bottom', 98, wide ? 65 : 52);
  light('roof', '#0a1452', wide ? 'left' : 'top', 93, wide ? 55 : b.inset ? 47 : 35);
  liner(cream);
  headline(at([5, 10, 90, 16.8], [4, 15, 43, 25]), 'leaguespartan', lemon, 18);
  shape('spot', 'ellipse', lemon, at([16, 28, 68, 42], [53, 7, 43, 86]), {square: true});
  figure(at([7, 31, 86, 36], [51, 12, 47, 76]));
  detail(cream);
  stock('label', lemon, at([18, 85, 64, 11], [4, 72, 37, 15]), '', {radius: 50});
  action({box: at([22, 85, 56, 11], [6, 72, 33, 15]), color: night});
}
function studio(b) {
  const {at, wide, headline, liner, stock, detail, figure, light, tag} = b;
  const blue = '#101f93';
  light('wall', cream, wide ? 'left' : 'top', 93, wide ? 59 : 43);
  liner(blue, undefined, 'left');
  headline(at([2.5, 10, 95, 16.5], [4, 15, 42, 23]), 'kaushanscript', blue, 15.1, {
    weight: 400,
    angle: -3,
    tracking: -0.018
  });
  figure(at([10, 29.6, 80, 38.3], [51, 10, 46, 80]));
  stock('paper', cream, at([4, 72, 92, 23], [2, 41, 45, 54]), '', {angle: -2});
  detail(blue, at([7, 73.9, 85, 8.3], [4, 44, 41, 19]), wide ? 'left' : 'center', 'sourceserif4');
  tag(at([19, 82.4, 62, 9.5], [6, 69, 36, 16]), {fill: blue, ink: cream, angle: 2});
}
function trade(b) {
  const {at, wide, headline, liner, figure, detail, light, stock, shape, index} = b;
  light('beam', '#10231e', wide ? 'left' : 'top', 93, wide ? 68 : 45);
  if (!wide) stock('plinth', '#19291d', [0, 72, 100, 28], 'lrb');
  liner(cream, undefined, 'left');
  headline(at([4, 10, 92, 16], [4, 16, 42, 22]), 'fraunces', cream, 16.8, {align: 'left'});
  shape('sun', 'ellipse', '#f9d060', at([39, 29, 44, 33], [60, 13, 35, 59]), {square: true});
  figure(at([7, 28.4, 86, 40.5], [51, 12, 47, 76]));
  detail(cream, at([5, 73, 90, 11], [4, 45, 39, 17]), 'left', 'lora', 5.6);
  index('#ffdc78');
}
const layouts = {
  ...outdoorsPrints,
  ...cityPrints,
  ...playPrints,
  ...greenPrints,
  ...naturePrints,
  ...weddingPrints,
  ...culturalPrints,
  japan,
  resort,
  inflated,
  nocturne,
  topgear,
  factory,
  construct,
  signal,
  atelier: studio,
  trade
};
export const studioNames = {
  ...outdoorsNames,
  ...cityNames,
  ...playNames,
  ...greenNames,
  ...natureNames,
  ...weddingNames,
  ...culturalNames,
  japan: 'Teestube',
  resort: 'Riviera',
  inflated: 'Ballon',
  nocturne: 'Nachtlicht',
  topgear: 'Rennsport',
  factory: 'Industrie',
  construct: 'Bauhaus',
  signal: 'Signal',
  atelier: 'Atelier',
  trade: 'Werkbank'
};
export function studioPrint(board) {
  layouts[board.entry.layout](publication(board));
}

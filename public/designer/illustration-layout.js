import {illustrationLayers} from './illustration-art.js';
import {mono, edge} from './edition-shared.js';

// Each print pairs a readable foreground and a matching accent pair. A
// lighter stock color can be used beneath a dark illustration.
const inks = {
  saffron: ['#ffd349', '#22142a', '#a7221b', '#fff5d5', '#ffedb9'],
  tomato: ['#ec3920', '#fffada', '#211450', '#fffcea', '#ffdaab'],
  rose: ['#ffd4dd', '#561c3e', '#863755', '#fff7db', '#ffedd3'],
  mint: ['#c8f4cd', '#023c32', '#0e3940', '#efffc8', '#fff5cf'],
  lemon: ['#f5fb67', '#171338', '#2d2278', '#fffa87', '#fff9d8'],
  ocean: ['#f8f4e3', '#112f69', '#1441bd', '#f2fbff', '#a2e8ff'],
  sand: ['#ffe9c2', '#36180d', '#6c2312', '#fffbd3', '#fff7dd'],
  sky: ['#c3eeff', '#142276', '#062172', '#fff0e2', '#f8f7ed'],
  plum: ['#501a3c', '#ffcfdc', '#ffbe5a', '#3a1336', '#ffdbb0'],
  lavender: ['#d4c2fc', '#1c193e', '#151331', '#f0f874', '#f5eafe'],
  ink: ['#15152b', '#ecf956', '#f9d1ff', '#181734', '#dfd8ff'],
  lagoon: ['#a6efdf', '#1d2352', '#063e52', '#d7ffe9', '#fffada']
};

export function printColors(entry) {
  const [bg, fg, accent, onAccent, paper] = inks[entry.style];
  return {bg, fg, accent, onAccent, paper};
}

export function printBoard(a, entry, subject = entry, image = null) {
  const {at, text, shape, banner, wide} = a;
  const {bg, fg, accent, onAccent, paper} = printColors(entry);
  // A square or a safe area with a short usable height needs a little
  // extra clearance below full-size headlines, including on motion frames.
  const clearance = a.box([0, 0, 100, 100]).h < 1.16 * a.short ? 3 : 0;
  function figure(box) {
    if (image) a.photo(image.id, image.source, box, {fit: 'contain'});
    else a.page.layers.push(...illustrationLayers(subject, a.box(box)));
  }
  function mast({
    color = fg,
    box = at([5, 2.4, 90, 6.6], [4, 4, 43, 9]),
    alignment = 'left',
    face = 'spacegrotesk',
    fs = 3.9
  } = {}) {
    text('brand', entry.brand, box, banner ? 6.6 : fs, color, face, {
      weight: 730,
      tracking: 0.065,
      align: alignment
    });
  }
  function strap({
    color = fg,
    box = at([5, 74, 90, 9], [4, 45, 38, 18]),
    align = wide ? 'left' : 'center',
    angle = 0,
    face = 'sans',
    italic = false,
    fs = 5.4,
    group
  } = {}) {
    text('sub', entry.sub, box, banner ? 9.3 : wide ? fs * 1.17 : fs, color, face, {
      align,
      angle,
      italic,
      ...(group ? {group} : {}),
      weight: italic ? 450 : 640,
      tracking: -0.02,
      leading: 1.04
    });
  }
  function action({
    box = at([5, 87, 90, 9], [4, 77, 39, 13]),
    color = fg,
    align = 'center',
    face = 'jetbrainsmono',
    props = {}
  } = {}) {
    text('date', entry.hint, box, banner ? 7.4 : wide ? 5.15 : 4.15, color, face, {align, ...mono, ...props});
  }
  function tag(box, {angle = 0, fill = accent, ink = onAccent, radius = 0} = {}) {
    const [x, y, w, h] = box;
    shape('tag', 'rect', fill, box, {angle, radius, group: 'when'});
    action({
      box: [x + 0.055 * w, y + 0.1 * h, 0.89 * w, 0.8 * h],
      color: ink,
      props: {angle, weight: 720, group: 'when'}
    });
  }
  function foot(color = fg) {
    shape('rule', 'line', color, at([5, 85, 90, 0.28], [4, 71, 39, 0.32]));
    action({box: at([5, 86, 72, 10], [4, 74, 29, 16]), color, align: 'left'});
    shape('next', 'arrow', color, at([81, 89, 14, 4], [36, 80, 7, 5]));
  }
  function field(box, fill = accent, edges = 'lrb') {
    edge(a, shape('field', 'rect', fill, box), edges);
  }
  return {
    ...a,
    entry,
    bg,
    fg,
    accent,
    onAccent,
    paper,
    clearance,
    figure,
    mast,
    strap,
    action,
    tag,
    foot,
    field
  };
}

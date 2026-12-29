// The accents stay selectable as a group. Their position follows the
// product in horizontal layouts and the safe area of vertical placements.
export function equalizer({shape, at}, color) {
  const bars = [12, 22, 10, 32, 28, 39, 21, 41, 38, 27, 41, 18, 24, 34, 19, 10, 15];
  bars.forEach((v, i) => {
    const center = 48;
    shape(
      'band-' + i,
      'rect',
      color,
      at([i * 6 - 1, center - v / 2, 4.4, v], [50 + i * 3.15, 54 - v * 0.74, 2.4, v * 1.48]),
      {group: 'levels', radius: 1.4}
    );
  });
}

export function sparks({shape}, x, y, w, h, color, id) {
  for (let i = 0; i < 8; i++) {
    shape(id + i, 'rect', color, [x - w / 2, y - h / 2, w, h], {
      group: id,
      angle: 22.5 * i,
      radius: 1,
      opacity: i % 2 ? 0.48 : 0.94
    });
  }
}

export function diamonds({shape}, color, x, y, w, h, group = 'diamonds') {
  for (let i = 0; i < 9; i++) {
    const step = w / 9;
    shape(group + i, 'rect', color, [x + i * step + step * 0.12, y, step * 0.7, h], {
      square: true,
      angle: 45,
      group
    });
  }
}

export function loveNotes({shape, at}, color) {
  for (const [i, [x, y, l, angle]] of [
    [4, 39, 9, -18],
    [21, 29, 4, 26],
    [77, 51, 13, 16],
    [84, 64, 5, -12],
    [9, 60, 6, 9]
  ].entries()) {
    shape(
      'heart-' + i,
      'heart',
      color,
      at([x, y, l, l], [48 + x * 0.56, (y - 19) * 1.46, l * 0.56, l * 1.3]),
      {square: true, angle, group: 'hearts'}
    );
  }
}

export function sunAndHills({shape, at}, sun, hill) {
  shape('sun', 'ellipse', sun, at([24, 24, 54, 44], [61, 12, 30, 56]), {square: true});
  for (const [i, [x, y, w, h]] of [
    [-8, 43, 60, 24],
    [12, 35, 74, 32],
    [56, 41, 57, 26]
  ].entries()) {
    shape(
      'ridge-' + i,
      'triangle',
      hill,
      at([x, y, w, h], [54 + x * 0.52, y * 1.5 - 15, w * 0.52, h * 1.5]),
      {group: 'hills'}
    );
  }
}

export function notebook({shape, at}, stroke) {
  for (let i = 0; i < 8; i++) {
    shape('line-' + i, 'rect', stroke, at([0, 31 + i * 5, 100, 0.32], [49, 23 + i * 8, 51, 0.5]), {
      group: 'paper'
    });
  }
  shape('margin', 'rect', stroke, at([14, 26, 0.42, 45], [57, 16, 0.25, 70]), {group: 'paper'});
}

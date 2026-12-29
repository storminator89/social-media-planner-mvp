import {picturePresets} from './photo-presets.js';
export const soft = {
  ...picturePresets.shadow.soft[1],
  shadowOpacity: 0.52,
  shadowBlur: 0.34,
  shadowDistance: 0.19,
  fit: 'contain'
};
export const pop = {...picturePresets.shadow.sticker[1], shadowWidth: 0.19, fit: 'contain'};
// Small accents are real vectors. Keep each family together for moving,
// recoloring or hiding without disturbing a headline, product or price.
export function stars({shape, at}, color) {
  const designs = [
    [
      [8, 33, 6, 6],
      [51, 19, 4, 8]
    ],
    [
      [15, 29, 3.8, 4],
      [55, 12, 2, 4]
    ],
    [
      [82, 57, 8, 7],
      [87, 68, 6, 10]
    ],
    [
      [90, 52, 3.5, 4],
      [91, 58, 3, 7]
    ],
    [
      [16, 58, 4.2, 5],
      [49, 65, 4, 7]
    ]
  ];
  designs.forEach(([portrait, wide], i) =>
    shape('spark-' + i, 'spark', color, at(portrait, wide), {square: true, group: 'sparks'})
  );
}
export function confetti({shape, at}, palette, compact = false) {
  const marks = [
    [8, 38, 12],
    [18, 26, -32],
    [26, 33, 36],
    [6, 55, -16],
    [11, 61, 34],
    [28, 62, 50],
    [67, 52, 16],
    [91, 46, -45],
    [86, 63, 21],
    [70, 63, 37],
    [59, 29, -35],
    [45, 31, 16],
    [84, 22, 32]
  ];
  marks.forEach(([x, y, angle], i) => {
    const dot = i % 3 === 0;
    shape(
      'paper-' + i,
      dot ? 'ellipse' : 'rect',
      palette[i % palette.length],
      at(
        [x, compact ? y * 0.8 : y, dot ? 3.5 : 2, 3.8],
        [47 + x * 0.5, y * 1.48 - 12, dot ? 2.3 : 1.55, 5.6]
      ),
      {square: dot, group: 'confetti', angle}
    );
  });
}
export function stripes({shape, wide}, color, prefix = 'stripe') {
  for (let i = 0; i < 3; i++)
    shape(prefix + i, 'rect', color, wide ? [49, 40 + i * 7, 60, 3.2] : [-6, 40 + i * 5, 112, 2.1], {
      angle: -6,
      group: prefix
    });
}
export function checker({shape, at}, color, top = 48) {
  // Separate blocks avoid the stretched aspect of a single checkerboard.
  for (let i = 0; i < 4; i++)
    shape('check-' + i, 'checkers', color, at([i * 25, top, 25.1, 14], [49 + i * 13, 55, 13.1, 19]), {
      group: 'checks'
    });
}
export function petals({shape, at}, color, inside) {
  [
    [6, 30, 15],
    [75, 46, 19],
    [15, 56, 10]
  ].forEach(([x, y, r], i) => {
    let box = at([x, y, r, r], [44 + x * 0.54, y * 1.4 - 12, r * 0.55, r]);
    const [l, t, w, h] = box;
    shape('petal-' + i, 'flower', color, box, {square: true, angle: i * 24, group: 'bloom' + i});
    shape('center-' + i, 'ellipse', inside, [l + w * 0.34, t + h * 0.34, w * 0.32, h * 0.32], {
      square: true,
      group: 'bloom' + i
    });
  });
}

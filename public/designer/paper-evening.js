const ivory = '#fff6db';
// Three different kinds of light. Every reflection, star and window stays editable.
function mirror(b) {
  const {wide, at, ground, shape, halo, glints, liner, headline, detail, figure, action, stock} = b;
  const lime = '#e8ff48',
    candy = '#ff4fa5',
    ink = '#1c082d';
  ground(ink, ['#561477', '#29094b', ink]);
  halo('blush', candy, at([-12, -11, 124, 93], [37, -11, 74, 122]), 75);
  const globe = at([6, 3, 88, 58], [49, 8, 47, 83]);
  for (let i = 0; i < 5; i++) {
    const [x, y, w, h] = globe,
      k = i * 0.062;
    shape(
      'reflection-' + i,
      'ellipse',
      i % 2 ? '#ff8fd8' : '#d18bff',
      [x - w * k, y - h * k, w * (1 + k * 2), h * (1 + k * 2)],
      {angle: -17, outline: true, opacity: 0.48 - i * 0.08, group: 'rim'}
    );
  }
  stock('wire', ivory, at([49.85, 0, 0.3, 14], [72.35, 0, 0.25, 22]), 't');
  figure(at([12, 9, 76, 44], [49, 10, 47, 80]));
  glints(
    ivory,
    at(
      [
        [17, 27, 13],
        [82, 41, 20],
        [76, 15, 7],
        [15, 45, 6]
      ],
      [
        [55, 21, 10],
        [92, 73, 11],
        [91, 14, 5],
        [52, 68, 5]
      ]
    )
  );
  stock('strapline', lime, at([4, 3.8, 31, 6.6], [4, 6, 36, 11]), '', {angle: wide ? 0 : -4});
  b.mast({
    color: ink,
    box: at([5, 4, 29, 6.1], [5, 6.5, 34, 10]),
    alignment: 'center',
    face: 'jetbrainsmono'
  });
  headline(at([4.5, 54.7, 91, 16.3], [3.6, 20, 42, 23]), 'racingsansone', ivory, 20.5, {
    angle: wide ? 0 : -5,
    tracking: -0.05,
    weight: 400,
    effect: 'echo',
    accent: '#e01469'
  });
  detail(ivory, at([5, 74, 90, 9], [4, 47, 42, 18]), undefined, 'outfit', 5.7);
  stock('hours', lime, at([0, 86, 100, 14], [0, 71, 47, 19]), wide ? 'l' : b.inset ? 'lr' : 'lrb');
  const bands = at(
    [
      [0, 86, 15, 14],
      [85, 86, 15, 14]
    ],
    [
      [0, 71, 6, 19],
      [41, 71, 6, 19]
    ]
  );
  bands.forEach((rect, i) => shape('floor-' + i, 'checkers', ink, rect));
  action({box: at([17, 87, 66, 10.5], [7, 72, 33, 16]), color: ink});
}

function harbour(b) {
  const {at, wide, shape, stock, ground, halo, glints, liner, headline, detail, figure, action} = b;
  const ink = '#0f1638',
    gold = '#ffd47f',
    sky = '#322760';
  ground(ink, [sky, '#643052', ink]);
  halo('dusk', '#ff6640', at([-12, 24, 112, 83], [40, 0, 85, 138]), 70);
  // The asymmetric river banks leave a break for the light reflected on the water.
  const horizon = wide ? 77 : 62;
  const houses = [
    [0, 8, 5],
    [7, 7, 10],
    [14, 6, 14],
    [19, 6, 7],
    [24, 3, 9],
    [72, 6, 6],
    [76, 8, 10],
    [84, 6, 8],
    [89, 8, 16],
    [96, 5, 11]
  ];
  for (const [i, [x, w, h]] of houses.entries()) {
    const left = wide ? 48 + x * 0.52 : x;
    stock(
      'house-' + i,
      ink,
      [left, horizon - h, w * (wide ? 0.52 : 1), h + 1],
      i === 0 && !wide ? 'l' : i === 9 ? 'r' : '',
      {group: 'skyline'}
    );
    if ([1, 2, 6, 8].includes(i))
      shape('lights-' + i, 'stripes', gold, [left + 0.6, horizon - h + 1.6, w * (wide ? 0.33 : 0.72), 1.2], {
        group: 'skyline'
      });
  }
  stock(
    'water',
    ink,
    wide ? [48, horizon, 52, 100 - horizon] : [0, horizon, 100, 100 - horizon],
    wide ? 'rb' : 'lrb'
  );
  if (wide) stock('gutter', ink, [0, 0, 48, 100], 'ltb');
  for (const [i, [x, y, w]] of [
    [4, 2, 17],
    [12, 4, 9],
    [77, 2, 18],
    [70, 4, 15],
    [84, 5.6, 8]
  ].entries())
    shape(
      'ripples-' + i,
      'line',
      i % 2 ? '#ca6e66' : gold,
      [wide ? 48 + x * 0.52 : x, horizon + y, w * (wide ? 0.52 : 1), 0.43],
      {group: 'river'}
    );
  glints(
    gold,
    at(
      [
        [12, 30, 4],
        [22, 36, 7],
        [87, 34, 6],
        [81, 29, 3],
        [8, 43, 3]
      ],
      [
        [52, 19, 4],
        [58, 30, 5],
        [89, 27, 5],
        [94, 20, 3],
        [95, 53, 4]
      ]
    )
  );
  liner(gold, at([7, 2.4, 86, 6], [5, 6, 41, 9]), 'center', {face: 'jetbrainsmono'});
  headline(at([4.5, 9.3, 91, 15.2], [4, 18, 40, 25]), 'serif', ivory, 16.8, {
    weight: 400,
    align: 'center',
    tracking: -0.047
  });
  figure(at([15, 27, 70, 42.4], [52, 12, 44, 77]));
  detail(ivory, at([5, 71, 90, 10], [3, 47, 42, 16]), 'center', 'sourceserif4', 5.45);
  shape('hair', 'line', gold, at([22, 83, 56, 0.25], [12, 69, 24, 0.4]));
  action({box: at([7, 85.5, 86, 10], [4, 72, 40, 15]), color: gold});
}

function lantern(b) {
  const {at, wide, stock, shape, ground, halo, glints, liner, headline, detail, figure, action} = b;
  const pine = '#072e2c',
    warm = '#ffca68',
    moss = '#135758';
  ground('#06232b', [moss, '#377b73', pine]);
  halo('lantern-glow', '#ffab42', at([-1, 0, 102, 90], [45, -4, 57, 102]), 93);
  glints(
    '#ffdf84',
    at(
      [
        [11, 10, 12],
        [23, 18, 5],
        [76, 7, 5],
        [91, 14, 7],
        [16, 31, 5],
        [87, 27, 10],
        [7, 22, 4]
      ],
      [
        [54, 11, 8],
        [66, 15, 4],
        [91, 15, 5],
        [96, 25, 5],
        [51, 38, 4],
        [54, 55, 6],
        [92, 50, 5]
      ]
    )
  );
  // Cut-paper slopes in two tones, aligned to the bottom of the safe area.
  const trees = [
    [0, 34, 17, 28],
    [11, 39, 14, 25],
    [74, 42, 16, 24],
    [85, 32, 14, 29],
    [90, 37, 18, 33]
  ];
  trees.forEach(([x, y, w, h], i) =>
    shape(
      'pine-' + i,
      'triangle',
      i % 2 ? '#134447' : '#22555a',
      wide ? [48 + x * 0.52, y * 1.3, w * 0.52, h * 1.4] : [x, y, w, h],
      {group: 'pines'}
    )
  );
  shape('hill-a', 'ellipse', pine, at([-38, 44, 116, 54], [18, 68, 78, 56]), {angle: 10, group: 'hills'});
  shape('hill-b', 'ellipse', pine, at([33, 46, 109, 57], [59, 63, 74, 58]), {angle: -11, group: 'hills'});
  stock('valley', pine, at([0, 56, 100, 44], [0, 0, 47, 100]), wide ? 'ltb' : 'lrb');
  figure(at([13, 8, 74, 43.8], [48, 9, 47, 81]));
  liner(ivory, at([12, 1.3, 76, 6.4], [5, 5, 37, 10]), 'center', {face: 'nunito'});
  headline(at([6, 54, 88, 16.8], [4, 18, 39, 26]), 'fraunces', warm, 17.8, {
    weight: 700,
    align: 'center',
    tracking: -0.055
  });
  detail(ivory, at([6, 72, 88, 9], [5, 47, 37, 17]), 'center', 'lora', 5.4);
  const [x, y, w, h] = at([21, 85, 58, 10.2], [5, 70, 37, 16]);
  shape('label-edge', 'rect', warm, [x, y, w, h], {radius: 50, outline: true});
  action({box: [x + 2, y, w - 4, h], color: warm, face: 'spacegrotesk'});
}
export const eveningPapers = {mirror, harbour, lantern};

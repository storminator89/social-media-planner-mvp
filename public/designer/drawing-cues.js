// Ranges are inclusive indices of the named paths in one stock drawing.
// A range moves as a rigid body, around its own pivot. Distances use
// percent of the drawing, angles are degrees and time is one loop.
const turn = Math.PI * 2;
const wave = (t, beats = 1) => Math.sin(turn * beats * t);
const rise = (t, beats = 1) => 0.5 - 0.5 * Math.cos(turn * beats * t);
const stagger = (t, offset) => rise((t - offset + 1) % 1) - rise(1 - offset);
function track(start, end, pose, pivot = 0.5) {
  return {start, end, pose, pivot};
}

// Buoyancy and independent pendulums. For a hinge, the pivot is expressed
// as a fraction of the group's height. Zero suspends it from its top.
const bob = (a, b, dy = 2, swing = 0, beats = 1) =>
  track(a, b, t => ({
    y: -dy * wave(t, beats),
    angle: swing * wave(t, beats * 2)
  }));
const arc = (a, b, x, y, angle = 0, beats = 1) =>
  track(a, b, t => ({
    x: x * rise(t, beats),
    y: -y * wave(t, beats),
    angle: angle * wave(t, beats)
  }));
const sway = (a, b, angle = 5, pivot = 1, beats = 1) =>
  track(a, b, t => ({angle: angle * wave(t, beats)}), pivot);
const move = (a, b, x, y, angle = 0, delay = 0) =>
  track(a, b, t => {
    const k = rise(interval(t, delay, 1 - delay));
    return {x: x * k, y: y * k, angle: angle * k};
  });
const hinge = (a, b, angle = 7, pivot = 1, beats = 1) =>
  track(a, b, t => ({angle: angle * rise(t, beats)}), pivot);

function interval(t, delay, length) {
  const phase = (t - delay) / length;
  return phase > 0 && phase < 1 ? phase : 0;
}
// Ballistic hops. Contact times shorten as the rebound loses energy.
const hop = (a, b, height, delay = 0, length = 0.84, angle = 0) =>
  track(a, b, t => {
    const k = interval(t, delay, length);
    const [p, h] = k < 0.63 ? [k / 0.63, 1] : k < 0.9 ? [(k - 0.63) / 0.27, 0.184] : [(k - 0.9) / 0.1, 0.025];
    const f = 4 * p * (1 - p) * h;
    return {y: -height * f, angle: angle * f};
  });
const swell = (a, b, amount = 0.1, delay = 0, length = 1) =>
  track(a, b, t => ({
    scale: 1 + amount * rise(interval(t, delay, length))
  }));
const beat = (a, b, amount = 0.08, beats = 2) =>
  track(a, b, t => ({
    scale: 1 + amount * rise(t, beats) ** 2
  }));
const glow = (a, b, strength = 0.55, beats = 1) =>
  track(a, b, t => ({
    alpha: 1 - strength * rise(t, beats)
  }));
// Small separated particles only. Alternate their phase instead of
// flashing the whole scene. The starting frame is always the resting pose.
const sparkle = (a, b, strength = 0.52) =>
  Array.from({length: b - a + 1}, (_, i) =>
    track(a + i, a + i, t => {
      const peak = rise(interval(t, (i * 0.137) % 0.43, 0.54));
      return {alpha: 1 - peak * strength, angle: peak * 14, scale: 1 - 0.32 * peak};
    })
  );
const stream = (a, b, dx, dy, delay = 0, length = 0.86) =>
  track(a, b, t => {
    const k = interval(t, delay, length);
    const fade = rise(k);
    return {x: dx * wave(k), y: dy * wave(k) * 0.54, alpha: 1 - 0.9 * fade, scale: 1 + 0.18 * wave(k)};
  });
const spray = (a, b, dx, dy, delay = 0) =>
  Array.from({length: b - a + 1}, (_, i) =>
    stream(a + i, a + i, dx * (i % 2 ? -0.7 : 1), dy, delay + ((i * 0.11) % 0.28), 0.62)
  );
const trail = (a, b, dx, dy) =>
  Array.from({length: b - a + 1}, (_, i) =>
    track(a + i, a + i, t => {
      const f = stagger(t, i * 0.068);
      return {x: dx * f, y: dy * f, alpha: 1 - 0.42 * Math.abs(f)};
    })
  );

export const drawingCues = {
  // Street food. Steam rises, ingredients separate and the lid lifts while
  // the dishes stay grounded.
  ramenbowl: [stream(7, 7, 1.1, -13), stream(8, 8, -1.1, -10, 0.12), sway(24, 25, 4, 0.93)],
  burgerstack: [
    beat(0, 0, 0.07, 2),
    move(3, 3, 0, -1, 0, 0.25),
    move(4, 4, 0, -2, 0, 0.19),
    beat(5, 5, 0.1),
    move(6, 17, 0, -4, 0, 0.13),
    move(18, 19, 0, -6, 0, 0.07),
    move(20, 25, 0, -9, 3)
  ],
  tacotime: [arc(0, 4, -3, 3, -12), ...spray(5, 6, 1, -9), sway(8, 11, -7), hop(25, 27, 5, 0.18, 0.77, -14)],
  pizzaslice: [...sparkle(0, 3), bob(4, 23, 2, 2.4)],
  forkswirl: [arc(0, 4, 2, 2, 7), bob(5, 11, 2, 5, 2), swell(12, 25, 0.04)],
  fishbar: [bob(0, 1, 1.7, -1, 2), sway(2, 10, 8, 0.5), arc(12, 25, 3, 4, -5)],
  sushipair: [move(0, 0, 0, -5), sway(1, 1, 4, 1), hop(2, 9, 5, 0.1, 0.76, 5), hop(10, 19, 3, 0.32, 0.6, -4)],
  baobox: [
    stream(0, 0, -1, -10),
    stream(1, 1, 1.5, -11, 0.11),
    move(2, 5, -3, -9, -8),
    swell(14, 17, 0.03, 0.24, 0.63),
    swell(18, 21, 0.03, 0.34, 0.58)
  ],
  chefhat: [
    sway(9, 10, 9, 0.9, 2),
    move(11, 14, 2, -4, 7),
    hop(15, 21, 5, 0.16, 0.78, -8),
    ...spray(22, 24, 2, -14)
  ],

  // Weekly offers. Always keep prices, units, labels and retailer fixed.
  greenshop: [
    sway(0, 2, -5),
    sway(3, 4, 4, 1, 2),
    sway(5, 5, 7),
    hop(6, 7, 3, 0.2, 0.65),
    move(8, 11, -1, -4, -3),
    sway(12, 15, 3, 0.92)
  ],
  citrusbox: [hop(0, 4, 3.8, 0.14, 0.7, -3), sway(5, 7, 7), sway(22, 24, -6, 1, 2), sway(25, 33, 12, 0.54)],
  avocadopair: [arc(0, 11, -1.5, 1.6, -4), sway(12, 13, 9, 1, 2), arc(14, 22, 2, -2.1, 5)],
  marketstand: [sway(0, 1, -8, 0.9, 2), sway(36, 38, 7), hop(16, 25, 3, 0.23, 0.7)],
  milklove: [swell(0, 0, 0.1, 0.12, 0.65), sway(15, 28, 5, 0.5), ...spray(29, 31, 1.4, -12)],
  wheatbundle: [...sparkle(0, 3), sway(4, 12, 4), sway(13, 21, -4.5), ...spray(22, 23, 2, -8)],
  cartdash: [
    ...trail(0, 4, -6, 0),
    hop(5, 11, 4, 0.05, 0.6, 3),
    hop(12, 15, 3, 0.14, 0.7, 3),
    hop(16, 25, 3, 0.24, 0.6, 2),
    ...trail(34, 36, -4, 0)
  ],
  giftprice: [sway(0, 17, 6, 0), swell(18, 18, 0.18, 0.29, 0.45)],
  gardencrate: [sway(1, 6, -5), sway(7, 8, 7), move(9, 10, 0, -4), sway(11, 14, 4, 1, 2)],

  // Travel. Mast, hull and both sails share one frame of reference.
  sailday: [
    move(0, 0, 0, -4),
    bob(1, 5, 2.1, 2.5),
    arc(6, 6, -3, 1),
    arc(7, 7, 3, -1),
    arc(8, 8, -4, 1, 0, 2),
    arc(9, 9, 5, 2, -6),
    arc(10, 10, -4, 1.7, 5)
  ],
  mountainhut: [move(0, 0, -3, -6), stream(5, 5, -2, -13), sway(6, 8, 2)],
  citypassport: [
    move(0, 3, -4, -3, -6),
    move(4, 7, 4, -3, 5),
    glow(8, 8, 0.43),
    glow(18, 18, 0.6),
    arc(19, 19, 4, 6, 8)
  ],
  vancamp: [bob(0, 24, 1.3, 0, 2)],
  castletrip: [move(0, 0, -5, -5), sway(16, 17, -6, 1, 2), ...sparkle(18, 22, 0.36)],
  flyhigh: [move(2, 2, -5, 0), move(3, 3, 5, 0), arc(4, 21, -4, 5, 3.4)],
  palmview: [move(0, 0, 4, -5), sway(1, 6, 2.7), sway(21, 26, -2.8), ...trail(27, 29, 3.6, 0.6)],
  snowline: [...trail(0, 2, -7, -3), arc(3, 4, 3, 1, 3), ...trail(5, 6, -6, -2), arc(7, 27, 3, 1, 3)],
  snorkelbay: [glow(9, 11, 0.73), arc(12, 20, -7, 3, -5), ...spray(21, 23, 1, -16)],

  // Music. Vibrations, moving highlights and playing mechanisms.
  catvinyl: [sway(0, 4, 5, 0.5), sway(5, 6, 7, 0.95, 2), bob(14, 34, 1.35, 1.5, 2)],
  soundfruit: [glow(0, 1, 0.6, 2), sway(2, 20, 3, 0.8), ...spray(21, 23, 2, -12)],
  beatsdeck: [beat(0, 0, 0.16), beat(19, 24, 0.045, 3), sway(25, 26, 4, 0.5, 2)],
  mixplate: [sway(9, 13, 14, 0.5, 2), sway(14, 17, 3, 0.1), arc(18, 23, -3, 1, -5, 2)],
  micnight: [...trail(0, 3, 4, 0), sway(15, 27, 6, 0.86)],
  brasssolo: [...spray(0, 2, -4, -6), bob(3, 22, 1.6, 2), ...spray(23, 30, 3, -9)],
  rockstar: [beat(0, 0, 0.06), ...sparkle(1, 3), sway(4, 25, 5, 0.65, 2)],
  pianotime: [beat(0, 0, 0.2), hinge(1, 3, 4, 0.86), ...trail(7, 12, 0, 1.65)],

  // Fashion and beauty. Small hinges swing from their actual attachment.
  silkface: [sway(24, 25, 12, 0.05, 2), sway(0, 5, -3, 0.72)],
  heelsup: [sway(0, 22, -4, 0.82), ...sparkle(23, 24)],
  bagdrop: [sway(0, 15, 4, 0.07), sway(16, 21, 7, 0.1)],
  scentpump: [sway(0, 1, -6), sway(2, 3, 5), swell(16, 24, 0.075, 0.22, 0.71), ...spray(25, 27, 1.2, 10)],
  goldring: [...sparkle(0, 1), glow(18, 29, 0.19, 2), ...sparkle(30, 31)],
  kicksole: [arc(0, 31, 1.7, 3.7, -6)],
  shadesclub: [glow(16, 18, 0.84, 2), ...sparkle(19, 21)],
  freshcut: [sway(0, 1, 6, 0.5), sway(17, 31, -6, 0.62, 2)],

  // Sports. Bodies stay intact. The props, tracks and surrounding air move.
  racingwheel: [...trail(0, 1, -8, 0), arc(2, 27, 2, 1.2, -1.5, 2)],
  tabletennis: [sway(0, 6, -6, 0.74), sway(7, 13, 6, 0.8), glow(14, 16, 0.66), arc(17, 17, -9, 4, -12)],
  goalboots: [sway(2, 6, 4), arc(10, 15, 7, 3, 11), hinge(16, 20, 3, 0.32)],
  roadrun: [...trail(0, 3, -7, 0), arc(4, 26, 2, 2.4, -1.9, 2)],
  rockhold: [swell(5, 5, 0.16, 0, 0.45), swell(6, 6, 0.12, 0.36, 0.53), move(7, 31, 1, -1.5, 1.5)],
  heavybells: [...sparkle(0, 4), bob(5, 9, 2.7, 3), hop(10, 15, 3.1, 0.19, 0.66, -2), ...sparkle(16, 20)],
  yogaday: [move(0, 0, 0, -6), sway(1, 8, 4)],
  skatelife: [beat(0, 0, 0.09), hop(1, 17, 8, 0.07, 0.87, -10)],

  // Café.
  cafetower: [sway(8, 11, 2.7), sway(12, 16, -4), ...spray(17, 19, 1, -10), hop(20, 21, 4, 0.21, 0.65, -15)],
  breadrise: [sway(2, 4, 7, 0.16), sway(5, 7, -4, 0.2), hop(18, 20, 3, 0.15, 0.61, 6)],
  italiancup: [sway(0, 2, 4), sway(3, 6, 3), bob(13, 18, 1.1), glow(19, 22, 0.54), ...spray(30, 33, 1, -7)],
  gelatotime: [
    move(12, 13, -1, -1.4),
    move(14, 15, 1, -3.3),
    move(16, 17, 0, -5.7),
    hop(18, 20, 7, 0.15, 0.75, -10)
  ],
  cakeparty: [sway(14, 14, 8), hop(15, 16, 5, 0.13, 0.8, -5)],
  pieclub: [...spray(0, 1, 1.6, -11), sway(22, 23, 8, 0.9), sway(24, 26, 7, 0.85)],
  macaronday: [move(2, 6, 0, 2), sway(7, 11, 3, 0.5), move(12, 16, 0, -4, -6)],
  filtercoffee: [hinge(0, 4, 6, 0.68), glow(5, 5, 0.38, 2), ...spray(18, 25, 0.8, 5)],
  pinkshake: [sway(1, 6, 4), sway(11, 13, -7), bob(18, 18, 2), ...sparkle(19, 20)],

  // Studios and makers.
  pixelhouse: [move(0, 0, 4, -6), sway(1, 2, -3), glow(8, 10, 0.5)],
  wheelpot: [glow(0, 5, 0.24, 2), move(20, 23, 1, -2, 2), move(24, 27, -1, 2, -2)],
  knitcraft: [sway(1, 4, 5, 0.9, 2), arc(5, 13, 3, 1.3, 9)],
  lightarch: [glow(0, 1, 0.68), glow(11, 13, 0.44)],
  paintmix: [sway(4, 8, -9, 0.76), sway(9, 13, 6, 0.78), ...spray(14, 15, 2, 9)],
  analogcam: [move(0, 4, -4, -1), swell(18, 24, 0.12, 0.17, 0.48)],
  foldcrane: [arc(0, 13, 2, 3.8, -3), ...sparkle(14, 17), swell(18, 21, 0.11, 0.25, 0.58)],
  workshopkit: [hinge(13, 15, -9, 0.95, 2), move(16, 19, 3, -2), ...spray(25, 28, 2, -6)],

  // Work and business. Keep the screen, axis, type and branding stable.
  planboard: [swell(23, 34, -0.035, 0.34, 0.27), move(35, 35, -6, -5, -4)],
  liftoff: [swell(0, 0, 0.24, 0.1, 0.4), move(1, 6, -3, 3), move(7, 13, 4, 4), arc(14, 22, 6, 3, -2)],
  robopal: [
    glow(0, 1, 0.7, 2),
    sway(2, 3, 6, 0.5),
    bob(4, 15, 1.8, 1),
    sway(16, 22, 13, 0.9, 2),
    beat(23, 23, 0.18)
  ],
  teamshake: [bob(0, 5, 1.9, 0, 2), ...sparkle(6, 8), bob(9, 22, 1.9, 0, 2)],
  megaphone: [...trail(0, 2, -6, 0), beat(3, 3, 0.24), sway(4, 17, 3, 0.8, 2)],
  datacube: [
    move(1, 2, 4, -4),
    beat(3, 3, 0.21),
    sway(4, 5, 7, 0),
    hop(6, 9, 2, 0.07, 0.45),
    hop(10, 13, 3, 0.21, 0.53),
    hop(14, 17, 4, 0.37, 0.58)
  ],
  letterpress: [
    glow(0, 2, 0.62),
    move(3, 4, -5, -3, -5),
    move(5, 6, 1, -6, 4),
    move(7, 8, 6, -3, 9),
    glow(14, 15, 0.5),
    move(16, 17, 0, -6)
  ],
  trophywin: [...sparkle(0, 2), glow(6, 6, 0.78, 2), sway(15, 17, 4, 0.15)],

  // Children and animals. Move the whole figure in flight rather than
  // distorting parts of a face. Each animal has its own moving prop.
  rocketduck: [...sparkle(0, 1), glow(2, 3, 0.4, 2), arc(4, 24, 3, 2.4, -3.5)],
  dinoplay: [sway(0, 2, 4), arc(3, 7, 8, 3, -8, 2), sway(26, 30, -5)],
  littlepaws: [arc(0, 2, -7, 4.2, 12), sway(13, 14, 2), sway(24, 25, -2, 0.53, 2)],
  orcapool: [move(0, 0, 0, -3), arc(1, 7, -4, 1), hop(8, 15, 7, 0.1, 0.88, -9), ...spray(16, 21, 2.3, -13)],
  circuslion: [sway(0, 1, 7, 0.13, 2), sway(6, 7, 13, 0.5), sway(12, 29, 4, 0.83)],
  kitewind: [move(9, 9, -5, 0), move(10, 10, 5, 0), sway(11, 18, 4, 0.98)],
  schoolbag: [sway(2, 4, 6), sway(6, 8, -5), move(9, 13, 0, -4), hop(21, 23, 5, 0.21, 0.62, 8)],
  longdog: [sway(0, 0, 11, 0.83, 3), sway(12, 12, 6, 0.18, 2), hop(19, 21, 8, 0.12, 0.82, 13)],

  // Garden and nature.
  sunmask: [sway(0, 4, -3), sway(5, 6, 4), sway(11, 20, 3.4, 0.95)],
  citrusbird: [sway(0, 2, 6), sway(3, 5, -4, 0.09), sway(24, 26, 6, 0.18), beat(27, 27, 0.16)],
  pearbranch: [
    sway(0, 3, -6),
    sway(4, 7, 5),
    sway(10, 11, 4, 0.08),
    sway(12, 16, -6, 0.12),
    swell(17, 27, 0.12, 0.25, 0.58)
  ],
  freshbunch: [
    sway(0, 5, 3),
    sway(6, 9, -4),
    swell(20, 21, 0.1, 0.07, 0.47),
    swell(22, 25, 0.1, 0.19, 0.52),
    swell(26, 27, 0.1, 0.33, 0.52),
    swell(28, 31, 0.1, 0.47, 0.51),
    sway(32, 36, -4)
  ],
  sunflower: [sway(0, 1, -3), sway(2, 16, 5, 0.5), arc(17, 25, 7, 5, 9)],
  pottedpal: [swell(14, 19, 0.14, 0.13, 0.74), glow(20, 32, 0.26)],
  watercan: [
    hinge(0, 6, -6, 0.52),
    ...spray(7, 10, 1, 12),
    sway(11, 13, -4),
    sway(14, 16, 5),
    sway(17, 19, 6)
  ],
  butterflyfly: [arc(0, 32, 3.4, 4, 5)],

  // Culture and events.
  filmshow: [glow(0, 1, 0.6, 2), glow(8, 9, 0.48, 2), swell(18, 19, 0.065, 0.25, 0.48)],
  discoball: [sway(0, 17, 3, 0.04), ...sparkle(18, 22, 0.75)],
  showbooth: [sway(0, 5, 6, 0.95), swell(17, 19, 0.06, 0.36, 0.4), arc(23, 29, -2, 2.3, 4)],
  fizznight: [
    hinge(6, 10, 8, 0.81, 2),
    hinge(11, 17, -8, 0.81, 2),
    swell(18, 18, 0.21, 0.14, 0.46),
    ...spray(19, 28, 3, 10),
    ...spray(29, 36, 1, -8)
  ],
  giftwrap: [move(8, 13, 0, -2), sway(16, 19, 4), beat(20, 26, 0.1)],
  fireworks: [
    ...trail(0, 3, -2, 0),
    swell(4, 10, 0.18, 0.04, 0.5),
    swell(11, 27, 0.17, 0.21, 0.57),
    swell(28, 33, 0.2, 0.47, 0.51),
    ...sparkle(34, 36)
  ],
  stagemask: [sway(0, 3, -5, 0.12), arc(4, 11, -2, 2.6, -4), arc(12, 18, 2, -2.6, 4)],
  paperlight: [
    sway(2, 2, 5, 0.1),
    sway(3, 4, -4, 0.12),
    ...sparkle(5, 6),
    sway(7, 14, 8, 0),
    sway(15, 22, -6, 0),
    sway(23, 32, 4, 0, 2)
  ],
  berrybasket: [
    sway(7, 10, -5),
    move(11, 14, 1, -2, 6),
    hop(27, 30, 3, 0.12, 0.8, 5),
    hop(31, 34, 6, 0.28, 0.68, -7)
  ],
  cherrypair: [sway(1, 3, 7, 0.3), sway(4, 7, -4, 0), sway(8, 11, 6, 0), hop(26, 30, 2.2, 0.16, 0.79, -7)],
  tomatovine: [beat(2, 3, 0.14), sway(12, 15, 4, 0.6), move(16, 23, -2, -1, -5), sway(24, 28, 8)],
  youngcheese: [hinge(2, 7, -3), move(14, 19, 3, -2, 3), sway(20, 22, -4)],
  salmoncut: [sway(2, 5, 4), move(10, 15, -1, -2, -2), hop(22, 27, 3, 0.14, 0.73, 6)],
  asparagus: [sway(2, 4, 5), hop(5, 9, 3, 0.1, 0.73, -5), sway(10, 26, 2, 0.65)],
  pineland: [sway(1, 11, 6), move(21, 27, 2, -1, 5)],
  grapeharvest: [sway(1, 3, -7, 0.55), bob(4, 21, 1.3, 1.5), hop(22, 25, 4, 0.19, 0.69, 5)],
  egghtile: [arc(2, 4, 4, 2.4, -9), sway(15, 22, 2), sway(23, 27, -4, 0.9)],
  matchaswirl: [swell(0, 7, 0.04), bob(20, 25, 2.1, 4, 2), sway(26, 27, -6), sway(30, 37, 5)],
  citrussoda: [
    sway(0, 3, -4, 0.5),
    sway(4, 7, 9),
    sway(8, 9, -7),
    bob(19, 24, 1.3, 3),
    arc(25, 27, 1, 3, 4),
    arc(28, 30, -1, -4, -4),
    bob(31, 33, 3, 2)
  ],
  bubblepop: [
    swell(0, 2, 0.07),
    bob(3, 10, 2.3, -4),
    move(19, 24, 1, -1.7, 5),
    sway(31, 33, 5),
    swell(34, 39, 0.04, 0.1, 0.79)
  ],
  mintzero: [
    sway(0, 3, 7),
    sway(4, 6, -5),
    bob(16, 20, 1, 2),
    sway(21, 24, 4),
    hinge(25, 28, 4),
    glow(32, 33, 0.37, 2)
  ],
  orchardjuice: [swell(0, 2, 0.03), move(3, 6, 0, -3, 3), sway(7, 19, 1.4), hop(27, 32, 3.8, 0.2, 0.73, 5)],
  oatpack: [
    hop(12, 15, 4, 0, 0.73, 4),
    swell(20, 20, 0.09, 0.1, 0.74),
    hop(21, 21, 7, 0.18, 0.69),
    hop(22, 22, 4, 0.31, 0.59),
    sway(24, 35, 3.4)
  ],
  sparklewater: [move(0, 0, 2, 0, 1.8), sway(13, 15, 4), bob(22, 27, 1, 3), ...spray(28, 30, 1, -8)],
  peachtea: [
    sway(0, 15, 1.5),
    move(16, 23, 2, 0, 3),
    sway(27, 29, 3),
    bob(30, 31, 2, 7),
    bob(32, 33, -2, -7)
  ],
  roadster: [...trail(0, 4, -4, 1), move(16, 38, 0, -1.5, 1.4)],
  wheelcheck: [sway(7, 17, 5, 0.5), hinge(18, 27, 11, 0.5, 2), bob(28, 31, 3, -7)],
  drillbit: [sway(0, 22, 2), move(23, 27, 1.7, -2, -5), ...spray(28, 29, 4, 7)],
  plumbers: [sway(0, 3, 4), sway(16, 23, -4, 0.8), stream(24, 25, 0, 9), ...sparkle(26, 27)],
  paintroller: [swell(0, 0, 0.04), move(1, 12, -2, 3, -1), ...spray(13, 15, 1, 7)],
  oakwork: [
    arc(0, 2, 2, 1.7, 7),
    move(12, 23, -3, 1, -2),
    arc(24, 26, 1, -2, -8),
    sway(27, 29, 6, 0.5),
    ...spray(30, 33, 2, 5)
  ],
  bikebench: [sway(11, 16, 2, 0.5), hinge(17, 25, -6, 0.5, 2)],
  sparkwire: [move(0, 8, -2, 0, -2), hinge(22, 35, 6), beat(36, 36, 0.18, 2)],
  heartcare: [
    sway(0, 5, 3),
    sway(6, 8, 7),
    beat(9, 12, 0.07, 2),
    move(13, 17, 1, -1.7, -2),
    move(18, 22, -1, -1.7, 2)
  ],
  dentalshine: [sway(11, 16, 5), move(17, 24, -3, 1.3, 6)],
  restmoon: [...sparkle(1, 5), beat(8, 17, 0.017, 1), sway(18, 23, -4), sway(24, 26, 6)],
  kneestride: [sway(0, 7, 2.4), sway(18, 18, 4, 0.2), sway(20, 20, 2), sway(27, 27, -2), sway(13, 17, -4)],
  labmorn: [arc(9, 13, 3, 2, 7), arc(14, 18, -2, 3, -7), glow(38, 40, 0.45, 2)],
  earecho: [sway(8, 15, 3), ...sparkle(35, 37, 0.85)],
  forestspa: [move(0, 3, 1.8, 0.3), hinge(7, 8, 5), sway(9, 23, -2.5)],
  medicalbag: [sway(0, 1, 7), sway(2, 5, -4), sway(20, 29, 4, 0), hinge(30, 31, 9)],
  visionlens: [sway(0, 4, 6), sway(5, 11, -5), move(26, 29, 1.1, 0), sway(30, 33, 3)],
  loungechair: [glow(15, 16, 0.47, 1), sway(17, 18, 6), hop(27, 30, 1.9, 0.12, 0.64, -3)],
  doorway: [glow(5, 7, 0.28), hinge(11, 14, 6, 0.68, 2), sway(19, 24, 4)],
  couchsoft: [sway(8, 11, -4), hop(18, 21, 4, 0.1, 0.64, -6), hop(26, 27, 2, 0.29, 0.64, 3)],
  wallclock: [sway(13, 15, 4), beat(16, 20, 0.04, 4), sway(27, 28, -6, 0)],
  keyswing: [sway(1, 7, -4), sway(8, 32, 5, 0.025)],
  kitchencut: [sway(13, 15, -5, 0), sway(18, 32, 1.3, 1, 5), hop(33, 45, 2, 0.08, 0.79, -3)],
  linenlamp: [sway(9, 15, 6, 0), sway(25, 28, -3)],
  knottedrug: [sway(0, 1, -6), ...sparkle(13, 18, 0.3)],
  bookforest: [sway(11, 14, -3), sway(15, 21, 5), sway(22, 30, -6)],
  spaceglass: [...sparkle(0, 3), arc(4, 6, 2, -2.5, 4), sway(7, 16, 5, 0.76)],
  penciltip: [move(16, 22, -1.7, -0.8, -2.4), ...spray(23, 27, 2, -1.3)],
  atomlab: [
    sway(0, 0, -6),
    ...spray(14, 16, 0, -3.3),
    ...trail(17, 19, -0.5, -4),
    stream(23, 24, 1.3, -4.7),
    stream(25, 26, -1, -5.7, 0.22),
    stream(27, 28, 2.1, -4.7, 0.43)
  ],
  wordglobe: [hop(3, 3, 4, 0.06, 0.57, 5), hop(4, 4, 5, 0.38, 0.56, -8), sway(9, 15, 8, 0.5)],
  capflight: [...spray(0, 2, 1, 5), bob(3, 12, 4, -5), sway(13, 15, 4), beat(20, 26, 0.045, 2)],
  stackbooks: [sway(16, 16, -3, 0), hop(17, 22, 4, 0.07, 0.82, -4)],
  origamicrane: [bob(7, 25, 4, 6), hinge(26, 30, 3, 0.5), ...spray(31, 32, 4, -5)],
  fluffywalk: [sway(1, 2, -14, 1, 2), sway(16, 26, -4, 0.78), hop(27, 28, 8, 0.01, 0.9, 11)],
  catsleep: [sway(3, 6, 6), beat(12, 24, 0.023, 1), move(26, 30, 0.8, 0, 9)],
  bunnyhop: [hop(1, 17, 5.4, 0.07, 0.75, -6), sway(22, 25, 5, 0.81)],
  fishglobe: [sway(0, 6, -3), sway(8, 14, 4), ...spray(15, 17, 2.1, -6), arc(18, 34, -4, -1.8, -4)],
  coralpaws: [...spray(1, 3, -0.6, -4), sway(4, 15, 4.2), bob(29, 32, 1.3, 6), ...spray(33, 37, 2, -4)],
  parakeet: [sway(8, 8, 7, 0), hinge(11, 12, 9, 0.2, 2), sway(18, 21, 5), sway(22, 25, -4), sway(26, 29, -5)],
  ponyfield: [sway(0, 7, -4, 0.21), hinge(16, 19, 7, 0.95, 2), sway(26, 40, 3)],
  honeyflight: [arc(0, 14, 3, -3.3, 6), sway(15, 24, -3), sway(25, 28, 6), sway(29, 33, 3)],
  swanpair: [bob(2, 13, 1.3, 1), sway(14, 16, 5), move(17, 20, 1, -1, 1.6), move(21, 21, -1.8, 0)],
  wovenband: [sway(0, 2, -4), glow(18, 20, 0.43, 2), sway(25, 29, 5), ...sparkle(30, 32, 0.89)],
  bowcake: [hop(20, 26, 2, 0.15, 0.66, -3), sway(27, 33, -3), ...sparkle(34, 35)],
  foldinvite: [move(5, 7, 0, -6, -2), sway(8, 19, -5, 0.9), sway(0, 2, 2)],
  lovebouquet: [sway(0, 6, -3), hinge(7, 10, -8, 0.22), sway(11, 30, 3)],
  bridecar: [sway(1, 4, 4), sway(5, 8, -4), bob(18, 28, 1.25, 1.25, 2), sway(29, 34, -6, 0, 2)],
  toastpair: [
    sway(0, 0, 4),
    sway(1, 1, -4),
    ...spray(6, 8, 2, -4),
    hinge(9, 13, 7, 0.87),
    hinge(14, 19, -7, 0.87)
  ],
  ribbonkey: [sway(4, 7, 2), sway(8, 15, -5), sway(21, 26, 7, 0.08)],
  campglow: [sway(4, 6, 2), beat(20, 23, 0.081, 3), ...trail(24, 26, 2, -9), sway(27, 29, 6)],
  riverpaddle: [move(7, 10, -2.8, 1.3, -1), bob(11, 19, 1.7, -2), sway(20, 25, 11, 0.5, 2)],
  trailboot: [sway(0, 9, -7), hop(10, 24, 3.8, 0.12, 0.74, 5)],
  forestfox: [sway(0, 3, -2), hinge(10, 10, 5), sway(20, 21, 5), glow(22, 22, 0.86, 2)],
  summitrope: [sway(4, 6, 3), sway(7, 17, 3, 0.18), move(18, 27, 0.88, -1, -2)],
  snowbird: [sway(0, 3, -8, 0.89, 2), sway(4, 5, 7, 0.8, 2), sway(6, 9, 4, 0.21), sway(25, 31, 3)],
  campkit: [sway(7, 12, 5), sway(26, 31, 2, 0), glow(32, 34, 0.5, 2)],
  funga: [sway(5, 9, 3), sway(10, 14, -4), arc(25, 25, 4, 4, 9), arc(26, 26, -3, 3.8, -11)],
  trailfinder: [sway(9, 12, -4), glow(15, 15, 0.55, 2), sway(20, 21, 24, 0.5)],
  tramrail: [move(15, 27, 1.4, 0.7), arc(28, 28, -6, 2.1, 14)],
  latekiosk: [glow(14, 17, 0.47), sway(18, 22, 1.9, 0), sway(23, 25, -9, 0), sway(32, 35, 3.4)],
  skyroof: [arc(0, 1, -6, 2, 4), move(19, 26, 5, 0)],
  museumsteps: [sway(0, 1, 3), sway(24, 25, -5), sway(26, 28, 2)],
  neonmovie: [glow(10, 16, 0.47, 3), hop(23, 25, 5, 0.07, 0.72, 8)],
  trainstop: [sway(24, 26, 6, 0.86, 2), hop(29, 35, 3.3, 0.22, 0.66, 3)],
  cityferry: [arc(0, 3, 4, 1.4, -3), bob(4, 21, 1.9, -2), move(22, 27, 2, -1)],
  nightbridge: [bob(0, 1, 1.3), move(22, 26, -2.6, 0.6)],
  diceclub: [
    hop(2, 8, 4.7, 0.04, 0.62, -12),
    hop(9, 16, 6.1, 0.28, 0.7, 12),
    arc(17, 20, 1, -2, 7),
    arc(21, 24, 2, 2, -7),
    bob(25, 28, 2.4, -5)
  ],
  arcadehall: [
    glow(0, 1, 0.6, 3),
    hop(2, 4, 6, 0.1, 0.79, -12),
    glow(18, 20, 0.58, 5),
    sway(21, 25, -5, 0.84, 3),
    hop(26, 28, 5, 0.31, 0.66, -9),
    ...sparkle(29, 30)
  ],
  chesswing: [hop(11, 17, 4.2, 0.04, 0.56, 4.5), hop(18, 22, 6, 0.39, 0.61, -9), glow(23, 23, 0.64, 2)],
  dartboard: [...sparkle(0, 5), hinge(16, 23, -4, 1, 3), ...sparkle(24, 25, 0.82)],
  bowlroll: [
    hinge(4, 7, -8),
    hop(8, 11, 4, 0.13, 0.73, 7),
    hinge(12, 15, 12),
    move(16, 25, 3, -2, 9),
    ...sparkle(28, 29, 0.84)
  ],
  tablekick: [...sparkle(0, 3), sway(7, 15, -3, 0.74), hinge(16, 23, -8, 0.1), arc(26, 27, -4, 3.8, 14)],
  puzzleparty: [...sparkle(4, 9), hop(13, 15, 6, 0.1, 0.85, 6)],
  joystick: [
    ...sparkle(0, 3, 0.8),
    beat(14, 16, 0.077, 3),
    sway(19, 28, -5, 0.87, 3),
    glow(29, 37, 0.62, 4),
    ...sparkle(38, 42)
  ],
  sunroof: [glow(0, 0, 0.4), move(1, 2, -4.6, 0), sway(9, 11, -4), sway(22, 27, 6)],
  windcoast: [
    move(2, 3, 2, 0),
    track(12, 13, t => ({angle: 360 * t}), 0.675),
    track(15, 16, t => ({angle: 360 * t}), 0.67),
    arc(17, 17, -4, 1.3, -4),
    sway(22, 25, 5)
  ],
  plugride: [sway(2, 5, -4), sway(6, 10, 2), move(11, 27, -1.7, -0.4), sway(28, 30, -6)],
  repairphone: [sway(0, 4, -3), sway(29, 32, 8, 1, 2), bob(33, 34, 2, 8), bob(35, 36, 3, -8)],
  waterseed: [sway(0, 7, 5), beat(8, 9, 0.044, 2), bob(10, 28, 1.8, 2), ...trail(29, 32, 1.5, -5)],
  clothloop: [sway(0, 4, -3), sway(5, 9, 3, 0), sway(10, 18, -3, 0.05)],
  boxreturn: [sway(0, 1, -4, 0.56), hinge(2, 5, -5, 0.85), sway(24, 25, 6), sway(26, 28, 5)],
  roofgarden: [glow(3, 5, 0.31), sway(12, 16, 6), sway(17, 18, -4), sway(19, 22, 4), hinge(27, 30, -7, 0.6)],
  nightenergy: [sway(0, 7, -3), beat(8, 22, 0.036, 1), sway(23, 25, -4), sway(26, 28, 4), ...sparkle(29, 31)]
};

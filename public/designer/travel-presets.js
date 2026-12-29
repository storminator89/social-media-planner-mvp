import {centerOf, travelOptions, cleanPoints} from './travel.js';
export const recipes = {
  glide: ['Schweben', 'M11 20V4m-5 5 5-5 5 5M6 15l5 5 5-5'],
  arc: ['Bogen', 'M2 18 Q12 -6 22 18 M17 17l5 1v-5'],
  wave: ['Welle', 'M2 13C6-6 14 29 22 9 M17 10l5-1 0 5'],
  circle: ['Kreis', 'M12 3a9 9 0 1 1-7.7 4.3 M8 3H3v5'],
  loop: ['Acht', 'M12 12C-1 -5 -1 29 12 12S25 29 12 12Z'],
  land: ['Aufprall', 'M3 3Q4 14 9 20Q13 4 17 20Q20 11 22 20']
};
export function travelPreset(name, box, size, group = false) {
  const center = centerOf(box);
  const reach = (v, len, span) => {
    const a = v / len - 0.5;
    return (a > 0 ? -1 : 1) * Math.max(0.145, Math.min(0.32, 0.44 + Math.abs(a) - span / (2 * len)));
  };
  const x = reach(center.x, size.width, box.w),
    y = reach(center.y, size.height, box.h);
  const r = Math.min(size.width, size.height) * 0.24;
  const u = (r * Math.sign(x)) / size.width,
    v = (r * Math.sign(y)) / size.height;
  const make = (pairs, extras) => ({
    ...travelOptions,
    group,
    points: cleanPoints(pairs.flat().map(n => Math.round(n * 10000))),
    ...extras
  });
  switch (name) {
    case 'glide':
      return make(
        [
          [0, 0],
          [0, y * 0.36]
        ],
        {trip: 'back', zoom: 105}
      );
    case 'arc':
      return make(
        [
          [0, 0],
          [x * 0.5, y * 0.6],
          [x, 0]
        ],
        {trip: 'back'}
      );
    case 'wave':
      return make(
        [
          [0, 0],
          [x * 0.25, y * 0.41],
          [x * 0.7, -y * 0.15],
          [x, y * 0.3]
        ],
        {pace: 'even', trip: 'back'}
      );
    case 'loop': {
      const p = [];
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        p.push([u * 0.9 * Math.sin(a), v * 0.4 * Math.sin(a * 2)]);
      }
      return make(p, {trip: 'loop', pace: 'even'});
    }
    case 'circle': {
      const p = [];
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2;
        p.push([u * 0.54 * Math.sin(a), v * 0.54 * (1 - Math.cos(a))]);
      }
      return make(p, {trip: 'loop', pace: 'even'});
    }
    case 'land':
      return make(
        [
          [-x * 0.8, -0.4],
          [-x * 0.42, 0],
          [-x * 0.28, -0.095],
          [-x * 0.15, 0],
          [-x * 0.08, -0.035],
          [0, 0]
        ],
        {pace: 'out'}
      );
  }
}

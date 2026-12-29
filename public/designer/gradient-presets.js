import {makeGradient, alphaColor, direction} from './gradients.js';
const ramp = (name, list, kind, axis, opacity) => ({
  name,
  ...makeGradient(
    list.split(' ').map(c => '#' + c),
    kind,
    axis,
    opacity
  )
});
const presets = [
  ramp('Abendrot', '36186a cc375d ff9155 ffecb1', 'linear', [0, 0, 860, 1000]),
  ramp('Lagune', 'eeff9d 3ee9cb 176982 11122d', 'radial', [200, 100, 900, 930]),
  ramp('Lavendel', 'e5fbff b7b8ff 9260e3', 'linear', [50, 30, 820, 910]),
  ramp('Leuchtreklame', 'ffe586 fc3e77 7922c8 322c80 ffe586', 'conic', [540, 380, 0, 420]),
  ramp('Pfirsich', 'fff9e3 ffd9b7 fda0a0', 'radial', [700, 250, 10, 795]),
  ramp('Tiefsee', '16275e 181a40 070e24', 'linear', [810, 0, 220, 1000]),
  ramp('Frische', 'e8fb7a a6f38c 3cdda8', 'linear', [0, 0, 1000, 870]),
  ramp('Mohn', 'ff8832 e82441 7e0b48', 'linear', [0, 940, 920, 0]),
  ramp('Goldfolie', '886231 fff5c4 c69135 fff3ac 80602b', 'linear', [30, 120, 930, 740]),
  ramp('Bonbon', 'fc8ca9 ffe9a6 79eed0 8486ff fc8ca9', 'conic', [400, 550, 950, 900]),
  ramp('Licht', 'ffffff ffffff', 'radial', [455, 388, 970, 840], [100, 0]),
  ramp('Leseschatten', '080e20 080e20', 'linear', [500, 1000, 500, 40], [95, 0])
];

export const gradientCount = presets.length;
export function gradientPresets(brand = [], photo = []) {
  const custom = [];
  if (brand?.length >= 2) custom.push({name: 'Meine Marke', ...makeGradient(brand.slice(0, 5))});
  if (photo.length >= 2) custom.push({name: 'Aus Bildern', ...makeGradient(photo.slice(0, 4))});
  return [...custom, ...presets];
}

export function paintKey(fill) {
  const stops = fill.stops.map(stop => alphaColor(stop) + ' ' + stop.at + '%').join(', ');
  const [x, y] = fill.axis;
  const at = ' at ' + x / 10 + '% ' + y / 10 + '%';
  if (fill.kind === 'radial') return 'radial-gradient(circle' + at + ', ' + stops + ')';
  const degrees = direction(fill, {w: 1, h: 1}) + 90;
  if (fill.kind === 'conic') return 'conic-gradient(from ' + degrees + 'deg' + at + ', ' + stops + ')';
  return 'linear-gradient(' + degrees + 'deg, ' + stops + ')';
}

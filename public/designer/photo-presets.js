import {photoShadows} from '../workflows/design-model.mjs';

const base = {
  shadow: [
    'shadowStyle',
    'shadowColor',
    'shadowOpacity',
    'shadowBlur',
    'shadowDistance',
    'shadowAngle',
    'shadowWidth'
  ],
  duo: ['duoLow', 'duoHigh', 'duoMix'],
  shade: ['shadeColor', 'shadeAngle', 'shadeDepth', 'shadeAmount']
};
export const photoPaintKeys = [...Object.values(base).flat(), 'recolor'];
export const photoPaintColors = photoPaintKeys.filter(k => /Color$|^duo(High|Low)$/.test(k));

function shadow(
  shadowStyle,
  shadowColor,
  shadowOpacity,
  shadowBlur,
  shadowDistance,
  shadowAngle,
  shadowWidth = 0
) {
  return [
    photoShadows[shadowStyle],
    {shadowStyle, shadowColor, shadowOpacity, shadowBlur, shadowDistance, shadowAngle, shadowWidth}
  ];
}
const duo = (name, duoLow, duoHigh) => [name, {duoLow, duoHigh, duoMix: 1}];
const shade = (name, shadeAngle, shadeColor = '#101024') => [
  name,
  {shadeColor, shadeAngle, shadeDepth: 0.74, shadeAmount: 0.96}
];

export const picturePresets = {
  shadow: {
    clear: ['Ohne', {}],
    soft: shadow('soft', '#141428', 0.44, 0.47, 0.23, 80),
    block: shadow('block', '#1b1636', 1, 0, 0.24, 45),
    glow: shadow('glow', '#ff8a45', 0.98, 0.67, 0, 0),
    sticker: shadow('sticker', '#ffffff', 1, 0, 0, 0, 0.28),
    print: shadow('print', '#f2503e', 1, 0, 0.29, 135, 0.11)
  },
  duo: {
    clear: ['Ohne', {}],
    pop: duo('Pop', '#240582', '#ff9386'),
    sour: duo('Limette', '#102851', '#dcff6a'),
    paper: duo('Kakao', '#3a1c24', '#ffdfb6'),
    pink: duo('Kirschrot', '#850729', '#ffe3e6'),
    sea: duo('Lagune', '#023335', '#a8f3e8')
  },
  shade: {
    clear: ['Ohne', {}],
    south: shade('Unten', 90),
    north: shade('Oben', -90),
    west: shade('Links', 180),
    east: shade('Rechts', 0),
    brume: shade('Licht', 90, '#fff7e2')
  }
};
export function presetPhoto(item, group, key) {
  if (!Object.hasOwn(base, group) || !Object.hasOwn(picturePresets[group], key)) return item;
  const next = {...item};
  for (const k of base[group]) delete next[k];
  return Object.assign(next, picturePresets[group][key][1]);
}
export function displayPreset(item, group) {
  if (group === 'shadow') return item.shadowStyle || 'clear';
  if ((group === 'duo' && !item.duoLow) || (group === 'shade' && !item.shadeColor)) return 'clear';
  const entries = Object.entries(picturePresets[group]).slice(1);
  return entries.find(([, [, style]]) =>
    group === 'duo'
      ? style.duoLow === item.duoLow && style.duoHigh === item.duoHigh
      : style.shadeColor === item.shadeColor && style.shadeAngle === item.shadeAngle
  )?.[0];
}

import {travelOptions} from './travel.js';

// A campaign is a page look, not dozens of extra motion records. This
// keeps manual layer paths intact and lets the user change looks later.
function action(overlay, transition, frames, caption, badge, x, y, tilt, zoom) {
  return {overlay, transition, frames, caption, badge, x, y, tilt, zoom};
}
export const campaigns = Object.freeze({
  blackfriday: action('glow', 'wipe', 60, 'wipe', 'stamp', -5, -16, -3, 104),
  newyear: action('fireworks', 'fade', 85, 'lift', 'pop', 5, -24, 2, 103),
  valentine: action('hearts', 'circle', 95, 'fade', 'swing', 11, -13, 4, 103),
  mothersday: action('petals', 'fade', 100, 'fade', 'fade', 5, -17, -2, 102),
  fathersday: action('bubbles', 'rise', 80, 'lift', 'stamp', -5, -15, 3, 103),
  school: action('notes', 'slide', 70, 'wipe', 'pop', 12, -21, -4, 102),
  grill: action('embers', 'rise', 75, 'lift', 'stamp', -6, -10, 2, 105),
  oktoberfest: action('checks', 'slide', 70, 'pop', 'swing', -9, -18, 4, 102),
  christmas: action('snow', 'fade', 100, 'fade', 'pop', 5, -12, 1, 104),
  easter: action('eggs', 'circle', 80, 'lift', 'pop', -11, -23, 4, 102),
  carnival: action('confetti', 'wipe', 60, 'pop', 'swing', 12, -18, -5, 104),
  halloween: action('bats', 'fade', 90, 'fade', 'stamp', -9, -20, 3, 103),
  summer: action('sunbeam', 'rise', 90, 'wipe', 'pop', 9, -10, 2, 104),
  spring: action('flowers', 'circle', 85, 'lift', 'fade', -7, -15, -3, 103),
  autumn: action('leaves', 'slide', 95, 'fade', 'swing', 10, -12, 2, 102)
});
export function actionTiming(look) {
  if (!Object.hasOwn(campaigns, look)) return;
  const {frames, transition, overlay} = campaigns[look];
  return {look, frames, transition, overlay};
}
const match = (layers, re) => layers.some(l => re.test(l.id));
export function campaignMotion(look, items, box, size, featured) {
  if (!Object.hasOwn(campaigns, look)) return;
  const recipe = campaigns[look];
  const {width: w, height: h} = size;
  const {x, y, tilt, zoom, caption, badge} = recipe;
  const still = {effect: 'still'};
  if (
    items.some(l => l.locked || l.type === 'qr') ||
    items.some(l => ['brand', 'logo', 'address', 'week', 'folio', 'number', 'title'].includes(l.id))
  )
    return still;
  if (items.some(l => l.type === 'chart')) return {effect: 'fade'};
  if (match(items, /^item\d+-price$/) && items.length > 2) return {effect: 'fade'};
  if (match(items, /^item\d+-(?:saving|discount)$/)) return {effect: badge};
  if (match(items, /^item\d+-(?:price|old|name|base|unit)$/)) return still;
  if (items.includes(featured)) {
    const clearance = Math.min(box.x, box.y, w - box.x - box.w, h - box.y - box.h);
    const unit = Math.min(w, h);
    if (clearance <= 0 || box.w > w * 0.86 || box.h > h * 0.87) {
      if (featured.fit !== 'contain' || box.y < 0.05 * h || box.h > h * 0.87 || items.length > 1)
        return still;
      return {
        effect: 'still',
        path: {...travelOptions, trip: 'back', points: [0, 0, 0, Math.round((13 * y * unit) / h)]}
      };
    }
    const amplitude = Math.min(1, clearance / (unit * 0.09));
    const dx = Math.round((10 * x * amplitude * unit) / w);
    const dy = Math.round((10 * y * amplitude * unit) / h);
    if (!dx && !dy) return still;
    const path = {
      ...travelOptions,
      trip: 'back',
      group: items.length > 1,
      spin: Math.round(tilt * amplitude),
      zoom: 100 + Math.round((zoom - 100) * amplitude),
      points: [0, 0, dx, dy]
    };
    return {effect: 'still', path};
  }
  if (items.some(l => l.type === 'text')) return {effect: caption};
  if (items.some(l => l.type === 'photo')) return {effect: 'fade'};
  return still;
}

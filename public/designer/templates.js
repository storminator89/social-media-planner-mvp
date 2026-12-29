import {defaultSize, designSize, formatFor} from '../workflows/design-formats.mjs';
import {createLayer, normalizeLayer, shorter, centerBox} from './layers.js';
import {marketTemplates, offerStyle, productSlots, makeCatalog, readProduct, setReference} from './offers.js';
import {priceTemplates} from './templates-prices.js';
import {setShopLogo, weeklyPage} from './market.js';
import {shopTemplates} from './templates-shop.js';
import {editorialTemplates} from './templates-editorial.js';
import {businessTemplates} from './templates-business.js';
import {typeTemplates} from './templates-type.js';

const all = [
  ...marketTemplates,
  ...priceTemplates,
  ...typeTemplates,
  ...shopTemplates,
  ...editorialTemplates,
  ...businessTemplates
];
const featured = [
  'offers-ernte-4',
  'pick',
  'sprint',
  'voice',
  'escape',
  'offers-knall-4',
  'workshop',
  'cafe',
  'job',
  'offers-lokal-3',
  'spring',
  'basket',
  'signal',
  'tips',
  'offers-korn-3',
  'brunch',
  'avocado',
  'testimonial',
  'quiet',
  'studio',
  'goal',
  'go',
  'festival',
  'bloom-note',
  'change',
  'open',
  'recap',
  'travel',
  'live',
  'sale',
  'headline',
  'quiz',
  'brief',
  'demo',
  'stamp',
  'breakfast',
  'kiln',
  'checklist'
];
featured.splice(3, 0, 'limone');
featured.splice(7, 0, 'fete', 'blooms');
featured.splice(14, 0, 'offers-korn-4', 'release', 'dip', 'race');
featured.splice(23, 0, 'soft-launch', 'vinyl', 'offers-lokal-4');
const priority = t => (featured.includes(t.id) ? featured.indexOf(t.id) : featured.length);
export const templates = Object.freeze(all.sort((a, b) => priority(a) - priority(b)));
export const categories = Object.freeze([...new Set(templates.map(t => t.category))]);
export const templateById = id => templates.find(t => t.id === id);
export function blankPage() {
  return {template: 'blank', background: '#ffffff', layers: [], alt: ''};
}
export function newDesign(item, size = defaultSize(), source) {
  const page = item ? item.create(size) : blankPage();
  if (source) {
    const hero = page.layers.find(l => l.type === 'photo' && l.id !== 'logo');
    if (hero) hero.source = 'media:' + source.id;
    else {
      const k = shorter(size) * 0.7;
      const frame = item ? centerBox(size, k, k) : {x: 0, y: 0, w: size.width, h: size.height};
      page.layers.unshift(
        createLayer('photo', frame, {source: 'media:' + source.id, fit: item ? 'contain' : 'cover'})
      );
    }
    page.alt = source.alt?.slice(0, 500) || '';
  }
  return {schema: 1, name: item?.name || 'Mein Design', size: designSize(size), pages: [page]};
}
function layoutFor(page, size) {
  const market = offerStyle(page.template);
  if (market) {
    const products = productSlots(page).map(slot => readProduct(page, slot));
    if (!products.length) return;
    const logo = page.layers.find(l => l.id === 'logo')?.source;
    // Include generated elements in both reference layouts. Otherwise the
    // page counter keeps a freeform position outside a story's safe area.
    const total = page.layers.some(l => l.id === 'number') ? 2 : 1;
    return makeCatalog(size, {...market, products, logo, total});
  }
  const layout = templateById(page.template)?.create(size);
  if (layout) {
    for (const slot of productSlots(layout)) {
      setReference(layout, slot, readProduct(page, slot).reference);
    }
  }
  const logo = page.layers.find(l => l.id === 'logo' && l.type === 'photo')?.source;
  if (layout && logo && weeklyPage(layout)) setShopLogo(layout, size, logo);
  return layout;
}

function freeFit(layer, from, to) {
  const scale = Math.min(to.width / from.width, to.height / from.height);
  const x = ((layer.x + layer.w / 2) / from.width) * to.width;
  const y = ((layer.y + layer.h / 2) / from.height) * to.height;
  const bg = layer.type !== 'text' && layer.w >= from.width * 0.995 && layer.h >= from.height * 0.995;
  const w = bg ? to.width : layer.w * scale,
    h = bg ? to.height : layer.h * scale;
  return normalizeLayer({
    ...layer,
    x: x - w / 2,
    y: y - h / 2,
    w,
    h,
    ...(layer.type === 'text' ? {size: layer.size * scale} : {})
  });
}
export function adaptPage(page, from, to) {
  const before = layoutFor(page, from),
    after = layoutFor(page, to);
  const layers = page.layers.map(item => {
    const a = before?.layers.find(l => l.id === item.id),
      b = after?.layers.find(l => l.id === item.id);
    if (!a || !b) return freeFit(item, from, to);
    const sx = b.w / a.w,
      sy = b.h / a.h;
    const layer = {
      ...item,
      x: b.x + (item.x - a.x) * sx,
      y: b.y + (item.y - a.y) * sy,
      w: item.w * sx,
      h: item.h * sy,
      angle: item.angle + b.angle - a.angle
    };
    if (item.type === 'text' && a.type === 'text' && b.type === 'text') {
      layer.size = (item.size * b.size) / a.size;
      if (item.align === a.align) layer.align = b.align;
    }
    if (item.opacity === a.opacity) layer.opacity = b.opacity;
    if (item.radius === a.radius && b.radius !== undefined) layer.radius = b.radius;
    return normalizeLayer(layer);
  });
  return {...page, layers};
}
export function resizeDesign(data, size) {
  if (!formatFor(size)) throw Error('Diese Bildgröße ist nicht verfügbar.');
  return {...data, size: designSize(size), pages: data.pages.map(p => adaptPage(p, data.size, size))};
}

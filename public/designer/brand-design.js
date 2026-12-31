import {inspectDesign} from '../workflows/design-model.mjs';
import {brandPair, currentStyle, styledPage} from './style-engine.js';
import {createLayer, uid, clamp, round, outerBounds} from './layers.js';
import {
  weeklyPage,
  setShopLogo,
  setLogoMatte,
  marketFonts,
  shopInfo,
  storeColors,
  setMarketFonts
} from './market.js';
import {updateField} from './offers.js';

const editable = l => l && !l.hidden && !l.locked && l.opacity > 0;
const existing = page => page.layers.find(l => l.id === 'brand-logo' || l.id === 'logo');
const preferred = (page, key) => page.layers.find(l => l.id === key && l.type === 'text');
const fallback = {title: 'fraunces', name: 'sans', price: 'black'};
export function freshBrand(page) {
  const prior = page && shopInfo(page);
  const logo = page && existing(page);
  const weekly = page && weeklyPage(page);
  const style = page && currentStyle(page);
  const colors = !style
    ? ['#163e36', '#ffaf66', '#ffefd7', '#74352e']
    : weekly
      ? prior.colors
      : [...new Set([style.colors[0], style.colors[2], style.colors[1], ...style.colors.slice(3)])];
  const data = {
    id: uid(),
    brand:
      prior?.brand
        .replace(/[\u0000-\u001f\u007f]+/g, ' ')
        .trim()
        .slice(0, 140)
        .toWellFormed() || '',
    address:
      prior?.address
        .replace(/[\u0000-\u001f\u007f]+/g, ' ')
        .trim()
        .slice(0, 140)
        .toWellFormed() || '',
    logo: logo?.type === 'photo' && editable(logo) && logo.source.startsWith('media:') ? logo.source : '',
    variants: [],
    colors,
    fonts: weekly
      ? marketFonts(page)
      : style
        ? {
            title: style.fonts[0],
            name: style.fonts[1] || style.fonts[0],
            price: page.style?.fonts[2] || style.fonts[0]
          }
        : {...fallback}
  };
  if (data.logo && logo.matte) data.matte = logo.matte;
  return data;
}
export function brandOptions(doc, kit) {
  return {
    all: doc.pages.length > 1,
    colors: !!kit.colors.length,
    fonts: !!kit.fonts,
    details: doc.pages.some(p => ['brand', 'address'].some(key => editable(preferred(p, key)))),
    logo: !!kit.logo,
    picture: kit.logo,
    matte: kit.matte || '',
    anchor: 'auto',
    scale: 18
  };
}
export function withBrand(market, kit, active) {
  const kits = market.kits || [];
  const slot = kits.findIndex(k => k.id === kit.id);
  const next = slot < 0 ? [...kits, kit] : kits.map(k => (k.id === kit.id ? kit : k));
  return {kits: next, active: active ? kit.id : market.active === kit.id ? null : (market.active ?? null)};
}
export function withoutBrand(market, id) {
  return {kits: market.kits.filter(k => k.id !== id), active: market.active === id ? null : market.active};
}
// Make an inline space next to a wide brand field. If that field
// isn't available, prefer a corner with the least text or artwork.
function logoBox(page, size, settings, prior, brand) {
  const {width: w, height: h} = size,
    short = Math.min(w, h);
  const margin = short * 0.045;
  function anchored(index, scale) {
    const span = (short * clamp(scale, 7, 40)) / 100;
    return {
      x: margin + ((w - 2 * margin - span) * (index % 3)) / 2,
      y: margin + ((h - 2 * margin - span) * Math.floor(index / 3)) / 2,
      w: span,
      h: span
    };
  }
  if (settings.anchor !== 'auto') return anchored(settings.anchor, settings.scale);
  if (prior) return prior;
  if (editable(brand) && !brand.angle && brand.w > short * 0.32 && brand.h > short * 0.022) {
    const span = Math.min(brand.h, brand.w * 0.21, short * 0.134);
    const space = span + short * 0.014;
    const rect = {x: brand.x, y: brand.y + (brand.h - span) * 0.5, w: span, h: span};
    brand.x = round(brand.x + space);
    brand.w = round(brand.w - space);
    return rect;
  }
  const obstacles = page.layers
    .filter(l => !l.hidden && l.opacity && l.type !== 'blank')
    .map(l => ({
      box: outerBounds(l),
      weight: l.type === 'text' || l.type === 'qr' || l.type === 'chart' ? 80 : l.type === 'photo' ? 1 : 0.45
    }));
  let best = Infinity,
    box;
  for (const scale of [18, 14, 10]) {
    for (const anchor of [2, 0, 8, 6, 5, 3, 7, 1, 4]) {
      const a = anchored(anchor, scale);
      let cost = (18 - scale) / 80;
      for (const {box: b, weight} of obstacles) {
        const dx = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x));
        const dy = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
        cost += (weight * dx * dy) / (a.w * a.h);
      }
      if (cost < best) {
        box = a;
        best = cost;
      }
    }
  }
  return box;
}
// Weekly offers reserve a logo slot in the header. A free design uses
// the same dedicated ID each time so switching brands never stacks logos.
function addLogo(page, size, settings) {
  const {picture, matte} = settings;
  const prior = existing(page);
  if (prior && !editable(prior)) return;
  const brand = preferred(page, 'brand');
  if (weeklyPage(page) && (!prior || prior.id === 'logo')) {
    if (!editable(brand) && prior?.type !== 'photo') return;
    if (!brand) return;
    setShopLogo(page, size, picture);
    setLogoMatte(page, matte);
    return;
  }
  if (prior && prior.type !== 'photo') return;
  const box = logoBox(page, size, settings, prior, brand);
  const logo =
    prior ||
    createLayer('photo', box, {id: 'brand-logo', label: 'Markenlogo', fit: 'contain', source: picture});
  logo.source = picture;
  if (prior && prior.id === 'brand-logo' && settings.move)
    Object.assign(logo, {x: round(box.x), y: round(box.y), w: round(box.w), h: round(box.h)});
  if (matte) logo.matte = matte;
  else delete logo.matte;
  if (!prior) page.layers.push(logo);
}
export function brandedPage(original, size, kit, settings) {
  const spec = brandPair(kit);
  const colors = !!kit.colors.length && settings.colors;
  const fonts = kit.fonts && settings.fonts;
  const page =
    spec && (colors || fonts)
      ? styledPage(original, spec, colors ? (fonts ? 'both' : 'colors') : 'fonts')
      : structuredClone(original);
  if (weeklyPage(page)) {
    if (colors) storeColors(page, kit.colors);
    if (fonts) setMarketFonts(page, kit.fonts);
  }
  if (settings.details) {
    for (const role of ['brand', 'address'])
      if (editable(preferred(page, role))) updateField(page, role, kit[role]);
  }
  if (settings.logo && settings.picture) addLogo(page, size, settings);
  // A shop palette can otherwise affect locked price tags or invisible
  // source layers. Restore them by identity, not by their z-order.
  for (const l of original.layers)
    if (!editable(l)) {
      const i = page.layers.findIndex(current => current.id === l.id);
      if (i >= 0) page.layers[i] = structuredClone(l);
    }
  return page;
}
export function brandSession(s) {
  const index = s.index,
    doc = structuredClone(s.data);
  const initial = JSON.stringify(doc);
  function preview(kit, settings) {
    const pages = doc.pages.map((p, i) =>
      settings.all || i === index ? brandedPage(p, doc.size, kit, settings) : p
    );
    const plan = {...doc, pages};
    inspectDesign(plan);
    return plan;
  }
  function apply(plan) {
    if (index !== s.index || initial !== JSON.stringify(s.data))
      throw Error('Das Design wurde geändert. Bitte öffne die Marke erneut.');
    inspectDesign(plan);
    return s.change(
      data => {
        data.pages = structuredClone(plan.pages);
      },
      {event: 'all-styles'}
    );
  }
  return {doc, index, preview, apply};
}

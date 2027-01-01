import {printLayers} from './illustration-reflow.js';
import {rebuildDetails} from './switch-details.js';
import {featureFrame} from './feature-layout.js';
import {briefFrame} from './brief-layout.js';
import {designLimits} from '../workflows/design-model.mjs';
import {mockupPage, currentMockup, readPrint} from './mockup-model.js';
import {panoramaTemplates} from './templates-panorama.js';
import {letterTemplates} from './templates-lettering.js';
import {tableTemplates} from './templates-tables.js';
import {chartTemplates} from './templates-charts.js';
import {codeTemplates} from './templates-qr.js';
import {photoTemplates} from './templates-textures.js';
import {defaultSize, designSize, formatFor} from '../workflows/design-formats.mjs';
import {createLayer, normalizeLayer, shorter, centerBox, union, scaleItems} from './layers.js';
import {
  marketTemplates,
  seasonalCirculars,
  offerStyle,
  productSlots,
  makeCatalog,
  readProduct,
  setReference,
  replaceSource
} from './offers.js';
import {priceTemplates} from './templates-prices.js';
import {setShopLogo, weeklyPage} from './market.js';
import {shopTemplates} from './templates-shop.js';
import {editorialTemplates} from './templates-editorial.js';
import {businessTemplates} from './templates-business.js';
import {typeTemplates} from './templates-type.js';
import {gridBox} from './grids.js';
import {seriesTemplates} from './templates-series.js';
import {storyTemplates} from './templates-stories.js';
import {campaignTemplates} from './templates-campaigns.js';
import {studioTemplates} from './templates-studio.js';
import {seasonSales} from './templates-season-sales.js';
import {seasonEvents} from './templates-season-events.js';
import {seasonStories} from './templates-season-stories.js';
import {seasonSeries} from './templates-season-series.js';
import {changeText} from './text.js';
import {editionPosters} from './edition-posters.js';
import {editionOffers} from './edition-offers.js';
import {editionLaunches} from './edition-launch.js';
import {editionSeries} from './edition-series.js';
import {freeObjects} from './freistil-objects.js';
import {freePosters} from './freistil-posters.js';
import {freeSeries} from './freistil-series.js';
import {
  illustrationTemplates,
  printTemplate,
  printPhoto,
  printVariant,
  photoTemplate
} from './illustration-templates.js';
import {themeStories} from './themen-stories.js';
import {themeObjects} from './themen-objects.js';
import {themeProducts} from './themen-products.js';
import {reframeStockPhoto} from './photo-focus.js';
import {photoStories} from './photo-stories.js';
import {photoOffers} from './photo-offers.js';

import {aiCarousels} from './ai-carousels.js';
import {aiTemplates, legacyAiLayout} from './ai-templates.js';

const all = [
  ...aiCarousels,
  ...aiTemplates,
  ...marketTemplates,
  ...photoStories,
  ...photoOffers,
  ...editionPosters,
  ...editionOffers,
  ...editionLaunches,
  ...editionSeries,
  ...freeObjects,
  ...freePosters,
  ...freeSeries,
  ...themeStories,
  ...themeObjects,
  ...themeProducts,
  ...illustrationTemplates,
  ...seasonalCirculars,
  ...seasonSales,
  ...seasonEvents,
  ...seasonStories,
  ...seasonSeries,
  ...campaignTemplates,
  ...panoramaTemplates,
  ...studioTemplates,
  ...photoTemplates,
  ...letterTemplates,
  ...codeTemplates,
  ...tableTemplates,
  ...chartTemplates,
  ...storyTemplates,
  ...seriesTemplates,
  ...priceTemplates,
  ...typeTemplates,
  ...shopTemplates,
  ...editorialTemplates,
  ...businessTemplates
];
const featured = [
  'motiv-bowlroll',
  'foto-kaffeezeit',
  'motiv-silkface',
  'foto-wochenkorb',
  'motiv-berrybasket',
  'thema-look',
  'foto-radmacher',
  'thema-ramen',
  'freistil-wau',
  'foto-markttag',
  'motiv-bookforest',
  'thema-camp',
  'foto-laufrunde',
  'motiv-swanpair',
  'motiv-catvinyl',
  'ki-release-1',
  'ki-dispatch-3',
  'ki-compare-4',
  'thema-beat',
  'thema-cart',
  'foto-backstube',
  'thema-clay',
  'motiv-sailday',
  'motiv-skyroof',
  'motiv-snowbird',
  'thema-tennis',
  'thema-berry',
  'motiv-tacotime',
  'foto-projektteam',
  'foto-wochenblatt',
  'freistil-flora',
  'freistil-pomodoro',
  'freistil-sprung',
  'motiv-rocketduck',
  'motiv-greenshop',
  'motiv-discoball',
  'motiv-cafetower',
  'thema-tokyo',
  'thema-club',
  'thema-skin',
  'foto-pilzpasta',
  'thema-ball',
  'offers-ernte-4',
  'edition-run',
  'motiv-racingwheel',
  'motiv-pixelhouse',
  'motiv-robopal',
  'motiv-citrusbird',
  'thema-cloud',
  'thema-wind',
  'thema-bee',
  'thema-smash',
  'freistil-pool',
  'edition-peach',
  'freistil-kino',
  'freistil-bunt',
  'edition-bloom',
  'freistil-tape',
  'freistil-festa',
  'freistil-kiosk',
  'freistil-matinee',
  'freistil-eis',
  'pano-rail',
  'edition-knot',
  'edition-week',
  'edition-pasta',
  'blackfriday-offer',
  'edition-sole',
  'scoop',
  'edition-rouge',
  'edition-deli',
  'weekend',
  'edition-notes',
  'edition-matcha',
  'smash',
  'mothersday-event',
  'christmas-event',
  'edition-fig',
  'mask-coast',
  'edition-bake',
  'typepath-farm',
  'carnival-event',
  'offers-school-4',
  'newyear-event',
  'edition-squad',
  'pano-berries',
  'edition-lab',
  'edition-market',
  'chart-scoop',
  'sun-oil',
  'qr-menu',
  'open-mic',
  'team',
  'grill-story',
  'valentine-event',
  'easter-offer',
  'offers-spring-4',
  'pick',
  'pano-pastry',
  'table-lunch',
  'typepath-race',
  'morning',
  'oktoberfest-offer',
  'postcards',
  'qr-market',
  'fathersday-series',
  'halloween-story',
  'summer-event',
  'sonic',
  'pink-shake',
  'seaside',
  'fruit-pick',
  'afterfive',
  'zest',
  'spring-offer',
  'offers-christmas-4',
  'autumn-series',
  'table-market',
  'ruby',
  'recipe',
  'sprint',
  'shop-series',
  'mask-garden',
  'voice',
  'artisan',
  'better-photos',
  'summer-club',
  'chart-calendar',
  'trunk-show',
  'golden',
  'earth',
  'fete',
  'offers-knall-4',
  'limone',
  'workday',
  'tagliatelle',
  'paper-note',
  'opening',
  'poll',
  'escape',
  'workshop',
  'cafe',
  'job',
  'offers-lokal-3',
  'spring',
  'blooms',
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
  'offers-korn-4',
  'release',
  'dip',
  'race',
  'festival',
  'bloom-note',
  'change',
  'open',
  'recap',
  'travel',
  'live',
  'sale',
  'soft-launch',
  'vinyl',
  'offers-lokal-4',
  'headline',
  'quiz',
  'brief',
  'demo',
  'stamp',
  'breakfast',
  'kiln',
  'checklist'
];
const priority = t => (featured.includes(t.id) ? featured.indexOf(t.id) : featured.length);
export const templates = Object.freeze(all.sort((a, b) => priority(a) - priority(b)));
export const categories = Object.freeze([...new Set(templates.map(t => t.category))]);
const pagesById = new Map(templates.flatMap(t => [t, ...(t.slides || [])]).map(t => [t.id, t]));
for (const item of aiTemplates) pagesById.set(item.pageId, item);
export const templateById = id => pagesById.get(id) || printTemplate(id);
export function updatePageNumbers(pages) {
  for (const [i, page] of pages.entries()) {
    const series =
      page.template?.startsWith('brief-') ||
      page.template?.startsWith('ki-karussell-') ||
      page.template?.startsWith('feature-') ||
      ['Karussell', 'Panorama', 'Edition', 'Freistil', 'Themen', 'Fotografie'].includes(
        templateById(page.template)?.category
      );
    if (!series && !page.template?.startsWith('offers-')) continue;
    const pad = n => String(n).padStart(2, '0');
    for (const item of page.layers) {
      if (item.type !== 'text' || item.locked) continue;
      if (item.id === 'number' && /^\d+ \/ \d+$/.test(item.text))
        changeText(item, i + 1 + ' / ' + pages.length);
      if (series && item.id === 'folio' && /^\d{2}  \/  \d{2}$/.test(item.text))
        changeText(item, pad(i + 1) + '  /  ' + pad(pages.length));
    }
  }
}
export function blankPage() {
  return {template: 'blank', background: '#ffffff', layers: [], alt: ''};
}
export function newDesign(item, size = defaultSize(), source) {
  const page = item ? item.create(size) : blankPage();
  if (source) {
    const hero = page.layers.find(l => l.type === 'photo' && l.id !== 'logo');
    const mask = page.layers.find(l => l.photoFill);
    if (hero && item?.category === 'Fotografie') replaceSource(hero, 'media:' + source.id);
    else if (hero) hero.source = 'media:' + source.id;
    else if (mask) {
      const first = mask.photoFill.source;
      for (const layer of page.layers)
        if (layer.photoFill?.source === first) layer.photoFill.source = 'media:' + source.id;
    } else {
      const k = shorter(size) * 0.7;
      const frame = item ? centerBox(size, k, k) : {x: 0, y: 0, w: size.width, h: size.height};
      page.layers.unshift(
        createLayer('photo', frame, {source: 'media:' + source.id, fit: item ? 'contain' : 'cover'})
      );
    }
    page.alt = source.alt?.slice(0, 500) || '';
  }
  const pages = [page, ...(item?.slides || []).map(slide => slide.create(size))];
  if (source) {
    const linked = page.layers.find(
      l => l.type === 'photo' && l.panorama?.part === 0 && l.source === 'media:' + source.id
    );
    if (linked)
      for (const [index, p] of pages.entries()) {
        const match = p.layers.find(
          l => l.id === linked.id && l.panorama?.part === index && l.panorama.count === linked.panorama.count
        );
        if (match) match.source = linked.source;
      }
  }
  return {schema: 1, name: item?.name || 'Mein Design', size: designSize(size), pages};
}
export function layoutFor(page, size) {
  const brief = briefFrame(page, size) || featureFrame(page, size);
  if (brief) return rebuildDetails(page, brief);
  const mock = currentMockup(page);
  if (mock) return mockupPage(size, mock.key, mock.print.source, readPrint(mock.print));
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
  const photo = printPhoto(page);
  const preset = photo
    ? photoTemplate(printVariant(page.template, page), photo.source)
    : typeof page.template === 'string' && page.template.startsWith('motiv-')
      ? printTemplate(page.template, page)
      : legacyAiLayout(page.template) || templateById(page.template);
  const layout = preset?.create(size);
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
  const stretch = bg || (layer.panorama && layer.w >= from.width * 0.995 && Math.abs(layer.x) < 0.1);
  const w = stretch ? to.width : layer.w * scale,
    h = bg ? to.height : stretch ? (layer.h * to.height) / from.height : layer.h * scale;
  return normalizeLayer({
    ...layer,
    x: x - w / 2,
    y: y - h / 2,
    w,
    h,
    ...(layer.type === 'text' ? {size: layer.size * scale} : {})
  });
}
export function adaptPage(page, from, to, capacity = designLimits.layers) {
  const before = layoutFor(page, from),
    after = layoutFor(page, to);
  // A freely composed group is one object for reflow. Positioning each of
  // its members as a fraction of the canvas would tear logos and badges apart.
  const situated = new Map();
  const freeGroups = new Map();
  for (const l of page.layers)
    if (l.group) {
      if (!freeGroups.has(l.group)) freeGroups.set(l.group, []);
      freeGroups.get(l.group).push(l);
    }
  for (const group of freeGroups.values()) {
    if (group.length < 2 || group.some(l => l.grid || l.panorama || before?.layers.some(m => m.id === l.id)))
      continue;
    const rect = union(group);
    const scale = Math.min(to.width / from.width, to.height / from.height);
    const w = rect.w * scale,
      h = rect.h * scale;
    const end = {
      x: ((rect.x + rect.w / 2) * to.width) / from.width - w / 2,
      y: ((rect.y + rect.h / 2) * to.height) / from.height - h / 2,
      w,
      h
    };
    for (const layer of scaleItems(group, rect, end)) situated.set(layer.id, layer);
  }
  const layers = page.layers.map(item => {
    if (situated.has(item.id)) return situated.get(item.id);
    const a = item.grid ? gridBox(item.grid, from) : before?.layers.find(l => l.id === item.id),
      b = item.grid ? gridBox(item.grid, to) : after?.layers.find(l => l.id === item.id);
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
    // The safe crop can move from a vertical shot to a wide banner. Carry
    // art direction across only while the original photo and framing match.
    if (
      item.type === 'photo' &&
      a.type === 'photo' &&
      b.type === 'photo' &&
      item.source === a.source &&
      a.source === b.source &&
      item.source.startsWith('art:') &&
      !item.panorama &&
      !item.projection &&
      !item.tilt &&
      ['panX', 'panY', 'zoom', 'fit', 'flip'].every(k => item[k] === a[k])
    ) {
      layer.panX = b.panX;
      layer.panY = b.panY;
      layer.zoom = b.zoom;
      layer.fit = b.fit;
    } else if (item.type === 'photo') reframeStockPhoto(item, layer);
    if (a.gradient && b.gradient && JSON.stringify(item.gradient) === JSON.stringify(a.gradient))
      layer.gradient = structuredClone(b.gradient);
    if (item.type === 'photo' && item.shadeAngle === a.shadeAngle && b.shadeAngle !== undefined)
      layer.shadeAngle = b.shadeAngle;
    if (item.type === 'photo' && item.shadeDepth === a.shadeDepth && b.shadeDepth !== undefined)
      layer.shadeDepth = b.shadeDepth;
    if (item.radius === a.radius && b.radius !== undefined) layer.radius = b.radius;
    return normalizeLayer(layer);
  });
  if (after?.template?.startsWith('motiv-') && before)
    return {...page, layers: printLayers(page, before, after, layers, capacity)};
  if (after?.template === 'mockup') {
    const matte = after.layers.find(l => l.id === 'mockup-matte');
    const i = layers.findIndex(l => l.id === 'mockup-matte');
    if (i === -1 && matte && layers.length < designLimits.layers) layers.unshift(matte);
    if (i >= 0 && !matte && before?.layers.some(l => l.id === 'mockup-matte')) layers.splice(i, 1);
  }
  return {...page, layers};
}
export function resizeDesign(data, size) {
  if (!formatFor(size)) throw Error('Diese Bildgröße ist nicht verfügbar.');
  let spare = designLimits.total - data.pages.reduce((n, p) => n + p.layers.length, 0);
  const pages = data.pages.map(page => {
    const capacity = Math.min(designLimits.layers, page.layers.length + spare);
    const next = adaptPage(page, data.size, size, capacity);
    spare += page.layers.length - next.layers.length;
    return next;
  });
  return {...data, size: designSize(size), pages};
}

import {reframeStockPhoto} from './photo-focus.js';
import {sceneSource, previewScene} from './switch-scene.js';
import {subjectSource, replaceSubject} from './switch-subject.js';
import {printVariant, printChoices, printPhoto} from './illustration-templates.js';
import {printContent, printReflow} from './switch-illustration.js';
import {layoutFor} from './templates.js';
import {productPage} from './market.js';
import {designLimits, inspectDesign} from '../workflows/design-model.mjs';
import {articleChoices, articleFields, articleReflow} from './switch-copy.js';
import {marketChoices, marketReflow, retailerFields} from './switch-market.js';

function protectedFrame(page) {
  return (
    page.template === 'mockup' ||
    page.layers.some(l => l.surface || l.projection || l.grid || l.panorama || l.photoFill)
  );
}
export function canSwitchLayout(page) {
  if (!page?.layers?.length || protectedFrame(page)) return false;
  const photo = printPhoto(page);
  if (photo && (photo.hidden || photo.locked || !photo.opacity)) return false;
  if (productPage(page)) return !!retailerFields(page);
  return page.layers.some(
    l =>
      l.type === 'text' &&
      !l.hidden &&
      !l.locked &&
      l.opacity > 0 &&
      l.text.trim() &&
      !['brand', 'folio'].includes(l.id)
  );
}

function originalExtras(page, base, members) {
  const assigned = new Set(members);
  const retained = page.layers.filter(l => {
    if (assigned.has(l)) return false;
    if (!base?.has(l.id) || l.locked || l.hidden || l.label || l.type !== 'shape') return true;
    const seed = base.get(l.id);
    return l.shape !== seed.shape || l.shape === 'ink' || l.shape === 'vector';
  });
  // Keep user drawings in their original stacking order. Background layers
  // stay behind the layout, annotations and logos on top.
  const split = page.layers.findIndex(l => assigned.has(l) && ['photo', 'text'].includes(l.type));
  return {retained, behind: new Set(page.layers.slice(0, split))};
}
export function layoutSource(doc, index) {
  const {size, pages} = doc,
    page = pages[index];
  if (!canSwitchLayout(page)) return null;
  const seed = layoutFor(page, size);
  const base = seed && new Map(seed.layers.map(l => [l.id, l]));
  const variant = printVariant(page.template, page);
  if (variant && base) {
    const print = printContent(page, base);
    const {retained, behind} = originalExtras(page, base, print.members);
    return {
      page,
      size,
      index,
      count: pages.length,
      retained,
      behind,
      print,
      ...(variant.retail ? {sales: retailerFields(page)} : {article: articleFields(page, base)}),
      choices: printChoices(variant, print.photo?.source)
    };
  }
  let article, sales, choices;
  if (productPage(page)) {
    sales = retailerFields(page);
    const {singles, grid} = marketChoices(size);
    const single = sales.entries.length === 1 && sales.entries[0].source;
    choices = single ? [...singles, ...grid] : grid;
  } else {
    article = articleFields(page, base);
    if (!article) return null;
    choices = articleChoices(article, size);
  }
  const {retained, behind} = originalExtras(page, base, (sales || article).members);
  return {page, size, index, count: pages.length, retained, behind, article, sales, choices};
}
const photoSettings = [
  'source',
  'brightness',
  'saturation',
  'contrast',
  'recolor',
  'flip',
  'flipY',
  'panX',
  'panY',
  'zoom',
  'tilt',
  'temperature',
  'hue',
  'vignette',
  'blur',
  'duoLow',
  'duoHigh',
  'duoMix',
  'filter',
  'intensity',
  'matte'
];
function transfer(from, to, options) {
  const keys = ['motion', 'label', 'opacity', 'blend'];
  if (from.type === 'photo') keys.push(...photoSettings);
  if (from.type === 'text') {
    if (to.text === from.text) keys.push('marks');
    if (options.fonts) {
      keys.push('font', 'weight', 'bold', 'italic');
      if (!Object.hasOwn(from, 'weight')) delete to.weight;
    }
  }
  // Never expose intentionally hidden content just because the template changed.
  if (from.hidden) to.hidden = true;
  for (const key of keys) if (Object.hasOwn(from, key)) to[key] = structuredClone(from[key]);
  if (from.type === 'photo' && to.type === 'photo') reframeStockPhoto(from, to);
}
function availableId(name, used) {
  let id = name,
    n = 0;
  while (used.has(id)) id = 'extra-' + ++n + '-' + name.slice(0, 80);
  used.add(id);
  return id;
}
function restoreExtras(result, source) {
  const {page, retained, behind} = source;
  const ids = new Set(result.layers.map(l => l.id)),
    groups = new Set(result.layers.map(l => l.group));
  const matched = new Map();
  const bottom = [],
    top = [];
  for (const item of retained) {
    const copy = structuredClone(item);
    copy.id = availableId(copy.id, ids);
    if (copy.group) {
      if (!matched.has(copy.group)) matched.set(copy.group, availableId(copy.group, groups));
      copy.group = matched.get(copy.group);
    }
    (behind.has(item) ? bottom : top).push(copy);
  }
  result.layers = [...bottom, ...result.layers, ...top];
  if (result.layers.length > designLimits.layers) throw Error('Zu viele Ebenen für diese Variante.');
  result.alt = page.alt;
  if (page.motion) result.motion = structuredClone(page.motion);
  if (page.guides) result.guides = structuredClone(page.guides);
}

export function switchPage(source, id, options = {}) {
  const choice = source?.choices.find(c => c.id === id);
  if (!choice) throw Error('Bitte ein passendes Layout wählen.');
  if (source.scene) return {page: previewScene(source.page, id), additional: 0};
  if (source.subject) {
    const page = replaceSubject(source, choice, options);
    inspectDesign({schema: 1, name: 'Motiv', size: source.size, pages: [page]});
    return {page, additional: 0};
  }
  const {page, pairs} = source.print
    ? printReflow(source, choice, options)
    : source.sales
      ? marketReflow(source, choice, options)
      : articleReflow(source, choice, options);
  for (const [from, to] of pairs) transfer(from, to, options);
  restoreExtras(page, source);
  inspectDesign({schema: 1, name: 'Layout', size: source.size, pages: [page]});
  return {page, additional: source.retained.length};
}

// Do not mutate documents while comparing variants. Use exactly the pages
// that were validated and previewed for one undo step or a private copy.
export function layoutSession(doc, index, subject = false, picked = '') {
  const image = subject && (picked || printPhoto(doc.pages[index])?.source);
  const sources = doc.pages.map((_, i) => (subject ? subjectSource(doc, i, image) : layoutSource(doc, i)));
  return comparisonSession(doc, index, sources);
}

export function sceneSession(doc, index) {
  const sources = doc.pages.map((page, i) => sceneSource(doc, i, printVariant(page.template)?.retail));
  return comparisonSession(doc, index, sources);
}

function comparisonSession(doc, index, sources) {
  const active = sources[index];
  if (!active?.choices.length) return;
  const ids = new Map(sources.filter(Boolean).flatMap(s => s.choices.map(c => [c.id, c])));
  const matching = id => sources.flatMap((s, i) => (s?.choices.some(c => c.id === id) ? [i] : []));
  function render(id, all, options) {
    if (!active.choices.some(c => c.id === id)) throw Error('Bitte ein Layout wählen.');
    const selected = all ? matching(id) : [index];
    const pages = structuredClone(doc.pages);
    const checks = [];
    for (const i of selected) {
      const result = switchPage(sources[i], id, options);
      pages[i] = result.page;
      checks.push({index: i, additional: result.additional});
    }
    const data = {...doc, pages};
    inspectDesign(data);
    return {data, checks, selected, layout: ids.get(id)};
  }
  return {active, matching, render, at: i => sources[i]};
}

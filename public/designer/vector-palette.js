import {printVariant} from './illustration-templates.js';
import {union, artKey} from './layers.js';
import {illustrations} from './illustration-index.js';
import {styleCatalog} from './style-catalog.js';
import {brandPair} from './style-engine.js';
import {esc, icon, btn, small} from './ui.js';
import {tintable, vectorInks} from './vector-inks.js';

// Only use matching parts from this page's template. Copies, imported
// SVGs and the user's logo are separate selections with their own colors.
export function printParts(page) {
  const subject = printVariant(page.template)?.subject;
  if (!subject) return [];
  const ids = new Set(subject.labels.map((_, i) => 'art-' + subject.id + '-' + i));
  return page.layers.filter(item => ids.has(item.id) && item.shape === 'vector');
}
export function inkPanelBack(s) {
  const items = s.selected;
  const parts = printParts(s.page);
  if (!tintable(items) || parts.length !== items.length || !parts.every(item => items.includes(item)))
    return '';
  const variant = printVariant(s.page.template);
  if (!variant) return '';
  return btn(
    'panel',
    'chevron-left',
    variant.retail ? 'Angebote' : 'Inhalte',
    'gd-plain',
    variant.retail ? 'offers' : 'quick'
  );
}
export function selectIllustration(ctx) {
  const items = printParts(ctx.s.page);
  if (!tintable(items)) return;
  ctx.s.select(items.map(l => l.id));
  ctx.selectPanel('adjust');
}
export function artPreview(thumbs, canvas, items, size, max = 256) {
  const {x, y, w, h} = union(items);
  const side = Math.max(1, w, h) * 1.15;
  thumbs.add(canvas, () => ({background: 'transparent', layers: items}), size, max, {
    x: x + (w - side) / 2,
    y: y + (h - side) / 2,
    width: side,
    height: side
  });
}
const originals = new Map();
export function stockInks(items) {
  const keys = items.map(artKey);
  const id = keys[0]?.split('-')[1];
  if (!id || !keys.every(key => key.startsWith('art-' + id + '-'))) return;
  if (!originals.has(id)) {
    const subject = illustrations.find(entry => entry.id === id);
    if (!subject) return;
    originals.set(
      id,
      new Map(JSON.parse(subject.drawing).map(([color], i) => ['art-' + id + '-' + i, color]))
    );
  }
  const master = originals.get(id);
  if (keys.every(key => master.has(key))) return keys.map(key => master.get(key));
}
function inksFor(ctx, items) {
  const {page} = ctx.s;
  const stock = stockInks(items);
  if (stock) return stock;
  // Imported shapes get their starting palette for this selection,
  // isolated even from a duplicated page with the same layer IDs.
  const key = JSON.stringify(items.map(item => item.id));
  if (ctx.inkSource?.page !== page || ctx.inkSource.key !== key)
    ctx.inkSource = {page, key, colors: items.map(item => item.color)};
  return ctx.inkSource.colors;
}
function choices(ctx, items) {
  const original = inksFor(ctx, items);
  const options = [{id: 'original', name: 'Original', fills: original}];
  const brand = brandPair(ctx.library.index.market?.profile);
  const local = ctx.styleLibrary.entries;
  if (brand && brand.only !== 'fonts') local.unshift(brand);
  const colors = ctx.s.page.style?.colors;
  if (colors?.length) local.unshift({id: 'page', name: 'Seitenfarben', colors});
  for (const style of [...local, ...styleCatalog]) {
    const fills = vectorInks(original, style.colors);
    if (!options.some(opt => opt.fills.every((c, i) => c === fills[i]))) {
      const [paper, ink, primary, alt, surface] = style.colors;
      const flipped = vectorInks(original, [paper, ink, alt, primary, surface]);
      options.push({id: style.id, name: style.name, fills, flipped});
    }
  }
  const matches = fills => fills && items.every((l, i) => l.color.toLowerCase() === fills[i].toLowerCase());
  let active = options.find(opt => matches(opt.fills));
  if (!active) {
    active = options.find(opt => matches(opt.flipped));
    if (active)
      for (const opt of options) {
        if (opt.flipped) [opt.fills, opt.flipped] = [opt.flipped, opt.fills];
      }
  }
  return {list: options, active};
}
const tinted = (items, fills) => items.map((item, i) => ({...item, color: fills[i]}));
export function showInks(ctx, body, thumbs) {
  const grid = body.querySelector('.gd-ink-grid');
  if (!grid) return;
  const {s, stage} = ctx,
    page = s.page,
    items = s.selected;
  if (!tintable(items)) return;
  const details = body.querySelector('.gd-ink-details');
  if (details)
    details.ontoggle = () => {
      if (details.isConnected) ctx.inksOpen = details.open;
    };
  const {list, active} = choices(ctx, items);
  const bar = body.querySelector('.gd-ink-bar');
  if (active?.flipped?.some((c, i) => c !== active.fills[i]))
    bar.insertAdjacentHTML('beforeend', small('flip-inks', 'shuffle', 'Akzentfarben tauschen', active.id));
  if (active?.id !== 'original')
    bar.insertAdjacentHTML(
      'beforeend',
      small('apply-inks', 'undo', 'Originalfarben wiederherstellen', 'original')
    );
  grid.innerHTML = list
    .map(
      entry => `<button type="button" class="gd-ink-tile" data-gd="apply-inks" data-value="${esc(entry.id)}" aria-pressed="${entry === active}" title="${esc(entry.name)}">
    <span><canvas aria-hidden="true"></canvas><i>${icon('check')}</i></span>
    <b>${esc(entry.name)}</b></button>`
    )
    .join('');
  let hover;
  for (const [index, button] of [...grid.children].entries()) {
    const {fills} = list[index];
    const layers = tinted(items, fills);
    artPreview(thumbs, button.querySelector('canvas'), layers, s.size);
    const preview = () => {
      if (hover === button || s.page !== page || !button.isConnected) return;
      hover = button;
      const paint = new Map(layers.map(l => [l.id, l]));
      stage.previewPage({...page, layers: page.layers.map(l => paint.get(l.id) || l)});
    };
    const clear = () => {
      if (hover !== button) return;
      hover = null;
      stage.previewPage();
    };
    button.onpointerenter = e => {
      if (e.pointerType === 'mouse') preview();
    };
    button.onfocus = () => {
      if (button.matches(':focus-visible')) preview();
    };
    button.onpointerleave = button.onblur = clear;
  }
}
export function applyInks(ctx, id, flip = false) {
  const {s, stage} = ctx;
  stage.previewPage();
  const items = s.selected;
  if (ctx.panel !== 'adjust' || !tintable(items)) return;
  const {list, active} = choices(ctx, items);
  const fills = flip ? active?.id === id && active.flipped : list.find(opt => opt.id === id)?.fills;
  if (!fills) return;
  const keyboard = document.activeElement?.matches('.gd-ink-editor button:focus-visible');
  s.change(() => {
    items.forEach((l, i) => {
      l.color = fills[i];
    });
  });
  if (keyboard)
    ctx.root
      .querySelector(flip ? '[data-gd="flip-inks"]' : '.gd-ink-tile[aria-pressed=true]')
      ?.focus({preventScroll: true});
}

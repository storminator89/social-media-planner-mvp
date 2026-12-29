import {designShapes, designArtwork} from '../workflows/design-model.mjs';
import {templateCards} from './gallery.js';
import {templates, templateById, categories, blankPage} from './templates.js';
import {marketStyles, offerStyle, productSlots, readProduct, makeCatalog} from './offers.js';
import {
  weeklyPage,
  productPage,
  shopInfo,
  applyMarket,
  marketFonts,
  setMarketFonts,
  storeColors,
  logoMatte,
  setLogoMatte
} from './market.js';
import {pagePalette} from './palette.js';
import {btn, esc, icon, small, decide} from './ui.js';
import {drawShapes, shapeGrid, colorPanel, lookPanel, paintSamples} from './appearances.js';
import {fontPanel, listFonts, pairStyles, typePanel} from './typography.js';
import {photosPanel, previewArt} from './photos.js';
import {offersPanel} from './retail.js';
import {thumbnails} from './thumbnails.js';
import {quickPanel} from './quick-edit.js';
import {photoPanel} from './photo-tools.js';
import {insertSeries} from './series.js';

const tools = [
  ['quick', 'Inhalte', 'adjustments'],
  ['offers', 'Angebote', 'shop'],
  ['templates', 'Vorlagen', 'design'],
  ['text', 'Text', 'text'],
  ['shapes', 'Elemente', 'shape'],
  ['photos', 'Fotos', 'image'],
  ['colors', 'Farben', 'palette'],
  ['layers', 'Ebenen', 'layers']
];
const names = {
  ...Object.fromEntries(tools.map(([k, name]) => [k, name])),
  quick: 'Schnell ändern',
  position: 'Position',
  photo: 'Bild anpassen',
  effects: 'Texteffekte',
  fonts: 'Schriftart',
  spacing: 'Stärke und Abstände',
  lists: 'Listen',
  shape: 'Form ändern',
  opacity: 'Deckkraft',
  actions: 'Aktionen'
};

function nameOf(item) {
  if (item.type === 'text') return item.text.trim().replace(/\s+/g, ' ').slice(0, 55) || 'Leerer Text';
  if (item.type === 'photo') return designArtwork[item.source.slice(4)] || 'Foto';
  return designShapes[item.shape];
}
function layerList(s) {
  const kinds = {text: 'text', photo: 'image', shape: 'shape'};
  return `<div class="gd-panel-stack">
   <div class="gd-mode-row">
     ${btn('order', 'chevron-up', 'Vor', '', 'up', !s.ids.length || s.locked ? 'disabled' : '')}
     ${btn('order', 'chevron-down', 'Zurück', '', 'down', !s.ids.length || s.locked ? 'disabled' : '')}
   </div>
   <div class="gd-layer-list">${
     s.layers
       .slice()
       .reverse()
       .map(l => {
         const title = nameOf(l);
         return `<div class="gd-layer-row" draggable="${!l.locked}" data-layer-id="${l.id}" data-muted="${l.hidden}">
       <button class="gd-layer" data-gd="layer" data-value="${l.id}" aria-pressed="${s.ids.includes(l.id)}" title="${esc(title)}">
       ${icon(kinds[l.type])}<span>${esc(title)}</span>${l.group ? icon('group') : ''}</button>
       ${small('layer-lock', l.locked ? 'lock' : 'unlock', (l.locked ? 'Entsperren, ' : 'Sperren, ') + title, l.id, `aria-pressed="${l.locked}"`)}
       ${small('visible', l.hidden ? 'hidden' : 'eye', (l.hidden ? 'Einblenden, ' : 'Ausblenden, ') + title, l.id)}
       </div>`;
       })
       .join('') || '<small>Noch keine Elemente.</small>'
   }</div>
   ${btn('colors', 'palette', 'Hintergrund', 'gd-outline', 'background')}</div>`;
}
function actions(s) {
  const item = s.item;
  return `<div class="gd-actions">
    ${item?.type === 'text' ? btn('edit', 'edit', 'Text bearbeiten') : ''}
    ${item?.type === 'photo' ? btn('replace', 'image-plus', 'Foto ersetzen') + btn('background-photo', 'full', 'Als Hintergrund') : ''}
    ${btn('duplicate', 'copy', 'Duplizieren')}
    ${btn('lock', s.locked ? 'unlock' : 'lock', s.locked ? 'Entsperren' : 'Sperren')}
    ${btn('hide', 'hidden', 'Ausblenden')}
    ${item ? btn('copy-style', 'brush', 'Stil kopieren') + btn('paste-style', 'palette', 'Stil einfügen') : ''}
    ${btn('panel', 'move', 'Position', '', 'position')}
    ${btn('panel', 'layers', 'Ebenen', '', 'layers')}
    ${btn('remove', 'trash', 'Löschen', 'gd-red')}
  </div>`;
}
function templateFilter(ctx) {
  const options = ['Alle', ...categories]
    .map(name => `<option ${name === ctx.filter ? 'selected' : ''}>${esc(name)}</option>`)
    .join('');
  return `<div class="gd-panel-stack">
    <select aria-label="Vorlagenkategorie" data-template-filter>${options}</select>
    <div class="gd-inserts">${templateCards(templates.filter(t => ctx.filter === 'Alle' || t.category === ctx.filter))}</div>
  </div>`;
}
export async function insertTemplate(ctx, id) {
  const {s, root, library} = ctx;
  const item = templateById(id);
  if (!item) return;
  if (item.slides) return insertSeries(ctx, item);
  const next = offerStyle(id);
  const old = offerStyle(s.page.template);
  let page;
  if (next && old && marketStyles[next.style]) {
    const products = productSlots(s.page).map(slot => readProduct(s.page, slot));
    const {brand, title, range, logo, address} = shopInfo(s.page);
    page = makeCatalog(s.size, {
      ...next,
      capacity: products.length,
      brand,
      title,
      range,
      logo,
      address,
      products
    });
    if (logo) setLogoMatte(page, logoMatte(s.page));
    if (ctx.retail.fonts) setMarketFonts(page, marketFonts(s.page));
    if (ctx.retail.colors) storeColors(page, shopInfo(s.page).colors);
  } else {
    page = applyMarket({size: s.size, pages: [item.create(s.size)]}, library.index.market?.profile).pages[0];
  }
  if (
    s.layers.length &&
    !(await decide(
      root,
      'Seite ersetzen?',
      next && old
        ? 'Die Artikel bleiben erhalten. Die Vorlage ordnet diese Seite neu an.'
        : 'Die Vorlage ersetzt nur die aktuelle Seite. Du kannst den Wechsel rückgängig machen.',
      'Ersetzen'
    ))
  )
    return;
  s.change(
    doc => {
      doc.pages[s.index] = page;
    },
    {select: [], event: 'page'}
  );
  if (productPage(page)) ctx.selectPanel('offers');
  else if (ctx.narrow()) ctx.selectPanel('');
}
const accepts = (panel, s) => {
  if (panel === 'quick') return !productPage(s.page);
  if (panel === 'offers') return productPage(s.page);
  if (['layers', 'templates', 'text', 'shapes', 'photos', 'colors'].includes(panel)) return true;
  if (!s.ids.length || (s.locked && panel !== 'actions')) return false;
  if (['spacing', 'effects', 'fonts', 'lists'].includes(panel)) return s.item?.type === 'text';
  if (panel === 'photo') return s.item?.type === 'photo';
  if (panel === 'shape') return s.item?.type === 'shape';
  return true;
};
export function sidePanels(ctx) {
  const {s, root, stage, pictures} = ctx;
  const thumbs = thumbnails(pictures);
  const rail = root.querySelector('.gd-rail');
  const drawer = root.querySelector('.gd-panel');
  const body = root.querySelector('.gd-panel-body');
  function show(next, keep = false) {
    stage.previewFont();
    if (next && !accepts(next, s)) next = '';
    const scroll = keep && next === ctx.panel ? body.scrollTop : 0;
    ctx.panel = next;
    if (next !== 'colors') ctx.colorSwap = null;
    if (next !== 'photos') ctx.photoTarget = null;
    const items = tools.filter(([key]) =>
      key === 'quick' ? !productPage(s.page) : key !== 'offers' || productPage(s.page)
    );
    if (rail.firstElementChild?.dataset.value !== items[0][0])
      rail.innerHTML = items
        .map(([k, name, glyph]) =>
          btn('panel', glyph, name, 'gd-rail-tool', k, `title="${name}" aria-label="${name}"`)
        )
        .join('');
    for (const button of rail.children)
      button.setAttribute('aria-pressed', String(next === button.dataset.value));
    drawer.hidden = !next;
    root.querySelector('.gd-editor').classList.toggle('gd-has-panel', !!next);
    thumbs.clear();
    if (!next) {
      body.replaceChildren();
      return;
    }
    drawer.querySelector('h2').textContent = stage.crop ? 'Zuschneiden' : names[next];
    const markup = () => {
      switch (next) {
        case 'quick':
          return quickPanel(s);
        case 'photo':
          return photoPanel(ctx);
        case 'layers':
          return layerList(s);
        case 'actions':
          return actions(s);
        case 'templates':
          return templateFilter(ctx);
        case 'shapes':
          return shapeGrid();
        case 'photos':
          return photosPanel(ctx);
        case 'offers':
          return offersPanel(s, ctx.library, ctx.retail);
        case 'text':
          return typePanel(s, ctx.host.assist);
        case 'fonts':
          return fontPanel(ctx);
        case 'colors': {
          if (!s.item?.color || s.locked) ctx.ink = 'background';
          if (s.item?.type === 'shape' && ctx.ink !== 'background') ctx.ink = 'color';
          return colorPanel(
            s,
            ctx.ink,
            stage.edit.range,
            pagePalette(s.page, pictures),
            ctx.library.index.market?.profile?.colors,
            ctx.colorSwap
          );
        }
        default:
          return lookPanel(next, s, stage.edit.range);
      }
    };
    body.innerHTML = markup();
    const look = body.querySelector('.gd-brand-look');
    if (look)
      look.ontoggle = () => {
        if (look.isConnected) ctx.retail.look = look.open;
      };
    if (next === 'fonts') listFonts(body, ctx);
    if (next === 'text') pairStyles(body);
    if (next === 'shape' || next === 'shapes') drawShapes(body);
    if (next === 'colors') paintSamples(body);
    if (next === 'templates')
      for (const card of body.querySelectorAll('[data-gd="template"]')) {
        const size = s.size;
        thumbs.add(
          card.querySelector('canvas'),
          () =>
            applyMarket(
              {size, pages: [templateById(card.dataset.value).create(size)]},
              ctx.library.index.market?.profile
            ).pages[0],
          size,
          290
        );
      }
    previewArt(body, thumbs, s.item);
    body.scrollTop = scroll;
    if (keep && next === 'layers')
      body.querySelector('.gd-layer[aria-pressed="true"]')?.scrollIntoView({block: 'nearest'});
  }
  function refresh(event) {
    if (['select', 'page', 'restore', 'format'].includes(event)) ctx.colorSwap = null;
    let target = ctx.panel;
    if (event === 'page' || event === 'restore') {
      if (productPage(s.page) && target !== 'layers' && (event === 'page' || !s.ids.length))
        target = 'offers';
      ctx.retail.slot = null;
    }
    if (event === 'select' || event === 'add') {
      if (target === 'colors') ctx.ink = s.item?.color ? 'color' : 'background';
      if (target === 'offers') {
        const slot = s.ids[0]?.match(/^(item\d)-/)?.[1];
        if (slot) {
          ctx.retail.slot = slot;
          ctx.retail.brand = false;
        }
      }
    }
    show(target, true);
  }
  return {show, refresh, close: () => thumbs.clear()};
}

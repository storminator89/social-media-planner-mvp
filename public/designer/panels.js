import {canTransfer} from './page-layers.js';
import {showBlends} from './blend-panel.js';
import {rulerPanel} from './ruler-panel.js';
import {supportsGradient} from './gradients.js';
import {gradientsPanel, showGradients, paintGradientLink} from './gradient-panel.js';
import {adjustPanel, elementPanel, fillElements} from './element-panel.js';
import {drawPanel, drawingOptions, paintNibs} from './stroke-panel.js';
import {stylePanel, showLooks} from './style-panel.js';
import {layerList, layerPreviews} from './layer-panel.js';
import {templateCards, toggleTemplate} from './gallery.js';
import {seasons} from './seasons.js';
import {masterTile} from './master-dialog.js';
import {searchTerms, searchTemplates, templateCategories} from './template-search.js';
import {templateById, blankPage} from './templates.js';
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
import {btn, esc, icon, small, decide, formatTitle} from './ui.js';
import {drawShapes, colorPanel, lookPanel, paintSamples} from './appearances.js';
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
  ['styles', 'Stile', 'styles'],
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
  guides: 'Hilfslinien',
  photo: 'Bild anpassen',
  effects: 'Texteffekte',
  fonts: 'Schriftart',
  spacing: 'Stärke und Abstände',
  lists: 'Listen',
  shape: 'Form ändern',
  draw: 'Zeichnen',
  stroke: 'Strich bearbeiten',
  opacity: 'Deckkraft',
  gradient: 'Farbverlauf',
  adjust: 'Element bearbeiten',
  actions: 'Aktionen'
};

function actions(s, board) {
  const item = s.item;
  return `<div class="gd-actions">
    ${item?.type === 'text' ? btn('edit', 'edit', 'Text bearbeiten') : ''}
    ${item?.type === 'photo' ? btn('replace', 'image-plus', 'Foto ersetzen') + btn('background-photo', 'full', 'Als Hintergrund') : ''}
    ${item && !item.locked ? btn('rename-layer', 'edit', 'Ebene umbenennen') : ''}
    ${s.selected.some(l => l.type !== 'blank' && !l.hidden && l.opacity > 0) ? btn('save-element', 'folder', 'Als Element speichern') : ''}
    ${s.data.pages.length > 1 && canTransfer(s.selected) ? btn('pass-layers', 'pages', 'Auf Seiten übertragen') : ''}
    ${btn('duplicate', 'copy', 'Duplizieren')}
    ${btn('copy', 'clipboard', 'In Ablage kopieren')}
    ${s.locked ? '' : btn('cut', 'scissors', 'Ausschneiden')}
    ${board.entries.length ? btn('clipboard', 'stack', 'Zwischenablage · ' + board.entries.length) : ''}
    ${btn('lock', s.locked ? 'unlock' : 'lock', s.locked ? 'Entsperren' : 'Sperren')}
    ${btn('hide', 'hidden', 'Ausblenden')}
    ${item ? btn('copy-style', 'brush', 'Stil kopieren') + btn('paste-style', 'palette', 'Stil einfügen') : ''}
    ${btn('panel', 'move', 'Position', '', 'position')}
    ${btn('panel', 'layers', 'Ebenen', '', 'layers')}
    ${btn('remove', 'trash', 'Löschen', 'gd-red')}
  </div>`;
}
function templateFilter(ctx) {
  const option = ([id, name]) =>
    `<option value="${esc(id)}" ${id === ctx.filter ? 'selected' : ''}>${esc(name)}</option>`;
  const options =
    templateCategories(ctx.templatePrefs).map(option).join('') +
    `<optgroup label="Saison">${seasons.map(t => option(['season:' + t.id, t.name])).join('')}</optgroup>`;
  return `<div class="gd-panel-stack">
    <div class="gd-insert-search">
      <label class="gd-search">${icon('search')}<input type="search" data-template-query aria-label="Vorlage suchen" placeholder="Vorlage suchen" value="${esc(ctx.templateQuery || '')}"></label>
      <select aria-label="Vorlagenkategorie" data-template-filter>${options}</select>
    </div>
    ${ctx.filter === 'Eigene' ? btn('save-master', 'design', 'Dieses Design als Vorlage', 'gd-soft') : ''}
    <div class="gd-inserts"></div>
  </div>`;
}
function browseTemplates(ctx, body, thumbs) {
  const {s, templatePrefs, library} = ctx;
  const list = body.querySelector('.gd-inserts');
  const field = body.querySelector('[data-template-query]');
  function display(top) {
    const size = s.size;
    if (ctx.filter === 'Eigene') {
      thumbs.clear();
      if (top) body.scrollTop = 0;
      const matches = searchTerms(ctx.templateQuery || '');
      const choices = library.index.templates.filter(d => matches(d.name + ' ' + formatTitle(d.size)));
      list.innerHTML = choices.length
        ? choices.map(d => masterTile(d, true)).join('')
        : `<div role="status" class="gd-empty">${ctx.templateQuery ? 'Keine Treffer' : 'Noch keine eigenen Vorlagen'}</div>`;
      for (const [i, c] of list.querySelectorAll('canvas').entries()) {
        const item = choices[i];
        thumbs.add(c, async () => (await library.get(item.id)).data.pages[0], item.size, 290);
      }
      return;
    }
    const items = searchTemplates(
      {
        size,
        ...(ctx.filter.startsWith('season:')
          ? {category: 'Saison', season: ctx.filter.slice(7)}
          : {category: ctx.filter}),
        query: ctx.templateQuery
      },
      templatePrefs,
      formatTitle(size)
    );
    thumbs.clear();
    if (top) body.scrollTop = 0;
    list.innerHTML = items.length
      ? templateCards(items, templatePrefs)
      : `<div role="status" class="gd-empty">${ctx.filter === 'Favoriten' && !templatePrefs.liked.size ? 'Mit dem Herz merkst du dir Vorlagen' : 'Keine Treffer'}${btn('reset-templates', 'design', 'Alle Vorlagen', 'gd-soft')}</div>`;
    for (const [i, canvas] of list.querySelectorAll('canvas').entries()) {
      thumbs.add(
        canvas,
        () => applyMarket({size, pages: [items[i].create(size)]}, library.index.market?.profile).pages[0],
        size,
        290
      );
    }
  }
  field.oninput = () => {
    ctx.templateQuery = field.value;
    display(true);
  };
  list.onclick = e => {
    const button = e.target.closest('button');
    if (button?.dataset.gd === 'favorite-template') {
      e.stopPropagation();
      toggleTemplate(list, button.dataset.value, templatePrefs);
      if (ctx.filter === 'Favoriten') {
        const at = [...list.querySelectorAll('[data-gd="favorite-template"]')].indexOf(button);
        display(false);
        const rest = list.querySelectorAll('[data-gd="favorite-template"]');
        (rest[Math.min(at, rest.length - 1)] || field).focus({preventScroll: true});
      }
    } else if (button?.dataset.gd === 'reset-templates') {
      e.stopPropagation();
      field.value = ctx.templateQuery = '';
      body.querySelector('[data-template-filter]').value = ctx.filter = 'Alle';
      display(true);
      field.focus();
    }
  };
  display(false);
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
  ctx.templatePrefs.use(item.id);
  if (productPage(page)) ctx.selectPanel('offers');
  else if (ctx.narrow()) ctx.selectPanel('');
}
const accepts = (panel, s) => {
  if (panel === 'guides') return true;
  if (panel === 'quick') return !productPage(s.page);
  if (panel === 'offers') return productPage(s.page);
  if (panel === 'gradient') return !s.ids.length || supportsGradient(s.item);
  if (['layers', 'templates', 'styles', 'text', 'shapes', 'draw', 'photos', 'colors'].includes(panel))
    return true;
  if (!s.ids.length || (s.locked && panel !== 'actions')) return false;
  if (['spacing', 'effects', 'fonts', 'lists'].includes(panel)) return s.item?.type === 'text';
  if (panel === 'adjust') return s.ids.length > 1;
  if (panel === 'photo') return s.item?.type === 'photo';
  if (panel === 'stroke') return s.item?.shape === 'ink';
  if (panel === 'shape') return s.item?.type === 'shape' && s.item.shape !== 'ink';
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
    stage.previewPage();
    if (next && !accepts(next, s)) next = '';
    const scroll = keep && next === ctx.panel ? body.scrollTop : 0;
    const wasDrawing = ctx.panel === 'draw';
    ctx.panel = next;
    ctx.recolor = null;
    stage.drawingMode(next === 'draw' ? drawingOptions(ctx) : null);
    stage.editNodes(next === 'stroke');
    stage.editGradient(next === 'gradient');
    if (wasDrawing || next === 'draw') ctx.update('tools');
    drawer.classList.toggle('gd-draw-open', next === 'draw' || next === 'stroke');
    if (next !== 'layers') ctx.multiLayers = false;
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
      button.setAttribute(
        'aria-pressed',
        String(
          (next === 'gradient'
            ? 'colors'
            : next === 'draw' || next === 'stroke' || next === 'adjust'
              ? 'shapes'
              : next) === button.dataset.value
        )
      );
    const active = rail.querySelector('[aria-pressed=true]');
    if (active && !keep && rail.scrollWidth > rail.clientWidth) {
      const railBox = rail.getBoundingClientRect(),
        box = active.getBoundingClientRect();
      if (box.left < railBox.left) rail.scrollLeft -= railBox.left - box.left + 4;
      else if (box.right > railBox.right) rail.scrollLeft += box.right - railBox.right + 4;
    }
    drawer.hidden = !next;
    root.querySelector('.gd-editor').classList.toggle('gd-has-panel', !!next);
    thumbs.clear();
    if (!next) {
      body.replaceChildren();
      return;
    }
    const group = next === 'shapes' && ctx.elements?.group;
    drawer.querySelector('h2').textContent = stage.crop
      ? 'Zuschneiden'
      : group === 'Eigene'
        ? 'Eigene Elemente'
        : group || names[next];
    const markup = () => {
      switch (next) {
        case 'quick':
          return quickPanel(s);
        case 'photo':
          return photoPanel(ctx);
        case 'guides':
          return rulerPanel(ctx);
        case 'layers':
          return layerList(ctx);
        case 'actions':
          return actions(s, ctx.board);
        case 'gradient':
          return gradientsPanel(ctx);
        case 'styles':
          return stylePanel(ctx);
        case 'templates':
          return templateFilter(ctx);
        case 'shapes':
          return elementPanel(ctx);
        case 'adjust':
          return adjustPanel(ctx);
        case 'draw':
        case 'stroke':
          return drawPanel(ctx);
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
    if (next === 'opacity') showBlends(ctx, body, thumbs);
    if (next === 'draw' || next === 'stroke') paintNibs(body);
    if (next === 'gradient') showGradients(ctx, body);
    if (next === 'colors' || next === 'effects') paintGradientLink(s, body);
    if (next === 'styles') showLooks(ctx, body, thumbs);
    const look = body.querySelector('.gd-brand-look');
    if (look)
      look.ontoggle = () => {
        if (look.isConnected) ctx.retail.look = look.open;
      };
    if (next === 'layers') layerPreviews(body, thumbs, s);
    if (next === 'fonts') listFonts(body, ctx);
    if (next === 'text') pairStyles(body);
    if (next === 'shapes') fillElements(ctx, body, thumbs);
    if (next === 'shape') drawShapes(body);
    if (next === 'colors') paintSamples(body);
    if (next === 'templates') browseTemplates(ctx, body, thumbs);
    previewArt(body, thumbs, s.item, s.page);
    body.scrollTop = scroll;
    if (keep && next === 'layers') {
      const active = body.querySelector('.gd-layer[aria-pressed="true"]');
      const top = body.querySelector('.gd-layer-top').getBoundingClientRect().bottom;
      if (s.item?.type === 'blank' || !s.layers.length) body.scrollTop = 0;
      else if (active) {
        const rect = active.getBoundingClientRect();
        if (rect.top < top) body.scrollTop += rect.top - top - 4;
        else if (rect.bottom > body.getBoundingClientRect().bottom) active.scrollIntoView({block: 'nearest'});
      }
    }
  }
  function refresh(event) {
    if (['select', 'page', 'restore', 'format'].includes(event)) ctx.colorSwap = null;
    let target = ctx.panel;
    if (event === 'page' || event === 'restore') {
      if (
        productPage(s.page) &&
        !['layers', 'styles', 'draw', 'shapes', 'gradient', 'colors', 'guides'].includes(target) &&
        (event === 'page' || !s.ids.length)
      )
        target = 'offers';
      ctx.retail.slot = null;
    }
    if (event === 'page' || event === 'add' || event === 'select') {
      ctx.gradIndex = 0;
      if (target === 'gradient' && event !== 'page') target = 'colors';
    }
    if (event === 'select' || event === 'add') {
      if (target === 'draw' && s.ids.length) target = '';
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

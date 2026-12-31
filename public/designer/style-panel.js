import {imageSource} from './photo-fill.js';
import {designFonts} from '../workflows/design-model.mjs';
import {styleCatalog} from './style-catalog.js';
import {currentStyle, styleSession, styleVariant, brandPair, paletteFrom} from './style-engine.js';
import {imagePalette} from './palette.js';
import {loadDesignFonts} from './render.js';
import {editStyle} from './style-editor.js';
import {btn, esc, small, tabs} from './ui.js';

const modes = [
  ['both', 'Beides'],
  ['colors', 'Farben'],
  ['fonts', 'Schrift']
];
const defaultPrefs = () => ({mode: 'both', all: false, steps: new Map(), session: styleSession()});
export function stylePanel(ctx) {
  const prefs = (ctx.looks ??= defaultPrefs());
  const more = ctx.s.data.pages.length > 1;
  return `<div class="gd-styles">
    ${btn('brands', 'brand-kit', 'Marken', 'gd-soft gd-panel-brands')}
    <div class="gd-style-options">
      <div class="gd-style-modes" role="group" aria-label="Stil anwenden">${tabs(modes, prefs.mode, 'style-mode')}</div>
      <div class="gd-row">
        ${more ? `<label class="gd-check"><input type="checkbox" data-style-all ${prefs.all ? 'checked' : ''}> Alle Seiten</label>` : ''}
        ${btn('new-style', 'plus', 'Eigener Stil', 'gd-textual')}
      </div>
    </div>
    <div class="gd-style-grid"></div>
  </div>`;
}

function tile(style, mode, active) {
  const {id, name, colors, fonts} = style;
  const title = mode === 'fonts' ? designFonts[fonts[0]] + ' · ' + designFonts[fonts[1]] : name;
  const text = mode === 'fonts' ? designFonts[fonts[0]] : name;
  const ribbon =
    mode === 'fonts' ? '' : `<span class="gd-style-strip">${colors.map(() => '<i></i>').join('')}</span>`;
  return `<div class="gd-look-card">
    <button type="button" class="gd-look" data-gd="use-style" data-value="${esc(id)}" aria-pressed="${active}" title="${esc(title)}" aria-label="${esc(title)} anwenden">
      <span class="gd-look-sample"><canvas aria-hidden="true"></canvas></span>
      ${ribbon}<b>${esc(text)}</b>
    </button>
    ${active && mode !== 'fonts' && style.only !== 'fonts' ? small('remix-style', 'shuffle', 'Farben neu mischen', id) : ''}
    ${id.startsWith('local-') ? small('edit-style', 'edit', name + ' bearbeiten', id) : ''}
  </div>`;
}
function derived(ctx) {
  const {s, library, pictures, looks} = ctx;
  const pair = brandPair(library.index.market?.profile);
  const list = ctx.styleLibrary.entries;
  if (pair && (!pair.only || looks.mode === 'both' || looks.mode === pair.only)) list.push(pair);
  if (looks.mode !== 'fonts') {
    const photo = s.layers.find(
      l => imageSource(l) && l.id !== 'logo' && !l.hidden && l.opacity && pictures.get(imageSource(l))
    );
    if (photo) {
      const palette = imagePalette(pictures.get(imageSource(photo)), imageSource(photo));
      if (palette.length)
        list.push({
          id: 'photo',
          name: 'Aus dem Foto',
          fonts: currentStyle(s.page).fonts,
          colors: paletteFrom(palette),
          only: 'colors'
        });
    }
  }
  return [...list, ...styleCatalog];
}

// The thumbnail and on-canvas preview are the same detached page. They
// never reach the history stack or the save queue until the actual click.
export function showLooks(ctx, body, thumbs) {
  const {s, pictures, stage, looks} = ctx;
  const panel = body.querySelector('.gd-styles'),
    grid = panel.querySelector('.gd-style-grid');
  const all = panel.querySelector('[data-style-all]');
  if (all)
    all.onchange = () => {
      looks.all = all.checked;
    };
  const mode = looks.mode;
  const page = s.page;
  const catalog = derived(ctx);
  const matches = (list, values) => list?.length === values.length && values.every((v, i) => list[i] === v);
  const isApplied = style => {
    const uses = style.only || mode;
    return (
      (uses === 'fonts' || matches(page.style?.colors, style.colors)) &&
      (uses === 'colors' || matches(page.style?.fonts, style.fonts))
    );
  };
  const rendered = catalog.map(style => {
    const step =
      mode === 'fonts' || style.only === 'fonts'
        ? -1
        : [0, 1, 2, 3].findIndex(n => isApplied(styleVariant(style, n)));
    if (step !== -1) looks.steps.set(style.id, step);
    return styleVariant(style, looks.steps.get(style.id));
  });
  const active = looks.selected?.page === page ? looks.selected.style.id : rendered.find(isApplied)?.id || '';
  grid.innerHTML = rendered.map(style => tile(style, mode, style.id === active)).join('');
  let hovered;
  for (const [i, button] of grid.querySelectorAll('.gd-look').entries()) {
    const style = rendered[i];
    const canvas = button.querySelector('canvas');
    button.querySelectorAll('i').forEach((el, k) => (el.style.backgroundColor = style.colors[k]));
    let sample;
    const preview = () => (sample ??= looks.session.preview(page, style, mode));
    if (s.layers.some(l => !l.hidden && l.type !== 'blank')) thumbs.add(canvas, preview, s.size, 310);
    else {
      const letter = document.createElement('span');
      letter.textContent = 'Aa';
      letter.className = 'gd-look-type';
      letter.style.fontFamily = '"' + designFonts[style.fonts[0]] + '"';
      letter.style.color = style.colors[1];
      letter.style.backgroundColor = style.colors[0];
      canvas.replaceWith(letter);
    }
    function enter() {
      if (hovered === button || stage.edit.active || ctx.busy()) return;
      hovered = button;
      const target = preview();
      pictures.page(target).then(
        () => {
          if (hovered === button && panel.isConnected && s.page === page && !ctx.busy())
            stage.previewPage(target);
        },
        () => {}
      );
    }
    function leave() {
      if (hovered === button) {
        hovered = null;
        stage.previewPage();
      }
    }
    button.onpointermove = e => {
      if (e.pointerType === 'mouse') enter();
    };
    button.onpointerleave = leave;
    button.onfocus = () => {
      if (button.matches(':focus-visible')) enter();
    };
    button.onblur = leave;
  }
  // Newly opened documents may still be decoding their first picture.
  if (
    !catalog.some(style => style.id === 'photo') &&
    mode !== 'fonts' &&
    page.layers.some(l => imageSource(l) && !l.hidden && l.id !== 'logo' && !pictures.get(imageSource(l)))
  ) {
    pictures.page(page).then(
      () => {
        if (panel.isConnected && s.page === page && derived(ctx).some(t => t.id === 'photo')) {
          hovered = null;
          stage.previewPage();
          thumbs.clear();
          showLooks(ctx, body, thumbs);
        }
      },
      () => {}
    );
  }
}

export async function styleAction(ctx, key, id, e) {
  const {s, stage, looks} = ctx;
  if (ctx.panel !== 'styles' || !looks) return;
  stage.previewPage();
  if (key === 'new-style') return editStyle(ctx);
  if (key === 'style-mode') {
    if (!modes.some(([v]) => v === id)) return;
    looks.mode = id;
    looks.selected = null;
    ctx.selectPanel('styles');
    ctx.root.querySelector('[data-gd="style-mode"][aria-pressed=true]')?.focus({preventScroll: true});
    return;
  }
  const source = derived(ctx).find(o => o.id === id);
  if (!source) return;
  if (key === 'edit-style') return id.startsWith('local-') ? editStyle(ctx, source) : undefined;
  const step = ((looks.steps.get(id) || 0) + (key === 'remix-style' ? 1 : 0)) % 4;
  const style = styleVariant(source, step);
  const target = ctx.root.querySelector('.gd-styles');
  const page = s.page,
    mode = looks.mode,
    all = looks.all && s.data.pages.length > 1;
  const request = (looks.request = Symbol());
  if (mode !== 'colors' && style.only !== 'colors') await loadDesignFonts(style.fonts);
  if (request !== looks.request || !target?.isConnected || s.page !== page || mode !== looks.mode) return;
  looks.steps.set(id, step);
  const changed = looks.session.apply(s, style, mode, all, page => {
    looks.selected = {page, style};
  });
  if (!changed) ctx.selectPanel('styles');
  if (e?.detail === 0) {
    const button = [...ctx.root.querySelectorAll('[data-gd="use-style"]')].find(
      el => el.dataset.value === id
    );
    button?.focus({preventScroll: true});
  }
}

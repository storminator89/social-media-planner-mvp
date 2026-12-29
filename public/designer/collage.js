import {collageLayouts, designLimits, designArtwork, marketArtwork} from '../workflows/design-model.mjs';
import {isSavedImage} from '../saved-images.js';
import {btn, small, esc, tabs, popup, decide} from './ui.js';
import {gridState, gridLayers, composeGrid, commitGrid, exchangePhotos, layouts} from './grids.js';
import {previewArt, uploadPhoto} from './photos.js';
import {replaceSource} from './offers.js';
import {thumbnails} from './thumbnails.js';
import {paint} from './render.js';
import {containsPoint, clamp} from './layers.js';

function chooser(current) {
  return Object.entries(layouts)
    .map(
      ([key, [name, cells]]) => `<button type="button" class="gd-layout" data-gd="layout"
    data-value="${key}" title="${name}" aria-label="${name} · ${cells.length} Fotos" aria-pressed="${current === key}">
    <svg viewBox="0 0 64 54" aria-hidden="true">${cells
      .map(
        ([x, y, w, h]) =>
          `<rect rx="2.5" x="${x * 64 + 1.5}" y="${y * 54 + 1.5}" width="${w * 64 - 3}" height="${h * 54 - 3}"/>`
      )
      .join('')}</svg>
    </button>`
    )
    .join('');
}
function slider(key, title, value, max) {
  return `<label class="gd-slider"><span>${title}<output>${value} %</output></span>
    <input type="range" min="0" max="${max}" step="0.1" data-knob="${key}" value="${value}"></label>`;
}
function content(o, canChoose, editing) {
  return `<div class="gd-grid-body">
    <div class="gd-grid-live">
      <canvas data-grid-preview aria-label="Vorschau der Collage"></canvas>
      <div class="gd-grid-nav">
        ${small('shift-image', 'chevron-left', 'Foto nach links tauschen', '-1')}
        <div class="gd-grid-slots" role="group" aria-label="Foto auswählen"></div>
        ${small('shift-image', 'chevron-right', 'Foto nach rechts tauschen', '1')}
      </div>
    </div>
    <div class="gd-panel-stack">
      <div class="gd-layouts">${chooser(o.layout)}</div>
      ${slider('gap', 'Abstand', o.gap, 5)}
      ${slider('inset', 'Außenrand', o.inset, 12)}
      ${slider('radius', 'Ecken', o.radius, 50)}
      <div class="gd-row gd-grid-pick"><strong aria-live="polite"></strong>
        ${btn('grid-upload', 'upload', 'Fotos hochladen', 'gd-soft')}</div>
      <input type="file" data-import-pics multiple hidden accept="image/png,image/jpeg,image/webp">
      <div class="gd-grid-sources"></div>
    </div>
  </div>
  <footer class="gd-pop-foot">
    ${
      canChoose
        ? `<div class="gd-mode-row">${tabs(
            [
              ['new', 'Neue Seite'],
              ['current', 'Hier einfügen']
            ],
            'new',
            'placement'
          )}</div>`
        : ''
    }
    ${btn('dismiss', '', 'Abbrechen')}${btn('apply-grid', 'check', editing ? 'Übernehmen' : 'Collage einfügen', 'gd-primary')}
  </footer>`;
}
export function collage(ctx, editing = false) {
  const {s, pictures} = ctx;
  const grid = gridState(s, editing ? s.item?.grid : null);
  const {cells, options: o} = grid;
  const canChoose = !editing && s.layers.length > 0 && s.data.pages.length < designLimits.pages;
  let newPage = canChoose;
  let selected = editing ? s.item?.grid?.slot || 0 : 0,
    serial = 0;
  const modal = popup(ctx.root, 'Fotocollage', content(o, canChoose, editing), 'gd-collage');
  const get = sel => modal.querySelector(sel);
  const live = get('[data-grid-preview]'),
    thumbs = thumbnails(pictures),
    file = get('[data-import-pics]');
  const total = () => collageLayouts[o.layout];
  const setPressed = (key, value) => {
    for (const el of modal.querySelectorAll(`[data-gd="${key}"]`))
      el.setAttribute('aria-pressed', String(el.dataset.value === value));
  };
  function sources() {
    const items = ctx.host
      .images()
      .filter(isSavedImage)
      .map(item => ['media:' + item.id, item.alt || item.name]);
    for (const [key, name] of Object.entries(designArtwork))
      if (!marketArtwork.includes(key)) items.push(['art:' + key, name]);
    const panel = get('.gd-grid-sources');
    thumbs.clear();
    panel.innerHTML = items
      .map(
        ([src, title]) => `<button type="button" data-gd="pick-image" data-value="${esc(src)}"
      class="gd-pic" title="${esc(title)}" aria-label="${esc(title)}"><canvas data-art="${esc(src)}" aria-hidden="true"></canvas></button>`
      )
      .join('');
    previewArt(panel, thumbs);
  }
  async function render() {
    const version = ++serial;
    const photos = gridLayers(grid, s.size);
    const page = composeGrid(s.page, grid, photos, newPage);
    try {
      await pictures.page(page);
      if (version !== serial || !modal.open) return;
      paint(live, page, s.size, pictures, {maxSide: 1000});
      const {x, y, w, h, angle} = photos[selected];
      const c = live.getContext('2d'),
        k = Math.min(s.size.width, s.size.height) / 500;
      c.save();
      c.translate(x + w / 2, y + h / 2);
      c.rotate((angle * Math.PI) / 180);
      for (const [color, b] of [
        ['#ffffff', 5],
        ['#604aec', 2.5]
      ]) {
        c.strokeStyle = color;
        c.lineWidth = b * k;
        c.strokeRect(-w / 2 + 3 * k, -h / 2 + 3 * k, w - 6 * k, h - 6 * k);
      }
      c.restore();
    } catch (error) {
      if (version === serial && modal.open) ctx.notify(error.message, true);
    }
  }
  function update() {
    selected = clamp(selected, 0, total() - 1);
    const slots = get('.gd-grid-slots');
    if (slots.children.length !== total())
      slots.innerHTML = Array.from({length: total()}, (_, i) =>
        btn('cell', '', String(i + 1), 'gd-icon', String(i), `aria-label="Foto ${i + 1}"`)
      ).join('');
    get('.gd-grid-pick strong').textContent = 'Foto ' + (selected + 1) + ' ersetzen';
    setPressed('cell', String(selected));
    setPressed('layout', o.layout);
    setPressed('pick-image', cells[selected].source);
    setPressed('placement', newPage ? 'new' : 'current');
    void render();
  }
  function slotAt(event) {
    const box = live.getBoundingClientRect();
    const point = {
      x: ((event.clientX - box.x) * s.size.width) / box.width,
      y: ((event.clientY - box.y) * s.size.height) / box.height
    };
    return gridLayers(grid, s.size).findIndex(item => containsPoint(item, point));
  }
  const pick = slot => {
    selected = slot;
    update();
  };
  function swap(from, to) {
    exchangePhotos(cells[from], cells[to]);
    pick(to);
  }
  let drag = -1;
  live.onpointerdown = e => {
    if (!e.isPrimary || e.button !== 0) return;
    drag = slotAt(e);
    if (drag < 0) return;
    live.setPointerCapture(e.pointerId);
    pick(drag);
  };
  live.onpointerup = e => {
    if (drag < 0 || !live.hasPointerCapture(e.pointerId)) return;
    const end = slotAt(e);
    if (end >= 0 && end !== drag) swap(drag, end);
    drag = -1;
  };
  live.onlostpointercapture = () => (drag = -1);
  modal.addEventListener('input', e => {
    if (!e.target.matches('[data-knob]')) return;
    const key = e.target.dataset.knob;
    o[key] = Number(e.target.value);
    if (key === 'radius') o.rounded = true;
    e.target.closest('label').querySelector('output').value = o[key] + ' %';
    void render();
  });
  async function submit() {
    const fewer = grid.original.filter(l => l.grid.slot >= total()).length;
    if (
      fewer &&
      !(await decide(
        modal,
        'Weniger Bilder verwenden?',
        fewer +
          (fewer === 1 ? ' Foto entfällt' : ' Fotos entfallen') +
          ' in diesem Layout. Die Originale bleiben erhalten.',
        'Layout übernehmen'
      ))
    )
      return;
    await ctx.task('Collage wird eingefügt …', async () => {
      await pictures.page({layers: gridLayers(grid, s.size)});
      commitGrid(s, grid, newPage);
      modal.close();
      ctx.selectPanel(ctx.narrow() ? '' : 'photos');
    });
  }
  function upload(files) {
    if (!files.length) return;
    if (files.length > total())
      return ctx.notify('Bitte höchstens ' + total() + ' Bilder für dieses Layout wählen.', true);
    return ctx.task('Fotos werden in der Mediathek gespeichert …', async progress => {
      let slot = selected;
      try {
        for (const [i, pic] of files.entries()) {
          progress(`Foto ${i + 1} von ${files.length} wird gespeichert …`);
          const source = await uploadPhoto(ctx.library, pic);
          replaceSource(cells[slot], source);
          slot = (slot + 1) % total();
        }
      } finally {
        sources();
        pick(slot);
      }
    });
  }
  file.onchange = () => {
    const files = [...file.files];
    file.value = '';
    upload(files);
  };
  modal.ondragover = e => {
    e.preventDefault();
    e.stopPropagation();
  };
  modal.ondrop = e => {
    e.preventDefault();
    e.stopPropagation();
    if (ctx.busy()) return;
    const slot = slotAt(e);
    if (slot >= 0) selected = slot;
    upload([...e.dataTransfer.files]);
  };
  modal.addEventListener('click', e => {
    const button = e.target.closest('button');
    if (!button || ctx.busy()) return;
    const {gd, value} = button.dataset;
    if (gd === 'cell') return pick(Number(value));
    if (gd === 'layout') {
      o.layout = value;
      return update();
    }
    if (gd === 'placement') {
      newPage = value === 'new';
      return update();
    }
    if (gd === 'shift-image') return swap(selected, (selected + Number(value) + total()) % total());
    if (gd === 'pick-image') {
      replaceSource(cells[selected], value);
      return pick((selected + 1) % total());
    }
    if (gd === 'grid-upload') return file.click();
    if (gd === 'apply-grid') void submit();
  });
  modal.addEventListener('close', () => thumbs.clear(), {once: true});
  sources();
  update();
}

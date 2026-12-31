import {traceFile} from './trace-dialog.js';
import {btn, esc, icon, popup, small} from './ui.js';
import {paint} from './render.js';
import {downloadFile, exportName} from './output.js';
import {pageLayersAllowed, union} from './layers.js';
import {readVector, svgFile} from './vector-file.js';
import {vectorSamples} from './vector-samples.js';
import {placeGraphic, vectorColors, vectorDocument} from './vector-assembly.js';
import {inspectDesign} from '../workflows/design-model.mjs';

const anchors = [
  'Oben links',
  'Oben mittig',
  'Oben rechts',
  'Mitte links',
  'Mitte',
  'Mitte rechts',
  'Unten links',
  'Unten mittig',
  'Unten rechts'
];
const swatch = hex =>
  `<label class="gd-vector-color"><input type="color" value="${hex}" data-svg-color="${hex}" aria-label="Farbe ${hex} ändern"><span>${hex}</span></label>`;
const mini = vectorSamples
  .map(
    (s, i) =>
      `<button type="button" data-gd="vector-sample" data-value="${i}" aria-label="${esc(s.name)}" title="${esc(s.name)}"><canvas aria-hidden="true"></canvas></button>`
  )
  .join('');
function body() {
  return `<div class="gd-vector-grid">
 <div class="gd-vector-art">
   <div><canvas role="img" aria-label="Vorschau der Vektorgrafik"></canvas></div>
   <div class="gd-mode-row">
    ${btn('vector-mode', 'shape', 'Grafik', 'gd-tab', 'alone', 'aria-pressed="true"')}
    ${btn('vector-mode', 'design', 'Im Design', 'gd-tab', 'design', 'aria-pressed="false"')}
   </div>
 </div>
 <div class="gd-vector-settings">
  <input type="file" data-vector-file hidden accept=".svg,image/svg+xml,image/png,image/webp,image/jpeg">
  ${btn('vector-upload', 'upload', 'Logo öffnen · SVG oder Bild', 'gd-soft')}
  <div class="gd-vector-samples">${mini}</div>
  <div class="gd-vector-meta"><b></b><small></small></div>
  <div class="gd-vector-palette"></div>
  <div class="gd-vector-tools">${btn('vector-reset', 'restart', 'Original')}${btn('vector-brand', 'palette', 'Markenfarben', '', '', 'hidden')}</div>
  <div class="gd-vector-placement">
    <div class="gd-vector-anchors" role="group" aria-label="Platzieren">${anchors.map((name, i) => `<button type="button" data-gd="vector-anchor" data-value="${i}" title="${name}" aria-label="${name}"></button>`).join('')}</div>
    <div><label>Größe <span data-svg-percent></span><input type="range" min="5" max="100" step="1" value="50" data-vector-scale aria-label="Größe"></label>
    <label class="gd-check"><input type="checkbox" checked data-vector-group> Gruppieren</label></div>
  </div>
 </div>
 </div>
 <footer class="gd-pop-foot">
  <p role="alert" hidden></p>
  ${small('vector-file', 'download', 'Als SVG herunterladen')}
  ${btn('vector-place', 'plus', 'Einfügen', 'gd-primary')}
 </footer>`;
}

function isolated(canvas, layers, maxSide) {
  const bounds = union(layers);
  const factor = (maxSide - 4) / Math.max(bounds.w, bounds.h);
  const items = layers.map(l => ({
    ...l,
    x: (l.x - bounds.x) * factor + 2,
    y: (l.y - bounds.y) * factor + 2,
    w: l.w * factor,
    h: l.h * factor
  }));
  const size = {width: bounds.w * factor + 4, height: bounds.h * factor + 4};
  paint(canvas, {layers: items, background: 'transparent'}, size, null, {maxSide});
  return size;
}
export function vectorSave(layers, name = 'Grafik') {
  const content = vectorDocument(layers);
  downloadFile(new Blob([content], {type: 'image/svg+xml'}), exportName(name) + '.svg');
}

export function vectorDialog(ctx, file, drop) {
  const {root, s, pictures} = ctx;
  const dlg = popup(root, 'Vektorgrafik', body(), 'gd-vector');
  const q = sel => dlg.querySelector(sel),
    many = sel => dlg.querySelectorAll(sel);
  const button = key => q('[data-gd="' + key + '"]');
  const chosen = q('[data-vector-file]'),
    add = button('vector-place'),
    save = button('vector-file');
  const canvas = q('.gd-vector-art canvas'),
    info = q('.gd-vector-meta'),
    note = q('footer p'),
    group = q('[data-vector-group]');
  const brand = ctx.library.index.market?.profile?.colors;
  const snapshot = JSON.stringify(s.data),
    cursor = s.index;
  const swatches = new Map(),
    settings = {scale: 50, anchor: 4, drop, grouped: true, colors: swatches};
  let parts = null,
    items = [],
    mode = drop ? 'design' : 'alone',
    task = 0,
    pending = false;
  let problem = '';
  function message(text = '') {
    problem = text;
    note.textContent = text;
    note.hidden = !text;
  }
  function repaint() {
    if (!parts || !dlg.open) return;
    for (const el of many('[data-gd="vector-mode"]'))
      el.setAttribute('aria-pressed', String(mode === el.dataset.value));
    for (const el of many('[data-gd="vector-anchor"]'))
      el.setAttribute('aria-pressed', String(!settings.drop && settings.anchor === Number(el.dataset.value)));
    q('[data-svg-percent]').textContent = settings.scale + ' %';
    items = placeGraphic(parts, s.size, settings);
    if (mode === 'design')
      paint(canvas, {...s.page, layers: [...s.layers, ...items]}, s.size, pictures, {maxSide: 1200});
    else isolated(canvas, items, 1000);
    save.disabled = pending || !!problem;
    add.disabled = pending || !pageLayersAllowed(s.data, items.length, s.index) || !!problem;
  }
  function applyColors(brandColors) {
    many('[data-svg-color]').forEach((el, i) => {
      const next = brandColors?.[i % brandColors.length] ?? el.dataset.svgColor;
      el.value = next;
      el.nextElementSibling.textContent = next;
      swatches.set(el.dataset.svgColor, next);
    });
    repaint();
  }
  function display(data, name, id) {
    parts = data;
    settings.name = name;
    swatches.clear();
    const colors = vectorColors(parts);
    const count = parts.length;
    info.querySelector('b').textContent = name;
    info.querySelector('small').textContent = count === 1 ? '1 Ebene' : count + ' Ebenen';
    q('.gd-vector-palette').innerHTML = colors.map(swatch).join('');
    group.disabled = count === 1;
    group.checked = settings.grouped = count > 1;
    button('vector-brand').hidden = !brand?.length;
    for (const el of many('[data-gd="vector-sample"]'))
      el.setAttribute('aria-pressed', String(Number(el.dataset.value) === id));
    message(
      pageLayersAllowed(s.data, count, s.index)
        ? ''
        : 'Zu viele Ebenen. Bitte eine einfachere Grafik oder eine neue Seite wählen.'
    );
    repaint();
  }
  function sample(i) {
    task++;
    pending = false;
    const source = vectorSamples[i];
    display(readVector(source.source), source.name, i);
  }
  async function load(file) {
    if (!file) return;
    const token = ++task;
    pending = true;
    save.disabled = add.disabled = true;
    try {
      const raster = ['image/png', 'image/webp', 'image/jpeg'].includes(file.type);
      const data = raster ? await traceFile(ctx, dlg, file) : await svgFile(file);
      if (!dlg.open || token !== task) return;
      pending = false;
      if (!data) {
        repaint();
        return;
      }
      display(data, exportName(file.name.replace(/\.(svg|png|jpe?g|webp)$/i, '')), -1);
    } catch (error) {
      if (!dlg.open || token !== task) return;
      pending = false;
      message(error.message);
      save.disabled = true;
    }
  }
  many('.gd-vector-samples canvas').forEach((thumb, i) => {
    const data = readVector(vectorSamples[i].source);
    isolated(thumb, placeGraphic(data, {width: 500, height: 500}), 106);
  });
  sample(0);
  if (file) void load(file);
  void pictures.page(s.page).then(
    () => {
      if (mode === 'design') repaint();
    },
    () => {}
  );
  chosen.onchange = () => {
    void load(chosen.files[0]);
    chosen.value = '';
  };
  dlg.ondragover = e => {
    e.preventDefault();
    e.stopPropagation();
  };
  dlg.ondrop = e => {
    e.preventDefault();
    e.stopPropagation();
    void load(e.dataTransfer.files[0]);
  };
  dlg.oninput = e => {
    const field = e.target;
    if (field.matches('[data-svg-color]')) {
      swatches.set(field.dataset.svgColor, field.value);
      field.nextElementSibling.textContent = field.value;
    } else if (field.matches('[data-vector-scale]')) {
      mode = 'design';
      settings.scale = Number(field.value);
    } else if (field === group) settings.grouped = group.checked;
    else return;
    repaint();
  };
  dlg.onclick = e => {
    const el = e.target.closest('[data-gd]');
    if (!el) return;
    const {gd, value} = el.dataset;
    if (gd === 'vector-upload') chosen.click();
    if (gd === 'vector-sample') sample(Number(value));
    if (gd === 'vector-mode') {
      mode = value;
      repaint();
    }
    if (gd === 'vector-brand') applyColors(brand);
    if (gd === 'vector-reset') applyColors();
    if (gd === 'vector-anchor') {
      mode = 'design';
      settings.drop = null;
      settings.anchor = Number(value);
      repaint();
    }
    if (gd === 'vector-file' && !save.disabled) vectorSave(items, settings.name);
    if (gd === 'vector-place' && !add.disabled) {
      try {
        if (JSON.stringify(s.data) !== snapshot || s.index !== cursor)
          throw Error('Das Design wurde geändert. Die Grafik bitte erneut öffnen.');
        const draft = structuredClone(s.data);
        draft.pages[s.index].layers.push(...items);
        inspectDesign(draft);
        s.add(items);
        dlg.close();
        if (!ctx.narrow() && s.grouped) ctx.selectPanel('adjust');
        else if (ctx.narrow()) ctx.selectPanel('');
      } catch (error) {
        message(error.message);
        add.disabled = true;
      }
    }
  };
}

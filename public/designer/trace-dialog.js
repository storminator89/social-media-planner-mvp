import {downloadFile, exportName} from './output.js';
import {inspectFile} from './raster-file.js';
import {traceZoom} from './trace-zoom.js';
import {traceRunner} from './trace-runner.js';
import {traceParts, tracedLayers, tracedPhoto, samplePicture} from './trace-preview.js';
import {tracePanel, tracePalette} from './trace-panel.js';
import {vectorDocument} from './vector-assembly.js';
import {paint} from './render.js';
import {popup} from './ui.js';

export async function traceFile(ctx, parent, file) {
  const bytes = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const magic = String.fromCharCode(...bytes);
  if (
    !(
      (bytes[0] === 137 && magic.slice(1, 4) === 'PNG') ||
      (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) ||
      (magic.startsWith('RIFF') && magic.slice(8) === 'WEBP')
    )
  )
    throw Error('Bitte JPEG, PNG oder WebP wählen.');
  const image = await inspectFile(file);
  if (!parent.open) return null;
  return show(ctx, parent, samplePicture(image, null), null);
}
export async function tracePhoto(ctx) {
  const {s, pictures, root} = ctx;
  const item = s.item;
  if (item?.type !== 'photo' || s.locked || item.hidden) return;
  const source = item.source,
    image = await pictures.load(source);
  if (!image || s.item !== item || source !== item.source || s.locked || !root.open) return;
  return show(ctx, root, samplePicture(image, item), item);
}
function show(ctx, parent, frame, item) {
  const {s, pictures} = ctx;
  const session = item && tracedPhoto(s, item);
  const brand = ctx.library.index.market?.profile?.colors;
  const dlg = popup(parent, 'In Pfade umwandeln', tracePanel(!!item, brand), 'gd-trace');
  const q = sel => dlg.querySelector(sel),
    all = sel => dlg.querySelectorAll(sel);
  const btn = name => q('[data-gd="trace-' + name + '"]');
  const control = name => q('[data-trace-check="' + name + '"]');
  const canvas = q('.gd-trace-scene canvas');
  const viewport = traceZoom(dlg, canvas, pick);
  const original = document.createElement('canvas');
  original.width = frame.width;
  original.height = frame.height;
  original.getContext('2d').putImageData(frame, 0, 0);
  const background = q('[data-trace-bg]'),
    remove = control('remove');
  const palette = q('[data-trace-palette]'),
    note = q('footer small[role=status]');
  const busy = q('[data-trace-busy]'),
    cta = btn('apply'),
    save = btn('save');
  let result,
    parts = null,
    layers = null,
    page = null,
    selected = null,
    colors = [];
  let mode = 'color',
    view = 'result',
    picking = false,
    first = true,
    manual = false;
  let problem = '',
    failure = '';
  const output = new Promise(resolve => {
    dlg.addEventListener(
      'close',
      () => {
        runner.close();
        original.width = canvas.width = 0;
        resolve(selected);
      },
      {once: true}
    );
  });
  function active(el, value) {
    el.setAttribute('aria-pressed', String(value));
  }
  function render() {
    for (const el of all('[data-gd="trace-view"]')) active(el, el.dataset.value === view);
    for (const el of all('[data-gd="trace-mode"]')) active(el, el.dataset.value === mode);
    active(btn('pick'), picking);
    cta.disabled = !busy.hidden || !parts?.length || !!failure || !!problem;
    if (save) save.disabled = !busy.hidden || !parts?.length || !!problem;
    q('[data-trace-prompt]').hidden = !picking;
    q('[data-trace-color]').hidden = mode !== 'color';
    q('[data-trace-threshold]').hidden = mode !== 'ink';
    q('[data-trace-tolerance]').hidden = !remove.checked;
    for (const field of all('[data-trace-key]')) {
      const value = field.value;
      field.previousElementSibling.textContent =
        value + (['smooth', 'detail'].includes(field.dataset.traceKey) ? ' %' : '');
    }
    canvas.parentElement.dataset.page = view === 'design';

    if (view === 'design' && item) paint(canvas, page || s.page, s.size, pictures, {maxSide: 1400});
    else if (view === 'original' || !parts?.length) {
      canvas.width = frame.width;
      canvas.height = frame.height;
      canvas.getContext('2d').drawImage(original, 0, 0);
    } else {
      const dims = {width: frame.width, height: frame.height};
      const preview = tracedLayers(parts, frame, null, 'Grafik');
      paint(canvas, {layers: preview, background: 'transparent'}, dims, null, {pixelScale: 3});
    }
    viewport.update(view === 'design', picking);
    note.textContent =
      problem ||
      failure ||
      (result?.count
        ? result.count.toLocaleString('de-DE') + ' Punkte' + (result.simplified ? ' · Vereinfacht' : '')
        : '');
    note.dataset.error = !!problem || !!failure;
  }
  function preview() {
    problem = '';
    failure = '';
    parts = null;
    layers = null;
    page = null;
    try {
      if (!result?.layers.length) throw Error('Keine Konturen. Bitte die Einstellungen ändern.');
      parts = traceParts(result, colors);
      if (!parts.length) throw Error('Keine Konturen. Bitte die Einstellungen ändern.');
      if (item) {
        layers = tracedLayers(parts, frame, item, item.label || 'Vektorgrafik');
        try {
          page = session.preview(layers);
        } catch {
          failure = 'Das Design ist voll. Weniger Details wählen oder SVG laden.';
        }
      }
    } catch (error) {
      problem = error.message;
    }
    render();
  }
  function swatches(next) {
    colors = next;
    tracePalette(palette, colors);
    preview();
  }
  const runner = traceRunner(frame, data => {
    if (!dlg.open) return;
    busy.hidden = true;
    dlg.removeAttribute('aria-busy');
    if (data.error) {
      result = null;
      parts = null;
      layers = null;
      page = null;
      problem = data.error;
      tracePalette(palette, []);
      render();
      return;
    }
    result = data.result;
    if (first && !manual) {
      background.value = result.edges.color;
      remove.checked = result.edges.uniform;
    }
    first = false;
    swatches(result.layers.map((l, i) => manualColors.get(i) || l.color));
  });
  const manualColors = new Map();
  function trace(delay = 0) {
    busy.hidden = false;
    problem = '';
    failure = '';
    dlg.setAttribute('aria-busy', 'true');
    const settings = {
      mode,
      background: first && !manual ? 'auto' : remove.checked ? background.value : null,
      invert: control('invert').checked
    };
    for (const field of all('[data-trace-key]')) settings[field.dataset.traceKey] = Number(field.value);
    runner.run(settings, delay);
    render();
  }
  function recolor(initial) {
    if (!result) return;
    manualColors.clear();
    swatches(
      result.layers.map(({color}, i) => {
        if (initial) return color;
        const next = brand[i % brand.length];
        manualColors.set(i, next);
        return next;
      })
    );
  }
  function pick(e) {
    if (!picking || !canvas.width) return;
    const box = canvas.getBoundingClientRect();
    const x = Math.floor((frame.width * (e.clientX - box.left)) / box.width),
      y = Math.floor((frame.height * (e.clientY - box.top)) / box.height);
    if (x < 0 || y < 0 || x >= frame.width || y >= frame.height) return;
    const i = (y * frame.width + x) * 4;
    if (frame.data[i + 3] < 100) return;
    background.value =
      '#' + Array.from(frame.data.subarray(i, i + 3), v => v.toString(16).padStart(2, '0')).join('');
    manual = true;
    remove.checked = true;
    picking = false;
    view = 'result';
    trace();
  }

  dlg.oninput = e => {
    const field = e.target;
    if (field.matches('[data-trace-ink]')) {
      const i = Number(field.dataset.traceInk);
      field.title = colors[i] = field.value;
      manualColors.set(i, field.value);
      preview();
      return;
    }
    if (field === background) {
      manual = true;
      remove.checked = true;
      view = 'result';
      picking = false;
    }
    if (field === remove) manual = true;
    if (field.matches('[data-trace-key=colors]')) manualColors.clear();
    trace(field.type === 'range' || field.type === 'color' ? 100 : 0);
  };
  dlg.addEventListener('click', e => {
    const target = e.target.closest('button');
    if (!target || target.disabled) return;
    const {gd, value} = target.dataset;
    if (gd === 'trace-mode') {
      if (value !== mode) manualColors.clear();
      mode = value;
      view = 'result';
      picking = false;
      trace();
      return;
    }
    if (gd === 'trace-pick') {
      picking = !picking;
      view = picking ? 'original' : 'result';
      render();
    }
    if (gd === 'trace-view') {
      view = value;
      picking = false;
      render();
    }
    if (gd === 'trace-reset') recolor(true);
    if (gd === 'trace-brand') recolor(false);
    if (gd === 'trace-zoom') viewport.step(value);
    if (gd === 'trace-save' && parts?.length && busy.hidden) {
      const vector = vectorDocument(tracedLayers(parts, frame, null, 'Grafik'));
      downloadFile(new Blob([vector], {type: 'image/svg+xml'}), exportName(s.data.name) + '.svg');
    }
    if (gd === 'trace-apply' && !cta.disabled && busy.hidden) {
      try {
        if (item) session.apply(layers);
        else selected = parts;
        dlg.close();
        if (item) {
          if (!ctx.narrow() && s.grouped) ctx.selectPanel('adjust');
          else if (ctx.narrow()) ctx.selectPanel('');
        }
      } catch (error) {
        failure = error.message;
        render();
      }
    }
  });
  trace();
  return output;
}

import {btn, small, tabs, popup} from './ui.js';
import {backgroundMask, visibleBox} from './matte.js';
import {sourceBox} from './photo-paint.js';
import {clamp} from './layers.js';

function canvas(w, h, read = false) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c.getContext('2d', {willReadFrequently: read});
}
function stroke(c, {points, mode, diameter}) {
  c.save();
  c.globalCompositeOperation = mode === 'erase' ? 'destination-out' : 'source-over';
  const w = c.canvas.width,
    h = c.canvas.height;
  c.lineWidth = diameter * Math.min(w, h);
  c.lineCap = c.lineJoin = 'round';
  c.beginPath();
  const start = points[0];
  // A tap has no path length. Some canvases drop such a stroke even with
  // round line caps. Draw a round dab for both preview and exported masks.
  if (points.every(p => p.x === start.x && p.y === start.y)) {
    c.arc(start.x * w, start.y * h, c.lineWidth / 2, 0, Math.PI * 2);
    c.fill();
  } else {
    c.moveTo(start.x * w, start.y * h);
    for (const p of points) c.lineTo(p.x * w, p.y * h);
    c.stroke();
  }
  c.restore();
}

// Keep the original and the alpha matte separate. Restoring even partially
// transparent pixels never makes them more opaque than in the source.
function workbench(image, box, limit) {
  const k = Math.min(1, limit / Math.max(box.w, box.h), Math.sqrt(4_000_000 / (box.w * box.h)));
  const w = Math.max(1, Math.round(box.w * k)),
    h = Math.max(1, Math.round(box.h * k));
  const src = canvas(w, h, true),
    mask = canvas(w, h),
    out = canvas(w, h, true);
  src.imageSmoothingQuality = 'high';
  src.drawImage(image, box.x, box.y, box.w, box.h, 0, 0, w, h);
  const original = src.getImageData(0, 0, w, h);
  let base = null,
    last = '';
  function render({automatic, point, tolerance, strokes}) {
    const key = JSON.stringify([automatic, point, tolerance]);
    if (key !== last) {
      const alpha = automatic ? backgroundMask(original, tolerance, point) : null;
      base = mask.createImageData(w, h);
      for (let i = 0; i < w * h; i++) base.data[i * 4 + 3] = alpha ? alpha[i] : 255;
      last = key;
    }
    mask.putImageData(base, 0, 0);
    for (const line of strokes) stroke(mask, line);
    combine();
  }
  function combine() {
    out.globalCompositeOperation = 'copy';
    out.drawImage(src.canvas, 0, 0);
    out.globalCompositeOperation = 'destination-in';
    out.drawImage(mask.canvas, 0, 0);
  }
  function draw(line) {
    stroke(mask, line);
    combine();
  }
  return {original: src.canvas, out, render, draw};
}
async function saveCopy(ctx, image, item, options, trim) {
  const {s, pictures, library} = ctx;
  const job = workbench(image, sourceBox(image, item.source), 2560);
  job.render(options);
  const c = job.out,
    {width: w, height: h} = c.canvas;
  const box = visibleBox(c.getImageData(0, 0, w, h));
  if (!box) throw Error('Das Bild ist leer. Stelle das Motiv mit dem Pinsel wieder her.');
  let result = c.canvas;
  if (trim) {
    const cropped = canvas(box.w, box.h);
    cropped.drawImage(result, -box.x, -box.y);
    result = cropped.canvas;
  }
  const blob = await new Promise(resolve => result.toBlob(resolve, 'image/png'));
  if (!blob) throw Error('PNG konnte nicht erstellt werden.');
  const saved = await library.upload(
    new File([blob], 'Motiv-freigestellt.png', {type: 'image/png'}),
    'Freigestelltes Motiv'
  );
  const source = 'media:' + saved.id;
  await pictures.load(source);
  if (s.item?.id !== item.id || s.locked) throw Error('Die Kopie liegt in der Mediathek.');
  s.patch(trim ? {source, zoom: 1, panX: 0.5, panY: 0.5, fit: 'contain'} : {source});
}

const modes = [
  ['pick', 'Farbe wählen'],
  ['erase', 'Entfernen'],
  ['restore', 'Zurückmalen']
];
const initial = automatic => ({automatic, point: null, tolerance: 26, strokes: []});
function controls() {
  return `<div class="gd-matte-body">
    <div class="gd-matte-stage"><div class="gd-matte-paper">
      <canvas aria-label="Vorschau der freigestellten Grafik"></canvas><i hidden></i></div></div>
    <div class="gd-panel-stack">
      <label class="gd-row"><input type="checkbox" data-auto checked>Hintergrund entfernen</label>
      <label class="gd-slider"><span>Toleranz <output>26</output></span>
        <input type="range" min="0" max="100" value="26" data-tolerance></label>
      <div class="gd-mode-row">${tabs(modes, 'pick', 'tool')}</div>
      <small data-hint role="status"></small>
      <label class="gd-slider"><span>Pinselgröße <output>8 %</output></span>
        <input type="range" min="1" max="30" step=".5" value="8" data-diameter></label>
      <div class="gd-row gd-matte-controls">
        ${small('undo-matte', 'undo', 'Rückgängig')}${small('redo-matte', 'redo', 'Wiederholen')}
        ${btn('reset-matte', 'refresh', 'Zurücksetzen', 'gd-soft')}</div>
      <label class="gd-row"><input type="checkbox" data-trim>Leeren Rand abschneiden</label>
    </div>
  </div>
  <footer class="gd-pop-foot">
    <div class="gd-row">${small('out', 'minus', 'Verkleinern')}${btn('actual', '', '100 %')}${small('in', 'plus', 'Vergrößern')}</div>
    ${btn('dismiss', '', 'Abbrechen')}${btn('apply-cutout', 'check', 'Als Kopie verwenden', 'gd-primary')}
  </footer>`;
}
export async function cutout(ctx) {
  const item = ctx.s.item;
  if (item?.type !== 'photo' || ctx.s.locked) return;
  const image = await ctx.pictures.load(item.source);
  if (!image || ctx.s.item !== item) return;
  const bench = workbench(image, sourceBox(image, item.source), 960);
  const dialog = popup(ctx.root, 'Foto freistellen', controls(), 'gd-matte');
  const get = sel => dialog.querySelector(sel);
  const button = key => get(`[data-gd="${key}"]`);
  const paper = get('.gd-matte-paper'),
    stage = get('.gd-matte-stage'),
    ring = get('.gd-matte-paper i');
  const tolerance = get('[data-tolerance]'),
    size = get('[data-diameter]'),
    auto = get('[data-auto]');
  const display = bench.out.canvas,
    w = display.width,
    h = display.height;
  display.setAttribute('aria-label', 'Freistellung bearbeiten');
  get('canvas').replaceWith(display);
  let zoom = 1,
    mode = 'pick',
    saved = initial(true),
    line = null,
    frame;
  const undo = [],
    redo = [];
  function layout() {
    const k = zoom * Math.min((stage.clientWidth - 24) / w, (stage.clientHeight - 24) / h);
    paper.style.width = w * k + 'px';
    paper.style.height = h * k + 'px';
    button('actual').querySelector('span').textContent = zoom * 100 + ' %';
    button('out').disabled = zoom === 1;
    button('in').disabled = zoom === 4;
  }
  const observer = new ResizeObserver(layout);
  observer.observe(stage);
  dialog.addEventListener(
    'close',
    () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    },
    {once: true}
  );
  function refresh() {
    auto.checked = saved.automatic;
    tolerance.disabled = !saved.automatic;
    tolerance.value = saved.tolerance;
    tolerance.previousElementSibling.querySelector('output').value = saved.tolerance;
    size.closest('label').hidden = mode === 'pick';
    button('undo-matte').disabled = !undo.length;
    button('redo-matte').disabled = !redo.length;
    display.classList.toggle('gd-brushing', mode !== 'pick');
    get('[data-hint]').textContent =
      mode === 'pick'
        ? 'Klicke auf eine ruhige Hintergrundfarbe im Foto.'
        : mode === 'erase'
          ? 'Male über störende Bildteile.'
          : 'Male über das Motiv, um es wiederherzustellen.';
    for (const el of dialog.querySelectorAll('[data-gd="tool"]'))
      el.setAttribute('aria-pressed', String(mode === el.dataset.value));
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => bench.render(saved));
  }
  function remember() {
    undo.push(saved);
    if (undo.length > 60) undo.shift();
    redo.length = 0;
  }
  function change(values) {
    remember();
    saved = {...saved, ...values};
    refresh();
  }
  function back(forward) {
    const from = forward ? redo : undo;
    if (!from.length) return;
    (forward ? undo : redo).push(saved);
    saved = from.pop();
    refresh();
  }
  function locate(event) {
    const box = display.getBoundingClientRect();
    const x = (event.clientX - box.left) / box.width,
      y = (event.clientY - box.top) / box.height;
    ring.hidden = mode === 'pick' || event.pointerType === 'touch';
    ring.style.left = x * 100 + '%';
    ring.style.top = y * 100 + '%';
    ring.style.width = (Number(size.value) * Math.min(box.width, box.height)) / 100 + 'px';
    return {x, y};
  }
  display.onpointerdown = e => {
    if (!e.isPrimary || e.button !== 0 || ctx.busy()) return;
    const point = locate(e);
    if (mode === 'pick') return change({point, automatic: true});
    display.setPointerCapture(e.pointerId);
    line = {mode, diameter: Number(size.value) / 100, points: [point]};
    bench.draw(line);
  };
  display.onpointermove = e => {
    if (!e.isPrimary) return;
    const point = locate(e);
    if (line && display.hasPointerCapture(e.pointerId)) {
      const previous = line.points.at(-1);
      line.points.push(point);
      bench.draw({...line, points: [previous, point]});
    }
  };
  display.onpointerleave = () => (ring.hidden = true);
  display.onpointerup = e => {
    if (!line || !display.hasPointerCapture(e.pointerId)) return;
    const strokes = [...saved.strokes, line];
    line = null;
    change({strokes});
  };
  display.onlostpointercapture = () => {
    if (line) {
      line = null;
      refresh();
    }
  };
  auto.onchange = () => change({automatic: auto.checked});
  let adjusting = false;
  tolerance.oninput = () => {
    if (!adjusting) remember();
    adjusting = true;
    saved = {...saved, tolerance: Number(tolerance.value)};
    refresh();
  };
  tolerance.onchange = () => (adjusting = false);
  size.oninput = () => (size.previousElementSibling.querySelector('output').value = size.value + ' %');
  dialog.onkeydown = e => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      if (!ctx.busy()) back(e.shiftKey);
    }
  };
  dialog.addEventListener('click', e => {
    const el = e.target.closest('[data-gd]');
    if (!el || ctx.busy()) return;
    switch (el.dataset.gd) {
      case 'tool':
        mode = el.dataset.value;
        return refresh();
      case 'undo-matte':
        return back(false);
      case 'redo-matte':
        return back(true);
      case 'reset-matte':
        mode = 'pick';
        return change(initial(true));
      case 'in':
      case 'out':
      case 'actual': {
        const x = (stage.scrollLeft + stage.clientWidth / 2) / stage.scrollWidth;
        const y = (stage.scrollTop + stage.clientHeight / 2) / stage.scrollHeight;
        zoom = el.dataset.gd === 'actual' ? 1 : clamp(zoom + (el.dataset.gd === 'in' ? 1 : -1), 1, 4);
        layout();
        stage.scrollLeft = x * stage.scrollWidth - stage.clientWidth / 2;
        stage.scrollTop = y * stage.scrollHeight - stage.clientHeight / 2;
        return;
      }
      case 'apply-cutout':
        return ctx.task('Kopie wird gespeichert …', async () => {
          await saveCopy(ctx, image, item, saved, get('[data-trim]').checked);
          dialog.close();
          ctx.notify('Kopie in der Mediathek gespeichert.');
        });
    }
  });
  layout();
  refresh();
}

import {sourceBox} from './photo-paint.js';
import {applyBrush, brushRegion, paintHistory} from './retouch-engine.js';

function canvas(w, h, read = false) {
  const el = document.createElement('canvas');
  el.width = w;
  el.height = h;
  return el.getContext('2d', {willReadFrequently: read});
}
function processor() {
  let thread = null,
    finish = null,
    timer = 0,
    local = false;
  function stop() {
    clearTimeout(timer);
    thread?.terminate();
    thread = null;
    finish?.({changed: false});
    finish = null;
  }
  function process(frame, mask, settings) {
    const fallback = () => ({frame, changed: applyBrush(frame, mask, settings)});
    if (local || frame.width * frame.height < 96000) return Promise.resolve(fallback());
    return new Promise((resolve, reject) => {
      finish = resolve;
      // Some hosts block worker module loading. Keep a safe inline path
      // and let a failed worker release its copy of the input.
      function retry() {
        clearTimeout(timer);
        finish = null;
        thread?.terminate();
        thread = null;
        local = true;
        try {
          resolve(fallback());
        } catch (error) {
          reject(error);
        }
      }
      try {
        if (!thread) thread = new Worker(new URL('./retouch-worker.js', import.meta.url), {type: 'module'});
        thread.onmessage = ({data}) => {
          clearTimeout(timer);
          finish = null;
          if (data.error) reject(Error(data.error));
          else resolve(data);
        };
        thread.onerror = e => {
          e.preventDefault();
          retry();
        };
        thread.onmessageerror = retry;
        thread.postMessage({frame, mask, settings});
        timer = setTimeout(retry, 16000);
      } catch {
        retry();
      }
    });
  }
  return {process, stop};
}
function dab(g, diameter, from, to) {
  g.beginPath();
  if (!to || (from.x === to.x && from.y === to.y)) {
    g.arc(from.x, from.y, diameter / 2, 0, Math.PI * 2);
    g.fill();
  } else {
    g.lineWidth = diameter;
    g.lineCap = 'round';
    g.moveTo(from.x, from.y);
    g.lineTo(to.x, to.y);
    g.stroke();
  }
}
export function photoStudio(image, source) {
  const box = sourceBox(image, source);
  const ratio = Math.min(1, 2560 / Math.max(box.w, box.h), Math.sqrt(4e6 / (box.w * box.h)));
  const width = Math.max(1, Math.round(box.w * ratio)),
    height = Math.max(1, Math.round(box.h * ratio));
  const original = canvas(width, height, true),
    out = canvas(width, height, true),
    brush = canvas(width, height, true);
  original.imageSmoothingQuality = 'high';
  original.drawImage(image, box.x, box.y, box.w, box.h, 0, 0, width, height);
  const history = paintHistory(out);
  const worker = processor();
  let busy = false,
    closed = false;
  function reset() {
    if (closed || busy) return;
    history.clear();
    out.clearRect(0, 0, width, height);
    out.drawImage(original.canvas, 0, 0);
    clear();
  }
  const clear = () => brush.clearRect(0, 0, width, height);
  brush.fillStyle = brush.strokeStyle = '#6b52fb';
  reset();
  function paint(diameter, from, to) {
    if (!closed && !busy) dab(brush, diameter, from, to);
  }
  async function apply(points, settings) {
    if (busy || closed || !points.length) return;
    busy = true;
    try {
      const {mode, diameter, radius, origin} = settings;
      const {x, y, w, h} = brushRegion(width, height, points, diameter, mode, radius);
      if (w < 1 || h < 1) return false;
      const coverage = brush.getImageData(x, y, w, h).data;
      const mask = new Uint8ClampedArray(w * h);
      for (let i = 0; i < mask.length; i++) mask[i] = coverage[i * 4 + 3];
      let pixels;
      if (mode === 'restore') pixels = original.getImageData(x, y, w, h).data;
      if (mode === 'stamp') {
        if (!origin) throw Error('Bitte eine Quelle im Bild wählen.');
        pixels = out.getImageData(
          x + Math.round(origin.x - points[0].x),
          y + Math.round(origin.y - points[0].y),
          w,
          h
        ).data;
      }
      const before = out.getImageData(x, y, w, h);
      const input = {width: w, height: h, data: new Uint8ClampedArray(before.data)};
      const {changed, frame} = await worker.process(input, mask, {...settings, source: pixels});
      if (!closed && changed) {
        history.record(x, y, before);
        out.putImageData(new ImageData(frame.data, w, h), x, y);
      }
      return changed;
    } finally {
      busy = false;
      if (!closed) clear();
    }
  }
  function close() {
    closed = true;
    worker.stop();
    history.clear();
    for (const g of [original, out, brush]) g.canvas.width = g.canvas.height = 1;
  }
  return {
    width,
    height,
    original: original.canvas,
    display: out.canvas,
    mask: brush.canvas,
    reset,
    clear,
    apply,
    paint,
    history,
    close,
    get touched() {
      return history.touched;
    },
    get busy() {
      return busy;
    }
  };
}

export async function saveRetouch(ctx, item, source, display) {
  const {s, pictures, library} = ctx;
  const fresh = () => s.item === item && item.source === source && !s.locked;
  if (!fresh()) throw Error('Bitte das Foto erneut auswählen.');
  const blob = await new Promise(r => display.toBlob(r, 'image/png'));
  if (!blob) throw Error('PNG konnte nicht erstellt werden.');
  if (!fresh()) throw Error('Bitte das Foto erneut auswählen.');
  const saved = await library.upload(
    new File([blob], 'Foto-Retusche.png', {type: 'image/png'}),
    'Bearbeitetes Foto'
  );
  const copy = 'media:' + saved.id;
  await pictures.load(copy);
  if (!fresh()) throw Error('Die Kopie liegt in der Mediathek.');
  s.patch({source: copy});
}

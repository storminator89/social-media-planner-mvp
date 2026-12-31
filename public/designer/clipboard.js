import {designLimits} from '../workflows/design-model.mjs';
import {clamp, copies, scaleItems, shorter, uid, union} from './layers.js';
import {newType} from './typography.js';

// Native clipboard events contain only a random, session-local lookup token.
// No document names, media ids or layer data are read from external markup.
export const clipType = 'application/x-takt-designer-reference';
const limit = 8;
export function designClipboard() {
  let entries = [];
  function save(s, docId, cut = false) {
    if (!s.selected.length || s.selected.some(l => l.hidden))
      throw Error('Bitte sichtbare Ebenen auswählen.');
    if (cut && s.locked) throw Error('Entsperre die Auswahl vor dem Ausschneiden.');
    const items = structuredClone(s.selected);
    const clip = {token: uid(), items, cut, docId, index: s.index, name: s.data.name, size: {...s.size}};
    const previous = entries[0];
    if (
      previous &&
      previous.docId === docId &&
      previous.index === clip.index &&
      previous.cut === cut &&
      previous.size.width === s.size.width &&
      previous.size.height === s.size.height &&
      JSON.stringify(previous.items) === JSON.stringify(items)
    )
      return previous;
    entries = [clip, ...entries].slice(0, limit);
    return clip;
  }
  return {
    style: null,
    get entries() {
      return entries;
    },
    get latest() {
      return entries[0];
    },
    get(token) {
      return entries.find(item => item.token === token);
    },
    save,
    remove(token) {
      entries = entries.filter(item => item.token !== token);
    },
    clear() {
      entries = [];
      this.style = null;
    }
  };
}

export function clipText(items) {
  return items.every(l => l.type === 'text') ? items.map(l => l.text).join('\n') : '';
}

export function clipboardPayload(board, data) {
  if (!data) return null;
  const token = data.getData(clipType);
  if (token) {
    const clip = board.get(token);
    if (clip) return {clip};
  }
  // Prefer image over an optional caption or source URL copied by the OS.
  for (const file of data.files || []) if (file.type.startsWith('image/')) return {file};
  const text = data.getData('text/plain');
  if (text?.trim()) return {text};
  return token ? {expired: true} : null;
}

export function plainLayer(s, value) {
  const text = value
    .toWellFormed()
    .replace(/\r\n?/g, '\n')
    .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, '')
    .trim();
  if (!text) return;
  if (text.length > designLimits.text)
    throw Error(
      'Ein Textfeld fasst höchstens ' +
        designLimits.text +
        ' Zeichen. Bitte einen kürzeren Abschnitt kopieren.'
    );
  const layer = newType(s, 'body');
  layer.text = text;
  const lines = text.split('\n').reduce((n, line) => n + Math.max(1, Math.ceil(line.length / 32)), 0);
  const max = s.size.height * 0.78;
  layer.size = Math.max(1, Math.min(layer.size, max / (lines * layer.leading)));
  layer.h = clamp(layer.size * layer.leading * lines, 1, max);
  layer.y = (s.size.height - layer.h) / 2;
  if (lines > 1) layer.align = 'left';
  return layer;
}

export function clipSample(clip) {
  const b = union(clip.items);
  const margin = Math.max(1, Math.max(b.w, b.h) * 0.07);
  const layers = clip.items.map(l => ({...l, x: l.x - b.x + margin, y: l.y - b.y + margin, hidden: false}));
  return {
    size: {width: b.w + 2 * margin, height: b.h + 2 * margin},
    page: {background: 'transparent', layers}
  };
}

export function pastedLayers(clip, s, docId, place = 'auto', point) {
  if (!clip?.items.length) throw Error('Die Zwischenablage ist leer.');
  const out = copies(clip.items, 0);
  const b = union(out),
    size = s.size;
  const same = size.width === clip.size.width && size.height === clip.size.height;
  const repeat = place === 'auto' && same && clip.docId === docId && clip.index === s.index && !clip.cut;
  const original = same && !point && (place === 'origin' || (place === 'auto' && !repeat));
  const scale = same ? 1 : Math.min(size.width / clip.size.width, size.height / clip.size.height);
  const w = b.w * scale,
    h = b.h * scale;
  const offset = repeat ? shorter(size) * 0.035 : 0;
  const relativeX = (b.x + b.w / 2) / clip.size.width;
  const relativeY = (b.y + b.h / 2) / clip.size.height;
  let cx = point?.x ?? (place === 'center' ? size.width / 2 : size.width * relativeX + offset);
  let cy = point?.y ?? (place === 'center' ? size.height / 2 : size.height * relativeY + offset);
  if (!original) {
    const inside = (center, total, dim) =>
      dim >= total ? total / 2 : clamp(center, dim / 2, total - dim / 2);
    cx = inside(cx, size.width, w);
    cy = inside(cy, size.height, h);
  }
  for (const layer of out) {
    layer.locked = false;
    if (!original) delete layer.grid;
    if (layer.group && out.filter(l => l.group === layer.group).length === 1) delete layer.group;
  }
  if (original) return out;
  return scaleItems(out, b, {x: cx - w / 2, y: cy - h / 2, w, h});
}

export function pasteClip(ctx, clip, place = 'auto', point) {
  const layers = pastedLayers(clip, ctx.s, ctx.docId, place, point);
  ctx.s.add(layers);
  return layers;
}

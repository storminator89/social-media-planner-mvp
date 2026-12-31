import {designFormats, formatFor, safeArea} from '../workflows/design-formats.mjs';
import {inspectDesign} from '../workflows/design-model.mjs';
import {outerBounds} from './layers.js';
import {resizeDesign} from './templates.js';

export function presentationFor(size) {
  const f = formatFor(size);
  if (!f) throw Error('Das Format ist nicht verfügbar.');
  if (!f.platform) return 'art';
  if (f.usage === 'avatar') return 'avatar';
  if (f.usage === 'banner') return 'banner';
  if (f.usage === 'story' || f.id === 'pinterest-story') return 'story';
  if (f.width < f.height && (f.usage === 'cover' || f.platform === 'tiktok' || f.id.endsWith('-full')))
    return 'short';
  if (f.platform === 'pinterest') return 'pin';
  if (f.platform === 'youtube' && f.usage === 'cover') return 'video';
  if (f.platform === 'instagram') return 'image';
  return 'feed';
}

export function previewFormats(size) {
  const original = formatFor(size);
  if (!original) throw Error('Das Format ist nicht verfügbar.');
  return original.id === 'custom' ? [original, ...designFormats] : designFormats;
}
export function keepPlacement(current, platform, options = designFormats) {
  const choices = options.filter(f => f.platform === platform);
  return (
    choices.find(f => f.id === current.id) ||
    choices.find(
      f =>
        presentationFor(f) === presentationFor(current) &&
        f.width * current.height === f.height * current.width
    ) ||
    choices.find(f => f.usage === current.usage && f.width * current.height === f.height * current.width) ||
    choices.find(f => ['story', 'avatar', 'banner'].includes(current.usage) && current.usage === f.usage) ||
    choices[0]
  );
}

function circleOutside(b, w, h) {
  return [b.x, b.x + b.w].some(x =>
    [b.y, b.y + b.h].some(y => (x / w - 0.5) ** 2 + (y / h - 0.5) ** 2 > 0.250001)
  );
}
// Flag only visible information. Photos, decorative marks and intentional
// bleed are normal. The margin is advisory and never part of export.
export function previewEdges(page, size) {
  const area = safeArea(size),
    out = [],
    w = size.width,
    h = size.height;
  const normal = ['feed', 'image', 'art', 'video', 'pin'].includes(presentationFor(size));
  for (const layer of page.layers) {
    if (layer.hidden || !layer.opacity || !['text', 'chart', 'qr'].includes(layer.type)) continue;
    if (layer.type === 'text' && !layer.text.trim()) continue;
    const b = outerBounds(layer);
    const clipped = b.x < -0.5 || b.y < -0.5 || b.x + b.w > w + 0.5 || b.y + b.h > h + 0.5;
    let caution = false;
    if (area.circle) caution = circleOutside(b, w, h);
    else if (normal && layer.type !== 'qr') {
      // An inset guide is optional in the feed, there are no controls
      // overlaid here. Avoid warnings for intentional running headers.
      caution = b.x < w * 0.01 || b.y < h * 0.01 || b.x + b.w > w * 0.99 || b.y + b.h > h * 0.99;
    } else {
      const iw = Math.max(0, Math.min(b.x + b.w, (area.x + area.w) * w) - Math.max(b.x, area.x * w));
      const ih = Math.max(0, Math.min(b.y + b.h, (area.y + area.h) * h) - Math.max(b.y, area.y * h));
      caution = iw * ih < b.w * b.h * (layer.type === 'qr' ? 0.985 : 0.68);
    }
    if (clipped || caution) out.push({layer, clipped});
  }
  return out.sort((a, b) => Number(b.clipped) - Number(a.clipped));
}

export function postLayout(state) {
  const source = structuredClone(state.data),
    snapshot = JSON.stringify(source);
  const original = formatFor(source.size),
    formats = previewFormats(source.size);
  const checked = () => {
    if (JSON.stringify(state.data) !== snapshot)
      throw Error('Das Design wurde geändert. Bitte öffne die Vorschau erneut.');
  };
  function render(id) {
    const target = formats.find(f => f.id === id);
    if (!target) throw Error('Das Format ist nicht verfügbar.');
    const doc = structuredClone(source);
    if (id === original.id) return doc;
    const candidate = resizeDesign(doc, target);
    inspectDesign(candidate);
    return candidate;
  }
  function apply(id, index) {
    checked();
    if (id === original.id) {
      if (index !== state.index) state.navigate(index);
      return;
    }
    const next = render(id);
    state.change(doc => Object.assign(doc, next), {event: 'format', index, select: []});
  }
  function copy(id) {
    checked();
    const next = render(id);
    next.name = source.name.slice(0, 60).toWellFormed() + ' · ' + next.size.width + ' × ' + next.size.height;
    return next;
  }
  return {original, formats, render, copy, apply};
}

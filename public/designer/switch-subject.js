import {center, rotate, normalizeLayer} from './layers.js';
import {illustrations} from './illustration-index.js';
import {printVariant, subjectTemplate} from './illustration-templates.js';
import {topics} from './topics.js';
import {designLimits} from '../workflows/design-model.mjs';

const choices = illustrations.map(art => ({
  id: 'subject-' + art.id,
  label: art.label,
  name: art.label,
  tags: [art.title, art.tags, art.sub, art.brand].join(' '),
  group: topics.find(topic => topic.id === art.topic).name,
  art
}));

// Match only the original drawing IDs. Extra copies and other vector
// groups inserted from Elements must stay independent.
export function subjectSource(doc, index) {
  const page = doc.pages[index],
    variant = printVariant(page?.template);
  if (!variant) return;
  const seed = subjectTemplate(variant, variant.subject.id).create(doc.size);
  const vectors = seed.layers.filter(l => l.shape === 'vector');
  const originals = new Map(vectors.map(l => [l.id, l]));
  const parts = page.layers.filter(l => originals.has(l.id));
  if (!parts.length || parts.some(l => l.shape !== 'vector' || l.hidden || l.locked || l.photoFill)) return;
  const selected = new Set(parts);
  const other = page.layers.filter(l => !selected.has(l));
  const options = choices.filter(
    choice =>
      other.length + choice.art.labels.length <= designLimits.layers || choice.art.id === variant.subject.id
  );
  // Lead with the current drawing and its theme so the list opens at
  // the top, even for the final chapter. Other subjects keep their order.
  const rank = c => (c.art.id === variant.subject.id ? 0 : c.art.topic === variant.subject.topic ? 1 : 2);
  options.sort((a, b) => rank(a) - rank(b));
  return {
    page,
    index,
    size: doc.size,
    variant,
    choices: options,
    parts,
    originals,
    selected,
    subject: true,
    retail: variant.retail
  };
}

// Moving, rotating and scaling a group is one similarity transform. Anchor
// it on the largest surviving part for better precision. If the drawing
// has instead been rearranged freehand, use the layout's original frame.
function placement({parts, originals}) {
  const anchor = parts.reduce((a, b) => (a.w * a.h >= b.w * b.h ? a : b));
  const ref = originals.get(anchor.id),
    from = center(ref),
    to = center(anchor);
  const scale = ref.w > ref.h ? anchor.w / ref.w : anchor.h / ref.h;
  const turn = anchor.angle - ref.angle;
  const move = l => {
    const point = center(l);
    return rotate({x: to.x + (point.x - from.x) * scale, y: to.y + (point.y - from.y) * scale}, to, turn);
  };
  if (
    !parts.every(l => {
      const base = originals.get(l.id);
      const p = move(base),
        q = center(l);
      return (
        Math.abs(l.angle - base.angle - turn) < 0.025 &&
        Math.hypot(p.x - q.x, p.y - q.y) < 1.5 &&
        Math.abs(l.w - base.w * scale) < 1.5 &&
        Math.abs(l.h - base.h * scale) < 1.5
      );
    })
  )
    return l => l;
  if (scale === 1 && turn === 0 && from.x === to.x && from.y === to.y) return l => l;
  return l => {
    const point = move(l);
    const w = l.w * scale,
      h = l.h * scale;
    return normalizeLayer({...l, x: point.x - w / 2, y: point.y - h / 2, w, h, angle: l.angle + turn});
  };
}

export function replaceSubject(source, choice) {
  const {page, variant, size, parts, selected} = source;
  const id = choice.art.id;
  if (variant.subject.id === id) return structuredClone(page);
  const seed = subjectTemplate(variant, id).create(size);
  const place = placement(source);
  const graphic = seed.layers.filter(l => l.shape === 'vector').map(place);
  const foreign = page.layers.filter(l => !selected.has(l));
  if (foreign.some(l => graphic.some(g => g.id === l.id || g.group === l.group)))
    throw Error('Diese Illustration ist bereits als separate Gruppe vorhanden.');
  // Keep shared animation and opacity on the replacement, not per-path
  // colors, transparencies or geometry belonging to the previous drawing.
  const first = parts[0];
  for (const prop of ['motion', 'opacity', 'blend']) {
    if (!Object.hasOwn(first, prop) || (prop === 'opacity' && first[prop] === 1)) continue;
    if (parts.every(l => JSON.stringify(l[prop]) === JSON.stringify(first[prop])))
      for (const l of graphic) l[prop] = structuredClone(first[prop]);
  }
  const i = page.layers.indexOf(first);
  const layers = structuredClone(foreign);
  layers.splice(i, 0, ...graphic);
  return {...page, template: seed.template, layers};
}

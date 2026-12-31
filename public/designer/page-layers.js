import {designLimits, inspectDesign} from '../workflows/design-model.mjs';
import {layerStyle, applyStyle} from './styling.js';
import {chartCaption} from './chart-captions.js';
import {changeText} from './text.js';
import {copies, union, normalizeLayer} from './layers.js';

const counter = id => id === 'number' || id === 'folio';
const product = id => /^item[0-5]-/.test(id);
const own = id => /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(id);
const label = l => l.label?.trim().toLocaleLowerCase('de-DE');
export function canTransfer(items) {
  return !!items.length && items.every(l => l.type !== 'blank' && !l.hidden && !l.locked && l.opacity > 0);
}

function lookup(layers, source) {
  const key = label(source);
  const same = layers.find(l => l.id === source.id && l.type === source.type);
  if (same && (own(source.id) || !key || label(same) === key)) return same;
  if (!key) return;
  const list = layers.filter(l => l.type === source.type && label(l) === key);
  if (list.length === 1) return list[0];
}

function copyContent(page, from, to) {
  if (from.type === 'text') {
    changeText(to, from.text);
  } else if (from.type === 'photo') {
    to.source = from.source;
    delete to.matte;
    if (from.matte) to.matte = structuredClone(from.matte);
  } else if (from.type === 'chart') {
    const next = {...to, cells: structuredClone(from.cells)};
    const caption = chartCaption(page, to, next);
    if (caption) {
      const prior = page.layers.find(l => l.id === caption.id);
      if (!prior.locked && !prior.hidden) Object.assign(prior, caption);
    }
    Object.assign(to, next);
  } else if (from.type === 'qr') to.link = from.link;
  else if (from.photoFill) to.photoFill = structuredClone(from.photoFill);
}
function blocked(targets, items, mode) {
  if (!targets.every(Boolean) || new Set(targets).size !== targets.length)
    return 'Keine eindeutige Entsprechung';
  if (targets.some(t => t.locked)) return 'Ebene gesperrt';
  if (targets.some(t => t.hidden)) return 'Ebene ausgeblendet';
  if (mode === 'content') {
    if ([...items, ...targets].some(l => counter(l.id) || product(l.id)))
      return 'Artikel und Seitenzahlen geschützt';
    if (targets.some((t, i) => t.type === 'chart' && t.chart !== items[i].chart))
      return 'Anderer Diagrammtyp';
  }
  if (mode === 'position' && targets.some(t => t.grid)) return 'Teil einer Collage';
  return '';
}
export function layerTransfer(s) {
  const origin = JSON.stringify(s.data),
    source = s.index,
    items = structuredClone(s.selected);
  if (!canTransfer(items)) throw Error('Bitte sichtbare, entsperrte Ebenen wählen.');
  const rules = [
    ...(items.every(l => ['text', 'photo', 'qr', 'chart'].includes(l.type) || l.photoFill)
      ? ['content']
      : []),
    'style',
    'position'
  ];
  const data = s.data;
  const pages = data.pages;
  const matches = pages.map(p => items.map(l => lookup(p.layers, l)));
  const linked = rules.filter(mode =>
    matches.some((targets, i) => {
      if (i === source || !targets.every(Boolean) || new Set(targets).size !== targets.length) return false;
      if (mode === 'content' && [...items, ...targets].some(l => counter(l.id) || product(l.id)))
        return false;
      return true;
    })
  );
  const modes = [...linked, 'copy'];
  const selected = pages.map((page, i) =>
    i === source
      ? []
      : copies(items, 0).map((layer, j) => {
          const original = items[j];
          if (layer.group && items.filter(o => o.group === original.group).length === 1) delete layer.group;
          // Match copies made on a previously empty page without giving a new
          // price or page number a template role. Never shadow an existing layer.
          if (
            (own(original.id) || ['brand', 'logo'].includes(original.id)) &&
            !page.layers.some(l => l.id === original.id)
          )
            layer.id = original.id;
          return layer;
        })
  );
  function candidate(i, {mode, behind = false, anchor = 'original', margin = 4}) {
    const initial = pages[i];
    if (i === source || !initial || !modes.includes(mode))
      throw Error('Diese Zielseite ist nicht verfügbar.');
    const page = structuredClone(initial);
    const disabled = reason => ({index: i, reason, page: initial});
    if (mode === 'copy') {
      if (page.layers.length + items.length > designLimits.layers)
        return disabled('Kein Platz für weitere Ebenen');
      let stamped = structuredClone(selected[i]);
      if (anchor !== 'original') {
        const [ax, ay] = anchor.split(':').map(Number);
        if (
          ![ax, ay].every(x => [0, 0.5, 1].includes(x)) ||
          !Number.isFinite(margin) ||
          margin < 0 ||
          margin > 25
        )
          throw Error('Position prüfen.');
        const bounds = union(stamped),
          inset = (Math.min(data.size.width, data.size.height) * margin) / 100;
        const align = (size, dim, at) =>
          at === 0.5 || dim + 2 * inset >= size ? (size - dim) / 2 : at === 0 ? inset : size - dim - inset;
        const dx = align(data.size.width, bounds.w, ax) - bounds.x,
          dy = align(data.size.height, bounds.h, ay) - bounds.y;
        for (const l of stamped) {
          l.x += dx;
          l.y += dy;
          delete l.grid;
          normalizeLayer(l);
        }
      }
      if (behind) page.layers.unshift(...stamped);
      else page.layers.push(...stamped);
    } else {
      const reason = blocked(matches[i], items, mode);
      if (reason) return disabled(reason);
      for (const [j, l] of items.entries()) {
        const target = page.layers.find(t => t.id === matches[i][j].id);
        if (mode === 'position') {
          for (const key of ['x', 'y', 'w', 'h', 'angle']) target[key] = l[key];
        } else if (mode === 'style') {
          const keep = target.photoFill;
          applyStyle(target, layerStyle(l));
          if (keep) target.photoFill = keep;
          else delete target.photoFill;
        } else copyContent(page, l, target);
      }
    }
    if (JSON.stringify(page) === JSON.stringify(initial)) return disabled('Schon gleich');
    try {
      inspectDesign({...data, pages: [page]});
    } catch {
      return disabled('Diese Kombination passt nicht');
    }
    return {index: i, reason: '', page};
  }
  // For a copy, both views show the intended destination. For a move,
  // keep the same layer in view as its original geometry changes.
  function detail(row, mode, before = false) {
    const layers = mode === 'copy' ? selected[row.index] : matches[row.index];
    const page = before && mode !== 'copy' ? pages[row.index] : row.page;
    const items = layers.map(l => l && page.layers.find(t => t.id === l.id)).filter(Boolean);
    if (!items.length) return;
    return layerWindow(items, data.size);
  }
  function preview(settings) {
    return pages.flatMap((p, i) => (i === source ? [] : [candidate(i, settings)]));
  }
  function plan(settings, indices) {
    if (JSON.stringify(s.data) !== origin || s.index !== source)
      throw Error('Das Design wurde geändert. Bitte öffne die Auswahl erneut.');
    if (!indices.length) throw Error('Wähle mindestens eine Seite.');
    const next = pages.slice();
    for (const i of new Set(indices)) {
      const change = candidate(i, settings);
      if (change.reason) throw Error(change.reason);
      next[i] = change.page;
    }
    if (next.reduce((n, p) => n + p.layers.length, 0) > designLimits.total)
      throw Error('Zu viele Ebenen. Wähle weniger Seiten aus.');
    inspectDesign({...data, pages: next});
    return next;
  }
  function apply(settings, indices) {
    const next = plan(settings, indices);
    return s.change(
      doc => {
        doc.pages = next;
      },
      {event: 'all-styles'}
    );
  }
  return {source, items, modes, preview, detail, plan, apply};
}

// Only the area shown in the preview needs a bitmap. In particular do not
// rasterise an entire poster at the zoom needed to inspect a small logo.
export function layerWindow(items, size) {
  const box = union(items);
  const x = Math.max(0, box.x),
    y = Math.max(0, box.y);
  const right = Math.min(size.width, box.x + box.w),
    bottom = Math.min(size.height, box.y + box.h);
  if (right <= x || bottom <= y) return;
  const w = right - x,
    h = bottom - y;
  const width = Math.min(size.width, Math.ceil(Math.max(100, 1.3 * w, 1.45 * h)));
  const height = Math.min(size.height, Math.ceil(Math.max(80, 1.55 * h, 0.42 * w)));
  return {
    x: Math.min(size.width - width, Math.max(0, Math.floor((x + right - width) / 2))),
    y: Math.min(size.height - height, Math.max(0, Math.floor((y + bottom - height) / 2))),
    width,
    height
  };
}

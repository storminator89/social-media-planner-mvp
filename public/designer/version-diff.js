import {productLabels} from './offers.js';

const labels = Object.freeze({
  title: 'Titel',
  brand: 'Marke',
  body: 'Text',
  subtitle: 'Untertitel',
  saving: 'Rabatt',
  discount: 'Rabatt',
  store: 'Markt',
  valid: 'Zeitraum',
  date: 'Datum',
  cta: 'Aufruf',
  kicker: 'Rubrik'
});
const changed = (a, b) => JSON.stringify(a) !== JSON.stringify(b);
const short = phrase => {
  const clean = String(phrase ?? '')
    .trim()
    .replace(/\s+/gu, ' ');
  return clean.length > 94 ? clean.slice(0, 93).toWellFormed() + '…' : clean;
};
function caption(layer) {
  if (layer.label) return layer.label;
  const m = /^item(\d+)-(.+)$/.exec(layer.id);
  const id = m ? m[2] : layer.id;
  const prefix = m ? 'Artikel ' + (Number(m[1]) + 1) + ' · ' : '';
  const fallback =
    layer.type === 'photo'
      ? 'Foto'
      : layer.type === 'qr'
        ? 'QR-Code'
        : layer.type === 'chart'
          ? layer.chart === 'table'
            ? 'Tabelle'
            : 'Diagramm'
          : layer.type === 'text'
            ? 'Text'
            : 'Element';
  return (
    prefix +
    (Object.hasOwn(productLabels, id) ? productLabels[id] : Object.hasOwn(labels, id) ? labels[id] : fallback)
  );
}

// Match editable fields by page position and stable layer IDs. Summarize
// geometric changes once instead of listing every coordinate in a template.
function pageDiff(earlier, now) {
  const result = [];
  const describe = (title, from = '', to = '') => result.push({title, from: short(from), to: short(to)});
  if (!earlier || !now) {
    describe(earlier ? 'Seite entfernt' : 'Seite hinzugefügt');
    return result;
  }
  if (!changed(earlier, now)) return result;
  let removed = 0,
    formatted = 0;
  const remaining = new Map(now.layers.map(l => [l.id, l]));
  for (const a of earlier.layers) {
    const b = remaining.get(a.id);
    if (!b || a.type !== b.type) {
      removed++;
      continue;
    }
    remaining.delete(a.id);
    if (!changed(a, b)) continue;
    const label = caption(a);
    if (a.type === 'text' && a.text !== b.text) describe(label, a.text, b.text);
    else if (a.type === 'qr' && a.link !== b.link) describe(label, a.link, b.link);
    else if (a.type === 'chart' && changed(a.cells, b.cells)) {
      let rows = 0;
      for (let i = 0; i < Math.max(a.cells.length, b.cells.length); i++) {
        const from = a.cells[i] || [],
          to = b.cells[i] || [];
        if (changed(from, to)) {
          rows++;
          if (rows <= 4) describe(label + ' · Zeile ' + (i + 1), from.join(' · '), to.join(' · '));
        }
      }
      if (rows > 4) describe(rows - 4 + (rows === 5 ? ' weitere Zeile' : ' weitere Zeilen'));
    } else if (a.type === 'photo' && a.source !== b.source) describe(label + ' ersetzt');
    else if (a.hidden !== b.hidden) describe(label + (b.hidden ? ' ausgeblendet' : ' eingeblendet'));
    else formatted++;
  }
  const inserted = remaining.size;
  if (earlier.alt !== now.alt) describe('Alternativtext', earlier.alt, now.alt);
  const layers = n => n + (n === 1 ? ' Ebene' : ' Ebenen');
  if (inserted) describe(layers(inserted) + ' hinzugefügt');
  if (removed) describe(layers(removed) + ' entfernt');
  if (formatted) describe(layers(formatted) + ' angepasst');
  if (earlier.background !== now.background) describe('Hintergrund geändert');
  if (!result.length) describe('Gestaltung geändert');
  return result;
}
export function designChanges(earlier, now) {
  const common = [];
  if (earlier.name !== now.name) common.push({title: 'Designname', from: earlier.name, to: now.name});
  if (changed(earlier.size, now.size)) {
    const size = s => s.width + ' × ' + s.height + ' px';
    common.push({title: 'Format', from: size(earlier.size), to: size(now.size)});
  }
  const pages = Array.from({length: Math.max(earlier.pages.length, now.pages.length)}, (_, i) =>
    pageDiff(earlier.pages[i], now.pages[i])
  );
  return {common, pages, count: common.length + pages.reduce((n, list) => n + list.length, 0)};
}

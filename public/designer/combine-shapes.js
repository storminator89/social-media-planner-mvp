import {designLimits, inspectDesign} from '../workflows/design-model.mjs';
import {penFromLayer, canTrace, penLayer} from './pen-geometry.js';
import {combineContours, shapeRegions} from './combine-contours.js';

export function canCombine(selection) {
  return (
    selection?.length >= 2 &&
    selection.length <= 16 &&
    selection.every(l => canTrace(l) && !l.locked && !l.hidden && !l.outline && l.opacity > 0)
  );
}

export function combineSession(s) {
  const items = s.selected;
  if (!canCombine(items)) throw Error('Bitte zwei bis 16 gefüllte Formen auswählen.');
  const index = s.index,
    original = JSON.stringify(s.data),
    selected = new Set(items.map(l => l.id));
  const docs = items.map(l => penFromLayer(l, s.size));
  const regions = shapeRegions(docs);
  const cache = new Map();
  function result(op, source = 0) {
    if (!Number.isInteger(source) || !items[source]) throw Error('Bitte eine Grundform wählen.');
    const key = op === 'minus' ? op + source : op;
    if (!cache.has(key)) cache.set(key, combineContours(regions, op, source));
    const paths = cache.get(key);
    if (!paths.length) return null;
    // The base owns the paint and stack position. Curves are already in
    // page coordinates, so a second rotation would move the result.
    const layer = penLayer(
      {...docs[source], paths, rule: 'nonzero'},
      {...items[source], angle: 0},
      items[source].id
    );
    if (!layer) return null;
    const layers = s.page.layers.flatMap(l => (l.id === layer.id ? [layer] : selected.has(l.id) ? [] : [l]));
    if (layer.group && !layers.some(l => l !== layer && l.group === layer.group)) delete layer.group;
    const page = {...s.page, layers};
    const pages = [...s.data.pages];
    pages[index] = page;
    inspectDesign({...s.data, pages});
    return {page, layer};
  }
  function commit(op, source = 0, copy = false) {
    if (s.index !== index || JSON.stringify(s.data) !== original)
      throw Error('Die Seite wurde geändert. Bitte die Formen erneut wählen.');
    if (copy && s.data.pages.length >= designLimits.pages) throw Error('Alle Seiten sind belegt.');
    const next = result(op, source);
    if (!next) throw Error('Keine gemeinsame Fläche.');
    const cursor = copy ? index + 1 : index;
    return s.change(doc => doc.pages.splice(cursor, copy ? 0 : 1, structuredClone(next.page)), {
      event: copy ? 'page' : 'change',
      index: cursor,
      select: [next.layer.id]
    });
  }
  return {items, result, commit, canCopy: s.data.pages.length < designLimits.pages};
}

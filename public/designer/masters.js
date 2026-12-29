import {designLimits, inspectDesign, fieldLayer} from '../workflows/design-model.mjs';
import {seriesFields, altField} from './series-fields.js';
import {seriesRenderer} from './series-merge.js';
import {resizeDesign, updatePageNumbers} from './templates.js';

const ref = (index, id) => index + ':' + id;
const sizeMatches = (a, b) => a.id === b.id && a.width === b.width && a.height === b.height;
const title = name => name.trim().slice(0, 90).toWellFormed();
export function templateFields(data) {
  const groups = new Map(),
    existing = new Map();
  for (const prompt of data.prompts || []) {
    for (const [index, id] of prompt.targets) existing.set(ref(index, id), prompt);
  }
  for (const [index, page] of data.pages.entries()) {
    const layers = new Map(page.layers.map(l => [l.id, l]));
    for (const field of seriesFields(page)) {
      const layer = layers.get(fieldLayer(field.id));
      if (!layer || field.id === altField) continue;
      const prompt = existing.get(ref(index, field.id));
      // Repeated page headers and logos with identical content can be filled
      // once. Equal prices on two articles are never the same input.
      const key =
        prompt ||
        (field.slot
          ? ref(index, field.id)
          : JSON.stringify([field.id, field.label, layer.type, field.value, field.source]));
      if (!groups.has(key))
        groups.set(key, {
          ...field,
          label: (prompt?.label || field.label).slice(0, designLimits.layerName).toWellFormed(),
          selected: !!prompt,
          targets: []
        });
      groups.get(key).targets.push([index, field.id]);
    }
  }
  return [...groups.values()];
}

export function asMaster(data, name, candidates) {
  const prompts = candidates
    .filter(f => f.selected)
    .map(({label, targets}) => ({label: label.trim(), targets}));
  if (prompts.length > designLimits.prompts)
    throw Error('Bitte bis zu ' + designLimits.prompts + ' Schnellfelder auswählen.');
  if (prompts.some(p => !p.label)) throw Error('Bitte allen Schnellfeldern einen Namen geben.');
  const doc = structuredClone({...data, name: title(name), kind: 'template', prompts});
  inspectDesign(doc);
  return doc;
}

// Apply changed inputs only. Unchanged layers retain every rich-text run,
// custom crop and accessibility description, even on copies of a master.
export function masterCopy(
  master,
  {size = master.size, name = master.name, selection, values = new Map(), images} = {}
) {
  if (master.kind !== 'template') throw Error('Diese Vorlage ist nicht mehr verfügbar.');
  const fields = templateFields(master).filter(f => f.selected);
  if (fields.length !== master.prompts.length) throw Error('Bitte die Schnellfelder der Vorlage prüfen.');
  const pages = [];
  for (const [index, page] of master.pages.entries()) {
    if (selection && !selection.has(index)) continue;
    const links = new Map(),
      overrides = new Map(),
      row = [],
      local = seriesFields(page);
    const changedNames = new Set();
    function change(id, value) {
      links.set(id, String(row.length));
      row.push(value);
    }
    for (const [i, f] of fields.entries()) {
      if (!values.has(i)) continue;
      const value = values.get(i);
      if (value === (f.photo ? f.source : f.value)) continue;
      for (const [target, id] of f.targets) {
        if (target !== index) continue;
        if (f.photo) overrides.set(id, value);
        else change(id, value);
        if (f.role === 'name') changedNames.add(f.slot);
      }
    }
    if (!links.size && !overrides.size) {
      pages.push(structuredClone(page));
      continue;
    }
    // Keep an article's price, unit and reference only when explicitly
    // exposed for review in this form. Recompute the unit price if needed.
    for (const f of fields) {
      if (!['price', 'old', 'unit', 'reference'].includes(f.role) || !changedNames.has(f.slot)) continue;
      for (const [target, id] of f.targets) if (target === index && !links.has(id)) change(id, f.value);
    }
    const render = seriesRenderer({page, fields: local, table: {headers: [], rows: [row]}, links, images});
    pages.push(render(0, overrides));
  }
  if (!pages.length) throw Error('Bitte mindestens eine Seite auswählen.');
  const doc = {schema: master.schema, name: title(name), size: {...master.size}, pages};
  if (pages.length !== master.pages.length) updatePageNumbers(pages);
  const output = sizeMatches(doc.size, size) ? doc : resizeDesign(doc, size);
  inspectDesign(output);
  return output;
}

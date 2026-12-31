import {clearFill} from './gradients.js';
import {designLimits, inspectDesign} from '../workflows/design-model.mjs';
import {designHistory} from './history.js';
import {
  alignItems,
  clamp,
  copies,
  normalizeLayer,
  orderLayers,
  pageLayersAllowed,
  shorter,
  uid
} from './layers.js';
import {adjustProduct, productSlots, refreshDiscount} from './offers.js';
import {blankPage, updatePageNumbers} from './templates.js';
import {changeText, formatRange, inlineStyles, partial} from './text.js';

// Share product calculations with live previews and one-step text edits.
export function setPageText(active, id, value) {
  const item = active.layers.find(l => l.id === id);
  if (!item || item.type !== 'text' || item.locked) return;
  const match = /^(item[0-5])-(price|old|unit|name|base)$/.exec(id);
  if (match) adjustProduct(active, match[1], match[2], value);
  else changeText(item, value);
}
// One change boundary for pointer, keyboard, template, panel and text edits.
// During a pointer gesture the canvas only previews proposed geometry.
// A cancelled gesture never reaches history, autosave or the exported design.
export function editorState(entry, index = 0, {onChange = () => {}, refresh = () => {}, typeset} = {}) {
  const history = designHistory(entry);
  let pageIndex = clamp(index, 0, entry.data.pages.length - 1);
  let ids = [];
  const data = () => entry.data;
  const page = () => data().pages[pageIndex];
  const layers = () => page().layers;
  const selected = () => layers().filter(l => ids.includes(l.id));
  const locked = () => selected().some(l => l.locked);
  // The same semantic layer IDs can occur on every page of a catalog.
  // Restore the selection from the matching snapshot, never by ID alone.
  const cursor = () => ({pageIndex, ids: [...ids]});
  const grouped = () => {
    const items = selected();
    return items.length > 1 && !!items[0].group && items.every(l => l.group === items[0].group);
  };
  function select(keys = [], event = 'select') {
    ids = [...new Set(keys)].filter(id => layers().some(l => l.id === id));
    refresh(event);
  }
  function navigate(i) {
    pageIndex = clamp(i, 0, data().pages.length - 1);
    ids = [];
    history.reset();
    refresh('page');
  }
  function change(fn, {key = '', event = 'change', select: nextIds, index: nextIndex} = {}) {
    const changed = history.change(
      cursor(),
      doc => {
        fn(doc, page());
        if (event === 'page') {
          // Only generated counters follow reordering. Preserve customised
          // and locked text, even if a different layout uses the same ID.
          updatePageNumbers(doc.pages);
        }
        typeset?.(doc, ['format', 'all-styles', 'page'].includes(event) ? null : (nextIndex ?? pageIndex));
        inspectDesign(doc);
      },
      key ? String(pageIndex) + '/' + key : ''
    );
    if (!changed) return false;
    pageIndex = clamp(nextIndex ?? pageIndex, 0, data().pages.length - 1);
    ids = (nextIds ?? ids).filter(id => layers().some(l => l.id === id));
    onChange();
    refresh(event);
    return true;
  }
  // This is an exact, server-confirmed snapshot. Do not typeset it again,
  // renumber its pages or feed it back into the autosave queue.
  function restoreVersion(snapshot, index) {
    inspectDesign(snapshot);
    history.change(cursor(), () => {
      entry.data = structuredClone(snapshot);
    });
    pageIndex = clamp(index, 0, entry.data.pages.length - 1);
    ids = [];
    refresh('format');
  }
  function travel(how) {
    if (how === 'undo' ? !history.canUndo : !history.canRedo) return;
    ({pageIndex, ids} = history[how](cursor()));
    onChange();
    refresh('restore');
  }
  function patch(changes, key = '', event = 'change') {
    if (locked() || !ids.length) return;
    return change(
      (doc, active) => {
        for (const item of selected()) {
          if (typeof changes === 'function') changes(item, active);
          else Object.assign(item, changes);
          normalizeLayer(item);
        }
      },
      {key: key ? ids.join(':') + '/' + key : '', event}
    );
  }
  function property(name, value, range, options = {}) {
    return patch(
      item => {
        if (name === 'color' && item.photoFill && (item.type !== 'text' || !partial(item, range)))
          delete item.photoFill;
        if (name === 'color' && item.gradient && (item.type !== 'text' || !partial(item, range)))
          clearFill(item);
        if (inlineStyles.includes(name) && item.type === 'text') {
          formatRange(item, name, value, range?.from, range?.to);
        } else if (Object.hasOwn(item, name)) item[name] = value;
      },
      options.key || '',
      options.event || 'change'
    );
  }
  function setText(id, value, event = 'input') {
    return change((doc, active) => setPageText(active, id, value), {key: 'text/' + id, event});
  }
  function add(items) {
    if (!items.length) return;
    if (!pageLayersAllowed(data(), items.length, pageIndex))
      throw Error('Zu viele Elemente. Bitte eine neue Seite hinzufügen.');
    return change((doc, active) => active.layers.push(...items), {
      select: items.map(l => l.id),
      event: 'add'
    });
  }
  function duplicate(items = selected()) {
    return add(copies(items, shorter(data().size) * 0.035).map(item => ({...item, locked: false})));
  }
  function rename(item, name) {
    if (!layers().includes(item) || item.locked) return false;
    const label = name.toWellFormed().replace(/\s+/g, ' ').trim();
    return change(() => {
      if (label) item.label = label;
      else delete item.label;
    });
  }
  // An empty layer reserves a slot in the stack. Fill exactly that slot,
  // even when other layers were added above it. A resolved image from an
  // old page must not land on a duplicate with the same ID.
  function fill(blank, content) {
    const at = layers().indexOf(blank);
    if (at < 0 || blank.type !== 'blank' || blank.locked || content.type === 'blank')
      throw Error('Die leere Ebene ist nicht mehr verfügbar.');
    const item = normalizeLayer({...content, ...blank, type: content.type});
    if (item.type === 'photo') item.fit = 'contain';
    if (item.type === 'text') {
      item.size = Math.min(item.size, item.h * 0.75);
      item.y += (item.h - Math.min(item.h, content.h)) / 2;
      item.h = Math.min(item.h, content.h);
      normalizeLayer(item);
    }
    return change(
      (doc, active) => {
        active.layers[at] = item;
      },
      {select: [item.id], event: 'add'}
    );
  }
  function moveLayer(source, target, above) {
    if (
      source === target ||
      !source ||
      source.locked ||
      !layers().includes(source) ||
      !layers().includes(target)
    )
      return false;
    return change(
      (doc, active) => {
        const stack = active.layers;
        stack.splice(stack.indexOf(source), 1);
        stack.splice(stack.indexOf(target) + Number(above), 0, source);
      },
      {select: [source.id]}
    );
  }
  function remove() {
    if (locked()) return;
    return change(
      (doc, active) => {
        const touched = productSlots(active).filter(
          key => ids.includes(key + '-price') || ids.includes(key + '-old')
        );
        active.layers = layers().filter(l => !ids.includes(l.id));
        for (const slot of touched) refreshDiscount(active, slot);
      },
      {select: []}
    );
  }
  function group(split = grouped()) {
    if (locked() || (ids.length < 2 && !split)) return;
    const id = uid();
    const groups = new Set(
      selected()
        .map(l => l.group)
        .filter(Boolean)
    );
    return change(() => {
      for (const item of layers()) {
        if (split && groups.has(item.group)) delete item.group;
        else if (!split && ids.includes(item.id)) item.group = id;
      }
    });
  }
  function order(how) {
    if (!locked())
      return change((doc, active) => {
        active.layers = orderLayers(active.layers, ids, how);
      });
  }
  function align(edge) {
    if (!locked() && ids.length) return change(doc => alignItems(selected(), edge, doc.size));
  }
  function pageAction(action, from = pageIndex, target) {
    const {pages} = data();
    const options = {select: [], event: 'page'};
    if (action === 'remove') {
      if (pages.length === 1) return;
      return change(doc => doc.pages.splice(from, 1), {...options, index: from});
    }
    if (action === 'move') {
      if (target < 0 || target >= pages.length || from === target) return;
      const moved = change(doc => doc.pages.splice(target, 0, ...doc.pages.splice(from, 1)), {
        ...options,
        index: target
      });
      // Identical duplicate pages may trade places without changing the saved
      // document. Selection still follows the page the user dragged.
      if (!moved) navigate(target);
      return moved;
    }
    if (pages.length >= designLimits.pages) throw Error('Bis zu zehn Seiten pro Design sind möglich.');
    const next = action === 'duplicate' ? structuredClone(pages[from]) : blankPage();
    if (action === 'add' && pages[from].style) {
      next.style = structuredClone(pages[from].style);
      next.background = pages[from].background;
    }
    return change(doc => doc.pages.splice(from + 1, 0, next), {...options, index: from + 1});
  }
  return {
    entry,
    history,
    select,
    change,
    patch,
    property,
    setText,
    travel,
    navigate,
    restoreVersion,
    add,
    rename,
    fill,
    moveLayer,
    duplicate,
    remove,
    group,
    align,
    order,
    pageAction,
    get data() {
      return data();
    },
    get size() {
      return data().size;
    },
    get page() {
      return page();
    },
    get index() {
      return pageIndex;
    },
    get layers() {
      return layers();
    },
    get ids() {
      return ids;
    },
    get selected() {
      return selected();
    },
    get item() {
      return ids.length === 1 ? selected()[0] : null;
    },
    get locked() {
      return locked();
    },
    get grouped() {
      return grouped();
    }
  };
}

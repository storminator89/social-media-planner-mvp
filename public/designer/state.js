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
import {blankPage} from './templates.js';
import {changeText, formatRange, inlineStyles} from './text.js';

// One change boundary for pointer, keyboard, template, panel and text edits.
// During a pointer gesture the canvas only previews proposed geometry.
// A cancelled gesture never reaches history, autosave or the exported design.
export function editorState(entry, index = 0, {onChange = () => {}, refresh = () => {}} = {}) {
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
          for (const [i, p] of doc.pages.entries()) {
            if (!p.template?.startsWith('offers-')) continue;
            const counter = p.layers.find(l => l.id === 'number' && l.type === 'text' && !l.locked);
            if (counter && /^\d+ \/ \d+$/.test(counter.text))
              changeText(counter, i + 1 + ' / ' + doc.pages.length);
          }
        }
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
        if (inlineStyles.includes(name) && item.type === 'text') {
          formatRange(item, name, value, range?.from, range?.to);
        } else if (Object.hasOwn(item, name)) item[name] = value;
      },
      options.key || '',
      options.event || 'change'
    );
  }
  function setText(id, value, event = 'input') {
    return change(
      (doc, active) => {
        const item = active.layers.find(l => l.id === id);
        if (!item || item.type !== 'text' || item.locked) return;
        const match = /^(item[0-5])-(price|old|unit|name|base)$/.exec(id);
        if (match) adjustProduct(active, match[1], match[2], value);
        else changeText(item, value);
      },
      {key: 'text/' + id, event}
    );
  }
  function add(items) {
    if (!items.length) return;
    if (!pageLayersAllowed(data(), items.length, pageIndex))
      throw Error('Zu viele Elemente. Bitte eine neue Seite hinzufügen.');
    return change((doc, active) => active.layers.push(...items), {select: items.map(l => l.id), event: 'add'});
  }
  function duplicate(items = selected()) {
    return add(copies(items, shorter(data().size) * 0.035).map(item => ({...item, locked: false})));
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
    add,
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

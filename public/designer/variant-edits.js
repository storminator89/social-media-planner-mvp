import {variantPage, variantDocument, variantKey} from './variant-model.js';
import {designLimits} from '../workflows/design-model.mjs';
import {uid} from './layers.js';

export function variantEdits(data, size, indices, initial, at) {
  // Page objects are immutable while the small dialog is open. A history
  // frame shares untouched pages and images instead of copying a carousel.
  const source = (i, mode = 'auto') => variantPage(data.pages[i], data.size, size, mode);
  const defaults = new Map();
  const original = i => {
    if (!defaults.has(i)) defaults.set(i, {mode: 'auto', page: source(i)});
    return defaults.get(i);
  };
  let view = {at, entries: new Map(initial)},
    until = 0,
    last = '';
  const past = [],
    future = [];
  function read(i = view.at) {
    return view.entries.get(i) || original(i);
  }
  function replace(entries, merge = '') {
    if (!merge || last !== merge || until < Date.now()) {
      past.push(view);
      if (past.length > 40) past.shift();
    }
    last = merge;
    until = Date.now() + 550;
    future.length = 0;
    view = {at: view.at, entries};
  }
  function go(index) {
    if (!indices.includes(index)) return;
    view = {...view, at: index};
    last = '';
  }
  function apply(mode, all = false) {
    const next = new Map(view.entries);
    let dirty = false;
    for (const i of all ? indices : [view.at]) {
      if (read(i).mode === mode && (all || !read(i).touched)) continue;
      dirty = true;
      if (mode === 'auto') next.delete(i);
      else next.set(i, {mode, page: source(i, mode)});
    }
    if (dirty) replace(next);
  }
  function change(page, merge = '') {
    if (page === read().page) return;
    const entries = new Map(view.entries);
    entries.set(view.at, {mode: read().mode, page, touched: true});
    replace(entries, merge);
  }
  function undo(redo = false) {
    const from = redo ? future : past,
      to = redo ? past : future;
    if (!from.length) return;
    to.push(view);
    view = from.pop();
    last = '';
  }
  return {
    go,
    read,
    source,
    apply,
    change,
    undo,
    get at() {
      return view.at;
    },
    get entries() {
      return view.entries;
    },
    get canUndo() {
      return !!past.length;
    },
    get canRedo() {
      return !!future.length;
    },
    doc: (label = '') => variantDocument(data, size, indices, i => read(i).page, label)
  };
}

export function variantShelf(data, indices) {
  const edits = new Map(),
    receipts = new Map();
  const entries = size => edits.get(variantKey(size));
  const page = (i, size) => entries(size)?.get(i)?.page || variantPage(data.pages[i], data.size, size);
  const receipt = size => receipts.get(variantKey(size));
  function update(size, value) {
    const key = variantKey(size);
    if (JSON.stringify([...(edits.get(key) || [])]) === JSON.stringify([...value])) return;
    edits.set(key, value);
    receipts.delete(key);
  }
  const done = size => !!receipt(size)?.version;
  function document(size, label) {
    return variantDocument(data, size, indices, i => page(i, size), label);
  }
  async function save(library, targets, progress) {
    const unique = new Set(targets.map(t => variantKey(t.size)));
    if (!targets.length || targets.length > 8 || unique.size !== targets.length)
      throw Error('Bitte bis zu acht verschiedene Formate wählen.');
    // Preflight every copy. If the connection drops, retain both credited
    // and pending IDs. A second click retries only unfinished writes.
    const pending = targets.filter(t => !done(t.size)).map(t => ({...t, doc: document(t.size, t.label)}));
    const count = ['designs', 'templates', 'scenes', 'elements'].reduce(
      (sum, k) => sum + (library.index[k]?.length || 0),
      0
    );
    if (count + pending.length > designLimits.designs)
      throw Error('Zu wenig Platz unter „Meine Designs“. Bitte weniger Formate wählen.');
    let n = targets.length - pending.length;
    for (const {size, doc} of pending) {
      progress(n + 1, targets.length);
      const key = variantKey(size),
        record = receipt(size) || {id: uid()};
      receipts.set(key, record);
      record.version = await library.saveNew(record.id, doc);
      n++;
    }
    return n;
  }
  return {page, entries, update, done, save, receipt, document};
}

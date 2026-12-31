import {designLimits, inspectDesign} from '../workflows/design-model.mjs';
import {adaptPage, blankPage, updatePageNumbers} from './templates.js';

const span = (start, end) =>
  Array.from({length: Math.abs(end - start) + 1}, (_, i) => Math.min(start, end) + i);
const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
const fresh = page => ({page});
const units = (n, form = 'Seiten') => (n === 1 ? '1 Seite' : n + ' ' + form);

export function preparedPages(source, size) {
  inspectDesign(source);
  if (source.kind === 'element' || source.kind === 'scene')
    throw Error('Bitte wähle ein Design oder eine Vorlage.');
  const resize = source.size.width !== size.width || source.size.height !== size.height;
  return source.pages.map(p => {
    const copy = structuredClone(p);
    return resize ? adaptPage(copy, source.size, size) : copy;
  });
}

export function pageTitle(page) {
  const text = page.layers.filter(
    l =>
      l.type === 'text' && !l.hidden && l.opacity > 0 && l.text.trim() && !['number', 'folio'].includes(l.id)
  );
  const title =
    text.find(l => ['headline', 'title', 'item0-name'].includes(l.id)) ||
    text.sort((a, b) => b.size - a.size)[0];
  return (title?.text || page.alt || (page.layers.length ? 'Ohne Titel' : 'Leere Seite'))
    .trim()
    .replace(/\s+/gu, ' ')
    .slice(0, 120)
    .toWellFormed();
}

function preview(slots) {
  const pages = structuredClone(slots.map(r => r.page));
  updatePageNumbers(pages);
  return pages;
}

// Reorder independent slots. The editor document and source designs stay
// untouched until Apply. Local undo retains slot references, not image data.
export function pageSet(data, start = 0) {
  const original = JSON.stringify(data);
  const initial = data.pages.map(fresh);
  const undo = [],
    redo = [];
  let state = {slots: initial, picked: [start], active: start, anchor: start};
  const last = () => state.picked.at(-1) ?? state.active;
  const limit = () => designLimits.pages - state.slots.length;
  const dirty = () => !same(initial, state.slots);
  const selected = () => state.picked.map(i => state.slots[i]);
  const only = () => state.slots.filter((_, i) => !state.picked.includes(i));
  function check(slots) {
    if (slots.length < 1) throw Error('Eine Seite muss bleiben.');
    if (slots.length > designLimits.pages)
      throw Error('Bis zu ' + designLimits.pages + ' Seiten pro Design sind möglich.');
    if (slots.reduce((n, r) => n + r.page.layers.length, 0) > designLimits.total)
      throw Error('Zu viele Ebenen. Wähle weniger Seiten aus.');
    inspectDesign({...data, pages: preview(slots)});
  }
  function edit(slots, picked, active = picked[0]) {
    if (same(slots, state.slots)) return false;
    check(slots);
    undo.push(state);
    if (undo.length > 40) undo.shift();
    redo.length = 0;
    state = {slots, picked, active, anchor: active};
    return true;
  }
  function select(index, mode = 'one') {
    if (!state.slots[index]) return;
    let picked = [index],
      anchor = index;
    if (mode === 'range') {
      anchor = state.anchor;
      picked = span(anchor, index);
    } else if (mode === 'toggle') {
      picked = state.picked.includes(index)
        ? state.picked.filter(i => i !== index)
        : [...state.picked, index].sort((a, b) => a - b);
    }
    const active = picked.includes(index) || !picked.length ? index : picked.at(-1);
    state = {...state, picked, active, anchor};
  }
  function insert(input, at = last() + 1) {
    if (!input.length) return false;
    if (input.length > limit())
      throw Error(limit() ? 'Noch Platz für ' + units(limit()) + '.' : 'Das Design hat bereits zehn Seiten.');
    if (!Number.isInteger(at) || at < 0 || at > state.slots.length)
      throw Error('Bitte eine Einfügeposition wählen.');
    const slots = state.slots.slice();
    slots.splice(at, 0, ...input.map(p => fresh(structuredClone(p))));
    return edit(slots, span(at, at + input.length - 1));
  }
  function moveTo(i) {
    if (!state.picked.length || !Number.isInteger(i)) return false;
    const rest = only(),
      current = selected();
    const pos = Math.min(rest.length, Math.max(0, i));
    const active = current.indexOf(state.slots[state.active]);
    rest.splice(pos, 0, ...current);
    return edit(rest, span(pos, pos + current.length - 1), pos + Math.max(0, active));
  }
  function move(direction) {
    const count = state.slots.length - state.picked.length;
    if (!state.picked.length || !count) return false;
    // For a sparse selection, step each contiguous run past its neighbour.
    if (direction === 'first' || direction === 'last') return moveTo(direction === 'first' ? 0 : count);
    const slots = state.slots.slice();
    const block = new Set(selected());
    const step = direction === 'prev' ? -1 : 1;
    for (let i = step < 0 ? 1 : slots.length - 2; i >= 0 && i < slots.length; i -= step) {
      if (block.has(slots[i]) && slots[i + step] && !block.has(slots[i + step]))
        [slots[i], slots[i + step]] = [slots[i + step], slots[i]];
    }
    return edit(
      slots,
      slots.flatMap((s, i) => (block.has(s) ? [i] : [])),
      slots.indexOf(state.slots[state.active])
    );
  }
  function drop(gap) {
    if (!Number.isInteger(gap) || gap < 0 || gap > state.slots.length) return false;
    return moveTo(gap - state.picked.filter(i => i < gap).length);
  }
  function remove() {
    if (!state.picked.length) return false;
    const keep = only();
    if (!keep.length) throw Error('Eine Seite muss bleiben.');
    return edit(keep, [Math.min(state.picked[0], keep.length - 1)]);
  }
  function blank() {
    const template = state.slots[last()].page;
    const page = blankPage();
    if (template.style) {
      page.style = template.style;
      page.background = template.background;
    }
    return insert([page]);
  }
  function travel(from, to) {
    if (!from.length) return false;
    to.push(state);
    state = from.pop();
    return true;
  }
  function apply(s) {
    if (JSON.stringify(s.data) !== original)
      throw Error('Das Design wurde geändert. Bitte öffne die Übersicht erneut.');
    if (dirty()) {
      const next = preview(state.slots);
      if (
        s.change(
          doc => {
            doc.pages = next;
          },
          {event: 'page', select: [], index: state.active}
        )
      )
        return true;
    }
    if (s.index !== state.active) s.navigate(state.active);
    return false;
  }
  return {
    select,
    move,
    drop,
    remove,
    insert,
    blank,
    apply,
    toggleAll() {
      const picked = state.picked.length === state.slots.length ? [] : span(0, state.slots.length - 1);
      state = {...state, picked};
    },
    duplicate() {
      return insert(selected().map(s => s.page));
    },
    undo: () => travel(undo, redo),
    redo: () => travel(redo, undo),
    get canUndo() {
      return !!undo.length;
    },
    get canRedo() {
      return !!redo.length;
    },
    get dirty() {
      return dirty();
    },
    get active() {
      return state.active;
    },
    get picked() {
      return [...state.picked];
    },
    get count() {
      return state.slots.length;
    },
    get free() {
      return limit();
    },
    get after() {
      return last() + 1;
    },
    get pages() {
      return preview(state.slots);
    }
  };
}

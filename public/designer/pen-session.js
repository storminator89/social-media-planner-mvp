import {vectorLimits} from '../workflows/design-model.mjs';
import {uid} from './layers.js';
import {penCount, penFromLayer, penLayer, nodeCurve, splitPen, moveNode, penPoint} from './pen-geometry.js';

// The pen works on a private copy. Dragging, cancelling, and going back
// through the local history never write an intermediate layer.
export function penSession(s, item = null) {
  const snapshot = JSON.stringify(s.data),
    page = s.index;
  const id = item?.id || uid(),
    initial = penFromLayer(item, s.size);
  const undo = [],
    redo = [];
  let data = initial,
    active = initial.paths.length ? 0 : -1,
    point = active < 0 ? -1 : 0,
    mark = null;
  const path = () => data.paths[active];
  const remember = () => ({data: structuredClone(data), active, point});
  const restore = state => {
    data = state.data;
    active = state.active;
    point = state.point;
  };
  const selected = () => point >= 0 && path()?.knots.length > point;
  const valid = () => data.paths.length > 0 && data.paths.every(p => p.knots.length >= 12);
  const snapshotData = JSON.stringify(data);
  function begin() {
    if (!mark) mark = remember();
  }
  function finish() {
    if (!mark) return;
    if (JSON.stringify(data) !== JSON.stringify(mark.data)) {
      undo.push(mark);
      if (undo.length > 64) undo.shift();
      redo.length = 0;
    }
    mark = null;
  }
  function cancel() {
    if (mark) restore(mark);
    mark = null;
  }
  function travel(back) {
    cancel();
    const [a, b] = back ? [undo, redo] : [redo, undo];
    if (!a.length) return;
    b.push(remember());
    restore(a.pop());
  }
  function change(fn) {
    begin();
    try {
      fn();
      finish();
    } catch (e) {
      cancel();
      throw e;
    }
  }
  function select(index, offset) {
    if (index < 0) {
      active = -1;
      point = -1;
      return;
    }
    const target = data.paths[index];
    if (target && offset >= 0 && offset < target.knots.length && offset % 6 === 0) {
      active = index;
      point = offset;
    }
  }
  function capacity() {
    if (penCount(data.paths) >= vectorLimits.knots) throw Error('Diese Form hat bereits 2.048 Punkte.');
  }
  function add(at) {
    capacity();
    if (!path() || path().closed) {
      if (data.paths.length >= vectorLimits.paths) throw Error('Diese Form hat bereits 256 Teilpfade.');
      data.paths.push({closed: false, knots: []});
      active = data.paths.length - 1;
    }
    const k = path().knots;
    const node = [at.x, at.y, at.x, at.y, at.x, at.y];
    if (point === 0 && k.length >= 12) k.unshift(...node);
    else {
      point = k.length;
      k.push(...node);
    }
    return point === 0 && k.length >= 12 ? 2 : 4;
  }
  function split(index, i) {
    capacity();
    const pos = splitPen(data.paths[index], i);
    if (pos !== null) select(index, pos);
  }
  function remove() {
    if (!selected()) return;
    const p = path(),
      k = p.knots;
    k.splice(point, 6);
    if (k.length < 12) {
      data.paths.splice(active, 1);
      active = Math.min(active, data.paths.length - 1);
      point = active < 0 ? -1 : 0;
    } else {
      point = Math.min(point, k.length - 6);
      if (k.length === 12) p.closed = false;
    }
  }
  function toggleClosed() {
    if (!path() || path().knots.length < 12) return;
    path().closed = !path().closed;
    point = path().closed ? 0 : path().knots.length - 6;
  }
  function nudge(dx, dy) {
    if (!selected()) return;
    const k = path().knots;
    const prev = penPoint(k, point);
    change(() => moveNode(k, point, {x: prev.x + dx, y: prev.y + dy}));
  }
  function curve(smooth) {
    if (selected()) change(() => nodeCurve(path(), point, smooth));
  }
  function commit() {
    finish();
    if (s.index !== page || JSON.stringify(s.data) !== snapshot)
      throw Error('Das Design wurde geändert. Bitte öffne den Pfad erneut.');
    if (!valid()) throw Error('Jeder Pfad braucht mindestens zwei Punkte.');
    const layer = penLayer(data, item, id);
    if (!layer) throw Error('Bitte eine Kontur wählen oder eine Fläche aufziehen.');
    if (!item) return s.add([layer]);
    if (snapshotData === JSON.stringify(data) && item.shape === 'vector') return false;
    return s.change(
      (doc, current) => {
        const index = current.layers.findIndex(l => l.id === id && !l.hidden && !l.locked);
        if (index < 0) throw Error('Diese Ebene kann gerade nicht geändert werden.');
        current.layers[index] = layer;
      },
      {select: [id]}
    );
  }
  return {
    id,
    begin,
    finish,
    cancel,
    change,
    select,
    add,
    split,
    remove,
    toggleClosed,
    nudge,
    curve,
    commit,
    undo: () => travel(true),
    redo: () => travel(false),
    get data() {
      return data;
    },
    get index() {
      return active;
    },
    get point() {
      return point;
    },
    get path() {
      return path();
    },
    get selected() {
      return !!selected();
    },
    get valid() {
      return valid();
    },
    get canUndo() {
      return !!undo.length;
    },
    get canRedo() {
      return !!redo.length;
    },
    get dirty() {
      return snapshotData !== JSON.stringify(data);
    }
  };
}

import {popup} from './ui.js';
import {union, clamp} from './layers.js';
import {centerOf, travelOptions, cleanPoints} from './travel.js';
import {travelBoard} from './travel-board.js';
import {trackPath} from './travel-input.js';
import {travelControls} from './travel-controls.js';
import {travelPreset} from './travel-presets.js';
import {previewPath} from './travel-preview.js';

export function travelDialog(parent, {page, target, size, pictures}, commit) {
  const group = target.layers.length > 1;
  const box = union(target.layers),
    home = centerOf(box);
  const prior = target.layers.find(l => l.motion?.path)?.motion.path;
  const original = {...travelOptions, points: [], ...structuredClone(prior), group};
  let path = original,
    selected = path.points.length ? 0 : -1;
  const past = [],
    future = [];
  const dialog = popup(parent, 'Bewegungspfad', travelControls(target.name), 'gd-fill-modal gd-travel');
  const q = k => dialog.querySelector(k);
  const button = key => q('[data-gd=travel-' + key + ']');
  const note = q('[role=status]'),
    canvas = q('[data-travel-board]');
  const scale = Math.min(1, 1050 / Math.max(size.width, size.height));
  canvas.width = Math.round(size.width * scale);
  canvas.height = Math.round(size.height * scale);
  const board = travelBoard(canvas, {page, box, pictures, size}, scale);
  const report = (msg, err = true) => {
    note.textContent = msg;
    note.classList.toggle('gd-batch-error', err);
  };
  const view = previewPath({canvas, page, size, pictures, target, dialog}, () => path, report);
  let sliding = '';
  const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  function show(current = path, index = selected, stroke) {
    if (!view.editing) {
      view.reset();
      controls();
    }
    board.outline(current, index, stroke);
  }
  function controls() {
    const n = path.points.length / 2;
    const complete = n >= 2;
    button('undo').disabled = !past.length;
    button('redo').disabled = !future.length;
    button('flip').disabled = !complete;
    button('remove').disabled = button('home').disabled = selected === -1;
    button('clear').disabled = n === 0;
    button('play').disabled = !complete;
    q('[data-travel-seek]').disabled = !complete;
    button('use').disabled = !complete && (!prior || n !== 0);
    for (const input of dialog.querySelectorAll('[data-travel-key]')) {
      const key = input.dataset.travelKey;
      if (input.type === 'checkbox') input.checked = path[key];
      else if (input.type === 'range') {
        input.value = path[key];
        const value = input.closest('label').querySelector('output');
        value.textContent = input.value + value.dataset.unit;
      } else input.value = path[key];
    }
    const nodes = q('[data-node]');
    const position = q('.gd-travel-position');
    position.hidden = !n;
    if (nodes.options.length !== n)
      nodes.replaceChildren(...Array.from({length: n}, (_, i) => new Option(String(i + 1), String(i))));
    nodes.selectedIndex = selected;
    for (const input of dialog.querySelectorAll('[data-point]')) {
      const axis = input.dataset.point === 'x' ? 0 : 1;
      const base = axis ? home.y / size.height : home.x / size.width;
      const relative = path.points[2 * selected + axis] || 0;
      input.value = String(Math.round((base * 10000 + relative) / 10) / 10);
    }
    const label = complete
      ? 'Punkt ' + (selected + 1) + ' von ' + n + ' · Ziehen oder neu zeichnen'
      : n
        ? 'Setze einen zweiten Punkt.'
        : prior
          ? 'Pfad entfernt.'
          : 'Im Bild zeichnen oder Punkte setzen.';
    report(label, false);
  }
  function draw() {
    view.reset();
    controls();
    show();
  }
  function select(index) {
    selected = index;
    controls();
    show();
  }
  function apply(next, index = selected, record = true) {
    const same = JSON.stringify(next) === JSON.stringify(path);
    if (!same) {
      if (record) past.push({path, selected});
      if (past.length > 60) past.shift();
      future.length = 0;
      path = next;
    }
    selected = clamp(index, path.points.length ? 0 : -1, path.points.length / 2 - 1);
    draw();
  }
  const pointer = trackPath(
    canvas,
    {size, home, dialog},
    {state: () => path, show, report, select, apply, editing: () => view.editing}
  );
  function restore(redo = false) {
    const from = redo ? future : past,
      to = redo ? past : future;
    if (!from.length) return;
    to.push({path, selected});
    ({path, selected} = from.pop());
    draw();
  }
  function replace(index, point) {
    if (index < 0) return;
    const flat = path.points.slice();
    flat.splice(2 * index, 2, ...point);
    apply({...path, points: cleanPoints(flat)}, index);
  }
  const play = () => {
    if (path.points.length < 4) return;
    view.toggle(path);
    report('Klicke ins Bild, um den Pfad zu bearbeiten.', false);
  };
  function reverse() {
    const points = [];
    for (let i = path.points.length - 2; i >= 0; i -= 2) points.push(path.points[i], path.points[i + 1]);
    apply({...path, points}, points.length / 2 - 1 - selected);
  }
  const keyStep = (key, big) => {
    const x = key === 'ArrowLeft' ? -1 : key === 'ArrowRight' ? 1 : 0;
    const y = key === 'ArrowUp' ? -1 : key === 'ArrowDown' ? 1 : 0;
    if (!x && !y) return;
    const step = big ? 10 : 1;
    const shift = (i, direction, extent) =>
      clamp(
        path.points[2 * selected + i] + direction * Math.max(1, Math.round((step * 10000) / extent)),
        -15000,
        15000
      );
    replace(selected, [shift(0, x, size.width), shift(1, y, size.height)]);
  };
  dialog.addEventListener('keydown', e => {
    if (pointer.active) {
      if (e.key === 'Escape') {
        e.preventDefault();
        pointer.abort();
      }
      return;
    }
    const key = e.key.toLowerCase();
    if ((e.metaKey || e.ctrlKey) && ['z', 'y'].includes(key)) {
      e.preventDefault();
      restore(key === 'y' || e.shiftKey);
      return;
    }
    if (e.target !== canvas) return;
    if (key === ' ') {
      e.preventDefault();
      play();
      return;
    }
    if (key === 'escape' && !view.editing) {
      e.preventDefault();
      draw();
      return;
    }
    if (key === 'enter') {
      e.preventDefault();
      if (!path.points.length) apply({...path, points: [0, 0]}, 0);
      else select((selected + 1) % (path.points.length / 2));
    } else if (selected >= 0 && ['delete', 'backspace'].includes(key)) {
      e.preventDefault();
      replace(selected, []);
    } else if (selected >= 0 && e.key.startsWith('Arrow')) {
      e.preventDefault();
      keyStep(e.key, e.shiftKey);
    }
  });
  dialog.addEventListener('input', e => {
    const el = e.target,
      key = el.dataset.travelKey;
    if (!key || pointer.active) return;
    const value = el.type === 'range' ? Number(el.value) : el.type === 'checkbox' ? el.checked : el.value;
    apply({...path, [key]: value}, selected, sliding !== key);
    sliding = el.type === 'range' ? key : '';
    if (path.points.length >= 4 && el.type === 'range')
      view.show(Math.round(Number(q('[data-travel-seek]').max) * (path.trip === 'once' ? 1 : 0.5)), path);
  });
  dialog.addEventListener('change', e => {
    sliding = '';
    if (e.target.matches('[data-node]')) {
      select(e.target.selectedIndex);
      return;
    }
    if (e.target.matches('[data-point]') && selected !== -1) {
      if (!Number.isFinite(e.target.valueAsNumber)) {
        controls();
        return;
      }
      const axis = e.target.dataset.point === 'x' ? 0 : 1;
      const base = axis ? home.y / size.height : home.x / size.width;
      const next = path.points.slice(2 * selected, 2 * selected + 2);
      next[axis] = clamp(Math.round(e.target.valueAsNumber * 100 - base * 10000), -15000, 15000);
      replace(selected, next);
      return;
    }
    if (!e.target.dataset.travelKey || pointer.active || path.points.length < 4) return;
    if (reduced()) draw();
    else {
      view.reset();
      play();
    }
  });
  dialog.addEventListener('click', e => {
    const el = e.target.closest('button');
    if (!el || el.disabled || pointer.active || !dialog.open) return;
    const {gd: key, value} = el.dataset;
    switch (key) {
      case 'travel-play':
        play();
        break;
      case 'travel-edit':
        draw();
        canvas.focus({preventScroll: true});
        break;
      case 'travel-clear':
        apply({...travelOptions, group, points: []}, -1);
        break;
      case 'travel-undo':
        restore();
        break;
      case 'travel-redo':
        restore(true);
        break;
      case 'travel-flip':
        reverse();
        break;
      case 'travel-remove':
        replace(selected, []);
        break;
      case 'travel-home':
        replace(selected, [0, 0]);
        break;
      case 'travel-recipe': {
        const preset = travelPreset(value, box, size, group);
        if (preset) apply(preset, 0);
        break;
      }
      case 'travel-use':
        if (path.points.length === 2) return;
        commit(path.points.length ? structuredClone(path) : null);
        dialog.close();
        break;
    }
  });
  const observer = new ResizeObserver(() => {
    if (view.editing && !pointer.active && dialog.open) show();
  });
  observer.observe(canvas);
  dialog.addEventListener(
    'close',
    () => {
      observer.disconnect();
      board.close();
    },
    {once: true}
  );
  draw();
}

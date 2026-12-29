import {popup} from './ui.js';
import {fitCurve, presetLetters, matchingLetters} from './letter-curves.js';
import {trackPath} from './travel-input.js';
import {cleanPoints} from './travel.js';
import {letterControls} from './letter-panel.js';
import {clamp} from './layers.js';
import {drawLetterProof, letterDraft} from './letter-preview.js';

export function letterDialog(ctx) {
  const {root, s, pictures} = ctx;
  const {page, item, size} = s;
  if (!item || item.type !== 'text' || item.locked) return;
  const dialog = popup(root, 'Text auf Pfad', letterControls(), 'gd-fill-modal gd-travel gd-letters');
  const q = k => dialog.querySelector(k);
  const button = key => q('[data-gd=letter-' + key + ']');
  const note = q('[role=status]'),
    canvas = q('[data-letters]'),
    input = q('[data-letter-value]');
  const box = {width: item.w, height: item.h};
  const past = [],
    future = [];
  const openOffset = {left: 0, center: 500, right: 1000}[item.align] ?? 500;
  const empty = () => ({...presetLetters('arch'), points: [], offset: openOffset, distributed: false});
  let settings = {
    text: item.text,
    h: item.h,
    y: item.y,
    size: item.size,
    letterPath: item.letterPath ? structuredClone(item.letterPath) : null
  };
  function shape(name) {
    const next = fitCurve(item, name, size);
    return {...settings, h: next.h, y: next.y, letterPath: next.letterPath};
  }
  if (!settings.letterPath) settings = shape((item.bend ?? 0) < 0 ? 'smile' : 'arch');
  let index = 0,
    mode = 'edit',
    sliding = '',
    activePreset = matchingLetters(settings.letterPath);
  const path = () => settings.letterPath ?? empty();
  function report(text, error = true) {
    note.textContent = text;
    note.classList.toggle('gd-batch-error', error);
  }
  function show(current = settings.letterPath, selection = index, stroke) {
    if (!dialog.open) return;
    try {
      const data = {...settings, letterPath: current};
      const actual = drawLetterProof(canvas, {
        settings: data,
        item,
        page,
        size,
        pictures,
        mode,
        index: selection,
        stroke
      });
      const n = current?.points.length / 2 || 0;
      const complete = !current || n >= (current.trip === 'loop' ? 3 : 2);
      button('use').disabled = !complete;
      let hint = mode === 'edit' && n && selection >= 0 ? 'Punkt ' + (selection + 1) + ' von ' + n : '';
      if (!complete)
        hint =
          n === 0
            ? 'Zeichne eine Linie oder setze Punkte.'
            : n === 1
              ? 'Setze einen zweiten Punkt.'
              : 'Für einen Ring fehlt ein dritter Punkt.';
      else if (settings.size - actual > 0.5 && settings.text.trim())
        hint +=
          (hint ? ' · ' : '') +
          'Eingepasst auf ' +
          actual.toLocaleString('de-DE', {maximumFractionDigits: 1}) +
          ' px';
      report(hint, false);
      canvas.dataset.ready = 'true';
    } catch (error) {
      button('use').disabled = true;
      report(error.message || 'Die Schrift konnte nicht dargestellt werden.');
    }
  }
  function update() {
    const value = path();
    box.height = settings.h;
    button('undo').disabled = !past.length;
    button('redo').disabled = !future.length;
    button('remove').disabled = index < 0;
    if (input.value !== settings.text) input.value = settings.text;
    q('[data-letter-size]').value = settings.size;
    q('[data-letter-height]').value = settings.h;
    const offset = q('[data-letter-offset]');
    offset.disabled = !settings.letterPath || (value.trip !== 'loop' && value.distributed);
    offset.value = String(value.offset);
    q('output').textContent = (value.offset / 10).toLocaleString('de-DE') + ' %';
    for (const flag of dialog.querySelectorAll('[data-letter-flag]')) {
      const name = flag.dataset.letterFlag;
      flag.disabled = !settings.letterPath;
      flag.checked = name === 'trip' ? value.trip === 'loop' : value[name];
    }
    for (const b of dialog.querySelectorAll('[data-gd=letter-view]'))
      b.setAttribute('aria-pressed', String(mode === b.dataset.value));
    for (const b of dialog.querySelectorAll('[data-gd=letter-preset]'))
      b.setAttribute('aria-pressed', String(activePreset === b.dataset.value));
    show();
  }
  const snapshot = () => ({settings, index, activePreset});
  function commit(next, selection = index, preset = activePreset, key = '') {
    if (JSON.stringify(settings) !== JSON.stringify(next)) {
      if (!key || key !== sliding) past.push(snapshot());
      if (past.length > 50) past.shift();
      future.length = 0;
      settings = next;
    }
    sliding = key;
    activePreset = preset || matchingLetters(next.letterPath);
    const n = path().points.length / 2;
    index = n ? clamp(selection, 0, n - 1) : -1;
    update();
  }
  function restore(redo = false) {
    const from = redo ? future : past,
      to = redo ? past : future;
    if (!from.length) return;
    to.push(snapshot());
    ({settings, index, activePreset} = from.pop());
    sliding = '';
    update();
  }
  function apply(next, selection, edit = true) {
    const points = cleanPoints(next.points);
    if (
      next.trip === 'loop' &&
      points.length >= 6 &&
      points[0] === points.at(-2) &&
      points[1] === points.at(-1)
    )
      points.splice(-2);
    if (edit) mode = 'edit';
    commit({...settings, letterPath: {...next, points}}, selection, '');
  }
  function select(i) {
    index = i;
    sliding = '';
    update();
  }
  const pointer = trackPath(
    canvas,
    {size: box, home: {x: 0, y: 0}, dialog, bounded: true},
    {
      show,
      apply,
      select,
      report,
      state: path,
      editing: () => mode === 'edit'
    }
  );
  const changePoint = point => {
    if (index < 0) return;
    const points = path().points.slice();
    points.splice(index * 2, 2, ...point);
    apply({...path(), points}, index);
  };
  dialog.addEventListener('keydown', e => {
    const k = e.key.toLowerCase();
    if (pointer.active) {
      if (k === 'escape') {
        e.preventDefault();
        pointer.abort();
      }
      return;
    }
    if ((e.ctrlKey || e.metaKey) && ['z', 'y'].includes(k)) {
      if (e.target === input) return;
      e.preventDefault();
      restore(k === 'y' || e.shiftKey);
      return;
    }
    if (e.target !== canvas) return;
    if (k === 'escape' && mode !== 'edit') {
      e.preventDefault();
      mode = 'edit';
      update();
      return;
    }
    if (k === ' ') {
      e.preventDefault();
      mode = mode === 'edit' ? 'clean' : 'edit';
      update();
      return;
    }
    if (mode !== 'edit' || index < 0) return;
    if (k === 'enter') {
      e.preventDefault();
      select((index + 1) % (path().points.length / 2));
    } else if (k === 'backspace' || k === 'delete') {
      e.preventDefault();
      changePoint([]);
    } else if (k.startsWith('arrow')) {
      e.preventDefault();
      const [x, y] = path().points.slice(index * 2, index * 2 + 2);
      const step = side => Math.max(1, Math.round(((e.shiftKey ? 10 : 1) * 10000) / side));
      const dx = (k === 'arrowright' ? 1 : k === 'arrowleft' ? -1 : 0) * step(item.w);
      const dy = (k === 'arrowdown' ? 1 : k === 'arrowup' ? -1 : 0) * step(settings.h);
      changePoint([clamp(x + dx, 0, 10000), clamp(y + dy, 0, 10000)]);
    }
  });
  dialog.addEventListener('input', e => {
    if (e.target === input) commit({...settings, text: input.value}, index, activePreset, 'text');
    if (e.target.matches('[data-letter-offset]')) {
      commit(
        {...settings, letterPath: {...path(), offset: e.target.valueAsNumber}},
        index,
        activePreset,
        'offset'
      );
    }
  });
  dialog.addEventListener('change', e => {
    sliding = '';
    const el = e.target;
    if (el.dataset.letterFlag) {
      const key = el.dataset.letterFlag;
      const value = key === 'trip' ? (el.checked ? 'loop' : 'once') : el.checked;
      const next = {...path(), [key]: value};
      if (key === 'distributed' && !value && next.trip === 'once') next.offset = openOffset;
      if (key === 'trip') next.offset = value === 'loop' ? 0 : openOffset;
      apply(next, index, false);
    } else if (el.matches('[data-letter-size],[data-letter-height]')) {
      const number = el.valueAsNumber;
      if (!Number.isFinite(number)) {
        update();
        return;
      }
      if (el.matches('[data-letter-size]')) commit({...settings, size: clamp(number, 1, 4096)});
      else {
        const h = clamp(number, 1, 16384);
        const y = clamp(
          item.y + (item.h - h) / 2,
          Math.min(0, size.height - h),
          Math.max(0, size.height - h)
        );
        commit({...settings, h, y});
      }
    }
  });
  dialog.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b || b.disabled || pointer.active || !dialog.open) return;
    const {gd: key, value} = b.dataset;
    switch (key) {
      case 'letter-view':
        mode = value;
        update();
        break;
      case 'letter-undo':
        restore();
        break;
      case 'letter-redo':
        restore(true);
        break;
      case 'letter-preset':
        commit(shape(value), 0, value);
        break;
      case 'letter-clear':
        mode = 'edit';
        commit({...settings, letterPath: empty()}, -1, '');
        canvas.focus({preventScroll: true});
        break;
      case 'letter-straight':
        mode = 'page';
        commit({...settings, y: item.y, h: item.h, letterPath: null}, -1, '');
        break;
      case 'letter-remove':
        changePoint([]);
        break;
      case 'letter-use':
        try {
          if (page !== s.page || item !== s.item || item.locked) throw Error('Die Textebene wurde geändert.');
          s.patch((layer, active) => letterDraft(active, layer.id, settings));
          dialog.close();
        } catch (error) {
          report(error.message);
        }
        break;
    }
  });
  const monitor = new ResizeObserver(() => {
    if (!pointer.active) show();
  });
  monitor.observe(canvas);
  dialog.addEventListener(
    'close',
    () => {
      monitor.disconnect();
      canvas.width = canvas.height = 1;
    },
    {once: true}
  );
  update();
  void pictures.page(page).then(
    () => show(),
    () => report('Ein Foto ist nicht verfügbar.')
  );
}

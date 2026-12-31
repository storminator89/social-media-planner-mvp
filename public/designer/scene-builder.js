import {small, popup} from './ui.js';
import {createLayer, uid} from './layers.js';
import {printId} from './mockup-model.js';
import {sceneSize, centeredSurface, scenePlate, sceneData, asScene, planeLayer} from './scene-model.js';
import {projectionStage} from './projection-stage.js';
import {builderView, surfaceModes, tapCorners} from './scene-view.js';
import {scanPanel} from './scene-detect.js';

export function sceneBuilder(parent, {library, pictures}, proof, files, {source, image, name, existing}) {
  const size = sceneSize(image);
  const detected = scanPanel(image);
  const centered = () => centeredSurface(size, Math.max(1 / 6, Math.min(6, proof.box.w / proof.box.h)));
  const initial = existing?.surface || {
    width: size.width,
    height: size.height,
    corners: detected || centered(),
    aspect: 10000,
    curve: 0,
    wrap: 0,
    shade: 0,
    radius: 0,
    ink: true
  };
  const dialog = popup(
    parent,
    existing ? 'Szene bearbeiten' : 'Eigene Szene',
    builderView(name, existing?.surface.aspect),
    'gd-projection gd-plane'
  );
  const q = sel => dialog.querySelector(sel);
  q('.gd-pop-title h2').insertAdjacentHTML(
    'afterend',
    small('plate-undo', 'undo', 'Rückgängig') + small('plate-redo', 'redo', 'Wiederholen')
  );
  const button = id => q('[data-gd="plate-' + id + '"]');
  const title = q('[data-plane-name]'),
    ratio = q('[data-plane-ratio]'),
    ink = q('[data-plane-ink]');
  const hint = q('[data-plane-hint]'),
    note = q('.gd-plane-foot small');
  const status = source.startsWith('local:') ? 'Das Foto wird in der Mediathek gespeichert.' : '';
  const display = 'media:scene-preview';
  const box = {x: 0, y: 0, w: size.width, h: size.height};
  const base = createLayer('photo', box, {id: 'base', source: display});
  const outline = createLayer('photo', box, {id: printId, source: proof.source});
  const page = {background: '#ffffff', layers: [base, outline]};
  const readImages = {get: k => (k === display ? image : proof.pictures.get(k))};
  const past = [],
    future = [];
  let grid = true,
    before = false,
    busy = false,
    active = 0,
    saved = null,
    until = 0,
    last = '';
  let value = {surface: initial, ratio: existing ? String(initial.aspect) : 'auto'};
  // Keep the aspect choice separate so dragging a corner can continuously
  // recalculate the dimensions without baking the current artwork into it.
  function mapped() {
    return scenePlate(value.surface, value.ratio, proof.box);
  }
  const tap = tapCorners(dialog, {refresh: show, apply: corners => change({...value.surface, corners})});
  const stage = projectionStage(
    dialog,
    {page, item: outline, size, pictures: readImages},
    {
      read: () => value.surface,
      selected: () => active,
      choose: n => {
        active = n;
      },
      grid: () => grid,
      isolated: () => false,
      before: () => before || tap.active || busy,
      change,
      finish: (from, cancel) => {
        if (cancel) value = {...value, surface: from};
        else remember({...value, surface: from});
        show();
      },
      sample: image,
      preview: () =>
        before || tap.active
          ? {...outline, hidden: true}
          : planeLayer({name: 'Vorschau', surface: mapped()}, proof)
    }
  );
  const result = new Promise(resolve => dialog.addEventListener('close', () => resolve(saved), {once: true}));
  function show() {
    if (!dialog.open) return;
    const block = busy || tap.active;
    for (const field of dialog.querySelectorAll('[data-plane-slider]')) {
      field.value = String(value.surface[field.dataset.planeSlider]);
      field.previousElementSibling.querySelector('output').textContent = field.value + ' %';
      field.disabled = block;
    }
    for (const b of dialog.querySelectorAll('[data-gd=plate-mode]')) {
      const {name, ...params} = surfaceModes[b.dataset.value];
      b.setAttribute(
        'aria-pressed',
        String(Object.entries(params).every(([k, v]) => value.surface[k] === v))
      );
      b.disabled = block;
    }
    ratio.value = value.ratio;
    ink.checked = value.surface.ink;
    button('undo').disabled = busy || (!past.length && !tap.active);
    button('redo').disabled = block || !future.length;
    button('grid').setAttribute('aria-pressed', String(grid));
    button('before').setAttribute('aria-pressed', String(before));
    button('save').disabled = block || !title.value.trim();
    button('tap').disabled = busy;
    for (const field of [ratio, ink, button('auto'), button('grid'), button('before'), button('reset')])
      field.disabled = block;
    for (const field of [q('[data-gd=dismiss]'), title]) field.disabled = busy;
    stage.redraw();
  }
  function remember(from, group = '') {
    if (JSON.stringify(from) === JSON.stringify(value)) return;
    if (!group || group !== last || until < Date.now()) {
      past.push(from);
      if (past.length > 50) past.shift();
    }
    future.length = 0;
    last = group;
    until = Date.now() + 520;
  }
  function change(surface, live = false, key = '', format = value.ratio) {
    const from = value;
    value = {surface, ratio: format};
    before = false;
    if (!live) remember(from, key);
    hint.textContent = '';
    note.textContent = status;
    show();
  }
  function undo(redo = false) {
    if (tap.active) return tap.undo();
    const from = redo ? future : past,
      to = redo ? past : future;
    if (!from.length || busy || stage.active) return;
    to.push(value);
    value = from.pop();
    last = '';
    before = false;
    show();
  }
  async function save() {
    const plate = mapped(),
      label = title.value.trim();
    busy = true;
    show();
    note.textContent = 'Wird gespeichert …';
    try {
      // Validate the name and geometry before sending a selected file.
      sceneData(label, 'media:pending', plate);
      const {logo} = await files.save({logo: source, variants: []});
      if (!dialog.open) return;
      if (!(await pictures.load(logo))) throw Error('Das Foto konnte nicht geladen werden.');
      const data = sceneData(label, logo, plate);
      await library.save(existing?.id || uid(), existing?.version || null, data);
      saved = asScene(data);
      dialog.close();
    } catch (error) {
      note.textContent = error.message;
    } finally {
      busy = false;
      show();
    }
  }
  title.oninput = show;
  ink.onchange = () => change({...value.surface, ink: ink.checked});
  ratio.onchange = () => change(value.surface, false, '', ratio.value);
  dialog.addEventListener('input', e => {
    const key = e.target.dataset.planeSlider;
    if (key) change({...value.surface, [key]: e.target.valueAsNumber}, false, key);
  });
  dialog.addEventListener('keydown', e => {
    if (e.key === 'Escape' && (busy || stage.active || tap.active)) {
      e.preventDefault();
      if (stage.active) stage.cancel();
      else if (tap.active) tap.stop();
      return;
    }
    if (e.target === title || busy || stage.active) return;
    const k = e.key.toLowerCase();
    if ((e.metaKey || e.ctrlKey) && ['y', 'z'].includes(k)) {
      e.preventDefault();
      undo(e.shiftKey || k === 'y');
    }
    if (tap.active && e.key === 'Backspace') {
      e.preventDefault();
      tap.undo();
    }
  });
  dialog.addEventListener('cancel', e => {
    if (busy) e.preventDefault();
  });
  dialog.addEventListener(
    'click',
    e => {
      if (busy && e.target === dialog) e.stopImmediatePropagation();
    },
    true
  );
  dialog.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b || busy || stage.active || b.disabled) return;
    switch (b.dataset.gd) {
      case 'plate-auto':
        if (detected) change({...value.surface, corners: detected}, false, '', 'auto');
        hint.textContent = detected
          ? 'Fläche erkannt'
          : 'Keine eindeutige Fläche. Setze die vier Ecken selbst.';
        break;
      case 'plate-tap':
        before = false;
        tap.toggle();
        break;
      case 'plate-grid':
        grid = !grid;
        before = false;
        show();
        break;
      case 'plate-before':
        before = !before;
        show();
        break;
      case 'plate-reset':
        change({...value.surface, corners: centered()}, false, '', 'art');
        break;
      case 'plate-mode': {
        const {name, ...mode} = surfaceModes[b.dataset.value];
        change({...value.surface, ...mode});
        break;
      }
      case 'plate-undo':
        undo();
        break;
      case 'plate-redo':
        undo(true);
        break;
      case 'plate-save':
        void save();
        break;
    }
  });
  note.textContent = status;
  if (!existing) hint.textContent = detected ? 'Fläche erkannt' : 'Ziehe die Ecken auf die Druckfläche.';
  show();
  return result;
}

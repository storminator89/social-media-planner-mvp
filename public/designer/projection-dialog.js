import {designLimits} from '../workflows/design-model.mjs';
import {small, popup} from './ui.js';
import {projectionStyles, flatProjection, isFlat, changeCorner} from './projection.js';
import {projectionStage} from './projection-stage.js';
import {projectionView} from './projection-panel.js';

export function setProjection(s, projection, copy = false) {
  const {item} = s;
  if (!item || item.type !== 'photo' || s.locked) return;
  function apply(l) {
    if (isFlat(projection)) delete l.projection;
    else l.projection = structuredClone(projection);
  }
  if (!copy)
    return s.patch(l => {
      if (l.id === item.id) apply(l);
    });
  if (s.data.pages.length >= designLimits.pages) throw Error('Das Design hat bereits zehn Seiten.');
  const page = structuredClone(s.page),
    index = s.index + 1;
  apply(page.layers.find(l => l.id === item.id));
  return s.change(d => d.pages.splice(index, 0, page), {index, event: 'page', select: [item.id]});
}
const same = (a, b) =>
  a.curve === b.curve &&
  a.wrap === b.wrap &&
  a.shade === b.shade &&
  a.corners.every((v, i) => v === b.corners[i]);
export async function projectionDialog({s, pictures, root}) {
  const {page, item} = s;
  if (item?.type !== 'photo' || s.locked) return;
  const source = item.source;
  const active = () =>
    root.isConnected && s.item === item && s.page === page && !s.locked && item.source === source;
  await pictures.page(page);
  if (!active() || !pictures.get(source)) return;
  const size = s.data.size;
  const dialog = popup(root, 'Perspektive', projectionView(), 'gd-projection');
  const q = k => dialog.querySelector(k);
  q('.gd-pop-title h2').insertAdjacentHTML(
    'afterend',
    small('project-undo', 'undo', 'Rückgängig') + small('project-redo', 'redo', 'Wiederholen')
  );
  const button = k => q('[data-gd=project-' + k + ']');
  const corner = q('[data-project-corner]'),
    fields = dialog.querySelectorAll('[data-project-axis]'),
    copy = q('[data-project-copy]');
  copy.disabled = s.data.pages.length >= designLimits.pages;
  const original = item.projection || flatProjection;
  const past = [],
    future = [];
  let value = original,
    selected = 0,
    before = false,
    grid = false,
    isolated = item.w / size.width < 0.22 || item.h / size.height < 0.22;
  let previous = '',
    until = 0;
  const stage = projectionStage(
    dialog,
    {page, item, size, pictures},
    {
      read: () => value,
      selected: () => selected,
      choose: n => {
        selected = n;
        inputs();
      },
      grid: () => grid,
      isolated: () => isolated,
      before: () => before,
      change,
      finish
    }
  );
  function inputs() {
    if (selected < 4) corner.value = String(selected);
    for (const input of fields)
      input.value = String(value.corners[Number(corner.value) * 2 + Number(input.dataset.projectAxis)] / 100);
    for (const slider of dialog.querySelectorAll('[data-project-value]')) {
      slider.value = String(value[slider.dataset.projectValue]);
      slider.previousElementSibling.querySelector('output').textContent = slider.value + ' %';
    }
    button('undo').disabled = !past.length;
    button('redo').disabled = !future.length;
    button('reset').disabled = isFlat(value);
    button('apply').disabled = !copy.checked && same(value, original);
  }
  function show() {
    for (const b of dialog.querySelectorAll('[data-gd=project-look]'))
      b.setAttribute('aria-pressed', String(same(projectionStyles[b.dataset.value][1], value)));
    for (const b of dialog.querySelectorAll('[data-gd=project-view]'))
      b.setAttribute('aria-pressed', String(isolated === (b.dataset.value === 'photo')));
    button('before').setAttribute('aria-pressed', String(before));
    button('grid').setAttribute('aria-pressed', String(grid));
    q('[role=status]').textContent = before ? 'Original' : '';
    inputs();
    stage.redraw();
  }
  function remember(from, merge = '') {
    if (same(from, value)) return;
    if (!merge || previous !== merge || Date.now() > until) {
      past.push(from);
      if (past.length > 64) past.shift();
    }
    previous = merge;
    until = Date.now() + 550;
    future.length = 0;
  }
  function change(next, live = false, key = '') {
    const from = value;
    before = false;
    value = next;
    if (!live) remember(from, key);
    show();
  }
  function finish(from, cancel) {
    if (cancel) value = from;
    else remember(from);
    show();
  }
  function undo(redo = false) {
    const from = redo ? future : past,
      to = redo ? past : future;
    if (!from.length) return;
    to.push(value);
    value = from.pop();
    before = false;
    previous = '';
    show();
  }
  dialog.oninput = e => {
    const field = e.target.dataset.projectValue;
    if (field) change({...value, [field]: e.target.valueAsNumber}, false, field);
  };
  copy.onchange = inputs;
  corner.onchange = () => {
    selected = Number(corner.value);
    before = false;
    show();
  };
  for (const field of fields) {
    field.onchange = () => {
      if (!Number.isFinite(field.valueAsNumber)) return inputs();
      selected = Number(corner.value);
      const points = value.corners.slice();
      points[selected * 2 + Number(field.dataset.projectAxis)] = field.valueAsNumber * 100;
      change({
        ...value,
        corners: changeCorner(value.corners, selected, points[selected * 2], points[selected * 2 + 1])
      });
    };
    field.onkeydown = e => {
      if (e.key === 'Enter') {
        e.preventDefault();
        field.blur();
      }
    };
  }
  dialog.addEventListener('keydown', e => {
    if (e.key === 'Escape' && stage.active) {
      e.preventDefault();
      stage.cancel();
      return;
    }
    if (stage.active || e.target.matches('input[type=number]')) return;
    if ((e.metaKey || e.ctrlKey) && ['z', 'y'].includes(e.key.toLowerCase())) {
      e.preventDefault();
      undo(e.shiftKey || e.key.toLowerCase() === 'y');
    }
  });
  dialog.addEventListener('click', e => {
    if (stage.active) return;
    const b = e.target.closest('button');
    if (!b || b.disabled) return;
    const {gd, value: id} = b.dataset;
    switch (gd) {
      case 'project-view':
        isolated = id === 'photo';
        show();
        break;
      case 'project-grid':
        grid = !grid;
        before = false;
        show();
        break;
      case 'project-before':
        before = !before;
        show();
        break;
      case 'project-look':
        change(projectionStyles[id][1]);
        break;
      case 'project-reset':
        change(flatProjection);
        break;
      case 'project-undo':
        undo();
        break;
      case 'project-redo':
        undo(true);
        break;
      case 'project-apply':
        try {
          if (!active()) throw Error('Bitte das Foto erneut öffnen.');
          setProjection(s, value, copy.checked);
          dialog.close();
        } catch (error) {
          q('[role=status]').textContent = error.message;
        }
        break;
    }
  });
  show();
}

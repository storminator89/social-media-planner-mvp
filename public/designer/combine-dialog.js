import {combineSession} from './combine-shapes.js';
import {paint} from './render.js';
import {union} from './layers.js';
import {btn, esc, popup, small} from './ui.js';
import {layerTitle} from './layer-panel.js';

const modes = {merge: 'Vereinen', minus: 'Abziehen', intersect: 'Schnittmenge', xor: 'Ausschließen'};
const tool = (key, title, value) => btn(key, '', title, '', value);

function layout({items, canCopy}) {
  const options = Object.entries(modes)
    .map(
      ([op, title]) =>
        `<button type="button" class="gd-mix-choice" data-gd="mix-mode" data-value="${op}">
     <span><canvas aria-hidden="true"></canvas><i hidden></i></span>
     <b>${esc(title)}</b>
   </button>`
    )
    .join('');
  const sources = items
    .map(
      (l, i) =>
        `<button type="button" class="gd-mix-source" data-gd="mix-source" data-value="${i}" aria-label="${esc(layerTitle(l))} · ${i + 1}" title="${esc(layerTitle(l))} · ${i + 1}"><canvas aria-hidden="true"></canvas></button>`
    )
    .join('');
  return `<div class="gd-mix-layout">
  <div class="gd-mix-left">
   <div class="gd-mix-controls">
    <div>${tool('mix-view', 'Form', 'crop')}${tool('mix-view', 'Im Design', 'page')}</div>
    ${btn('mix-before', 'eye', 'Vorher', 'gd-plain')}
   </div>
   <div class="gd-mix-scene"><canvas aria-label="Vorschau der Kombination"></canvas></div>
  </div>
  <div class="gd-mix-settings">
   <div class="gd-mix-options">${options}</div>
   <div class="gd-mix-bases">
    <div class="gd-row"><b>Grundform</b><span data-mix-name></span>${items.length === 2 ? small('mix-flip', 'flip', 'Grundform wechseln') : ''}</div>
    <div class="gd-mix-rail">${sources}</div>
   </div>
   <p role="status"></p>
  </div>
 </div>
 <footer class="gd-pop-foot">
   ${canCopy ? '<label class="gd-check"><input type="checkbox" data-mix-copy> Auf neuer Seite</label>' : ''}
   ${btn('dismiss', '', 'Abbrechen', 'gd-plain')}${btn('mix-use', 'check', 'Übernehmen', 'gd-primary')}
 </footer>`;
}
function cropped(items, inset) {
  const {x, y, w, h} = union(items);
  const pad = Math.max(w, h) * inset;
  return {x: x - pad, y: y - pad, width: w + pad * 2, height: h + pad * 2};
}
export function combineDialog(ctx) {
  const {root, s, pictures} = ctx;
  const session = combineSession(s),
    {items} = session;
  const dlg = popup(root, 'Formen kombinieren', layout(session), 'gd-mix-dialog');
  let op = 'merge',
    source = 0,
    mode = 'crop',
    before = false;
  const q = sel => dlg.querySelector(sel),
    all = sel => dlg.querySelectorAll(sel);
  const use = q('[data-gd="mix-use"]'),
    note = q('p[role=status]'),
    name = q('[data-mix-name]');
  const stage = q('.gd-mix-scene canvas');
  const region = cropped(items, 0.095);
  const choices = all('[data-gd="mix-mode"]'),
    sources = all('[data-gd="mix-source"]');
  const highlighted = (el, active) => el.setAttribute('aria-pressed', String(active));
  const art = layers => ({background: 'transparent', layers});
  let results = new Map();
  function show() {
    const {value, error} = results.get(op);
    for (const el of choices) highlighted(el, el.dataset.value === op);
    for (const el of sources) highlighted(el, Number(el.dataset.value) === source);
    for (const el of all('[data-gd="mix-view"]')) highlighted(el, el.dataset.value === mode);
    highlighted(q('[data-gd="mix-before"]'), before);
    use.disabled = !value;
    note.textContent =
      error ||
      (value ? '' : op === 'intersect' ? 'Die Formen überlappen sich nicht.' : 'Keine Fläche übrig.');
    note.hidden = !note.textContent;
    name.textContent = layerTitle(items[source]);
    const preview = before ? s.page : value?.page;
    const details = before ? items : value ? [value.layer] : [];
    const page = mode === 'page';
    stage.parentElement.dataset.page = page;
    paint(
      stage,
      page ? preview || {...s.page, layers: s.layers.filter(l => !items.includes(l))} : art(details),
      s.size,
      pictures,
      {maxSide: 1220, region: page ? undefined : region}
    );
  }
  function refresh() {
    results = new Map();
    for (const el of choices) {
      const type = el.dataset.value;
      let value, error;
      try {
        value = session.result(type, source);
      } catch (e) {
        error = e.message;
      }
      results.set(type, {value, error});
      const canvas = el.querySelector('canvas'),
        empty = el.querySelector('i');
      canvas.hidden = !value;
      empty.hidden = !!value;
      el.title = value ? modes[type] : error || 'Keine Fläche';
      if (value) paint(canvas, art([value.layer]), s.size, pictures, {maxSide: 228, region});
    }
    for (const el of sources) {
      const item = items[Number(el.dataset.value)];
      paint(el.querySelector('canvas'), art([item]), s.size, pictures, {
        maxSide: 100,
        region: cropped([item], 0.07)
      });
    }
    show();
  }
  dlg.addEventListener('click', e => {
    const el = e.target.closest('[data-gd]');
    if (!el) return;
    const {gd, value} = el.dataset;
    if (gd === 'mix-use') {
      try {
        session.commit(op, source, !!q('[data-mix-copy]')?.checked);
        dlg.close();
        if (ctx.narrow()) ctx.selectPanel('');
      } catch (error) {
        note.hidden = false;
        note.textContent = error.message;
      }
      return;
    }
    if (gd === 'mix-source' || gd === 'mix-flip') {
      source = gd === 'mix-source' ? Number(value) : 1 - source;
      before = false;
      refresh();
      sources[source].scrollIntoView({block: 'nearest', inline: 'nearest'});
      return;
    }
    if (gd === 'mix-mode') {
      op = value;
      before = false;
    }
    if (gd === 'mix-view') mode = value;
    if (gd === 'mix-before') before = !before;
    if (gd.startsWith('mix-')) show();
  });
  refresh();
  void pictures.page(s.page).then(
    () => {
      if (dlg.open) refresh();
    },
    () => {}
  );
}

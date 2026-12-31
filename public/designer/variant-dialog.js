import {btn, esc, icon, small, formatTitle, network, pixels, popup} from './ui.js';
import {variantEdits} from './variant-edits.js';
import {variantModes, variantItems} from './variant-model.js';
import {variantStage} from './variant-stage.js';
import {previewEdges} from './post-layout.js';
import {paint} from './render.js';
import {layerTitle} from './layer-panel.js';

function variantView(size, multi, action) {
  const modes = Object.entries(variantModes)
    .map(
      ([id, label]) => `<button type="button" class="gd-fit-tile" data-gd="fit-mode" data-value="${id}">
    <span><canvas aria-hidden="true"></canvas></span><b>${label}</b></button>`
    )
    .join('');
  return `<div class="gd-variant-main">
  <div class="gd-variant-primary">
    <div class="gd-variant-source">${network(size.platform)}<b>${esc(formatTitle(size))}</b><small>${pixels(size)}</small></div>
    <div class="gd-variant-space">
      <div class="gd-variant-paper" tabindex="0" role="group" aria-label="Motiv anpassen. Ziehe ein Element oder verschiebe es mit den Pfeiltasten.">
      <canvas data-variant-preview aria-label="Layoutvorschau"></canvas>
      <span class="gd-variant-mask"><span class="gd-variant-safe" hidden></span></span><span class="gd-variant-x" hidden></span><span class="gd-variant-y" hidden></span>
      <span class="gd-variant-box" hidden>${['nw', 'ne', 'se', 'sw'].map(k => `<i data-variant-handle="${k}"></i>`).join('')}</span>
      </div>
    </div>
    <div class="gd-variant-nav">
      ${multi ? small('fit-prev', 'chevron-left', 'Vorige Seite') + '<b data-fit-count></b>' + small('fit-next', 'chevron-right', 'Nächste Seite') + '<i></i>' : ''}
      ${small('fit-margin', 'target', 'Schutzbereich anzeigen', '', 'aria-pressed="false"')}
      ${small('fit-reset', 'refresh', 'Anpassungen dieser Seite zurücksetzen')}
    </div>
  </div>
  <div class="gd-variant-tools">
    <div class="gd-variant-layouts">${modes}</div>
    ${multi ? btn('fit-all', 'pages', 'Layout für alle Seiten', 'gd-textual') : ''}
    <div class="gd-fit-adjust">
      ${btn('fit-whole', 'layers', 'Ganzes Motiv', 'gd-soft')}
      ${small('fit-less', 'minus', 'Verkleinern')}${small('fit-more', 'plus', 'Vergrößern')}
    </div>
    <button type="button" class="gd-variant-warning" data-gd="fit-warning" hidden>${icon('alert')}<span></span></button>
  </div></div>
  <footer class="gd-pop-foot gd-fit-foot">
    <small role="status"></small>${btn('dismiss', '', 'Zurück', 'gd-plain')}
    ${btn('fit-apply', 'check', action, 'gd-primary', '', 'disabled')}
  </footer>`;
}
export function variantDialog(
  parent,
  {pictures, data, size, indices, at = indices[0], initial, action = 'Übernehmen'}
) {
  const edits = variantEdits(data, size, indices, initial, at);
  const dialog = popup(
    parent,
    'Format anpassen',
    variantView(size, indices.length > 1, action),
    'gd-variant'
  );
  const q = sel => dialog.querySelector(sel);
  const button = k => q('[data-gd="fit-' + k + '"]');
  q('.gd-pop-title h2').insertAdjacentHTML(
    'afterend',
    small('fit-undo', 'undo', 'Rückgängig') + small('fit-redo', 'redo', 'Wiederholen')
  );
  const note = q('[role=status]'),
    warning = button('warning');
  const tiles = [...dialog.querySelectorAll('[data-gd=fit-mode]')];
  let selected = '',
    safe = false,
    loaded = -1,
    ticket = 0,
    issue = 0,
    accepted = null;
  const page = () => edits.read().page;
  const stage = variantStage(dialog, size, pictures, {
    ready: () => loaded === edits.at,
    page,
    safe: () => safe,
    selection: () => selected,
    choose: id => {
      selected = id;
      show();
    },
    change: (p, key) => {
      edits.change(p, key);
      note.textContent = '';
      show();
    }
  });
  async function load() {
    const token = ++ticket;
    loaded = -1;
    delete dialog.dataset.ready;
    note.textContent = 'Vorschau wird geladen …';
    show();
    try {
      const layouts = tiles.map(t => edits.source(edits.at, t.dataset.value));
      await Promise.all([page(), ...layouts].map(p => pictures.page(p)));
      if (ticket !== token || !dialog.open) return;
      tiles.forEach((tile, i) =>
        paint(tile.querySelector('canvas'), layouts[i], size, pictures, {maxSide: 264})
      );
      loaded = edits.at;
      note.textContent = '';
      dialog.dataset.ready = 'true';
      show();
    } catch (error) {
      if (token === ticket && dialog.open) note.textContent = error.message;
    }
  }
  function show() {
    const entry = edits.read();
    const ready = loaded === edits.at;
    button('undo').disabled = !edits.canUndo;
    button('redo').disabled = !edits.canRedo;
    button('reset').disabled = !edits.entries.has(edits.at);
    button('apply').disabled = !ready;
    button('margin').setAttribute('aria-pressed', String(safe));
    for (const tile of tiles) {
      tile.setAttribute('aria-pressed', String(entry.mode === tile.dataset.value));
      tile.disabled = !ready;
    }
    const multi = indices.length > 1;
    if (multi) {
      q('[data-fit-count]').textContent = indices.indexOf(edits.at) + 1 + ' / ' + indices.length;
      button('prev').disabled = edits.at === indices[0];
      button('next').disabled = edits.at === indices.at(-1);
      button('all').disabled = !ready;
    }
    const layers = variantItems(page(), size, selected);
    const active = layers.find(l => l.id === selected);
    const name = active ? layerTitle(active) : 'Ganzes Motiv';
    const whole = button('whole');
    whole.title = active ? 'Ganzes Motiv auswählen' : name;
    whole.setAttribute('aria-label', active ? name + ' · Ganzes Motiv auswählen' : name);
    whole.disabled = !active;
    whole.querySelector('span').textContent = name;
    for (const k of ['less', 'more'])
      button(k).disabled = !ready || !layers.some(l => !l.hidden && l.opacity > 0);
    const issues = previewEdges(page(), size);
    const cut = issues.filter(x => x.clipped).length;
    warning.hidden = !ready || !issues.length;
    warning.querySelector('span').textContent = cut
      ? cut + (cut === 1 ? ' Element angeschnitten' : ' Elemente angeschnitten')
      : issues.length + (issues.length === 1 ? ' Element am Rand' : ' Elemente am Rand');
    stage.redraw();
  }
  function navigate(index) {
    selected = '';
    issue = 0;
    edits.go(index);
    void load();
  }
  function undo(redo = false) {
    const from = edits.at;
    selected = '';
    issue = 0;
    note.textContent = '';
    edits.undo(redo);
    if (from !== edits.at) void load();
    else show();
  }
  dialog.addEventListener('keydown', e => {
    if (e.key === 'Escape' && (stage.active || selected)) {
      e.preventDefault();
      if (stage.active) stage.cancel();
      else {
        selected = '';
        show();
      }
    } else if (!stage.active && (e.metaKey || e.ctrlKey) && ['y', 'z'].includes(e.key.toLowerCase())) {
      e.preventDefault();
      undo(e.shiftKey || e.key.toLowerCase() === 'y');
    }
  });
  dialog.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b || b.disabled || stage.active) return;
    const {gd, value} = b.dataset;
    const pos = indices.indexOf(edits.at);
    if (gd === 'fit-apply') {
      try {
        const doc = edits.doc();
        accepted = {doc, entries: edits.entries, at: edits.at};
        dialog.close();
      } catch (error) {
        note.textContent = error.message;
      }
      return;
    }
    if (gd === 'fit-prev' || gd === 'fit-next') return navigate(indices[pos + (gd === 'fit-prev' ? -1 : 1)]);
    if (gd === 'fit-undo' || gd === 'fit-redo') return undo(gd === 'fit-redo');
    if (gd === 'fit-margin') safe = !safe;
    if (gd === 'fit-reset' || gd === 'fit-mode' || gd === 'fit-all') {
      selected = '';
      issue = 0;
      const mode = gd === 'fit-reset' ? 'auto' : gd === 'fit-all' ? edits.read().mode : value;
      edits.apply(mode, gd === 'fit-all');
      if (mode === 'safe') safe = true;
      if (gd === 'fit-reset') safe = false;
      note.textContent = gd === 'fit-all' ? indices.length + ' Seiten angepasst.' : '';
    }
    if (gd === 'fit-whole') selected = '';
    if (gd === 'fit-more' || gd === 'fit-less') {
      stage.nudge({scale: gd === 'fit-more' ? 1.08 : 1 / 1.08}, 'scale-' + selected);
    }
    if (gd === 'fit-warning') {
      const issues = previewEdges(page(), size);
      const item = issues[issue++ % issues.length].layer;
      selected = variantItems(page(), size, item.id).length ? item.id : '';
      safe = true;
      q('.gd-variant-paper').focus({preventScroll: true});
    }
    show();
  });
  void load();
  return new Promise(resolve => dialog.addEventListener('close', () => resolve(accepted), {once: true}));
}

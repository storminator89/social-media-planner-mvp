import {btn, esc, icon, popup, small} from './ui.js';
import {layerTitle} from './layer-panel.js';
import {pageTitle} from './page-set.js';
import {thumbnails} from './thumbnails.js';
import {layerTransfer} from './page-layers.js';

const labels = {
  content: ['text', 'Inhalt'],
  style: ['brush', 'Stil'],
  position: ['move', 'Position'],
  copy: ['copy', 'Als Kopie']
};
const placements = [0, 0.5, 1].flatMap((y, i) =>
  [0, 0.5, 1].map((x, j) => [
    x + ':' + y,
    ['Oben', 'Mitte', 'Unten'][i] + ' ' + ['links', 'mittig', 'rechts'][j]
  ])
);
function controls(plan) {
  const what = plan.items.length === 1 ? layerTitle(plan.items[0]) : plan.items.length + ' Ebenen';
  return `<div class="gd-pass-bar">
   <div class="gd-pass-modes" role="group" aria-label="Übernehmen">
   ${plan.modes.map(k => btn('pass-mode', ...labels[k], '', k)).join('')}</div>
   <span class="gd-pass-origin">Seite ${plan.source + 1} · ${esc(what)}</span>
  </div>
  <div class="gd-pass-options" hidden>
    <div class="gd-pass-position">
     ${small('pass-anchor', 'target', 'Originalposition', 'original')}
     <div role="group" aria-label="Auf der Seite platzieren">${placements.map(([k, l]) => small('pass-anchor', '', l, k)).join('')}</div>
    </div>
    <label class="gd-pass-inset">Rand <input type="range" min="0" max="25" value="4"><output>4 %</output></label>
    <label class="gd-check"><input type="checkbox" data-under>Ganz hinten</label>
  </div>
  <div class="gd-sorter-scroller">
    <div class="gd-pass-row">
      <label class="gd-sorter-all"><input type="checkbox" data-all aria-label="Alle verfügbaren Seiten auswählen">Alle</label>
      ${btn('pass-detail', 'search', 'Detail', 'gd-plain', '', 'aria-pressed="false"')}
      ${btn('pass-before', 'eye', 'Vorher', 'gd-plain', '', 'aria-pressed="false"')}
    </div>
    <div class="gd-sorter-grid"></div>
  </div>
  <p role="alert" hidden class="gd-sorter-error"></p>
  <footer class="gd-pop-foot">
    <span role="status"></span>
    ${btn('dismiss', '', 'Abbrechen', 'gd-plain')}
    ${btn('pass-apply', 'check', 'Übernehmen', 'gd-primary')}
  </footer>`;
}

export function pageLayersDialog(ctx) {
  const {root, s, pictures} = ctx;
  const plan = layerTransfer(s);
  const modal = popup(root, 'Auf Seiten übertragen', controls(plan), 'gd-sorter gd-pass');
  const q = k => modal.querySelector(k);
  const thumbs = thumbnails(pictures, q('.gd-sorter-scroller')),
    grid = q('.gd-sorter-grid');
  const all = q('[data-all]'),
    apply = q('[data-gd=pass-apply]'),
    error = q('[role=alert]');
  const range = q('.gd-pass-inset input'),
    toggle = q('[data-gd=pass-before]');
  const options = {mode: plan.modes[0], anchor: 'original', behind: false, margin: 4};
  const choices = new Map();
  let rows = [],
    frame = 0,
    detail = false,
    before = false;
  // A duplicate position on top of a matching layer can look unchanged.
  // Prefer updating an existing field. Keep copy explicit for matched pages.
  if (plan.modes.length > 1) {
    options.mode =
      plan.modes.find(mode => mode !== 'copy' && plan.preview({...options, mode}).some(r => !r.reason)) ||
      plan.modes[0];
  }
  const enabled = () => rows.filter(r => !r.reason);
  const selected = () =>
    enabled()
      .filter(r => choices.get(r.index) !== false)
      .map(r => r.index);
  function warn(text) {
    error.textContent = text;
    error.hidden = !text;
  }
  function sync() {
    const ids = selected(),
      count = ids.length;
    all.disabled = !enabled().length;
    all.checked = count > 0 && count === enabled().length;
    all.indeterminate = count > 0 && !all.checked;
    for (const [i, row] of rows.entries()) {
      grid.children[i].setAttribute('aria-pressed', String(ids.includes(row.index)));
    }
    const status = q('[role=status]');
    status.textContent = count === 1 ? '1 Seite' : count + ' Seiten';
    if (!enabled().length)
      status.textContent = rows.every(r => r.reason === 'Schon gleich')
        ? 'Schon überall gleich'
        : 'Keine passende Seite';
    apply.disabled = !count;
    warn('');
    if (count) {
      try {
        plan.plan(options, ids);
      } catch (e) {
        warn(e.message);
        apply.disabled = true;
      }
    }
    apply.querySelector('span').textContent = options.mode === 'copy' ? 'Einfügen' : 'Übernehmen';
  }
  function render() {
    cancelAnimationFrame(frame);
    frame = 0;
    grid.classList.toggle('gd-pass-detail', detail);
    q('[data-gd=pass-detail]').setAttribute('aria-pressed', String(detail));
    for (const n of modal.querySelectorAll('[data-gd=pass-mode]'))
      n.setAttribute('aria-pressed', String(n.dataset.value === options.mode));
    for (const n of modal.querySelectorAll('[data-gd=pass-anchor]'))
      n.setAttribute('aria-pressed', String(n.dataset.value === options.anchor));
    q('.gd-pass-options').hidden = options.mode !== 'copy';
    range.disabled = options.anchor === 'original' || options.anchor === '0.5:0.5';
    q('output').textContent = options.margin + ' %';
    toggle.setAttribute('aria-pressed', String(before));
    toggle.querySelector('span').textContent = before ? 'Nachher' : 'Vorher';
    thumbs.clear();
    rows = plan.preview(options);
    grid.innerHTML = rows
      .map(({index: i, reason}) => {
        const title = pageTitle(s.data.pages[i]);
        return `<button class="gd-sorter-card" type="button" data-pass="${i}" ${reason ? 'disabled' : ''} aria-label="Seite ${i + 1} · ${esc(title)}${reason ? ' · ' + esc(reason) : ''}">
       <span class="gd-sorter-art"><canvas aria-hidden="true"></canvas>${reason ? '' : '<span class="gd-sorter-check">' + icon('check') + '</span>'}</span>
       <b>${i + 1} · ${esc(title)}</b>
       ${reason ? '<small>' + esc(reason) + '</small>' : ''}
     </button>`;
      })
      .join('');
    for (const [i, row] of rows.entries()) {
      thumbs.add(
        grid.children[i].querySelector('canvas'),
        () => (before ? s.data.pages[row.index] : row.page),
        s.size,
        detail ? 900 : 500,
        detail ? plan.detail(row, options.mode, before) : undefined
      );
    }
    sync();
  }
  function refresh() {
    before = false;
    render();
  }
  all.onchange = () => {
    for (const r of enabled()) choices.set(r.index, all.checked);
    sync();
  };
  range.oninput = () => {
    options.margin = Number(range.value);
    if (!frame) frame = requestAnimationFrame(refresh);
  };
  q('[data-under]').onchange = e => {
    options.behind = e.target.checked;
    refresh();
  };
  modal.addEventListener('click', e => {
    const button = e.target.closest('button');
    if (!button || !modal.open || button.disabled) return;
    const {gd, value, pass} = button.dataset;
    if (gd === 'pass-mode') {
      if (value === options.mode) return;
      options.mode = value;
      refresh();
    } else if (gd === 'pass-anchor') {
      options.anchor = value;
      refresh();
    } else if (gd === 'pass-detail') {
      detail = !detail;
      render();
    } else if (gd === 'pass-before') {
      before = !before;
      render();
    } else if (pass != null) {
      const key = Number(pass);
      choices.set(key, choices.get(key) === false);
      sync();
    } else if (gd === 'pass-apply') {
      const ids = selected();
      try {
        plan.apply(options, ids);
        modal.close();
        if (ctx.panel === 'actions') ctx.selectPanel('');
        ctx.notify(ids.length === 1 ? '1 Seite geändert.' : ids.length + ' Seiten geändert.');
      } catch (err) {
        warn(err.message);
      }
    }
  });
  modal.addEventListener(
    'close',
    () => {
      cancelAnimationFrame(frame);
      thumbs.clear();
    },
    {once: true}
  );
  render();
}

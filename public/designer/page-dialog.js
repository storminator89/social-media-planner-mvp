import {btn, esc, icon, popup, small, decide} from './ui.js';
import {thumbnails} from './thumbnails.js';
import {designLimits} from '../workflows/design-model.mjs';
import {pageSet, pageTitle} from './page-set.js';
import {pageGrab} from './page-grab.js';
import {importPages} from './page-import.js';

function controls() {
  return `<div class="gd-sorter-tools">
   <label class="gd-sorter-all"><input type="checkbox" data-all aria-label="Alle Seiten auswählen"><span>Alle</span></label>
   <div class="gd-sorter-ops">
   ${small('sort-prev', 'chevron-left', 'Auswahl nach vorne verschieben (Alt + ←)')}
   ${small('sort-next', 'chevron-right', 'Auswahl nach hinten verschieben (Alt + →)')}
   ${small('sort-copy', 'copy', 'Auswahl duplizieren (Strg + D)')}
   ${small('sort-remove', 'trash', 'Auswahl löschen')}
   </div>
   ${btn('sort-import', 'folder', 'Importieren', 'gd-sorter-import', '', 'title="Seiten aus Designs und Vorlagen" aria-label="Seiten aus Design oder Vorlage übernehmen"')}
   ${btn('sort-add', 'plus', 'Neue Seite', 'gd-sorter-add', '', 'aria-label="Leere Seite einfügen"')}
  </div>
  <div class="gd-sorter-scroller"><div role="group" aria-label="Seiten auswählen und verschieben" class="gd-sorter-grid"></div></div>
  <p role="alert" hidden class="gd-sorter-error"></p>
  <footer class="gd-pop-foot">
    <span role="status"></span>
    ${btn('sort-cancel', '', 'Abbrechen', 'gd-plain')}
    ${btn('sort-use', 'check', 'Übernehmen', 'gd-primary')}
  </footer>`;
}

export function pageDialog(ctx) {
  const {root, s, pictures, stage} = ctx;
  const set = pageSet(s.data, s.index);
  const dlg = popup(root, 'Seitenübersicht', controls(), 'gd-sorter');
  const q = k => dlg.querySelector(k);
  const action = k => q('[data-gd="sort-' + k + '"]');
  const grid = q('.gd-sorter-grid'),
    all = q('[data-all]'),
    error = q('[role=alert]');
  const thumbs = thumbnails(pictures, grid.parentElement);
  q('.gd-pop-title h2').insertAdjacentHTML(
    'afterend',
    `<span data-quantity></span>${small('sort-undo', 'undo', 'Rückgängig')}${small('sort-redo', 'redo', 'Wiederholen')}`
  );
  const warn = msg => {
    error.hidden = !msg;
    error.textContent = msg;
  };
  const main = () => grid.children[set.active].querySelector('[data-main]');
  function sync() {
    const picked = set.picked;
    const count = picked.length;
    all.checked = count === set.count;
    all.indeterminate = count > 0 && !all.checked;
    for (const [i, card] of Array.from(grid.children).entries()) {
      const selected = String(picked.includes(i));
      card.dataset.picked = selected;
      card.querySelector('[data-main]').setAttribute('aria-pressed', selected);
      card.querySelector('[data-pick]').setAttribute('aria-checked', selected);
    }
    const before = picked.some((n, i) => n !== i);
    const after = picked.some((n, i) => n !== i + set.count - count);
    action('prev').disabled = !before;
    action('next').disabled = !after;
    action('copy').disabled = !count || count > set.free;
    action('remove').disabled = !count || count === set.count;
    action('undo').disabled = !set.canUndo;
    action('redo').disabled = !set.canRedo;
    action('import').disabled = action('add').disabled = !set.free;
    q('[data-quantity]').textContent = set.count + ' / ' + designLimits.pages;
    q('[role=status]').textContent = set.free ? count + ' ausgewählt' : '10 Seiten · Voll';
    action('use').querySelector('span').textContent = set.dirty
      ? 'Übernehmen'
      : 'Seite ' + (set.active + 1) + ' öffnen';
  }
  function focus() {
    const target = main();
    target.focus({preventScroll: true});
    target.closest('[data-slot]').scrollIntoView({block: 'nearest', inline: 'nearest'});
  }
  function paint() {
    thumbs.clear();
    warn('');
    const pages = set.pages;
    grid.innerHTML = pages
      .map((p, i) => {
        const label = esc(pageTitle(p));
        return `<div class="gd-sorter-slot" data-slot="${i}">
       <button class="gd-sorter-card" type="button" data-main aria-label="Seite ${i + 1} · ${label}" title="${label}">
         <span class="gd-sorter-art"><canvas aria-hidden="true"></canvas></span>
         <span class="gd-sorter-caption"><b>${i + 1}</b><span>${label}</span></span>
       </button>
       <button type="button" role="checkbox" data-pick aria-label="Seite ${i + 1} zur Auswahl">${icon('check')}</button>
       <span data-grab aria-hidden="true">${icon('handle')}</span>
     </div>`;
      })
      .join('');
    pages.forEach((p, i) => thumbs.add(grid.children[i].querySelector('canvas'), () => p, s.size, 460));
    sync();
    focus();
  }
  function select(i, mode) {
    set.select(i, mode);
    warn('');
    sync();
  }
  function edit(fn) {
    try {
      if (fn()) paint();
    } catch (err) {
      warn(err.message);
    }
  }
  function apply() {
    try {
      set.apply(s);
      dlg.close();
      if (ctx.narrow() || ctx.panel === 'draw') ctx.selectPanel('');
      stage.focus();
    } catch (err) {
      warn(err.message);
    }
  }
  let confirming = false;
  async function ask(...args) {
    if (confirming) return false;
    confirming = true;
    try {
      return (await decide(root, ...args)) && dlg.open;
    } finally {
      confirming = false;
    }
  }
  async function cancel() {
    if (
      !set.dirty ||
      (await ask('Änderungen verwerfen?', 'Die bisherigen Seiten bleiben erhalten.', 'Verwerfen', {
        danger: true,
        cancel: 'Weiter bearbeiten'
      }))
    )
      dlg.close();
  }
  async function remove() {
    if (action('remove').disabled) return;
    const n = set.picked.length;
    const label = n === 1 ? 'Seite ' + (set.picked[0] + 1) : n + ' Seiten';
    if (
      await ask(label + ' entfernen?', 'Die Seiten werden nur aus diesem Design entfernt.', 'Entfernen', {
        danger: true,
        icon: 'trash'
      })
    )
      edit(set.remove);
  }
  const stop = pageGrab(grid, set, select, gap => edit(() => set.drop(gap)));
  all.onchange = () => {
    set.toggleAll();
    sync();
  };
  dlg.addEventListener(
    'close',
    () => {
      thumbs.clear();
      pictures.trim(s.data.pages);
    },
    {once: true}
  );
  dlg.addEventListener('cancel', e => {
    e.preventDefault();
    if (!stop()) void cancel();
  });
  dlg.addEventListener(
    'click',
    e => {
      if (dlg === e.target || e.target.closest('[data-gd=dismiss]')) {
        e.stopImmediatePropagation();
        void cancel();
      }
    },
    {capture: true}
  );
  dlg.addEventListener('click', e => {
    if (!dlg.open) return;
    const slot = e.target.closest('[data-slot]');
    if (slot) {
      const mode = e.shiftKey
        ? 'range'
        : e.metaKey || e.ctrlKey || e.target.closest('[data-pick]')
          ? 'toggle'
          : 'one';
      select(Number(slot.dataset.slot), mode);
      return;
    }
    const key = e.target.closest('button')?.dataset.gd;
    if (!key) return;
    switch (key) {
      case 'sort-cancel':
        return void cancel();
      case 'sort-use':
        return apply();
      case 'sort-import':
        return importPages(ctx, set, paint);
      case 'sort-add':
        return edit(set.blank);
      case 'sort-remove':
        return void remove();
      case 'sort-prev':
      case 'sort-next':
        return edit(() => set.move(key.slice(5)));
      case 'sort-copy':
        return edit(set.duplicate);
      case 'sort-undo':
        return edit(set.undo);
      case 'sort-redo':
        return edit(set.redo);
    }
  });
  grid.addEventListener('dblclick', e => {
    if (e.target.closest('[data-main]')) apply();
  });
  dlg.addEventListener('keydown', e => {
    if (e.isComposing) return;
    const cmd = e.ctrlKey || e.metaKey,
      key = e.key.toLowerCase();
    if (key === 'escape' && stop()) {
      e.preventDefault();
      return;
    }
    const run = fn => {
      e.preventDefault();
      fn();
    };
    if (cmd && key === 'a')
      return run(() => {
        if (!all.checked) set.toggleAll();
        sync();
      });
    if (cmd && key === 'd') return run(() => edit(set.duplicate));
    if (cmd && ['z', 'y'].includes(key))
      return run(() => edit(key === 'z' && !e.shiftKey ? set.undo : set.redo));
    if (key === 'delete' || key === 'backspace') return run(remove);
    if (e.altKey && ['arrowleft', 'arrowright', 'home', 'end'].includes(key))
      return run(() =>
        edit(() => set.move({arrowleft: 'prev', arrowright: 'next', home: 'first', end: 'last'}[key]))
      );
    const slot = e.target.closest('[data-slot]');
    if (cmd && key === 'enter') return run(apply);
    if (slot && key === 'enter' && e.target.closest('[data-main]'))
      return run(() => {
        select(Number(slot.dataset.slot));
        apply();
      });
    if (!slot) return;
    const i = Number(slot.dataset.slot);
    if (key === ' ') return run(() => select(i, 'toggle'));
    const columns = getComputedStyle(grid).gridTemplateColumns.split(' ').length;
    const pos = {
      arrowleft: i - 1,
      arrowright: i + 1,
      arrowup: i - columns,
      arrowdown: i + columns,
      home: 0,
      end: set.count - 1
    };
    if (Object.hasOwn(pos, key))
      run(() => {
        select(Math.max(0, Math.min(set.count - 1, pos[key])), e.shiftKey ? 'range' : 'one');
        focus();
      });
  });
  paint();
}

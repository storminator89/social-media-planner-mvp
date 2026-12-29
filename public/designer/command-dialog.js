import {esc, icon, popup, small} from './ui.js';
import {thumbnails} from './thumbnails.js';
import {commandIndex, commandSearch, scopes} from './command-index.js';
import {commandPreview} from './command-preview.js';
import {chooseCommand} from './command-action.js';

const mac = () => /Mac|iPhone|iPad/.test(navigator.platform);
const shortcut = keys => (mac() ? keys.replace('Strg', '⌘') : keys);
const id = 'gd-command-list';
function controls(rows) {
  const groups = Object.entries(scopes).filter(([k]) => k === 'all' || rows.some(r => r.group === k));
  return `<div class="gd-command-filters">
  ${groups.map(([k, label]) => `<button type="button" class="gd-btn" data-scope="${k}">${esc(label)}</button>`).join('')}
 </div>
 <div class="gd-command-from" hidden>${small('command-back', 'arrow-left', 'Zurück zu den Treffern')}<strong></strong></div>
 <div id="${id}" class="gd-command-list" role="listbox" aria-label="Treffer"></div>
 <footer class="gd-command-bottom">
  <small role="status" aria-live="polite"></small>
  <span><kbd>↑</kbd><kbd>↓</kbd> Wählen</span><span><kbd>↵</kbd> Öffnen</span><span><kbd>Esc</kbd> Zurück</span>
 </footer>`;
}
const searchBar =
  () => `<label class="gd-command-search">${icon('search')}<input type="search" data-command-input
 role="combobox" aria-controls="${id}" aria-autocomplete="list" aria-expanded="true" autofocus
 autocomplete="off" spellcheck="false" maxlength="96" aria-label="Im Designer suchen" placeholder="Aktionen, Ebenen, Vorlagen …"></label>`;
const batch = 24;
export function commandDialog(ctx) {
  const rows = commandIndex(ctx);
  const find = commandSearch(rows);
  const dlg = popup(ctx.root, 'Im Designer suchen', controls(rows), 'gd-commands');
  const q = k => dlg.querySelector(k);
  q('.gd-pop-title h2').outerHTML = searchBar();
  q('.gd-pop-title [data-gd=dismiss]').classList.add('gd-command-close');
  const input = q('[data-command-input]'),
    list = q('.gd-command-list'),
    status = q('[role=status]');
  const filters = q('.gd-command-filters'),
    source = q('.gd-command-from'),
    thumbs = thumbnails(ctx.pictures, list);
  let scope = 'all',
    sub = null,
    before = null,
    results = [],
    active = -1,
    timer,
    frame = 0;
  function add() {
    const start = list.children.length;
    const end = Math.min(results.length, start + batch);
    const fragment = document.createDocumentFragment();
    for (let i = start; i < end; i++) {
      const row = results[i],
        node = document.createElement('div');
      node.dataset.result = String(i);
      node.setAttribute('role', 'option');
      node.setAttribute('aria-selected', 'false');
      node.setAttribute('aria-posinset', String(i + 1));
      node.setAttribute('aria-setsize', String(results.length));
      node.id = id + '-' + i;
      node.className = 'gd-command-hit';
      const more = row.select?.length > 1 && !row.select.some(l => l.active);
      const meta = row.group === 'tool' ? row.select?.find(l => l.active)?.title : row.detail;
      node.innerHTML = `<span class="gd-command-symbol" aria-hidden="true"></span>
    <div><b>${esc(row.title)}</b>${meta ? `<small>${esc(meta)}</small>` : ''}</div>
    ${row.shortcut ? `<kbd>${esc(shortcut(row.shortcut))}</kbd>` : ''}
    ${more ? icon('chevron-right') : ''}`;
      commandPreview(node.firstElementChild, row, ctx, thumbs, list.classList.contains('gd-command-grid'));
      fragment.append(node);
    }
    list.append(fragment);
  }
  function move(next, show = true) {
    if (!results.length) return;
    list.children[active]?.setAttribute('aria-selected', 'false');
    active = Math.max(0, Math.min(next, results.length - 1));
    while (list.children.length <= active) add();
    const option = list.children[active];
    option.setAttribute('aria-selected', 'true');
    input.setAttribute('aria-activedescendant', option.id);
    if (show) option.scrollIntoView({block: 'nearest'});
  }
  function update(position = 0) {
    clearTimeout(timer);
    timer = null;
    if (!dlg.open) return;
    const query = input.value.trim();
    results = sub ? sub.find(query, 'layer') : find(query, scope, ctx.commandHistory);
    for (const node of filters.children)
      node.setAttribute('aria-pressed', String(node.dataset.scope === scope));
    const grid =
      results.length > 0 &&
      (sub
        ? sub.row.select.every(r => r.item.type === 'photo')
        : ['template', 'piece', 'photo', 'font'].includes(scope));
    list.classList.toggle('gd-command-grid', grid);
    filters.hidden = !!sub;
    source.hidden = !sub;
    if (sub) source.querySelector('strong').textContent = sub.row.title + ' · Ebene wählen';
    input.placeholder = sub ? 'Ebene suchen …' : 'Aktionen, Ebenen, Vorlagen …';
    input.setAttribute('aria-label', sub ? 'Ebene für ' + sub.row.title + ' suchen' : 'Im Designer suchen');
    status.textContent = !query && scope === 'all' && !sub ? 'Schnellzugriff' : results.length + ' Treffer';
    list.scrollTop = 0;
    active = -1;
    input.removeAttribute('aria-activedescendant');
    thumbs.clear();
    list.replaceChildren();
    if (!results.length) {
      const note = document.createElement('p');
      note.className = 'gd-command-empty';
      note.textContent = 'Keine Treffer. Versuche ein anderes Wort.';
      list.append(note);
    } else {
      add();
      move(position, position > 0);
    }
  }
  function close() {
    clearTimeout(timer);
    cancelAnimationFrame(frame);
    thumbs.clear();
  }
  function run(i) {
    if (timer) update();
    if (!dlg.open) return;
    const row = results[i];
    if (!row) return;
    const target = row.select?.find(v => v.active) ?? (row.select?.length === 1 ? row.select[0] : null);
    if (row.select && !target) {
      before = {text: input.value, position: i};
      sub = {row, find: commandSearch(row.select)};
      input.value = '';
      update();
      input.focus({preventScroll: true});
      return;
    }
    dlg.close();
    close();
    chooseCommand(ctx, sub ? sub.row : row, sub ? row : target);
  }
  function back() {
    if (!sub) {
      dlg.close();
      return;
    }
    sub = null;
    input.value = before.text;
    update(before.position);
    input.focus({preventScroll: true});
  }
  function filter(name) {
    scope = name;
    update();
    input.focus({preventScroll: true});
    q('[data-scope="' + name + '"]').scrollIntoView({inline: 'nearest', block: 'nearest'});
  }
  list.addEventListener('scroll', () => {
    if (frame || !results.length || list.children.length >= results.length) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      if (dlg.open && list.scrollHeight - list.scrollTop - list.clientHeight < 220) add();
    });
  });
  list.addEventListener('pointermove', e => {
    const option = e.target.closest('[data-result]');
    if (e.pointerType === 'mouse' && option && (e.movementX || e.movementY))
      move(Number(option.dataset.result), false);
  });
  list.addEventListener('mousedown', e => {
    if (e.button === 0 && e.target.closest('[data-result]')) e.preventDefault();
  });
  list.addEventListener('click', e => {
    const node = e.target.closest('[data-result]');
    if (!node || timer) return;
    run(Number(node.dataset.result));
  });
  filters.addEventListener('click', e => {
    const b = e.target.closest('[data-scope]');
    if (b) filter(b.dataset.scope);
  });
  q('[data-gd=command-back]').onclick = back;
  input.addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(() => update(), 48);
  });
  input.addEventListener('keydown', e => {
    if (e.isComposing) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      back();
      return;
    }
    if (e.key === 'Backspace' && !input.value && sub) {
      e.preventDefault();
      back();
      return;
    }
    if (!sub && (e.ctrlKey || e.metaKey) && ['ArrowLeft', 'ArrowRight'].includes(e.key)) {
      e.preventDefault();
      const groups = Array.from(filters.children, n => n.dataset.scope);
      filter(
        groups[(groups.indexOf(scope) + (e.key === 'ArrowRight' ? 1 : -1) + groups.length) % groups.length]
      );
      return;
    }
    const grid = list.classList.contains('gd-command-grid');
    if (grid && !input.value && ['ArrowLeft', 'ArrowRight'].includes(e.key)) {
      e.preventDefault();
      move(active + (e.key === 'ArrowRight' ? 1 : -1));
      return;
    }
    if (!['ArrowDown', 'ArrowUp', 'PageDown', 'PageUp', 'Enter'].includes(e.key)) return;
    e.preventDefault();
    if (timer) update();
    if (e.key === 'Enter') {
      if (!e.repeat) run(active);
      return;
    }
    const step = Math.max(1, Math.floor(list.clientHeight / 60) - 1);
    const columns = grid && !input.value ? getComputedStyle(list).gridTemplateColumns.split(' ').length : 1;
    const delta = {ArrowDown: columns, ArrowUp: -columns, PageDown: step, PageUp: -step}[e.key];
    move(active + delta);
  });
  dlg.addEventListener('cancel', e => {
    if (sub) {
      e.preventDefault();
      back();
    }
  });
  dlg.addEventListener('close', close, {once: true});
  update();
  input.focus({preventScroll: true});
}

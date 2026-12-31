import {contrastInk} from '../brand-style.js';
import {canvasOptions, menuPoint, atPoint, fitOptions} from './canvas-options.js';
import {layerTitle} from './layer-panel.js';
import {icon, esc} from './ui.js';
import {thumbnails} from './thumbnails.js';
import {clipSample, pasteClip} from './clipboard.js';

const headings = {order: 'Anordnen', pick: 'Ebene auswählen', extra: 'Weitere Aktionen'};
const macKey = keys =>
  /Mac|iPad|iPhone/.test(navigator.platform)
    ? keys.replace('Ctrl', '⌘').replace('Alt', '⌥')
    : keys.replace('Ctrl', 'Strg');
function option({key, label, glyph, value = '', shortcut = ''}, compact = false) {
  const hint = shortcut ? macKey(shortcut) : '';
  return `<button type="button" class="gd-context-action" role="menuitem" tabindex="-1" data-act="${esc(key)}" data-arg="${esc(value)}"
  title="${esc(label + (hint ? ' · ' + hint : ''))}" aria-label="${esc(label)}" ${key === 'submenu' ? 'aria-haspopup="menu"' : ''}>
   ${icon(glyph)}${compact ? '' : `<span>${esc(label)}</span>${key === 'submenu' ? icon('chevron-right') : hint ? `<kbd>${esc(hint)}</kbd>` : ''}`}
  </button>`;
}
const sections = groups =>
  groups.map(group => `<div role="group">${group.map(row => option(row)).join('')}</div>`).join('');
function pickRow(l, selected) {
  const label = esc(layerTitle(l));
  return `<button type="button" class="gd-context-action" role="menuitem" tabindex="-1" data-act="pick" data-arg="${esc(l.id)}" title="${label}" ${selected ? 'aria-current="true"' : ''}>
  <span class="gd-clip-thumb"><canvas aria-hidden="true"></canvas></span><span>${label}</span>${l.locked ? icon('lock') : selected ? icon('check') : ''}</button>`;
}
function origin(ctx, event, point) {
  if (event?.type === 'contextmenu') return {x: event.clientX + 3, y: event.clientY + 3, top: event.clientY};
  const btn = event?.target?.closest('button');
  if (btn?.isConnected) {
    const rect = btn.getBoundingClientRect();
    return {x: rect.left, y: rect.bottom + 6, top: rect.top};
  }
  const paper = ctx.root.querySelector('.gd-paper').getBoundingClientRect();
  const x = paper.x + point.x * ctx.stage.scale,
    y = paper.y + point.y * ctx.stage.scale;
  return {x, y, top: y};
}
export function canvasMenu(ctx, event) {
  const {root, stage, s, board} = ctx;
  if (stage.busy || stage.crop || stage.drawing || root.querySelector('dialog[open]')) return;
  ctx.closeMenu?.();
  const fromPointer = event?.type === 'contextmenu';
  const target = fromPointer ? stage.point(event) : menuPoint(s);
  const anchor = origin(ctx, event, target);
  const stack = atPoint(s.layers, target);
  const inside =
    fromPointer && target.x >= 0 && target.x <= s.size.width && target.y >= 0 && target.y <= s.size.height;
  const plans = canvasOptions(s, board, stack, inside);
  const title = s.item
    ? layerTitle(s.item)
    : s.ids.length
      ? s.ids.length + ' Ebenen'
      : 'Seite ' + (s.index + 1);
  const shield = document.createElement('div');
  shield.className = 'gd-context-shield';
  shield.setAttribute('aria-hidden', 'true');
  const menu = document.createElement('div');
  menu.className = 'gd-context';
  menu.setAttribute('role', 'menu');
  menu.setAttribute('aria-label', 'Aktionen für ' + title);
  if (menu.showPopover) menu.popover = 'manual';
  const thumbs = thumbnails(ctx.pictures);
  const ctl = new AbortController();
  const signal = ctl.signal;
  let view = 'main',
    active;
  const rows = () => [...menu.querySelectorAll('[data-act]')];
  const get = el => stack.find(l => l.id === el?.dataset.arg);
  function mark(el, focus = false) {
    if (!el) return;
    if (active) active.tabIndex = -1;
    active = el;
    active.tabIndex = 0;
    stage.previewOutline(el.dataset.act === 'pick' ? get(el) : null);
    if (focus) {
      active.focus({preventScroll: true});
      active.scrollIntoView({block: 'nearest'});
    }
  }
  function close(focus = false) {
    if (signal.aborted) return;
    ctl.abort();
    thumbs.clear();
    stage.previewOutline(null);
    menu.remove();
    shield.remove();
    ctx.closeMenu = null;
    if (focus && root.open) stage.focus();
  }
  function display(next = 'main', focusKey) {
    thumbs.clear();
    view = next;
    const sub = next !== 'main';
    const head = sub
      ? `<button type="button" role="menuitem" data-act="back" tabindex="-1" aria-label="Zurück">${icon('chevron-left')}<strong>${headings[next]}</strong></button>`
      : `<strong>${esc(title)}</strong>`;
    const compact =
      !sub && plans.shortcuts
        ? `<div class="gd-context-fast" role="group" aria-label="Schnellaktionen">${plans.shortcuts.map(row => option(row, true)).join('')}</div>`
        : '';
    menu.innerHTML = `<header>${head}<button type="button" data-act="close" tabindex="-1" role="menuitem" aria-label="Schließen">${icon('x')}</button></header>
   ${compact}<div class="gd-context-list">${next === 'pick' ? stack.map(l => pickRow(l, s.ids.includes(l.id))).join('') : sections(plans[next])}</div>`;
    if (next === 'pick')
      for (const el of menu.querySelectorAll('[data-act="pick"]')) {
        const layer = get(el),
          sample = clipSample({items: [layer]});
        if (/^#[0-9a-f]{6}$/i.test(layer.color) && contrastInk(layer.color) === '#000000')
          el.querySelector('.gd-clip-thumb').classList.add('gd-clip-dark');
        thumbs.add(el.querySelector('canvas'), () => sample.page, sample.size, 92);
      }
    if (!menu.isConnected) {
      root.append(shield, menu);
      menu.showPopover?.();
    }
    const pos = fitOptions(anchor, menu.getBoundingClientRect(), {width: innerWidth, height: innerHeight});
    menu.style.setProperty('--menu-x', pos.left + 'px');
    menu.style.setProperty('--menu-y', pos.top + 'px');
    const first =
      (focusKey && rows().find(el => el.dataset.arg === focusKey)) ||
      menu.querySelector('.gd-context-list [data-act]');
    mark(first, true);
  }
  function run(el) {
    const {act: key, arg: value} = el.dataset;
    if (key === 'submenu') return display(value);
    if (key === 'back') return display('main', view);
    close(true);
    if (key === 'close' || ctx.busy()) return;
    if (key === 'pick') {
      s.select([value]);
      return;
    }
    if (key === 'paste-here') {
      try {
        pasteClip(ctx, board.latest, 'auto', target);
      } catch (e) {
        ctx.notify(e.message, true);
      }
      return;
    }
    if (key === 'panel' && ctx.panel === value) return;
    ctx.dispatch(key, value);
  }
  const on = (name, fn) => menu.addEventListener(name, fn, {signal});
  on('click', e => {
    e.stopPropagation();
    const el = e.target.closest('[data-act]');
    if (el) run(el);
  });
  on('contextmenu', e => e.preventDefault());
  on('pointermove', e => {
    if (e.pointerType === 'mouse') mark(e.target.closest('[data-act]'));
  });
  on('focusin', e => mark(e.target.closest('[data-act]')));
  on('keydown', e => {
    e.stopPropagation();
    const list = rows(),
      index = list.indexOf(active);
    if ((e.ctrlKey || e.metaKey) && ['c', 'v', 'x', 'd', 'z', 'y', 's', 'k'].includes(e.key.toLowerCase())) {
      close(true);
      if (!['c', 'v', 'x'].includes(e.key.toLowerCase()) || e.altKey || e.shiftKey) {
        e.preventDefault();
        ctx.resumeShortcut(e);
      }
      return;
    }
    if (
      [
        'ArrowUp',
        'ArrowDown',
        'ArrowRight',
        'ArrowLeft',
        'Enter',
        ' ',
        'Escape',
        'Home',
        'End',
        'Tab',
        'Backspace'
      ].includes(e.key)
    )
      e.preventDefault();
    else return;
    if (e.key === 'Escape' || e.key === 'Tab') return close(true);
    if (e.key === 'ArrowLeft' || e.key === 'Backspace')
      return view !== 'main' ? display('main', view) : close(true);
    if (e.key === 'ArrowRight') return active?.dataset.act === 'submenu' ? run(active) : undefined;
    if (e.key === 'Enter' || e.key === ' ') return active && run(active);
    const target =
      e.key === 'Home'
        ? 0
        : e.key === 'End'
          ? list.length - 1
          : (index + (e.key === 'ArrowUp' ? -1 : 1) + list.length) % list.length;
    mark(list[target], true);
  });
  // Keep the touch target until the synthetic click has fired. Removing it on
  // pointerdown lets a click land on Back, Delete or Use underneath the sheet.
  for (const type of ['pointerdown', 'pointerup', 'contextmenu', 'click'])
    shield.addEventListener(
      type,
      e => {
        e.preventDefault();
        e.stopPropagation();
        if (type === 'click' || type === 'contextmenu') close(true);
      },
      {signal}
    );
  const outside = e => {
    if (!menu.contains(e.target) && e.target !== shield) close();
  };
  for (const event of ['pointerdown', 'focusin', 'wheel'])
    document.addEventListener(event, outside, {capture: true, signal});
  window.addEventListener('resize', () => close(true), {signal});
  window.addEventListener('blur', () => close(), {signal});
  ctx.closeMenu = close;
  display();
}

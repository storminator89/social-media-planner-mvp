import {actionIcon, channelIconName} from '../takt-icons.js';
import {escapeHTML as html} from '../html.js';
import {CHANNELS} from '../data-client/planner-targets.mjs';
import {formatFor} from '../workflows/design-formats.mjs';

export const esc = html;
export const channelName = id => CHANNELS.find(c => c.id === id)?.name ?? '';
export const network = id => (id ? actionIcon(channelIconName(id)) : icon('size'));
export const pixels = size => size.width + ' × ' + size.height + ' px';
export const formatTitle = size => {
  const format = formatFor(size);
  return [channelName(format?.platform), format?.name].filter(Boolean).join(' · ');
};
const custom = {
  picker: 'M3 21l4-1L19 8l-3-3L4 17zM13 5l6 6M16 5l3-3q3-1 3 3l-3 3',
  trace: 'M5 5h14v14H5zM3 3h4v4H3zm14 14h4v4h-4zM5 18C7 8 15 16 19 5',
  combine: 'M3 3h12v6h6v12H9v-6H3ZM9 15V9h6',
  nib: 'M4 20 7 6l10 3 3 8-16 3ZM4 20l6-6m1-4a2 2 0 1 1 0 4 2 2 0 1 1 0-4ZM10 4l2-2 10 10-2 2',
  duplicate:
    'M6 4a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2 M2 8a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2z M7 14h6 M10 11v6',
  tofront: 'M3 3h12v12H3z M9 18v3h12V9h-3 M9 12V6 M6 9l3-3 3 3',
  toback: 'M9 9h12v12H9z M15 6V3H3v12h3 M15 12v6 M12 15l3 3 3-3',
  clipboard:
    'M9 5H6a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-3 M9 3a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v3H9z M8 11h8 M8 16h6',
  scissors: 'M8 6a3 3 0 1 0-6 0 3 3 0 0 0 6 0 M8 18a3 3 0 1 0-6 0 3 3 0 0 0 6 0 M7 8l14 13 M7 16 21 3',
  stack: 'M2 7l10-5 10 5-10 5z M2 12l10 5 10-5 M2 17l10 5 10-5',
  perspective: 'M4 3l16 4v10L4 21V3zM4 12h16M12 5v14 M2 3h4M2 21h4',
  mockup: 'M12 2.4 21 7.5V17L12 22 3 17V7.5zM3 7.5l9 5 9-5M12 12.5V22M7.5 5l9 5v4.5',
  panorama: 'M2 5Q12 8 22 5V19Q12 16 2 19ZM8.5 6.5V17M15.5 6.5V17',
  handle: 'M9 5h.2M15 5h.2M9 12h.2M15 12h.2M9 19h.2M15 19h.2',
  pages: 'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
  heal: 'M3.3 14.3 14.3 3.3q2.2-2.2 4.4 0l2 2q2.2 2.2 0 4.4l-11 11q-2.2 2.2-4.4 0l-2-2q-2.2-2.2 0-4.4z M7 11l6 6M11 7l6 6 M11.4 11.4h.3 M12.7 12.7h.3',
  stamp: 'M4 20h16M6 17a2 2 0 0 1-2-2v-2h6V9L8 6a4 4 0 1 1 8 0l-2 3v4h6v2a2 2 0 0 1-2 2z',
  mosaic: 'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h3v3h-3z M21 14v3 M14 21h2 M20 21h1',
  sun: 'M17 12a5 5 0 1 1-10 0a5 5 0 1 1 10 0 M12 2v2 M12 20v2 M2 12h2 M20 12h2 M5 5l1 1 M18 18l1 1 M5 19l1-1 M18 6l1-1',
  half: 'M21 12a9 9 0 1 1-18 0a9 9 0 1 1 18 0 M12 3v18 M15 5v14 M18 7v10',
  droplet: 'M12 2q-7 8-7 12a7 7 0 1 0 14 0q0-4-7-12z M8 14q0 3 3 4',
  keyframe: 'M12 2l10 10-10 10L2 12z M8 12h8 M12 8v8',
  diamond: 'M12 2l10 10-10 10L2 12z',
  keyNext: 'M3 12l7-7 7 7-7 7zM21 5v14',
  keyPrev: 'M21 12l-7-7-7 7 7 7zM3 5v14',
  timeline: 'M4 5h16M8 3v18M4 10h10v3H4zM11 16h9v3h-9z',
  timingStart: 'M5 4v16M20 6H9v12h11M16 9l-3 3 3 3',
  timingEnd: 'M19 4v16M4 6h11v12H4M8 9l3 3-3 3',
  timingSpan: 'M3 5v14M21 5v14M6 12h12m-9-3-3 3 3 3m6-6 3 3-3 3',
  timingSnap: 'M5 3v9a7 7 0 0 0 14 0V3h-5v9a2 2 0 0 1-4 0V3zM5 8h5m4 0h5',
  motion: 'M3 7h6M2 12h5m-4 5h6M13 5l9 7-9 7V5z',
  film: 'M3 4h18v16H3z M7 4v16M17 4v16M3 9h4M3 15h4M17 9h4M17 15h4',
  play: 'M7 4l12 8-12 8z',
  stop: 'M6 6h12v12H6z',
  pause: 'M7 5h2v14H7zM15 5h2v14h-2z',
  restart: 'M5 6V2m0 4h5M5 6a9 9 0 1 1-2 9',
  target: 'M12 5a7 7 0 1 1 0 14a7 7 0 1 1 0-14M12 2v5M12 17v5M2 12h5M17 12h5M11 12h2',
  route:
    'M4 20a2 2 0 1 1 0-4 2 2 0 1 1 0 4 M20 8a2 2 0 1 1 0-4 2 2 0 1 1 0 4 M6 18h10a3 3 0 1 0 0-6H8a3 3 0 1 1 0-6h10',
  'draw-line': 'M3 19 21 5',
  'draw-arc': 'M2 19 Q7 -4 22 14',
  'draw-oval': 'M2 12a10 7.5 0 1 0 20 0a10 7.5 0 1 0 -20 0',
  'draw-rect': 'M3 5H21V19H3Z',
  'draw-triangle': 'M12 3 22 20H2Z',
  eraser: 'M9 20H7l-4.5-4.5a2 2 0 0 1 0-3L12 3a2 2 0 0 1 3 0l6 6a2 2 0 0 1 0 3l-8 8H9ZM7 8.5 17 18M12 20h10',
  qr: 'M3 3h7v7H3z M6 6h1v1H6z M14 3h7v7h-7z M17 6h1v1h-1z M3 14h7v7H3z M6 17h1v1H6z M14 14h3v3h4v4h-3 M14 18v3 M21 14h-1',
  draw: 'm3 17 4 4 13-13a3 3 0 0 0-4-4L3 17Zm0 0-1 5 5-1M13 7l4 4M14 21q3-6 7-3t-3 3',
  styles:
    'M5 21a3 3 0 0 1-3-3V4a1 1 0 0 1 1-1h5a1 1 0 0 1 1 1v14a3 3 0 0 1-3 3H5ZM5.5 17.5v.1M9 10l6-6 5 5-11.5 11.5M14.8 14.5H21a1 1 0 0 1 1 1V20a1 1 0 0 1-1 1H5M2 9h7M2 14h7',
  shuffle:
    'M3 6h2.5c4.5 0 8.5 12 13 12H21m-3-3 3 3-3 3M3 18h2.5c1.7 0 3-1.6 4.5-3.4m4-5.2C15.5 7.6 16.8 6 18.5 6H21m-3 3 3-3-3-3',
  portrait: 'M6 4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2Z M11 19h2',
  heart: 'M12 21 3.8 13A5.9 5.9 0 0 1 12 4.6 5.9 5.9 0 0 1 20.2 13Z',
  mask: 'M3 21v-9a9 9 0 0 1 18 0v9Z M3 17l6-6 7 7 M14 16l3-3 4 4 M14 8h.1',
  'flip-y': 'M3 12h18 M5 9h14L5 3Z M5 15h14L5 21Z',
  cutout:
    'M8 3H4a1 1 0 0 0-1 1v4M16 3h4a1 1 0 0 1 1 1v4 M8 21H4a1 1 0 0 1-1-1v-4 M16 21h4a1 1 0 0 0 1-1v-4 M12 6l1.5 4.5L18 12l-4.5 1.5L12 18l-1.5-4.5L6 12l4.5-1.5Z',
  bullets: 'M4 5h.3M4 12h.3M4 19h.3 M9 5h12M9 12h12M9 19h12',
  numbered: 'M3 4l1-1v6M3 9h2 M3 15q1-2 2 0l-2 5h3M10 6h11M10 12h11M10 18h11',
  checklist: 'M2 5l2 2 3-4M2 12l2 2 3-4M2 19l2 2 3-4 M11 5h10M11 12h10M11 19h10',
  clearType: 'M5 5h14M12 5l-4 14M5 19h5 M15 14l6 6M21 14l-6 6',
  design: 'M3 3h7v18H3z M14 3h7v7h-7z M14 14h7v7h-7z',
  shape: 'M7 3h9l5 8H2L7 3z M3 15h7v6H3z M21 18a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0z',
  text: 'M4 8V5h16v3 M12 5v15 M8 20h8',
  type: 'M2 19L8 4l6 15 M4 14h8 M16 11c5-2 6 0 6 3v5 M22 16c-9-3-7 6 0 2',
  palette:
    'M12 3a9 9 0 1 0 0 18c1.8 0 2.2-1.6 1.3-3-1-1.6-.4-3 1.6-3H17c6 0 5-12-5-12Z M6 13h.1 M8 9h.1 M12 7h.1 M16 9h.1',
  size: 'M3 8V3h5 M16 3h5v5 M21 16v5h-5 M8 21H3v-5 M8 8h8v8H8z',
  shrink: 'M3 8h5V3 M16 3v5h5 M21 16h-5v5 M8 21v-5H3',
  full: 'M3 8V3h5 M16 3h5v5 M21 16v5h-5 M8 21H3v-5',
  unlock: 'M7 10V7a5 5 0 0 1 9.8-1 M5 10h14v11H5z M12 14v3',
  hidden:
    'M3 3l18 18 M8 5a12 12 0 0 1 14 7 14 14 0 0 1-3 4 M6 6a13 13 0 0 0-4 6 11 11 0 0 0 15 6 M10 10a3 3 0 0 0 4 4',
  group:
    'M4 7v10 M7 20h10 M20 17V7 M17 4H7 M2 2h5v5H2z M17 2h5v5h-5z M2 17h5v5H2z M17 17h5v5h-5z M9 9h6v6H9z',
  ungroup: 'M2 2h8v8H2z M14 14h8v8h-8z M15 9l6-6 M15 4v5h5 M3 21l6-6 M9 20v-5H4',
  left: 'M4 5h16 M4 10h10 M4 15h16 M4 20h10',
  center: 'M3 5h18 M7 10h10 M3 15h18 M7 20h10',
  right: 'M4 5h16 M10 10h10 M4 15h16 M10 20h10',
  spacing: 'M3 6l3-3 3 3 M6 3v18 M3 18l3 3 3-3 M12 5h9 M12 12h9 M12 19h9',
  minus: 'M5 12h14',
  more: 'M5 12h.2 M12 12h.2 M19 12h.2',
  rotate: 'M4 11a8 8 0 1 1 2 6 M4 4v7h7',
  save: 'M6 17a5 5 0 0 1 0-10 7 7 0 0 1 13 2 4 4 0 0 1-1 8 M8 15l3 3 6-7',
  upload: 'M4 16v5h16v-5 M12 16V3 M6 9l6-6 6 6',
  adjustments:
    'M4 7h5 M13 7h7 M4 17h9 M17 17h3 M13 7a2 2 0 1 1-4 0 2 2 0 1 1 4 0 M17 17a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
  move: 'M2 12h20 M12 2v20 M5 9l-3 3 3 3 M19 9l3 3-3 3 M9 5l3-3 3 3 M9 19l3 3 3-3',
  brush: 'M3 3h15v6H3z M18 6h3v7h-9v3 M10 16h4v6h-4z',
  gridlines: 'M3 3h18v18H3z M9 3v18 M15 3v18 M3 9h18 M3 15h18',
  opacity: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0 M5.7 18.3 18.3 5.7 M10 20l10-10 M15 20l5-5',
  hand: 'M6 13V6a1.5 1.5 0 0 1 3 0v5-8a1.5 1.5 0 0 1 3 0v8-7a1.5 1.5 0 0 1 3 0v7-5a1.5 1.5 0 0 1 3 0v9q0 7-6.5 7c-5 0-7-6-9-9q0-3 3.5 0Z',
  box: 'M4 9V4h5 M15 4h5v5 M20 15v5h-5 M9 20H4v-5 M9 12h6 M12 9v6',
  chart: 'M4 3v17h17 M8 16v-5 M13 16V5 M18 16V8',
  chartbars: 'M4 3v18 M8 6h12v2H8z M8 11h7v2H8z M8 16h10v2H8z',
  chartring: 'M12 3a9 9 0 1 0 9 9h-5a4 4 0 1 1-4-4z M15 3a9 9 0 0 1 6 6h-6z',
  chartpie: 'M10 3a9 9 0 1 0 11 11H10z M13 3a9 9 0 0 1 8 8h-8z',
  chartline: 'M3 4v16h18 M6 14l4-6 4 4 6-7',
  chartarea: 'M3 20h18V7l-6 6-5-7-7 9z',
  chartstack: 'M2 7h20v10H2z M8 7v10 M16 7v10',
  table: 'M3 4h18v16H3z M3 9h18 M3 15h18 M10 9v11 M16 9v11',
  paper: 'M5 9V3h14v6 M5 17H2v-7q0-2 2-2h16q2 0 2 2v7h-3 M6 14h12v7H6z M17 11h1',
  'brand-kit': 'M3 19V5h8v14a4 4 0 0 1-8 0Z M11 7l4-4 5 5-9 10 M15 14h6v7H9 M7 18h.01 M3 10h8',
  shop: 'M4 10v11h16V10 M2 10l2-7h16l2 7q-2.5 4-5 0-2.5 4-5 0-2.5 4-5 0-2.5 4-5 0 M9 21v-6h6v6',
  label: 'M4 5h6l2 2h8v12H4Z M10 12h4',
  sort: 'M8 3v18 M4 7l4-4 4 4 M16 21V3 M12 17l4 4 4-4'
};
export function icon(name) {
  if (!name) return '';
  if (!Object.hasOwn(custom, name)) return actionIcon(name);
  return `<svg class="takt-icon gd-glyph" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="${custom[name]}" /></svg>`;
}
export function btn(action, name, label, style = '', value = '', attrs = '') {
  return `<button type="button" class="gd-btn ${style}" data-gd="${esc(action)}" data-value="${esc(value)}" ${attrs}>${icon(name)}${label ? `<span>${esc(label)}</span>` : ''}</button>`;
}
export function small(action, name, label, value = '', attrs = '') {
  return btn(action, name, '', 'gd-icon', value, `title="${esc(label)}" aria-label="${esc(label)}" ${attrs}`);
}
export function tabs(entries, current, action) {
  return entries
    .map(([value, name, logo]) =>
      btn(action, logo, name, 'gd-tab', value, `aria-pressed="${current === value}"`)
    )
    .join('');
}
export const divider = '<span class="gd-divider"></span>';
export const closeIcon = () => small('dismiss', 'x', 'Schließen');
export function titlebar(name, extra = '') {
  return `<header class="gd-pop-title"><h2>${esc(name)}</h2>${extra}${closeIcon()}</header>`;
}

export function popup(parent, label, body, style = '') {
  const dialog = document.createElement('dialog');
  dialog.className = 'gd-root gd-popup ' + style;
  dialog.setAttribute('aria-label', label);
  dialog.innerHTML = titlebar(label) + body;
  parent.append(dialog);
  dialog.addEventListener('click', e => {
    if (dialog === e.target || e.target.closest('[data-gd="dismiss"]')) dialog.close();
    e.stopPropagation();
  });
  for (const name of ['keydown', 'input', 'change', 'pointerdown', 'paste'])
    dialog.addEventListener(name, e => e.stopPropagation());
  dialog.addEventListener('close', () => dialog.remove(), {once: true});
  dialog.showModal();
  return dialog;
}
export function decide(parent, title, text, yes, options = {}) {
  return new Promise(resolve => {
    const dlg = popup(
      parent,
      title,
      `<div class="gd-pop-body"><p>${esc(text)}</p></div>
      <footer class="gd-pop-foot">${btn('dismiss', '', options.cancel || 'Abbrechen')}${btn('confirm', options.icon || '', yes, options.danger ? 'gd-danger' : 'gd-primary')}</footer>`,
      'gd-confirm'
    );
    dlg.querySelector('[data-gd="confirm"]').onclick = () => dlg.close('yes');
    dlg.onclose = () => resolve(dlg.returnValue === 'yes');
    dlg.querySelector('.gd-pop-foot button').focus();
  });
}

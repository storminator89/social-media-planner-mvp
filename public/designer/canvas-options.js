import {canCombine} from './combine-shapes.js';
import {canTrace} from './pen-geometry.js';
import {center, containsPoint, findGroup, union, clamp} from './layers.js';
import {canTransfer} from './page-layers.js';
import {designLimits} from '../workflows/design-model.mjs';

// A locked background must stay behind the ordinary editing target. It can
// still be picked explicitly, as can an individual child inside a group.
export function atPoint(layers, point) {
  return layers
    .filter(l => !l.hidden && l.opacity > 0 && l.type !== 'blank' && containsPoint(l, point))
    .reverse();
}
export function canvasSelection(s, point) {
  const stack = atPoint(s.layers, point);
  const target = stack.find(l => !l.locked) || stack[0];
  if (!target) return [];
  return s.ids.includes(target.id) ? s.ids : findGroup(s.layers, target).map(l => l.id);
}
export function menuPoint(s) {
  return center(s.ids.length ? union(s.selected) : {x: 0, y: 0, w: s.size.width, h: s.size.height});
}

export function fitOptions(anchor, rect, viewport) {
  const {width: w, height: h} = rect,
    {width, height} = viewport;
  const gap = 8,
    safe = (a, limit) => clamp(a, gap, Math.max(gap, limit - gap));
  const x = anchor.x + w + gap <= width ? anchor.x : anchor.x - w;
  const y = anchor.y + h + gap <= height ? anchor.y : anchor.top - h - gap;
  return {left: safe(x, width - w), top: safe(y, height - h)};
}
const row = (key, label, glyph, value = '', shortcut = '') => ({key, label, glyph, value, shortcut});
const nav = (label, glyph, id) => row('submenu', label, glyph, id);
const panel = (label, glyph, id) => row('panel', label, glyph, id);

function editOptions(s) {
  const item = s.item;
  if (s.locked) return [];
  if (!item)
    return [
      ...(canCombine(s.selected) ? [row('combine-shapes', 'Formen kombinieren', 'combine')] : []),
      s.grouped
        ? row('ungroup', 'Gruppe auflösen', 'ungroup', '', 'Ctrl+⇧+G')
        : row('group', 'Gruppieren', 'group', '', 'Ctrl+G'),
      panel('Auswahl bearbeiten', 'adjustments', 'adjust')
    ];
  switch (item.type) {
    case 'text':
      return [
        row('edit', 'Text bearbeiten', 'edit', '', 'Enter'),
        panel('Texteffekte', 'sparkles', 'effects')
      ];
    case 'photo':
      return [row('replace', 'Foto ersetzen', 'image-plus'), row('crop', 'Zuschneiden', 'crop')];
    case 'qr':
      return [row('edit-qr', 'QR-Code bearbeiten', 'qr')];
    case 'chart':
      return [row('edit-chart', 'Daten bearbeiten', item.chart === 'table' ? 'table' : 'chart')];
    case 'blank':
      return [panel('Ebene füllen', 'layers', 'layers')];
    case 'shape':
      return item.shape === 'ink'
        ? [row('edit-stroke', 'Pfad bearbeiten', 'draw')]
        : [
            ...(canTrace(item) ? [row('edit-pen', 'Pfad bearbeiten', 'nib')] : []),
            panel('Form ändern', 'shape', 'shape'),
            row('colors', 'Farbe ändern', 'palette', 'color')
          ];
    default:
      return [];
  }
}
function orderOptions(s) {
  const ids = new Set(s.ids);
  const others = s.layers.map(l => !ids.has(l.id));
  const up = others.lastIndexOf(true) > others.indexOf(false);
  const down = others.indexOf(true) >= 0 && others.indexOf(true) < others.lastIndexOf(false);
  return [
    ...(up
      ? [
          row('order', 'Ganz nach vorn', 'tofront', 'front', '⇧+Bild ↑'),
          row('order', 'Nach vorn', 'chevron-up', 'up', 'Bild ↑')
        ]
      : []),
    ...(down
      ? [
          row('order', 'Nach hinten', 'chevron-down', 'down', 'Bild ↓'),
          row('order', 'Ganz nach hinten', 'toback', 'back', '⇧+Bild ↓')
        ]
      : []),
    panel('Position & Größe', 'move', 'position'),
    ...(s.ids.length > 1 ? [row('arrange', 'Im Raster anordnen', 'gridlines')] : []),
    panel('Ebenen öffnen', 'layers', 'layers')
  ];
}
export function canvasOptions(s, board, stack, point) {
  const chosen = !!s.ids.length,
    locked = chosen && s.locked,
    item = s.item;
  const copy = chosen && s.selected.every(l => !l.hidden);
  const paste = board.latest
    ? [
        row(point ? 'paste-here' : 'paste', point ? 'Hier einfügen' : 'Einfügen', 'clipboard'),
        row('clipboard', 'Zwischenablage · ' + board.entries.length, 'stack', '', 'Ctrl+⇧+V')
      ]
    : [];
  const pick =
    stack.length > 1 || (stack.length === 1 && !s.ids.includes(stack[0].id))
      ? [nav('Hier auswählen · ' + stack.length, 'layers', 'pick')]
      : [];
  if (!chosen) {
    return {
      main: [
        paste,
        [
          row('add-type', 'Text hinzufügen', 'text', 'body', 'T'),
          panel('Foto hinzufügen', 'image-plus', 'photos'),
          panel('Elemente', 'shape', 'shapes')
        ],
        [row('colors', 'Hintergrund', 'palette', 'background'), panel('Hilfslinien', 'gridlines', 'guides')],
        [
          row('page-grid', 'Seitenübersicht', 'pages', '', 'G'),
          ...(s.data.pages.length < designLimits.pages
            ? [row('duplicate-page', 'Seite duplizieren', 'copy')]
            : [])
        ]
      ].filter(g => g.length)
    };
  }
  const shortcuts = [
    ...(copy ? [row('copy', 'Kopieren', 'copy', '', 'Ctrl+C')] : []),
    ...(copy && !locked ? [row('cut', 'Ausschneiden', 'scissors', '', 'Ctrl+X')] : []),
    row('duplicate', 'Duplizieren', 'duplicate', '', 'Ctrl+D'),
    ...(!locked ? [row('remove', 'Löschen', 'trash', '', 'Entf')] : [])
  ];
  const style =
    item && item.type !== 'blank' && ['shape', 'photo', 'text', 'chart', 'qr'].includes(item.type)
      ? [
          row('copy-style', 'Stil kopieren', 'brush', '', 'Alt+Ctrl+C'),
          ...(!locked && board.style?.type === item.type
            ? [row('paste-style', 'Stil einsetzen', 'palette', '', 'Alt+Ctrl+V')]
            : [])
        ]
      : [];
  const extra = [
    style,
    [
      ...(item && !locked ? [row('rename-layer', 'Ebene umbenennen', 'edit', '', 'F2')] : []),
      ...(!locked ? [row('hide', 'Ausblenden', 'hidden')] : [])
    ],
    [
      ...(item?.type === 'photo' && !locked
        ? [
            row('background-photo', 'Als Hintergrund', 'full'),
            panel('Bild bearbeiten', 'adjustments', 'photo')
          ]
        : []),
      ...(!locked ? [row('animate', 'Animieren', 'motion')] : [])
    ],
    [
      ...(s.selected.some(l => l.type !== 'blank' && !l.hidden && l.opacity > 0)
        ? [row('save-element', 'Als Element speichern', 'folder')]
        : []),
      ...(s.data.pages.length > 1 && canTransfer(s.selected)
        ? [row('pass-layers', 'Auf Seiten übertragen', 'pages')]
        : [])
    ]
  ].filter(g => g.length);
  return {
    main: [
      editOptions(s),
      paste,
      [
        ...pick,
        locked ? panel('Ebenen öffnen', 'layers', 'layers') : nav('Anordnen', 'stack', 'order'),
        row('lock', locked ? 'Entsperren' : 'Sperren', locked ? 'unlock' : 'lock')
      ],
      extra.length ? [nav('Weitere Aktionen', 'more', 'extra')] : []
    ].filter(g => g.length),
    shortcuts,
    order: [orderOptions(s)],
    extra
  };
}

import {
  chartTypes,
  designBrushes,
  designShapes,
  designArtwork,
  designLimits
} from '../workflows/design-model.mjs';
import {btn, esc, icon, small, popup} from './ui.js';
import {centerBox, createLayer, pageLayersAllowed, shorter} from './layers.js';
import {shapeElement} from './appearances.js';
import {newType} from './typography.js';

const kinds = {text: 'Text', photo: 'Foto', shape: 'Form', blank: 'Leere Ebene'};
export function layerTitle(item) {
  if (item.label) return item.label;
  if (item.type === 'text')
    return item.text.trim().replace(/\s+/g, ' ').slice(0, 55).toWellFormed() || 'Leerer Text';
  if (item.type === 'chart')
    return (
      chartTypes[item.chart] +
      ' · ' +
      (item.cells[0].filter(Boolean).join(' / ').slice(0, 55).toWellFormed() || 'Daten')
    );
  if (item.type === 'qr') return item.link ? 'QR · ' + new URL(item.link).host : 'QR-Link ergänzen';
  if (item.type === 'photo') return designArtwork[item.source.slice(4)] || 'Foto';
  if (item.shape === 'vector') return 'Vektorform';
  if (item.shape === 'ink') return designBrushes[item.stroke.brush] + ' · Zeichnung';
  return designShapes[item.shape] || kinds[item.type];
}
const options = [
  ['text', 'text', 'Text'],
  ['photo', 'image', 'Foto'],
  ['file', 'upload', 'Hochladen'],
  ['shape', 'shape', 'Form'],
  ['chart', 'chart', 'Daten'],
  ['qr', 'qr', 'QR-Code'],
  ['wash', 'palette', 'Farbfläche'],
  ['blank', 'box', 'Leere Ebene']
];
function choice(key) {
  return options
    .filter(([type]) => key === 'add-layer' || !['wash', 'blank'].includes(type))
    .map(([type, glyph, label]) => btn(key, glyph, label, 'gd-soft', type))
    .join('');
}
function row(item, s) {
  const title = layerTitle(item);
  const preview =
    item.type === 'blank'
      ? icon('box')
      : item.type === 'text'
        ? icon('text')
        : '<canvas aria-hidden="true"></canvas>';
  return `<div class="gd-layer-row" draggable="${!item.locked}" data-layer-id="${item.id}" data-muted="${item.hidden}">
    <button type="button" class="gd-layer" data-gd="layer" data-value="${item.id}" aria-pressed="${s.ids.includes(item.id)}" title="${esc(title)}">
      <i class="gd-layer-thumbnail">${preview}</i><span>${esc(title)}</span>${item.group ? icon('group') : ''}
    </button>
    ${small('layer-lock', item.locked ? 'lock' : 'unlock', (item.locked ? 'Entsperren, ' : 'Sperren, ') + title, item.id, `aria-pressed="${item.locked}"`)}
    ${small('visible', item.hidden ? 'hidden' : 'eye', (item.hidden ? 'Einblenden, ' : 'Ausblenden, ') + title, item.id)}
  </div>`;
}
export function layerList({s, multiLayers}) {
  const {layers, ids, item, locked} = s;
  const room = pageLayersAllowed(s.data, 1, s.index);
  const disabled = !ids.length || locked ? 'disabled' : '';
  const up = !layers.some(
    (l, i) => ids.includes(l.id) && layers.slice(i + 1).some(next => !ids.includes(next.id))
  );
  const down = !layers.some(
    (l, i) => ids.includes(l.id) && layers.slice(0, i).some(prev => !ids.includes(prev.id))
  );
  const tools = layers.length
    ? `<div class="gd-layer-tools">
      ${small('multi-layers', 'checklist', 'Mehrere auswählen', '', `aria-pressed="${!!multiLayers}"`)}
      ${small('order', 'chevron-up', 'Eine Ebene nach vorne', 'up', up ? 'disabled' : disabled)}
      ${small('order', 'chevron-down', 'Eine Ebene nach hinten', 'down', down ? 'disabled' : disabled)}
      ${
        ids.length > 1
          ? small(
              s.grouped ? 'ungroup' : 'group',
              s.grouped ? 'ungroup' : 'group',
              s.grouped ? 'Gruppe auflösen' : 'Gruppieren',
              '',
              disabled
            )
          : small('rename-layer', 'edit', 'Ebene umbenennen', '', disabled)
      }
      ${small('duplicate', 'copy', 'Ebene duplizieren', '', !ids.length || !pageLayersAllowed(s.data, ids.length, s.index) ? 'disabled' : '')}
      ${small('remove', 'trash', 'Ebene löschen', '', disabled)}
    </div>`
    : '';
  return `<div class="gd-layer-panel">
   <div class="gd-layer-top">
     ${btn('new-layer', 'plus', 'Ebene hinzufügen', 'gd-primary', '', `aria-expanded="false" ${room ? '' : 'disabled'}`)}
     ${room ? '' : '<small>Die maximale Anzahl an Ebenen ist erreicht.</small>'}
     <div class="gd-layer-options" data-layer-options hidden>${choice('add-layer')}</div>
     ${tools}
   </div>
   ${item?.type === 'blank' && !locked ? `<div class="gd-blank-tools"><b>Ebene füllen</b><div class="gd-layer-options">${choice('fill-layer')}</div></div>` : ''}
   <div class="gd-layer-list">${[...layers]
     .reverse()
     .map(l => row(l, s))
     .join('')}</div>
   ${btn('colors', 'palette', 'Hintergrund', 'gd-outline', 'background')}
  </div>`;
}
export function layerPreviews(body, thumbs, s) {
  const byId = new Map(s.layers.map(l => [l.id, l]));
  for (const canvas of body.querySelectorAll('.gd-layer-thumbnail canvas')) {
    const l = byId.get(canvas.closest('[data-layer-id]').dataset.layerId);
    const edge = Math.max(l.w, l.h);
    const layer = {...l, x: (edge - l.w) / 2, y: (edge - l.h) / 2, hidden: false, opacity: 1, angle: 0};
    thumbs.add(canvas, () => ({background: 'transparent', layers: [layer]}), {width: edge, height: edge}, 76);
  }
}
export function renameLayer({s, root}) {
  const item = s.item;
  if (!item || item.locked) return;
  const dlg = popup(
    root,
    'Ebene umbenennen',
    `<form>
    <div class="gd-pop-body"><label>Ebenenname<input type="text" name="label" maxlength="${designLimits.layerName}"
      autocomplete="off" placeholder="Automatisch" value="${esc(layerTitle(item))}"></label></div>
    <footer class="gd-pop-foot">${btn('dismiss', '', 'Abbrechen')}<button class="gd-btn gd-primary" type="submit">${icon('check')}Übernehmen</button></footer>
    </form>`,
    'gd-confirm'
  );
  const field = dlg.querySelector('input');
  field.select();
  dlg.querySelector('form').onsubmit = e => {
    e.preventDefault();
    try {
      s.rename(item, field.value);
      dlg.close();
    } catch (error) {
      field.setCustomValidity(error.message);
      field.reportValidity();
    }
  };
  field.oninput = () => field.setCustomValidity('');
}
export function newLayerMenu({root}) {
  const panel = root.querySelector('[data-layer-options]');
  if (!panel) return;
  panel.hidden = !panel.hidden;
  root.querySelector('[data-gd="new-layer"]').setAttribute('aria-expanded', String(!panel.hidden));
  if (!panel.hidden) panel.closest('.gd-panel-body').scrollTop = 0;
}
export function addLayer(ctx, kind, fill = false) {
  const {s, root, stage} = ctx;
  const blank = fill ? s.item : null;
  if (fill && (blank?.type !== 'blank' || blank.locked)) return;
  if (kind === 'file') {
    const input = root.querySelector('[data-photo-input]');
    ctx.uploadTarget = {asLayer: true, blank};
    input.click();
    return;
  }
  if (kind === 'photo') return ctx.choosePhoto({asLayer: true, blank});
  const edge = shorter(s.size) * 0.56;
  const item =
    kind === 'text'
      ? newType(s, 'title')
      : kind === 'shape'
        ? shapeElement(s, 'rect')
        : kind === 'wash'
          ? createLayer(
              'shape',
              {x: 0, y: 0, w: s.size.width, h: s.size.height},
              {opacity: 0.4, color: '#17152e', label: 'Farbfläche'}
            )
          : createLayer('blank', centerBox(s.size, edge, edge));
  if (blank) s.fill(blank, item);
  else s.add([item]);
  if (ctx.narrow() && kind !== 'blank') ctx.selectPanel('');
  if (kind === 'text' && !s.item.hidden) stage.startText(s.item);
}

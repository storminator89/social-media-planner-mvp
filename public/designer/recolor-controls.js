import {btn, esc, small, tabs} from './ui.js';

export function swatch(label, action, v) {
  return `<button type="button" class="gd-hue-dot" data-gd="${action}" data-value="${esc(v)}" aria-label="${esc(label)}" title="${esc(label)}"></button>`;
}
const row = (values, action) => values.map(v => swatch(v, action, v)).join('');
function field(key, title) {
  return `<div class="gd-hue-field">
  <input type="color" data-hue-picker="${key}" aria-label="${title} auswählen" title="${title} auswählen">
  <input type="text" data-hue-field="${key}" aria-label="${title} als Hex-Code" spellcheck="false" autocomplete="off" maxlength="7" placeholder="#RRGGBB">
 </div>`;
}
function slider(key, title, min) {
  return `<label class="gd-slider"><span>${title}<output></output></span>
 <input type="range" min="${min}" max="100" step="1" data-hue-range="${key}"></label>`;
}
export function mapEditor(sourcePalette, palette) {
  return `<div class="gd-fill-workspace">
  <div class="gd-fill-view">
   <div class="gd-mode-row">${tabs(
     [
       ['photo', 'Foto', 'image'],
       ['mask', 'Auswahl', 'mask'],
       ['page', 'Im Design', 'design']
     ],
     'photo',
     'hue-view'
   )}</div>
   <div class="gd-fill-stage"><canvas data-hue-preview role="img" aria-label="Farbvorschau"></canvas></div>
   <small role="status"></small>
  </div>
  <div class="gd-fill-form">
    <div class="gd-hue-order">
     <div role="group" aria-label="Farbpaare" data-hue-list></div>
     ${small('hue-add', 'plus', 'Weiteres Farbpaar')}
     ${small('hue-delete', 'trash', 'Farbpaar entfernen')}
    </div>
    <div class="gd-hue-unit">
      <b>Aus dem Foto</b>
      <div class="gd-hue-samples" role="group" aria-label="Fotofarben">${row(sourcePalette, 'hue-from')}</div>
    </div>
    <div class="gd-hue-pair">
      ${field('from', 'Ausgangsfarbe')}
      ${small('hue-switch', 'shuffle', 'Farben vertauschen')}
      ${field('to', 'Zielfarbe')}
    </div>
    <div class="gd-hue-unit">
      <b>Neue Farbe</b>
      <div class="gd-hue-samples" role="group" aria-label="Zielfarben">${row(palette, 'hue-to')}</div>
    </div>
    ${slider('range', 'Farbbereich', 1)}
    ${slider('strength', 'Stärke', 0)}
    <label class="gd-hue-only"><input type="checkbox" data-hue-isolate>Rest in Schwarzweiß</label>
   </div>
 </div>
 <footer class="gd-pop-foot">
    ${btn('hue-before', 'eye', 'Vorher', 'gd-plain', '', 'aria-pressed="false" title="Vergleichen" aria-label="Mit Originalfarben vergleichen"')}
    ${small('hue-clear', 'refresh', 'Farbtausch zurücksetzen')}
    ${btn('dismiss', '', 'Abbrechen')}
    ${btn('hue-copy', 'copy', 'Als neue Seite', 'gd-outline', '', 'title="Als neue Seite" aria-label="Als neue Seite"')}
    ${btn('hue-use', 'check', 'Übernehmen', 'gd-primary')}
 </footer>`;
}

export function paintSamples(dialog, spots, index) {
  const list = dialog.querySelector('[data-hue-list]');
  if (list.childElementCount !== spots.length)
    list.innerHTML = spots.map((_, i) => swatch('Farbpaar ' + (i + 1), 'hue-select', i)).join('');
  for (const b of dialog.querySelectorAll('.gd-hue-dot')) {
    const {gd, value} = b.dataset;
    const pair = gd === 'hue-select';
    const {from, to} = pair ? spots[Number(value)] : {from: value, to: value};
    if (pair) b.title = from.toUpperCase() + ' → ' + to.toUpperCase();
    b.style.setProperty('--first', from);
    b.style.setProperty('--second', to);
    const selected = pair
      ? Number(value) === index
      : value === spots[index]?.[gd === 'hue-from' ? 'from' : 'to'];
    b.setAttribute('aria-pressed', String(selected));
  }
}

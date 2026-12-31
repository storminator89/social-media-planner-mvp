import {btn, small, esc} from './ui.js';
const tab = (key, label, value) => btn(key, '', label, 'gd-tab', value);
function slider(label, key, value, min, max, step = 1) {
  return `<label class="gd-trace-slider"><b>${esc(label)}</b><output></output>
 <input data-trace-key="${key}" type="range" min="${min}" max="${max}" value="${value}" step="${step}"></label>`;
}
const check = (key, label, on = false) =>
  `<label class="gd-check"><input type="checkbox" data-trace-check="${key}" ${on ? 'checked' : ''}> ${label}</label>`;
export function tracePanel(hasPhoto, brand) {
  return `<div class="gd-trace-grid">
 <div class="gd-trace-left">
  <div class="gd-mode-row">
    ${tab('trace-view', 'Ergebnis', 'result')}${tab('trace-view', 'Original', 'original')}${hasPhoto ? tab('trace-view', 'Im Design', 'design') : ''}
  </div>
  <div class="gd-trace-scene">
    <canvas tabindex="0" aria-label="Vorschau der Pfade" aria-keyshortcuts="+ - 0 ArrowLeft ArrowRight ArrowUp ArrowDown"></canvas>
    <div class="gd-trace-scale">
      ${small('trace-zoom', 'minus', 'Verkleinern', 'out')}
      ${btn('trace-zoom', '', '100 %', '', 'fit', 'title="Einpassen" aria-label="Ansicht einpassen"')}
      ${small('trace-zoom', 'plus', 'Vergrößern', 'in')}
    </div>
    <div data-trace-busy hidden role="status">Berechnen …</div>
    <div data-trace-prompt hidden>Hintergrund anklicken</div>
  </div>
 </div>
 <div class="gd-trace-settings">
  <div class="gd-mode-row">${tab('trace-mode', 'Farben', 'color')}${tab('trace-mode', 'Stempel', 'ink')}${tab('trace-mode', 'Silhouette', 'solid')}</div>
  <div data-trace-palette></div>
  <div class="gd-trace-swaps">
   ${btn('trace-reset', 'restart', 'Originalfarben', 'gd-plain')}
   ${brand?.length ? btn('trace-brand', 'palette', 'Markenfarben', 'gd-plain') : ''}
  </div>
  <section data-trace-color>${slider('Farben', 'colors', 4, 2, 8)}</section>
  <section data-trace-threshold hidden>${slider('Helligkeitsgrenze', 'threshold', 130, 1, 255)}${check('invert', 'Helle Flächen')}</section>
  ${slider('Details', 'detail', 59, 0, 100)}
  ${slider('Rundung', 'smooth', 72, 0, 100)}
  <div class="gd-trace-background">
   ${check('remove', 'Hintergrund entfernen')}
   <div>
    <input type="color" aria-label="Hintergrundfarbe" data-trace-bg value="#ffffff">
    ${small('trace-pick', 'picker', 'Hintergrund im Bild wählen')}
   </div>
  </div>
  <section data-trace-tolerance hidden>${slider('Toleranz', 'tolerance', 26, 0, 150)}</section>
 </div>
 </div>
 <footer class="gd-pop-foot">
   <small role="status"></small>
   ${hasPhoto ? small('trace-save', 'download', 'Als SVG herunterladen', '', 'disabled') : ''}
   ${btn('dismiss', '', 'Abbrechen', 'gd-plain')}
   ${btn('trace-apply', 'check', hasPhoto ? 'Als Ebenen' : 'Weiter', 'gd-primary', '', 'disabled')}
 </footer>`;
}
export function tracePalette(node, colors) {
  node.replaceChildren(
    ...colors.map((color, i) => {
      const el = document.createElement('input');
      el.type = 'color';
      el.value = color;
      el.dataset.traceInk = i;
      el.setAttribute('aria-label', 'Farbe ' + (i + 1));
      el.title = color;
      return el;
    })
  );
}

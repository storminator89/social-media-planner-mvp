import {scenes} from './mockup-model.js';
import {btn, esc, small, tabs} from './ui.js';

function sources(list) {
  return [...new Set(list.map(item => item.group))]
    .map(
      group =>
        '<optgroup label="' +
        esc(group) +
        '">' +
        list
          .map((item, i) =>
            item.group === group ? '<option value="' + i + '">' + esc(item.name) + '</option>' : ''
          )
          .join('') +
        '</optgroup>'
    )
    .join('');
}
function choices() {
  return Object.entries(scenes)
    .map(
      ([
        key,
        {name}
      ]) => `<button type="button" class="gd-mock-tile" data-gd="mock-scene" data-value="${key}" aria-pressed="false">
    <canvas aria-hidden="true"></canvas><span>${name}</span>${smallCheck()}
  </button>`
    )
    .join('');
}
function smallCheck() {
  return '<i aria-hidden="true"><svg viewBox="0 0 16 16"><path d="M3 8l3 3 7-7"/></svg></i>';
}
function range(id, label, low, high) {
  return `<label class="gd-mock-slide"><span>${label}</span>
    <input type="range" min="${low}" max="${high}" data-mock-slider="${id}"><output></output>
    </label>`;
}
export function mockupView(list, edit) {
  return `<div class="gd-mock-body">
    <div class="gd-mock-stage">
     <div class="gd-mock-frame">
       <canvas data-mock-preview aria-label="Aufdruck verschieben" tabindex="0" aria-describedby="gd-mock-help"></canvas>
       <span id="gd-mock-help" hidden>Ziehe das Motiv oder verschiebe es mit den Pfeiltasten. Plus und Minus ändern die Größe.</span>
       <div data-mock-note role="status" aria-live="polite"></div>
     </div>
     <div class="gd-mock-tools">
       ${small('mock-before', 'eye', 'Szene ohne Motiv', '', 'aria-pressed="false"')}
       ${small('mock-center', 'target', 'Motiv zentrieren')}
       ${small('mock-reset', 'refresh', 'Anpassungen zurücksetzen')}
     </div>
    </div>
    <div class="gd-mock-panel">
      <div class="gd-mock-source"><label><span>Motiv</span><select data-mock-source>${sources(list)}</select></label>${small('mock-file', 'upload', 'Eigenes Bild oder SVG öffnen')}
      <input type="file" data-mock-file hidden accept="image/png,image/jpeg,image/webp,image/svg+xml,.svg"></div>
      <div class="gd-mock-scenes" role="group" aria-label="Szene">${choices()}</div>
      ${btn('mock-custom', 'image-plus', 'Eigene Szene', 'gd-outline', '', 'aria-pressed="false"')}
      <div class="gd-mode-row" role="group" aria-label="Einpassen">
        ${tabs(
          [
            ['contain', 'Einpassen'],
            ['cover', 'Füllen'],
            ['stretch', 'Dehnen']
          ],
          'contain',
          'mock-mode'
        )}
      </div>
      ${range('scale', 'Größe', 10, 250)}
      ${range('opacity', 'Deckkraft', 10, 100)}
      <div class="gd-mock-bottom">
      <label class="gd-check gd-mock-ink"><input type="checkbox" data-mock-ink> Material durchscheinen lassen</label>
      <label class="gd-mock-color" hidden>Display <input type="color" data-mock-color aria-label="Farbe des Displays"></label>
      </div>
    </div>
   </div>
   <div class="gd-pop-foot gd-mock-footer">
   ${edit ? '<label class="gd-check"><input type="checkbox" data-mock-copy> Als Kopie</label>' : ''}
   <small role="status" aria-live="polite"></small>
   ${btn('mock-download', 'download', 'Download', 'gd-outline')}
   ${btn('mock-apply', edit ? 'check' : 'plus', edit ? 'Übernehmen' : 'Seite hinzufügen', 'gd-primary')}
   </div>`;
}

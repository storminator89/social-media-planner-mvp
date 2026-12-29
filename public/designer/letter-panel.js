import {btn, esc, small, tabs} from './ui.js';
import {letteringPresets} from './letter-curves.js';
import {designLimits} from '../workflows/design-model.mjs';

export function letterControls() {
  const cards = Object.entries(letteringPresets)
    .map(
      ([
        id,
        {name, d}
      ]) => `<button class="gd-travel-card" type="button" data-gd="letter-preset" data-value="${id}">
   <svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>
   ${esc(name)}</button>`
    )
    .join('');
  return `<div class="gd-fill-workspace">
  <div class="gd-fill-view">
   <div class="gd-mode-row">${tabs(
     [
       ['edit', 'Pfad', 'draw'],
       ['clean', 'Schrift', 'text'],
       ['page', 'Im Design', 'layers']
     ],
     'edit',
     'letter-view'
   )}</div>
   <div class="gd-fill-stage">
   <canvas tabindex="0" data-letters aria-label="Textpfad bearbeiten. Eingabetaste wechselt zum nächsten Punkt. Mit Pfeiltasten verschieben oder mit Entf löschen."></canvas>
   </div>
   <div class="gd-travel-tools">
     ${small('letter-undo', 'undo', 'Rückgängig')}
     ${small('letter-redo', 'redo', 'Wiederholen')}
     ${small('letter-remove', 'minus', 'Punkt entfernen')}
     ${btn('letter-clear', 'draw', 'Neu zeichnen', 'gd-plain')}
   </div>
  </div>
  <div class="gd-fill-form">
    <label class="gd-letter-value">Text<textarea maxlength="${designLimits.text}" rows="2" data-letter-value></textarea></label>
    <div class="gd-travel-cards">${cards}</div>
    <div class="gd-travel-fields">
     <label>Schriftgröße<input data-letter-size type="number" step="any" min="1" max="4096"></label>
     <label>Höhe · px<input data-letter-height type="number" step="any" min="1" max="16384"></label>
    </div>
    <div class="gd-letter-switches gd-travel-checks">
     <label><input type="checkbox" data-letter-flag="distributed">Verteilen</label>
     <label><input type="checkbox" data-letter-flag="smooth">Glätten</label>
     <label><input type="checkbox" data-letter-flag="upright">Aufrecht</label>
     <label><input type="checkbox" data-letter-flag="reverse">Umkehren</label>
     <label><input type="checkbox" data-letter-flag="trip">Pfad schließen</label>
    </div>
    <label class="gd-slider"><span>Startposition <output></output></span><input type="range" min="0" max="1000" data-letter-offset aria-label="Startposition"></label>
    ${btn('letter-straight', 'undo', 'Gerader Text', 'gd-plain')}
  </div>
 </div>
 <footer class="gd-pop-foot">
    <small role="status"></small>
    ${btn('dismiss', '', 'Abbrechen')}
    ${btn('letter-use', 'check', 'Übernehmen', 'gd-primary')}
 </footer>`;
}

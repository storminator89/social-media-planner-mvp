import {btn, esc, small} from './ui.js';
import {recipes} from './travel-presets.js';

function slider(title, key, min, max, unit) {
  return `<label class="gd-slider"><span>${title}<output data-unit="${unit}"></output></span>
   <input type="range" min="${min}" max="${max}" step="1" data-travel-key="${key}"></label>`;
}
function presetButtons() {
  return Object.entries(recipes)
    .map(
      ([
        id,
        [label, d]
      ]) => `<button type="button" class="gd-travel-card" data-gd="travel-recipe" data-value="${id}">
    <svg viewBox="0 0 24 24" class="gd-glyph" aria-hidden="true"><path d="${d}"/></svg>
    <span>${label}</span></button>`
    )
    .join('');
}
export function travelControls(name) {
  return `<div class="gd-fill-workspace">
  <div class="gd-fill-view">
   <div class="gd-fill-stage">
    <canvas tabindex="0" data-travel-board aria-label="Bewegungspfad für ${esc(name)}. Punkte mit Pfeiltasten verschieben. Mit Entf entfernen."></canvas>
   </div>
   <div class="gd-travel-player">
    ${small('travel-play', 'play', 'Abspielen')}
    <output data-travel-time></output>
    <input data-travel-seek type="range" min="0" max="99" aria-label="Vorschauposition">
    ${small('travel-edit', 'draw', 'Pfad bearbeiten')}
   </div>
  </div>
  <div class="gd-fill-form">
   <div class="gd-travel-title"><b>${esc(name)}</b>${small('travel-undo', 'undo', 'Rückgängig')}${small('travel-redo', 'redo', 'Wiederholen')}</div>
   <div class="gd-travel-cards">${presetButtons()}</div>
   <div class="gd-travel-tools">
     ${small('travel-flip', 'shuffle', 'Richtung umkehren')}
     ${small('travel-home', 'target', 'Punkt zur Ausgangsposition')}
     ${small('travel-remove', 'minus', 'Punkt löschen')}
     ${btn('travel-clear', 'trash', 'Pfad löschen', 'gd-plain')}
   </div>
   <div class="gd-travel-fields">
     <label>Ablauf<select data-travel-key="trip">
      <option value="once">Einmal</option><option value="back">Hin & zurück</option><option value="loop">Runde</option>
     </select></label>
     <label>Tempo<select data-travel-key="pace">
      <option value="even">Gleichmäßig</option><option value="ease">Sanft</option><option value="in">Schneller</option><option value="out">Langsamer</option>
     </select></label>
   </div>
   <div class="gd-travel-checks">
     <label><input type="checkbox" data-travel-key="smooth">Glätten</label>
     <label><input type="checkbox" data-travel-key="orient">Am Pfad ausrichten</label>
   </div>
   ${slider('Drehung', 'spin', -720, 720, '°')}
   ${slider('Größe', 'zoom', 25, 300, ' %')}
   <details class="gd-travel-position">
    <summary>Punktposition</summary>
    <div><label>Punkt<select data-node></select></label>
    <label>X · %<input data-point="x" type="number" step="0.1"></label>
    <label>Y · %<input data-point="y" type="number" step="0.1"></label></div>
   </details>
  </div>
 </div>
 <footer class="gd-pop-foot">
    <small role="status"></small>
    ${btn('dismiss', '', 'Abbrechen')}
    ${btn('travel-use', 'check', 'Übernehmen', 'gd-primary')}
 </footer>`;
}

import {projectionStyles, surfaceOutline} from './projection.js';
import {surfaceControls} from './projection-stage.js';
import {btn, esc, small, tabs} from './ui.js';

export function surfaceIcons() {
  return Object.entries(projectionStyles)
    .map(([id, [label, value]]) => {
      const d =
        surfaceOutline(value, 16)
          .map((p, i) => (i ? 'L' : 'M') + (4 + 46 * p.x).toFixed(2) + ' ' + (3 + 33 * p.y).toFixed(2))
          .join('') + 'Z';
      return `<button type="button" data-gd="project-look" data-value="${id}" aria-pressed="false">
      <svg viewBox="0 0 54 39" aria-hidden="true"><path d="${d}"/></svg>
      <span>${esc(label)}</span></button>`;
    })
    .join('');
}
function slider(key, label, min, max) {
  return `<label class="gd-projection-param"><span>${label}<output></output></span>
    <input data-project-value="${key}" type="range" min="${min}" max="${max}" step="1" value="0">
  </label>`;
}
export function projectionView() {
  return `<div class="gd-projection-main">
  <div class="gd-projection-view">
    ${surfaceControls()}
    <div class="gd-projection-tools">
      <div class="gd-mode-row">${tabs(
        [
          ['page', 'Seite', 'design'],
          ['photo', 'Foto', 'image']
        ],
        'page',
        'project-view'
      )}</div>
      ${small('project-grid', 'grid', 'Raster anzeigen', '', 'aria-pressed="false"')}
      ${small('project-before', 'eye', 'Original anzeigen', '', 'aria-pressed="false"')}
    </div>
  </div>
  <div class="gd-projection-panel">
  <div class="gd-projection-looks">${surfaceIcons()}</div>
  <div class="gd-projection-fields">
    <select aria-label="Ecke wählen" data-project-corner>
      <option value="0">Oben links</option><option value="1">Oben rechts</option>
      <option value="2">Unten rechts</option><option value="3">Unten links</option>
    </select>
    ${['X', 'Y'].map((label, i) => `<label>${label} <input data-project-axis="${i}" aria-label="${label} in Prozent" type="number" min="0" max="100" step="0.01" inputmode="decimal"> %</label>`).join('')}
  </div>
  ${slider('curve', 'Bogen', -45, 45)}${slider('wrap', 'Wölbung', 0, 95)}${slider('shade', 'Schattierung', 0, 100)}
  </div></div>
  <footer class="gd-pop-foot gd-projection-foot">
  ${small('project-reset', 'refresh', 'Perspektive entfernen')}
   <small role="status" aria-live="polite"></small>
   <label><input type="checkbox" data-project-copy> Auf neuer Seite</label>
   ${btn('project-apply', 'check', 'Übernehmen', 'gd-primary')}
  </footer>`;
}

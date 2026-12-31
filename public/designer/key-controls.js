import {fps} from './motion.js';
import {btn, esc, icon, small} from './ui.js';
import {keyPresets} from './key-session.js';
import {keyframeCurves} from '../workflows/design-model.mjs';

const choices = map =>
  Object.entries(map)
    .map(([v, n]) => `<option value="${esc(v)}">${esc(n)}</option>`)
    .join('');
export const keyBounds = Object.freeze({
  x: ['X', -200, 200, '%', 0.01],
  y: ['Y', -200, 200, '%', 0.01],
  scale: ['Größe', 5, 500, '%', 1],
  angle: ['Drehung', -720, 720, '°', 1],
  opacity: ['Deckkraft', 0, 100, '%', 1]
});
function control(key, slider = true) {
  const [name, min, max, unit, step] = keyBounds[key];
  const attrs = `min="${min}" max="${max}" step="${step}" data-prop="${key}"`;
  return `<div class="gd-key-parameter">
    <label><span>${name}</span><span class="gd-key-number">
      <input type="number" inputmode="decimal" ${attrs} aria-label="${name} in ${unit}"><span>${unit}</span> 
    </span></label>
    ${slider ? `<input type="range" ${attrs} aria-label="${name}">` : ''}
   </div>`;
}
export function keyLayout(name, first, last) {
  return `<div class="gd-key-layout">
    <div class="gd-key-edit">
    <div class="gd-key-stage"><div class="gd-key-canvas">
      <canvas data-key-image tabindex="0" aria-label="Ebene bewegen"></canvas>
      <div class="gd-key-outline" aria-hidden="true"><i></i><i></i><i></i><i></i></div>
      <i data-key-guide="x" hidden></i><i data-key-guide="y" hidden></i>
    </div></div>
    <div class="gd-key-bar">
      ${small('key-play', 'play', 'Abspielen')}
      ${small('key-prev', 'keyPrev', 'Voriger Keyframe')}
      ${small('key-add', 'keyframe', 'Hier einen Keyframe setzen')}
      ${small('key-next', 'keyNext', 'Nächster Keyframe')}
      <output data-key-clock></output>
      ${small('key-remove', 'minus', 'Keyframe entfernen')}
    </div>
    <div class="gd-key-track">
      <div class="gd-key-lane">
        <div class="gd-key-rail"><i></i></div>
        <div data-key-points></div>
        <input aria-label="Position im Clip" type="range" min="${first}" max="${last}" step="1" data-key-seek>
      </div>
      <div class="gd-key-limits"><small data-key-first></small><span data-key-count></span><small data-key-last></small></div>
    </div></div>
    <div class="gd-key-inspector">
      <div class="gd-key-identity"> ${icon('layers')}<b>${esc(name)}</b>${small('key-reverse', 'restart', 'Bewegung umkehren')}</div>
      <div class="gd-key-presets">
        ${icon('motion')}<span>Bewegung wählen</span>${icon('chevron-down')}
        <select data-key-presets aria-label="Bewegung wählen">
          <option value="" selected disabled>Bewegung wählen</option>${choices(keyPresets)}
        </select>
      </div>
      <div class="gd-key-position">${control('x', false)}${control('y', false)}</div>
      ${control('scale')}${control('angle')}${control('opacity')}
      <label class="gd-key-curve">Bis zum nächsten Keyframe
      <select aria-label="Verlauf zum nächsten Keyframe" data-key-ease>${choices(keyframeCurves)}</select></label>
    </div>
  </div>
  <footer class="gd-pop-foot gd-key-foot">
    ${btn('key-clear', 'trash', 'Alle entfernen', 'gd-key-delete', '', 'title="Alle Keyframes entfernen" aria-label="Alle Keyframes entfernen"')}
    ${btn('key-loop', 'restart', 'Wie am Anfang', 'gd-soft', '', 'title="Letzter Keyframe wie am Anfang" aria-label="Letzter Keyframe wie am Anfang"')}
    <small role="status" aria-live="polite"></small>
    ${btn('key-use', 'check', 'Übernehmen', 'gd-primary')}
  </footer>`;
}
export function keyButtons() {
  return small('key-undo', 'undo', 'Rückgängig') + small('key-redo', 'redo', 'Wiederholen');
}
export function keyMarkers(panel, session) {
  const nodes = [...panel.children];
  while (nodes.length > session.points.length) nodes.pop().remove();
  for (const [i, p] of session.points.entries()) {
    let marker = nodes[i];
    if (!marker) {
      marker = panel.ownerDocument.createElement('button');
      marker.type = 'button';
      marker.dataset.keyPoint = String(i);
      marker.innerHTML = icon('diamond');
      panel.append(marker);
    }
    marker.style.left = p.at / 100 + '%';
    marker.title =
      'Keyframe ' + (i + 1) + ' · ' + (session.position(p.at) / fps).toLocaleString('de-DE') + ' s';
    marker.setAttribute('aria-label', marker.title);
    marker.setAttribute('aria-pressed', String(session.index === i));
  }
}

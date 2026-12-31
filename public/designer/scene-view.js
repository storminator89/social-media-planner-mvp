import {surfaceControls} from './projection-stage.js';
import {btn, esc, small, tabs} from './ui.js';
import {clamp} from './layers.js';
import {validCorners} from '../workflows/design-model.mjs';

export const surfaceModes = {
  flat: {name: 'Fläche', curve: 0, wrap: 0, radius: 0, ink: true},
  cup: {name: 'Becher', curve: 6, wrap: 67, radius: 0, ink: true},
  can: {name: 'Dose', curve: 2, wrap: 88, radius: 0, ink: true},
  screen: {name: 'Display', curve: 0, wrap: 0, radius: 12, ink: false}
};
const ratios = {
  auto: 'Automatisch',
  art: 'Wie das Motiv',
  7071: 'DIN hoch',
  10000: 'Quadratisch',
  8000: 'Beitrag · 4:5',
  5625: 'Story · 9:16',
  17778: 'Quer · 16:9'
};
function slider(key, label, max, min = 0) {
  return `<label class="gd-projection-param"><span>${label}<output></output></span>
    <input type="range" min="${min}" max="${max}" data-plane-slider="${key}">
  </label>`;
}
export function builderView(name, stored) {
  const options = stored && !ratios[stored] ? {...ratios, [stored]: 'Gespeichertes Format'} : ratios;
  return `<div class="gd-projection-main">
  <div class="gd-projection-view">
    ${surfaceControls()}
    <div class="gd-projection-tools">
      ${btn('plate-auto', 'target', 'Erkennen', 'gd-outline')}
      ${btn('plate-tap', 'edit', 'Ecken setzen', 'gd-outline', '', 'aria-pressed="false"')}
      ${small('plate-grid', 'grid', 'Raster anzeigen', '', 'aria-pressed="true"')}
      ${small('plate-before', 'eye', 'Ohne Aufdruck', '', 'aria-pressed="false"')}
      ${small('plate-reset', 'refresh', 'Mittig ausrichten')}
    </div>
    <small data-plane-hint role="status" aria-live="polite"></small>
  </div>
  <div class="gd-projection-panel gd-plate-panel">
    <label>Name <input type="text" data-plane-name maxlength="60" autocomplete="off" placeholder="z. B. Schaufenster" value="${esc(name)}"></label>
    <div role="group" aria-label="Oberfläche" class="gd-mode-row">
      ${tabs(
        Object.entries(surfaceModes).map(([k, m]) => [k, m.name]),
        'flat',
        'plate-mode'
      )}
    </div>
    <label>Format der Fläche
      <select data-plane-ratio>${Object.entries(options)
        .map(([k, v]) => `<option value="${k}">${v}</option>`)
        .join('')}</select>
    </label>
    ${slider('curve', 'Bogen', 45, -45)}${slider('wrap', 'Wölbung', 95)}${slider('shade', 'Schattierung', 100)}${slider('radius', 'Ecken', 49)}
    <label class="gd-check"><input type="checkbox" data-plane-ink> Material durchscheinen lassen</label>
  </div></div>
  <footer class="gd-pop-foot gd-plane-foot">
    <small role="status" aria-live="polite"></small>
    ${btn('plate-save', 'check', 'Szene speichern', 'gd-primary')}
  </footer>`;
}
const names = ['oben links', 'oben rechts', 'unten rechts', 'unten links'];
export function tapCorners(dialog, {refresh, apply}) {
  const paper = dialog.querySelector('.gd-projection-paper');
  const hint = dialog.querySelector('[data-plane-hint]');
  const button = dialog.querySelector('[data-gd=plate-tap]');
  let points = null;
  function paint(message = '') {
    button.setAttribute('aria-pressed', String(!!points));
    button.querySelector('span').textContent = points ? 'Abbrechen' : 'Ecken setzen';
    paper.classList.toggle('gd-plane-mark', !!points);
    hint.textContent = points
      ? 'Ecke ' + (points.length / 2 + 1) + ' von 4 · ' + names[points.length / 2]
      : message;
    for (const node of paper.querySelectorAll('.gd-plane-dot')) node.remove();
    if (points)
      for (let i = 0; i < points.length; i += 2) {
        const dot = document.createElement('span');
        dot.className = 'gd-plane-dot';
        dot.textContent = String(1 + i / 2);
        dot.style.left = points[i] / 100 + '%';
        dot.style.top = points[i + 1] / 100 + '%';
        paper.append(dot);
      }
    refresh();
  }
  function stop(message = '') {
    points = null;
    paint(message);
  }
  paper.addEventListener(
    'pointerdown',
    e => {
      if (!points || !e.isPrimary || e.button !== 0) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      const box = paper.getBoundingClientRect();
      points.push(
        clamp(Math.round((10000 * (e.clientX - box.x)) / box.width), 0, 10000),
        clamp(Math.round((10000 * (e.clientY - box.y)) / box.height), 0, 10000)
      );
      if (points.length < 8) return paint();
      const value = points;
      if (!validCorners(value)) return stop('Bitte die vier Ecken im Uhrzeigersinn setzen.');
      stop();
      apply(value);
    },
    true
  );
  return {
    toggle() {
      points ? stop() : ((points = []), paint());
    },
    stop,
    undo() {
      if (!points) return;
      if (!points.length) return stop();
      points.splice(-2);
      paint();
    },
    get active() {
      return !!points;
    }
  };
}

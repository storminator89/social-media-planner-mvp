import {btn, small} from './ui.js';
import {tools} from './retouch-engine.js';

function control(id, label, value, min, max, step = 1) {
  return `<label class="gd-slider"><span>${label}<output></output></span>
   <input type="range" min="${min}" max="${max}" step="${step}" value="${value}" data-rt="${id}"></label>`;
}
const inks = {
  Himbeere: '#bf315f',
  Orange: '#fc591e',
  Sonne: '#ffd438',
  Wald: '#007953',
  Türkis: '#00ada7',
  Blau: '#2353ee',
  Violett: '#793dfb'
};
export function controls() {
  return `<div class="gd-matte-body">
  <div class="gd-matte-stage" data-rt-stage>
    <div class="gd-matte-paper" data-rt-paper>
     <i data-rt-brush hidden></i><b data-clone-pin hidden></b>
    </div>
    <small data-rt-busy hidden>Retusche wird berechnet …</small>
  </div>
  <div class="gd-panel-stack">
   <div class="gd-rt-tools" role="group" aria-label="Pinsel">
    ${Object.entries(tools)
      .map(([id, [label, glyph]]) =>
        btn('retouch-mode', glyph, label, 'gd-plain', id, 'aria-pressed="' + (id === 'heal') + '"')
      )
      .join('')}
   </div>
   <div class="gd-rt-tint" role="group" aria-label="Farbe">
     ${Object.entries(inks)
       .map(
         ([name, value]) =>
           `<button type="button" title="${name}" aria-label="${name}" data-gd="tint-swatch" data-value="${value}"></button>`
       )
       .join('')}
     <input aria-label="Eigene Farbe" title="Eigene Farbe" type="color" data-tint value="#bf315f">
   </div>
   <small role="status" data-rt-note></small>
   ${btn('clone-source', 'stamp', 'Quelle neu wählen', 'gd-soft', '', 'hidden')}
   ${control('size', 'Pinselgröße', 9, 0.5, 50, 0.5)}
   ${control('intensity', 'Stärke', 100, 1, 100)}
   ${control('exposure', 'Helligkeit', 36, -100, 100)}
   ${control('feather', 'Weiche Kante', 26, 0, 100)}
   ${control('radius', 'Effektgröße', 24, 2, 100)}
   <div class="gd-rt-undo gd-row">
     ${small('retouch-undo', 'undo', 'Rückgängig')}
     ${small('retouch-redo', 'redo', 'Wiederholen')}
     ${btn('retouch-reset', 'refresh', 'Zurücksetzen', 'gd-plain', '', 'title="Retusche zurücksetzen" aria-label="Retusche zurücksetzen"')}
   </div>
  </div>
 </div>
 <footer class="gd-pop-foot">
  <div class="gd-row gd-rt-zoom">
   ${small('retouch-zoom', 'minus', 'Verkleinern', 'out')}
   ${btn('retouch-zoom', '', '100 %', 'gd-plain', 'fit', 'title="Foto einpassen"')}
   ${small('retouch-zoom', 'plus', 'Vergrößern', 'in')}
   ${small('retouch-pan', 'hand', 'Foto verschieben', '', 'aria-pressed="false"')}
   ${btn('retouch-compare', 'eye', 'Vorher', 'gd-plain', '', 'title="Original anzeigen" aria-pressed="false"')}
  </div>
  ${btn('dismiss', '', 'Abbrechen')}
  ${btn('retouch-apply', 'check', 'Als Kopie verwenden', 'gd-primary', '', 'disabled')}
 </footer>`;
}

export function paintOptions(dialog, studio) {
  const range = key => dialog.querySelector('[data-rt="' + key + '"]');
  const paint = dialog.querySelector('[data-tint]');
  const edge = Math.min(studio.width, studio.height);
  // CSSOM keeps swatches visible with style-src-attr 'none'.
  for (const choice of dialog.querySelectorAll('[data-gd=tint-swatch]'))
    choice.style.setProperty('--swatch', choice.dataset.value);
  const note = dialog.querySelector('[data-rt-note]');
  const message = (text, error = false) => {
    note.dataset.error = String(error);
    note.textContent = text;
  };
  const get = key => Number(range(key).value);
  function current(mode, origin) {
    const pixel = mode === 'pixel';
    const diameter = Math.max(2, (edge * get('size')) / 100);
    const radius = Math.max(2, Math.round((edge * get('radius')) / (pixel ? 890 : 2250)));
    const feather = Math.round(Math.min(100, (diameter * 0.125 * get('feather')) / 100));
    return {
      diameter,
      radius,
      mode,
      origin,
      feather: pixel ? 0 : feather,
      amount: mode === 'light' ? get('exposure') / 100 : pixel ? 1 : get('intensity') / 100,
      color: paint.value
    };
  }
  function refresh(mode, pin) {
    const {radius} = current(mode);
    const show = {
      size: true,
      radius: ['pixel', 'blur'].includes(mode),
      intensity: !['pixel', 'light'].includes(mode),
      exposure: mode === 'light',
      feather: mode !== 'pixel'
    };
    for (const [key, visible] of Object.entries(show)) {
      const input = range(key),
        row = input.closest('label');
      row.hidden = !visible;
      row.querySelector('output').textContent =
        key === 'radius' ? radius + ' px' : get(key).toLocaleString('de-DE') + ' %';
    }
    for (const button of dialog.querySelectorAll('[data-gd=retouch-mode]'))
      button.setAttribute('aria-pressed', String(button.dataset.value === mode));
    paint.closest('.gd-rt-tint').hidden = mode !== 'tint';
    for (const choice of dialog.querySelectorAll('[data-gd=tint-swatch]'))
      choice.setAttribute('aria-pressed', String(choice.dataset.value === paint.value));
    dialog.querySelector('[data-gd=clone-source]').hidden = mode !== 'stamp' || !pin;
    message(
      mode === 'stamp' && pin ? 'An der Zielstelle malen. Alt + Klick wechselt die Quelle.' : tools[mode][2]
    );
  }
  return {get, current, refresh, message};
}

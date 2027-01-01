import {btn, esc, popup} from './ui.js';
import {pictureUrl} from './render.js';
import {clamp, round} from './layers.js';

// With a cover crop the pan is the normalized anchor: a point at 20%
// across the bitmap stays at 20% of the frame regardless of aspect ratio.
export function chooseAnchor(root, photo, apply) {
  const box = popup(
    root,
    'Fokuspunkt setzen',
    `
    <div class="gd-pop-body">
      <button class="gd-focus-photo" type="button" aria-label="Fokuspunkt" aria-describedby="gd-focus-instruction"
        aria-keyshortcuts="ArrowLeft ArrowRight ArrowUp ArrowDown">
        <img alt="" draggable="false" src="${esc(pictureUrl(photo.source))}">
        <i aria-hidden="true"></i>
      </button>
      <output class="gd-sr" aria-live="polite"></output>
      <small id="gd-focus-instruction">Im Bild antippen oder mit den Pfeiltasten verschieben.</small>
    </div>
    <footer class="gd-pop-foot">
      ${btn('auto-anchor', 'undo', 'Automatisch', 'gd-plain')}
      ${btn('set-anchor', 'check', 'Übernehmen', 'gd-primary')}
    </footer>`,
    'gd-anchor-dialog'
  );
  const target = box.querySelector('.gd-focus-photo');
  const mark = box.querySelector('i');
  let point;
  function place(x, y) {
    point = {x: round(clamp(x, 0, 1)), y: round(clamp(y, 0, 1))};
    mark.style.left = point.x * 100 + '%';
    mark.style.top = point.y * 100 + '%';
    box.querySelector('output').value =
      'Horizontal ' + Math.round(point.x * 100) + ' %, vertikal ' + Math.round(point.y * 100) + ' %';
  }
  function move(e) {
    const rect = target.getBoundingClientRect();
    if (rect.width && rect.height)
      place((e.clientX - rect.x) / rect.width, (e.clientY - rect.y) / rect.height);
  }
  function done(value) {
    box.close();
    apply(value);
  }
  target.onpointerdown = (e) => {
    if (!e.isPrimary || e.button !== 0) return;
    target.setPointerCapture(e.pointerId);
    move(e);
  };
  target.onpointermove = (e) => {
    if (target.hasPointerCapture(e.pointerId)) move(e);
  };
  target.onkeydown = (e) => {
    const d = e.shiftKey ? 0.1 : 0.01;
    const step = {ArrowLeft: [-d, 0], ArrowRight: [d, 0], ArrowUp: [0, -d], ArrowDown: [0, d]}[e.key];
    if (!step) return;
    e.preventDefault();
    place(point.x + step[0], point.y + step[1]);
  };
  target.onclick = (e) => {
    if (!e.detail) done(point);
  };
  box.querySelector('[data-gd=set-anchor]').onclick = () => done(point);
  box.querySelector('[data-gd=auto-anchor]').onclick = () => done(null);
  place(photo.anchor?.x ?? 0.5, photo.anchor?.y ?? 0.5);
  target.focus();
}

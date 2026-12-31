import {small, tabs} from './ui.js';
import {clamp} from './layers.js';
import {paint} from './render.js';

export function panoramaMarkup() {
  return `<div class="gd-pano-stage" data-view="edit">
    <div class="gd-mode-row">${tabs(
      [
        ['edit', 'Ausschnitt', 'crop'],
        ['swipe', 'Vorschau', 'eye']
      ],
      'edit',
      'pano-view'
    )}</div>
    <div class="gd-pano-zone">
      <div class="gd-pano-window" tabindex="0" role="group" aria-label="Foto mit den Pfeiltasten oder durch Ziehen verschieben">
       <div class="gd-pano-rail"></div>
      </div>
    </div>
    <div class="gd-pano-navigation" hidden>
      ${small('pano-prev', 'chevron-left', 'Vorige Seite')}<span data-which></span>${small('pano-next', 'chevron-right', 'Nächste Seite')}
    </div>
    <div class="gd-pano-zoom">
      ${small('pano-reset', 'refresh', 'Ausschnitt zurücksetzen')}
      <input type="range" min="100" max="500" step="1" value="100" aria-label="Zoom in Prozent">
      <output>100 %</output>
      ${small('pano-flip', 'flip', 'Bild horizontal spiegeln')}
    </div>
  </div>`;
}

export function panoramaStage(modal, pictures, size) {
  const view = modal.querySelector('.gd-pano-stage'),
    q = key => view.querySelector(key),
    zone = q('.gd-pano-zone'),
    port = q('.gd-pano-window'),
    rail = q('.gd-pano-rail');
  let active = 0,
    swipe = false,
    current = [],
    pending = 0;
  function nav() {
    q('[data-which]').textContent = active + 1 + ' / ' + current.length;
    q('[data-gd=pano-prev]').disabled = !active;
    q('[data-gd=pano-next]').disabled = active === current.length - 1;
  }
  function position(smooth = false) {
    port.scrollTo({
      left: swipe ? active * port.clientWidth : 0,
      behavior: smooth && !matchMedia('(prefers-reduced-motion: reduce)').matches ? 'smooth' : 'instant'
    });
    nav();
  }
  function layout() {
    const count = current.length;
    if (!count) return;
    const columns = swipe ? 1 : count;
    const scale = Math.min(
      (zone.clientWidth - 8) / (columns * size.width),
      (zone.clientHeight - 8) / size.height
    );
    const w = Math.max(2, Math.floor(scale * size.width)),
      h = Math.max(2, Math.round((w * size.height) / size.width));
    port.style.width = w * columns + 'px';
    port.style.height = h + 'px';
    rail.style.width = w * count + 'px';
    position();
  }
  function render() {
    pending = 0;
    if (!modal.open) return;
    for (const [i, page] of current.entries()) {
      const canvas = rail.children[i].firstElementChild;
      const side = swipe
        ? 980
        : Math.max(
            260,
            Math.min(880, Math.round(2 * Math.max(port.clientWidth / current.length, port.clientHeight)))
          );
      paint(canvas, page, size, pictures, {maxSide: side});
      canvas.dataset.ready = 'true';
    }
  }
  function frame() {
    if (!pending) pending = requestAnimationFrame(render);
  }
  function update(pages) {
    const changed = current.length !== pages.length;
    current = pages;
    if (changed) {
      active = clamp(active, 0, pages.length - 1);
      const tiles = pages.map((_, i) => {
        const tile = document.createElement('div'),
          image = document.createElement('canvas');
        image.setAttribute('aria-label', 'Seite ' + (i + 1));
        tile.append(image);
        return tile;
      });
      rail.replaceChildren(...tiles);
      layout();
    }
    frame();
  }
  const observer = new ResizeObserver(() => {
    layout();
    frame();
  });
  observer.observe(zone);
  port.addEventListener('scroll', () => {
    if (!swipe || !port.clientWidth) return;
    active = clamp(Math.round(port.scrollLeft / port.clientWidth), 0, Math.max(0, current.length - 1));
    nav();
  });
  const go = delta => {
    active = clamp(active + delta, 0, Math.max(0, current.length - 1));
    position(true);
  };
  function setSwipe(next) {
    swipe = next;
    view.dataset.view = swipe ? 'swipe' : 'edit';
    for (const n of view.querySelectorAll('[data-gd=pano-view]'))
      n.setAttribute('aria-pressed', String(n.dataset.value === view.dataset.view));
    port.setAttribute(
      'aria-label',
      swipe
        ? 'Mit den Pfeiltasten oder durch Wischen blättern'
        : 'Foto mit den Pfeiltasten oder durch Ziehen verschieben'
    );
    q('.gd-pano-navigation').hidden = !swipe;
    q('.gd-pano-zoom').hidden = swipe;
    layout();
    frame();
  }
  view.addEventListener('click', e => {
    const button = e.target.closest('button');
    if (!button) return;
    const {gd, value} = button.dataset;
    if (gd === 'pano-view') setSwipe(value === 'swipe');
    if (gd === 'pano-prev' || gd === 'pano-next') go(gd === 'pano-prev' ? -1 : 1);
  });
  port.addEventListener('keydown', e => {
    if (!swipe || !['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
    e.preventDefault();
    go(e.key === 'ArrowLeft' ? -1 : 1);
  });
  let mouse;
  port.addEventListener('pointerdown', e => {
    if (!swipe || e.pointerType !== 'mouse' || e.button) return;
    mouse = {x: e.clientX, active};
    port.setPointerCapture(e.pointerId);
    port.classList.add('is-dragging');
  });
  port.addEventListener('pointermove', e => {
    if (mouse && swipe) port.scrollLeft = mouse.active * port.clientWidth + mouse.x - e.clientX;
  });
  port.addEventListener('lostpointercapture', e => {
    if (!mouse) return;
    const d = e.clientX - mouse.x;
    active = clamp(
      mouse.active - (Math.abs(d) > port.clientWidth * 0.15 ? Math.sign(d) : 0),
      0,
      current.length - 1
    );
    mouse = null;
    port.classList.remove('is-dragging');
    position(true);
  });
  modal.addEventListener(
    'close',
    () => {
      observer.disconnect();
      cancelAnimationFrame(pending);
      current = [];
    },
    {once: true}
  );
  return {view, port, rail, update, setSwipe, editing: () => !swipe};
}

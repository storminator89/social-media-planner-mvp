import {clamp} from './layers.js';
export function retouchView(dialog, studio, {start, move, end, cancel}) {
  const stage = dialog.querySelector('[data-rt-stage]'),
    paper = dialog.querySelector('[data-rt-paper]');
  const brush = dialog.querySelector('[data-rt-brush]'),
    pin = dialog.querySelector('[data-clone-pin]');
  const {display, mask, original, width, height} = studio;
  paper.prepend(display, original, mask);
  display.setAttribute('aria-label', 'Bearbeitetes Foto');
  original.hidden = true;
  original.setAttribute('aria-label', 'Originalfoto');
  mask.setAttribute('data-rt-mask', '');
  mask.tabIndex = 0;
  mask.setAttribute('aria-label', 'Retuschierfläche');
  const button = v => dialog.querySelector('[data-gd=retouch-zoom][data-value="' + v + '"]');
  const touches = new Map();
  let zoom = 1,
    grab = false,
    space = false,
    compare = false,
    pointer = null,
    drag = null,
    pinch = null,
    diameter = 0;
  function hand() {
    return grab || space;
  }
  function cursor() {
    mask.classList.toggle('gd-brushing', !hand() && !compare);
    mask.dataset.hand = String(hand() || compare);
    if (hand() || compare) brush.hidden = true;
  }
  function position(element, p) {
    element.style.left = (100 * p.x) / width + '%';
    element.style.top = (100 * p.y) / height + '%';
  }
  function point(e) {
    const box = mask.getBoundingClientRect();
    const p = {
      x: ((e.clientX - box.left) * width) / box.width,
      y: ((e.clientY - box.top) * height) / box.height
    };
    position(brush, p);
    brush.hidden = e.pointerType === 'touch' || compare || hand() || studio.busy;
    return p;
  }
  function layout() {
    const fit = zoom * Math.min((stage.clientWidth - 24) / width, (stage.clientHeight - 24) / height);
    if (fit <= 0) return;
    paper.style.width = width * fit + 'px';
    paper.style.height = height * fit + 'px';
    brush.style.width = diameter * fit + 'px';
    button('fit').querySelector('span').textContent = Math.round(zoom * 100) + ' %';
    button('out').disabled = zoom <= 1;
    button('in').disabled = zoom >= 8;
  }
  function scale(value, x, y) {
    const before = mask.getBoundingClientRect();
    const center = stage.getBoundingClientRect();
    x ??= center.left + center.width / 2;
    y ??= center.top + center.height / 2;
    const fx = (x - before.x) / before.width,
      fy = (y - before.y) / before.height;
    zoom = clamp(value, 1, 8);
    layout();
    const after = mask.getBoundingClientRect();
    stage.scrollLeft += fx * after.width + after.x - x;
    stage.scrollTop += fy * after.height + after.y - y;
  }
  function stop() {
    if (pointer !== null && !drag) cancel();
    touches.clear();
    pointer = pinch = drag = null;
    brush.hidden = true;
  }
  function separation() {
    const [a, b] = touches.values();
    return {d: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2};
  }
  mask.onpointerdown = e => {
    if (studio.busy || e.button !== 0 || (!e.isPrimary && e.pointerType !== 'touch')) return;
    e.preventDefault();
    mask.focus({preventScroll: true});
    mask.setPointerCapture(e.pointerId);
    touches.set(e.pointerId, {x: e.clientX, y: e.clientY});
    if (touches.size > 1) {
      if (pointer !== null && !drag) cancel();
      pinch = {distance: separation().d, zoom};
      pointer = drag = null;
      brush.hidden = true;
      return;
    }
    if (hand() || compare) {
      drag = {x: e.clientX + stage.scrollLeft, y: e.clientY + stage.scrollTop};
      pointer = e.pointerId;
    } else if (start(point(e), e.altKey)) pointer = e.pointerId;
  };
  mask.onpointermove = e => {
    if (touches.has(e.pointerId)) touches.set(e.pointerId, {x: e.clientX, y: e.clientY});
    if (pinch && touches.size >= 2) {
      const {d, x, y} = separation();
      scale((pinch.zoom * d) / pinch.distance, x, y);
      return;
    }
    if (e.pointerId === pointer && drag) {
      stage.scrollLeft = drag.x - e.clientX;
      stage.scrollTop = drag.y - e.clientY;
      return;
    }
    if (pointer === e.pointerId) move(point(e));
    else if (e.isPrimary && !e.buttons) point(e);
  };
  mask.onpointerleave = () => {
    brush.hidden = true;
  };
  mask.onpointerup = e => {
    touches.delete(e.pointerId);
    if (touches.size < 2) pinch = null;
    if (e.pointerId !== pointer) return;
    pointer = null;
    if (drag) {
      drag = null;
      return;
    }
    move(point(e));
    brush.hidden = true;
    void end();
  };
  mask.onlostpointercapture = mask.onpointercancel = e => {
    if (touches.has(e.pointerId)) stop();
  };
  mask.onwheel = e => {
    if (pointer !== null || touches.size || e.deltaY === 0) return;
    e.preventDefault();
    scale(zoom * (e.deltaY < 0 ? 1.18 : 1 / 1.18), e.clientX, e.clientY);
  };
  function pan(value = !grab) {
    grab = value;
    cursor();
    dialog.querySelector('[data-gd=retouch-pan]').setAttribute('aria-pressed', String(grab));
  }
  function originalView(on) {
    compare = on;
    display.hidden = on;
    original.hidden = !on;
    const compareButton = dialog.querySelector('[data-gd=retouch-compare]');
    compareButton.setAttribute('aria-pressed', String(on));
    compareButton.querySelector('span').textContent = on ? 'Nachher' : 'Vorher';
    compareButton.title = on ? 'Zur Bearbeitung zurück' : 'Original anzeigen';
    cursor();
  }
  function key(e) {
    if (e.code !== 'Space' || (!space && e.target.matches('button,input,select,textarea'))) return;
    e.preventDefault();
    space = e.type === 'keydown';
    cursor();
  }
  const observer = new ResizeObserver(layout);
  observer.observe(stage);
  cursor();
  layout();
  dialog.addEventListener('keydown', key);
  dialog.addEventListener('keyup', key);
  const reset = () => {
    stop();
    space = false;
    cursor();
  };
  window.addEventListener('blur', reset);
  dialog.addEventListener(
    'close',
    () => {
      window.removeEventListener('blur', reset);
      observer.disconnect();
    },
    {once: true}
  );
  return {
    get drawing() {
      return pointer !== null;
    },
    stop,
    pan,
    brush(size) {
      diameter = size;
      layout();
    },
    toggle() {
      originalView(!compare);
    },
    edited() {
      originalView(false);
    },
    source(p) {
      pin.hidden = !p || compare;
      if (p) position(pin, p);
    },
    zoom(key) {
      scale(key === 'fit' ? 1 : Math.round((zoom + (key === 'out' ? -0.5 : 0.5)) * 2) / 2);
    }
  };
}

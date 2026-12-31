// Transform in CSS pixels. Cursor and pinch anchors stay on the same
// detail, independently of the preview canvas' backing resolution.
export function traceZoom(dialog, canvas, pick) {
  const scene = canvas.parentElement;
  const button = value => scene.querySelector('[data-gd="trace-zoom"][data-value="' + value + '"]');
  const up = button('in'),
    down = button('out'),
    label = button('fit').querySelector('span');
  const touches = new Map();
  let x = 0,
    y = 0,
    zoom = 1,
    gesture,
    picking = false,
    page = false;
  const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
  const maxZoom = 6;
  const bound = (n, size, available) => {
    const limit = Math.max(0, (size * zoom - available) / 2);
    return zoom === 1 ? 0 : clamp(n, -limit, limit);
  };
  function apply() {
    const css = getComputedStyle(scene);
    x = bound(x, canvas.offsetWidth, scene.clientWidth - 2 * parseFloat(css.paddingLeft));
    y = bound(y, canvas.offsetHeight, scene.clientHeight - 2 * parseFloat(css.paddingTop));
    canvas.style.transform = 'translate(' + x + 'px,' + y + 'px) scale(' + zoom + ')';
    canvas.style.cursor = picking ? 'crosshair' : zoom === 1 ? 'default' : touches.size ? 'grabbing' : 'grab';
    label.textContent = Math.round(100 * zoom) + ' %';
    down.disabled = zoom === 1;
    up.disabled = zoom === maxZoom;
  }
  function point(e) {
    const b = scene.getBoundingClientRect();
    return {x: e.clientX - b.left - b.width / 2, y: e.clientY - b.top - b.height / 2};
  }
  function scale(value, origin = {x: 0, y: 0}) {
    const next = clamp(value, 1, maxZoom);
    x = origin.x + ((x - origin.x) * next) / zoom;
    y = origin.y + ((y - origin.y) * next) / zoom;
    zoom = next;
    apply();
  }
  function step(value) {
    scale(value === 'fit' ? 1 : zoom * (value === 'in' ? 1.5 : 2 / 3));
  }
  function pose() {
    const [a, b] = touches.values();
    return b
      ? {x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y))}
      : {...a, d: 1};
  }
  function start(moved) {
    gesture = touches.size ? {...pose(), left: x, top: y, scale: zoom, moved} : null;
    apply();
  }
  scene.onpointerdown = e => {
    if (e.button !== 0 || touches.size >= 2 || e.target.closest('.gd-trace-scale')) return;
    if (e.pointerType === 'mouse') canvas.focus({preventScroll: true});
    scene.setPointerCapture(e.pointerId);
    touches.set(e.pointerId, point(e));
    start(touches.size > 1);
  };
  scene.onpointermove = e => {
    if (!touches.has(e.pointerId)) return;
    touches.set(e.pointerId, point(e));
    const p = pose(),
      g = gesture;
    if (!g.moved && Math.hypot(p.x - g.x, p.y - g.y) < 4) return;
    g.moved = true;
    zoom = clamp((g.scale * p.d) / g.d, 1, maxZoom);
    x = p.x + ((g.left - g.x) * zoom) / g.scale;
    y = p.y + ((g.top - g.y) * zoom) / g.scale;
    apply();
  };
  scene.onlostpointercapture =
    scene.onpointercancel =
    scene.onpointerup =
      e => {
        if (!touches.delete(e.pointerId)) return;
        const tapped = !gesture.moved && e.type === 'pointerup';
        start(true);
        if (picking && tapped) pick(e);
      };
  scene.addEventListener(
    'wheel',
    e => {
      if (e.target.closest('.gd-trace-scale') || !e.deltaY || touches.size) return;
      e.preventDefault();
      const delta = e.deltaY * (e.deltaMode === 0 ? 1 : 16);
      scale(zoom * Math.exp(-clamp(delta, -200, 200) * (e.ctrlKey ? 0.009 : 0.0025)), point(e));
    },
    {passive: false}
  );
  canvas.onkeydown = e => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const delta = e.shiftKey ? 80 : 22;
    if (['+', '=', '-', '0'].includes(e.key)) step(e.key === '-' ? 'out' : e.key === '0' ? 'fit' : 'in');
    else if (e.key === 'ArrowLeft') x += delta;
    else if (e.key === 'ArrowRight') x -= delta;
    else if (e.key === 'ArrowUp') y += delta;
    else if (e.key === 'ArrowDown') y -= delta;
    else return;
    e.preventDefault();
    e.stopPropagation();
    apply();
  };
  const observer = new ResizeObserver(apply);
  observer.observe(canvas);
  observer.observe(scene);
  dialog.addEventListener('close', () => observer.disconnect(), {once: true});
  return {
    step,
    update(isPage, isPicking) {
      picking = isPicking;
      if (page !== isPage) {
        zoom = 1;
        page = isPage;
      }
      apply();
    }
  };
}

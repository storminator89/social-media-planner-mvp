// A canvas has no native scroll position. A fast horizontal swipe must
// not start a browser fling that consumes the next tap on a control.
export function previewSwipe(canvas, advance) {
  let drag;
  const cancel = () => {
    drag = undefined;
  };
  canvas.onpointerdown = e => {
    if (!e.isPrimary || e.button !== 0) return cancel();
    drag = {id: e.pointerId, x: e.clientX, y: e.clientY};
    canvas.setPointerCapture(e.pointerId);
  };
  canvas.addEventListener(
    'touchmove',
    e => {
      if (e.touches.length > 1) return cancel();
      if (drag && e.cancelable) e.preventDefault();
    },
    {passive: false}
  );
  canvas.onpointercancel = canvas.onlostpointercapture = cancel;
  canvas.onpointerup = e => {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x,
      dy = e.clientY - drag.y;
    cancel();
    if (Math.abs(dx) > Math.max(32, Math.abs(dy))) advance(dx < 0 ? 1 : -1);
  };
}

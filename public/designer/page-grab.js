// Mouse dragging works on the whole page. A dedicated grip on touch
// screens leaves the rest of each card available for normal scrolling.
export function pageGrab(grid, set, select, move) {
  const scroll = grid.parentElement;
  let drag = null,
    ghost = null,
    frame = 0,
    skip = false;
  const clear = () => {
    for (const n of grid.children) delete n.dataset.edge;
  };
  function stop() {
    if (!drag) return;
    cancelAnimationFrame(frame);
    frame = 0;
    clear();
    for (const n of grid.children) n.classList.remove('gd-sorter-lift');
    ghost?.remove();
    ghost = null;
    const {id} = drag;
    drag = null;
    if (grid.hasPointerCapture(id)) grid.releasePointerCapture(id);
  }
  function position() {
    if (!ghost) return;
    const {x, y} = drag;
    ghost.style.transform =
      'translate3d(' +
      Math.round(x - drag.left + 12) +
      'px,' +
      Math.round(y - drag.top + 12) +
      'px,0) rotate(-4deg)';
    clear();
    const box = scroll.getBoundingClientRect();
    drag.gap = null;
    if (y < box.top - 20 || y > box.bottom + 20 || x < box.left - 16 || x > box.right + 16) return;
    let closest,
      dist = Infinity;
    for (const card of grid.children) {
      const b = card.getBoundingClientRect();
      const around = Math.hypot(Math.max(0, b.left - x, x - b.right), Math.max(0, b.top - y, y - b.bottom));
      if (around < dist) {
        dist = around;
        closest = card;
      }
    }
    if (!closest) return;
    const b = closest.getBoundingClientRect();
    const after = x >= b.left + b.width / 2 || y > b.bottom + 10;
    closest.dataset.edge = after ? 'after' : 'before';
    drag.gap = Number(closest.dataset.slot) + (after ? 1 : 0);
    const v = y < box.top + 40 ? -11 : y > box.bottom - 40 ? 11 : 0;
    if (v && !frame) {
      frame = requestAnimationFrame(() => {
        frame = 0;
        if (!drag) return;
        const before = scroll.scrollTop;
        scroll.scrollTop += v;
        if (scroll.scrollTop !== before) position();
      });
    }
  }
  grid.addEventListener('pointerdown', e => {
    const target = e.target.closest('[data-slot]');
    if (
      !target ||
      e.button !== 0 ||
      drag ||
      !e.isPrimary ||
      e.shiftKey ||
      e.ctrlKey ||
      e.metaKey ||
      e.target.closest('[data-pick]')
    )
      return;
    if (e.pointerType !== 'mouse' && !e.target.closest('[data-grab]')) return;
    drag = {id: e.pointerId, x: e.clientX, y: e.clientY, target};
  });
  grid.addEventListener('pointermove', e => {
    if (drag?.id !== e.pointerId) return;
    if (!ghost) {
      if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 6) return;
      const i = Number(drag.target.dataset.slot);
      if (!set.picked.includes(i)) select(i);
      grid.setPointerCapture(e.pointerId);
      ghost = document.createElement('span');
      ghost.className = 'gd-sorter-ghost';
      const canvas = drag.target.querySelector('canvas');
      if (canvas?.dataset.ready) {
        const copy = document.createElement('canvas');
        copy.width = canvas.width;
        copy.height = canvas.height;
        copy.getContext('2d').drawImage(canvas, 0, 0);
        ghost.append(copy);
      }
      const label = document.createElement('b');
      label.textContent = set.picked.length === 1 ? 'Seite ' + (i + 1) : set.picked.length + ' Seiten';
      ghost.append(label);
      const dlg = grid.closest('dialog'),
        bounds = dlg.getBoundingClientRect();
      drag.left = bounds.left;
      drag.top = bounds.top;
      dlg.append(ghost);
      for (const slot of set.picked) grid.children[slot].classList.add('gd-sorter-lift');
    }
    drag.x = e.clientX;
    drag.y = e.clientY;
    position();
    e.preventDefault();
  });
  const end = e => {
    // Touch moves capture implicitly from the grip to the grid. Ignore the grip's bubbling loss.
    if (drag?.id !== e.pointerId || (e.type === 'lostpointercapture' && e.target !== grid)) return;
    const gap = drag.gap;
    if (ghost) {
      skip = true;
      setTimeout(() => {
        skip = false;
      }, 0);
    }
    stop();
    if (e.type === 'pointerup' && gap != null) move(gap);
  };
  for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) grid.addEventListener(name, end);
  grid.addEventListener('pointerleave', () => {
    if (!ghost) stop();
  });
  grid.addEventListener(
    'click',
    e => {
      if (skip) e.stopImmediatePropagation();
    },
    {capture: true}
  );
  grid.addEventListener('dragstart', e => e.preventDefault());
  grid.closest('dialog').addEventListener('close', stop, {once: true});
  return () => {
    if (!ghost) return false;
    stop();
    return true;
  };
}

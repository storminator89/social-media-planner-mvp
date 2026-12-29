import {safeArea} from '../workflows/design-formats.mjs';
import {findGroup, clamp, hits, selectionBox, outerBounds, containsPoint} from './layers.js';
import {gestureFor, previewTransform, enclosed, marquee} from './transforms.js';
import {inlineEditor} from './inline.js';
import {paint, loadFont} from './render.js';
import {small, btn, icon} from './ui.js';

const px = n => n + 'px';
const handles = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w', 'rotate']
  .map(
    k =>
      `<span data-handle="${k}" class="gd-handle gd-${k}" aria-hidden="true">${k === 'rotate' ? icon('rotate') : ''}</span>`
  )
  .join('');
export const surfaceHTML = `<div class="gd-viewer" tabindex="0" role="group" aria-label="Arbeitsfläche">
  <div class="gd-room"><div class="gd-paper">
    <canvas aria-label="Aktuelles Motiv"></canvas>
    <div class="gd-clip"><div class="gd-safe" hidden></div></div>
    <div class="gd-hover" hidden></div>
    <div class="gd-guides"></div>
    <div class="gd-selection" hidden>${handles}</div>
    <div class="gd-float" hidden></div>
    <div class="gd-measure" hidden></div>
  </div></div>
</div>`;

function place(el, box, k) {
  el.hidden = !box;
  if (!box) return;
  Object.assign(el.style, {
    width: px(box.w * k),
    height: px(box.h * k),
    left: px(box.x * k),
    top: px(box.y * k),
    transform: 'rotate(' + (box.angle || 0) + 'deg)'
  });
}
function quickButtons(s, cropping) {
  if (cropping) return btn('finish-crop', 'check', 'Fertig', 'gd-soft');
  if (s.locked) return btn('lock', 'unlock', 'Entsperren');
  const item = s.item;
  const slot = s.selected[0]?.id.match(/^(item\d)-/)?.[1];
  return [
    slot ? small('offer', 'tag', 'Angebot anpassen', slot) : '',
    item?.type === 'text' ? small('edit', 'edit', 'Text bearbeiten') : '',
    item?.type === 'photo' ? small('replace', 'image-plus', 'Foto ersetzen') : '',
    s.grouped
      ? small('ungroup', 'ungroup', 'Gruppe auflösen')
      : s.ids.length > 1
        ? small('group', 'group', 'Gruppieren')
        : '',
    small('lock', 'lock', 'Sperren'),
    small('duplicate', 'copy', 'Duplizieren'),
    small('remove', 'trash', 'Löschen'),
    small('tools', 'more', 'Weitere Aktionen')
  ].join('');
}

export function surface({s, root, pictures, notify, update, dispatch, selectionChange}) {
  const first = sel => root.querySelector(sel);
  const viewer = first('.gd-viewer'),
    paper = first('.gd-paper'),
    room = first('.gd-room'),
    canvas = first('.gd-paper canvas');
  const frame = first('.gd-selection'),
    hover = first('.gd-hover'),
    guides = first('.gd-guides'),
    safe = first('.gd-safe');
  const floating = first('.gd-float'),
    measure = first('.gd-measure');
  const edit = inlineEditor({s, anchor: first('.gd-clip'), canvas, notify, selectionChange});
  const controller = new AbortController();
  const listen = (el, name, fn, opts = {}) => el.addEventListener(name, fn, {...opts, signal: controller.signal});
  let scale = 1,
    manual = null,
    drag = null,
    ghost = null,
    grab = false,
    crop = null,
    showGuides = false,
    paintID,
    previous = '',
    lastTap,
    loading = 0;
  let touches = new Map(),
    pinch;
  const point = e => {
    const ref = paper.getBoundingClientRect();
    return {x: (e.clientX - ref.left) / scale, y: (e.clientY - ref.top) / scale};
  };
  const pageSize = () => Math.max(s.size.width, s.size.height);
  function visibility() {
    const area = safeArea(s.size);
    safe.classList.toggle('gd-circle', !!area.circle);
    place(
      safe,
      showGuides
        ? {
            x: area.x * s.size.width,
            y: area.y * s.size.height,
            w: area.w * s.size.width,
            h: area.h * s.size.height
          }
        : null,
      scale
    );
  }
  let fontPreview = null,
    previewToken = 0;
  function previewFont(font, all = false) {
    const token = ++previewToken;
    if (fontPreview) {
      fontPreview = null;
      schedule();
    }
    if (!font || s.item?.type !== 'text' || edit.active || s.locked || font === s.item.font) return;
    const {font: from, id} = s.item;
    loadFont(font).then(
      () => {
        if (token !== previewToken) return;
        fontPreview = {font, all, from, id};
        schedule();
      },
      () => {
        /* A click retries and presents the loading error. */
      }
    );
  }
  function draw() {
    paintID = null;
    const maxSide = clamp(pageSize() * scale * (window.devicePixelRatio || 1) * 1.5, 1024, 4096);
    let active = s.page;
    if (ghost?.items) {
      const changed = new Map(ghost.items.map(l => [l.id, l]));
      active = {...active, layers: s.layers.map(l => changed.get(l.id) ?? l)};
    } else if (fontPreview) {
      const {id, from, font, all} = fontPreview;
      active = {
        ...active,
        layers: s.layers.map(l =>
          l.type === 'text' && !l.locked && l.font === from && (all || l.id === id) ? {...l, font} : l
        )
      };
    }
    paint(canvas, active, s.size, pictures, {maxSide, omit: edit.active});
  }
  function schedule() {
    if (!paintID) paintID = requestAnimationFrame(draw);
  }
  function load() {
    const serial = ++loading;
    schedule();
    void pictures.page(s.page).then(
      () => {
        if (serial === loading) schedule();
      },
      error => {
        if (serial === loading) notify(error.message);
      }
    );
  }
  function redrawGuides(values = []) {
    guides.replaceChildren();
    for (const {axis, value} of values) {
      const line = document.createElement('span');
      line.className = 'gd-line-' + axis;
      line.style[axis === 'x' ? 'left' : 'top'] = px(value * scale);
      guides.append(line);
    }
  }
  function overlay() {
    hover.hidden = true;
    const items = ghost?.items || s.selected.filter(l => !l.hidden);
    const box = ghost?.marquee || selectionBox(items);
    const state = ghost?.marquee ? 'marquee' : edit.active ? 'edit' : s.locked ? 'lock' : crop ? 'crop' : 'select';
    place(frame, box, scale);
    frame.dataset.state = state;
    frame.classList.toggle('gd-small-x', !!box && box.w * scale < 56);
    frame.classList.toggle('gd-small-y', !!box && box.h * scale < 56);
    frame.dataset.busy = String(!!ghost);
    floating.hidden = !box || !!ghost || !!edit.active;
    if (!floating.hidden) {
      const next = quickButtons(s, !!crop);
      if (next !== previous) {
        floating.innerHTML = next;
        previous = next;
      }
      const b = outerBounds(box);
      const screen = viewer.getBoundingClientRect(),
        sheet = paper.getBoundingClientRect();
      const leftEdge = screen.left - sheet.left + 8,
        rightEdge = screen.right - sheet.left - floating.offsetWidth - 8;
      const topEdge = screen.top - sheet.top + 6,
        bottomEdge = screen.bottom - sheet.top - floating.offsetHeight - 6;
      const left = (b.x + b.w * 0.5) * scale - floating.offsetWidth * 0.5;
      const above = b.y * scale - floating.offsetHeight - 14;
      const below = (b.y + b.h) * scale + (s.locked || crop ? 14 : 52);
      const top = above >= topEdge || below > bottomEdge ? above : below;
      floating.style.left = px(clamp(left, leftEdge, rightEdge));
      floating.style.top = px(clamp(top, topEdge, bottomEdge));
    }
    measure.hidden = !ghost?.dimensions && ghost?.angle == null;
    if (!measure.hidden && box) {
      const b = outerBounds(box);
      measure.style.left = px((b.x + b.w / 2) * scale);
      measure.style.top = px((b.y + b.h) * scale + 12);
      measure.textContent =
        ghost.angle != null ? Math.round(ghost.angle) + '°' : Math.round(box.w) + ' × ' + Math.round(box.h);
    }
    redrawGuides(ghost?.guides);
  }
  function fit() {
    const w = viewer.clientWidth,
      h = viewer.clientHeight;
    if (w < 1 || h < 1) return;
    const padX = w > 600 ? 58 : 32,
      padY = h > 500 ? 52 : 32;
    const auto = clamp(Math.min((w - padX) / s.size.width, (h - padY) / s.size.height), 0.015, 2);
    scale = manual ?? auto;
    Object.assign(room.style, {
      width: px(Math.max(w, Math.ceil(s.size.width * scale + padX))),
      height: px(Math.max(h, Math.ceil(s.size.height * scale + padY)))
    });
    Object.assign(paper.style, {width: px(s.size.width * scale), height: px(s.size.height * scale)});
    const readout = first('[data-gd="fit"] span');
    if (readout) readout.textContent = Math.round(scale * 100) + ' %';
    const zoom = first('[data-zoom]');
    if (zoom) zoom.value = Math.round(scale * 100);
    visibility();
    overlay();
    edit.layout(scale);
    schedule();
  }
  function zoom(value, at) {
    const bounds = viewer.getBoundingClientRect();
    const x = at?.clientX ?? bounds.left + bounds.width / 2;
    const y = at?.clientY ?? bounds.top + bounds.height / 2;
    const local = point({clientX: x, clientY: y});
    manual = value === null ? null : clamp(value, 0.04, 4);
    fit();
    const origin = paper.getBoundingClientRect();
    viewer.scrollBy(origin.left + local.x * scale - x, origin.top + local.y * scale - y);
    overlay();
  }
  function stopText() {
    if (!edit.active) return false;
    edit.end();
    schedule();
    overlay();
    return true;
  }
  function startText(item) {
    if (item?.type !== 'text' || item.locked || item.hidden) return;
    stopText();
    crop = null;
    s.select([item.id]);
    edit.start(item, scale);
    overlay();
    draw();
  }
  function cropMode(enabled) {
    stopText();
    crop = enabled && s.item?.type === 'photo' && !s.locked ? s.item.id : null;
    paper.classList.toggle('gd-cropping', !!crop);
    overlay();
    update('crop');
  }
  function visualize() {
    previewFont();
    if (edit.active && edit.active !== s.item?.id) edit.end();
    if (crop && crop !== s.item?.id) crop = null;
    paper.classList.toggle('gd-cropping', !!crop);
    overlay();
    edit.layout(scale);
    schedule();
  }
  function cancel() {
    if (!drag && !pinch) return false;
    ghost = null;
    drag = null;
    pinch = null;
    viewer.classList.remove('gd-grabbing');
    overlay();
    schedule();
    return true;
  }
  function space(value) {
    grab = value;
    viewer.classList.toggle('gd-grab', value);
  }
  function pointerDown(e) {
    if (e.button > 1 || e.target.closest('button,.gd-inline')) return;
    if (e.pointerType === 'touch') {
      touches.set(e.pointerId, e);
      if (touches.size >= 2) {
        cancel();
        const [a, b] = [...touches.values()];
        pinch = {width: Math.max(1, Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)), scale};
        viewer.setPointerCapture(e.pointerId);
        return;
      }
    }
    if (drag || pinch) return;
    e.preventDefault();
    viewer.focus({preventScroll: true});
    viewer.setPointerCapture(e.pointerId);
    const from = point(e);
    const start = {pointer: e.pointerId, x: e.clientX, y: e.clientY, from};
    const handle = e.target.closest('[data-handle]')?.dataset.handle;
    if (grab || e.button === 1) {
      drag = {...start, kind: 'hand', left: viewer.scrollLeft, top: viewer.scrollTop};
      viewer.classList.add('gd-grabbing');
      return;
    }
    stopText();
    if (handle && s.ids.length && !s.locked) {
      drag = {...start, ...gestureFor(s, handle, from)};
      return;
    }
    const matches = paper.contains(e.target) ? hits(s.layers, from) : [];
    const item = e.altKey
      ? matches[(matches.findIndex(l => s.ids.includes(l.id)) + 1) % matches.length]
      : matches[0];
    if (crop && s.item && containsPoint(s.item, from)) {
      drag = {...start, ...gestureFor(s, 'crop', from, pictures.get(s.item.source))};
      return;
    }
    if (crop) cropMode(false);
    if (!item) {
      const initial = e.shiftKey ? s.ids : [];
      s.select(initial);
      drag = {...start, kind: 'box', initial};
      return;
    }
    const individual = e.metaKey || e.ctrlKey || e.altKey;
    const chosen = individual ? [item.id] : findGroup(s.layers, item).map(l => l.id);
    const already = s.ids.includes(item.id);
    if (e.shiftKey) {
      s.select(already ? s.ids.filter(k => !chosen.includes(k)) : [...s.ids, ...chosen]);
      return;
    }
    if (!already || individual) s.select(chosen);
    if (!s.locked)
      drag = {...start, ...gestureFor(s, 'move', from), clicked: item.id, drill: already && s.ids.length > 1};
  }
  function pointerMove(e) {
    if (touches.has(e.pointerId)) touches.set(e.pointerId, e);
    if (pinch && touches.size >= 2) {
      const [a, b] = [...touches.values()];
      const width = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
      zoom((pinch.scale * width) / pinch.width, {
        clientX: (a.clientX + b.clientX) / 2,
        clientY: (a.clientY + b.clientY) / 2
      });
      return;
    }
    if (!drag) {
      const inside = e.pointerType !== 'touch' && !e.buttons && !edit.active && !grab && e.target === canvas;
      const item = inside ? hits(s.layers, point(e))[0] : null;
      place(hover, item && !s.ids.includes(item.id) ? selectionBox(findGroup(s.layers, item)) : null, scale);
      canvas.classList.toggle('gd-move', !!item);
      return;
    }
    if (drag.pointer !== e.pointerId) return;
    const dx = e.clientX - drag.x,
      dy = e.clientY - drag.y;
    if (drag.kind === 'hand') {
      viewer.scrollTo(drag.left - dx, drag.top - dy);
      return;
    }
    const to = point(e);
    if (!ghost && Math.hypot(dx, dy) < (e.pointerType === 'touch' ? 6 : 3)) return;
    if (drag.kind === 'box') ghost = {marquee: marquee(drag.from, to)};
    else ghost = previewTransform(drag, to, e, s.size, scale);
    overlay();
    schedule();
  }
  function pointerUp(e) {
    touches.delete(e.pointerId);
    if (touches.size < 2) pinch = null;
    if (!drag || drag.pointer !== e.pointerId) return;
    const prior = drag,
      final = ghost;
    cancel();
    if (e.type !== 'pointerup') return;
    try {
      if (final?.items) {
        s.patch(item =>
          Object.assign(
            item,
            final.items.find(l => l.id === item.id)
          )
        );
      } else if (final?.marquee) {
        s.select([...prior.initial, ...enclosed(s.layers, final.marquee)]);
      } else if (prior.clicked) {
        const id = prior.clicked;
        const double =
          lastTap?.id === id &&
          performance.now() - lastTap.time < 395 &&
          Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) < 12;
        lastTap = double ? null : {id, x: e.clientX, y: e.clientY, time: performance.now()};
        const item = s.layers.find(l => l.id === id);
        if (double || prior.drill) s.select([id]);
        if (double && item.type === 'text') startText(item);
        if (double && item.type === 'photo') dispatch('crop');
      } else lastTap = null;
    } catch (error) {
      notify(error.message);
      visualize();
    }
  }
  listen(viewer, 'pointerdown', pointerDown);
  listen(viewer, 'pointermove', pointerMove);
  for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) listen(viewer, name, pointerUp);
  listen(viewer, 'pointerleave', () => {
    hover.hidden = true;
  });
  listen(
    viewer,
    'scroll',
    () => {
      if (!drag) overlay();
    },
    {passive: true}
  );
  listen(
    viewer,
    'wheel',
    e => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        zoom(scale * Math.exp(-e.deltaY * 0.004), e);
      }
    },
    {passive: false}
  );
  listen(viewer, 'contextmenu', e => {
    if (e.target.closest('.gd-inline')) return;
    e.preventDefault();
    const item = hits(s.layers, point(e))[0];
    if (item && !s.ids.includes(item.id)) s.select(findGroup(s.layers, item).map(l => l.id));
    if (item) dispatch('tools');
  });
  listen(viewer, 'dblclick', e => {
    if (!e.target.closest('.gd-inline')) e.preventDefault();
  });
  listen(window, 'blur', () => {
    cancel();
    space(false);
    touches.clear();
  });
  const observer = new ResizeObserver(fit);
  observer.observe(viewer);
  fit();
  return {
    fit,
    zoom,
    load,
    visualize,
    edit,
    stopText,
    startText,
    space,
    cropMode,
    cancel,
    point,
    previewFont,
    focus() {
      viewer.focus({preventScroll: true});
    },
    toggleSafe() {
      showGuides = !showGuides;
      visibility();
      return showGuides;
    },
    get scale() {
      return scale;
    },
    get safe() {
      return showGuides;
    },
    get crop() {
      return crop;
    },
    get busy() {
      return !!(drag || pinch);
    },
    close() {
      loading++;
      previewToken++;
      observer.disconnect();
      controller.abort();
      edit.close();
      cancelAnimationFrame(paintID);
    }
  };
}

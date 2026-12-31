import {canvasSelection} from './canvas-options.js';
import {drawFillAxis, gradientsFor, previewAxis} from './gradient-handles.js';
import {assignFill} from './gradients.js';
import {drawControls, moveControl} from './stroke-nodes.js';
import {startStroke} from './stroke-input.js';
import {createRulers} from './rulers.js';
import {gapMarks} from './ruler-paint.js';
import {safeArea} from '../workflows/design-formats.mjs';
import {findGroup, clamp, hits, selectionBox, outerBounds, containsPoint, radians} from './layers.js';
import {gestureFor, previewTransform, enclosed, marquee} from './transforms.js';
import {inlineEditor} from './inline.js';
import {paint, loadFont} from './render.js';
import {small, btn, icon} from './ui.js';
import {replaceFont} from './typography.js';
import {typefaces, partial, atStyle, formatRange} from './text.js';
import {applyStyle} from './styling.js';
import {cropPreview, sourceBox} from './photo-paint.js';
import {zoomPhoto} from './photo-geometry.js';
import {replaceSource} from './offers.js';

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
    <canvas class="gd-crop-preview" hidden aria-hidden="true"></canvas>
    <canvas class="gd-draw-canvas" hidden aria-hidden="true"></canvas>
    <div class="gd-nib" hidden aria-hidden="true"></div>
    <div class="gd-clip"><div class="gd-safe" hidden></div></div>
    <div class="gd-hover" hidden></div>
    <div class="gd-drop-target" hidden><span>Foto ersetzen</span></div>
    <div class="gd-guides"></div>
    <div class="gd-stroke-nodes"></div>
    <div class="gd-grad-axis" hidden></div>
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
    item?.type === 'chart'
      ? small('edit-chart', item.chart === 'table' ? 'table' : 'chart', 'Daten bearbeiten')
      : '',
    item?.type === 'qr' ? small('edit-qr', 'qr', 'QR-Code bearbeiten') : '',
    item?.type === 'text' ? small('edit', 'edit', 'Text bearbeiten') : '',
    item?.type === 'photo' ? small('replace', 'image-plus', 'Foto ersetzen') : '',
    item?.type === 'blank'
      ? small('panel', 'layers', 'Ebene füllen', 'layers')
      : item
        ? small('paint-style', 'brush', 'Stil übertragen')
        : '',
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
// Keep rotation reachable at a page edge. A rotated item's local bottom
// can be anywhere on screen, so test the transformed handle positions.
export function turnHandle(box, scale, area, bar) {
  const c = Math.cos(radians(box.angle || 0)),
    d = Math.sin(radians(box.angle || 0));
  const w = (box.w * scale) / 2,
    h = (box.h * scale) / 2;
  const px = box.x * scale + w,
    py = box.y * scale + h;
  const fits = ([, u, v]) => {
    const x = px + u * c - v * d,
      y = py + v * c + u * d;
    return (
      x > area.left + 16 &&
      x < area.right - 16 &&
      y > area.top + 16 &&
      y < area.bottom - 16 &&
      (x < bar.x - 19 || x > bar.x + bar.w + 19 || y < bar.y - 19 || y > bar.y + bar.h + 19)
    );
  };
  return (
    [
      ['bottom', 0, h + 28],
      ['right', w + 28, 0],
      ['left', -w - 28, 0],
      ['top', 0, -h - 28],
      ['inner', 0, h - 31]
    ].find(fits)?.[0] || 'bottom'
  );
}

export function surface({s, root, pictures, notify, update, dispatch, selectionChange}) {
  const first = sel => root.querySelector(sel);
  const viewer = first('.gd-viewer'),
    paper = first('.gd-paper'),
    room = first('.gd-room'),
    canvas = first('.gd-paper canvas');
  const frame = first('.gd-selection'),
    cropCanvas = first('.gd-crop-preview'),
    drawingCanvas = first('.gd-draw-canvas'),
    controls = first('.gd-stroke-nodes'),
    gradAxis = first('.gd-grad-axis'),
    nib = first('.gd-nib'),
    dropFrame = first('.gd-drop-target'),
    hover = first('.gd-hover'),
    guides = first('.gd-guides'),
    safe = first('.gd-safe');
  const floating = first('.gd-float'),
    measure = first('.gd-measure');
  const edit = inlineEditor({s, anchor: first('.gd-clip'), canvas, notify, selectionChange});
  const controller = new AbortController();
  const listen = (el, name, fn, opts = {}) =>
    el.addEventListener(name, fn, {...opts, signal: controller.signal});
  let scale = 1,
    manual = null,
    drag = null,
    brush = null,
    drawing = null,
    editingNodes = false,
    editingFill = false,
    ghost = null,
    grab = false,
    crop = null,
    hoverLayer = null,
    drop = null,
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
  const rulers = createRulers({
    s,
    viewer,
    paper,
    signal: controller.signal,
    notify,
    scale: () => scale,
    busy: () => !!(drag || pinch || crop),
    stopText,
    dispatch
  });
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
      edit.preview(false);
      schedule();
    }
    if (!font || s.item?.type !== 'text' || s.locked) return;
    const {id} = s.item;
    const range = edit.range;
    const from = partial(s.item, range) ? atStyle(s.item, range.from, 'font') : s.item.font;
    if (font === from) return;
    loadFont(font).then(
      () => {
        if (token !== previewToken) return;
        fontPreview = {font, all, from, id, range};
        edit.preview(true);
        schedule();
      },
      () => {
        /* A click retries and presents the loading error. */
      }
    );
  }
  let pagePreview = null;
  function previewPage(page = null) {
    if (pagePreview === page) return;
    pagePreview = page;
    schedule();
  }
  function draw() {
    paintID = null;
    const maxSide = clamp(pageSize() * scale * (window.devicePixelRatio || 1) * 1.5, 1024, 4096);
    let active = pagePreview || s.page;
    if (ghost?.gradient && !ghost.items) active = {...active, gradient: ghost.gradient};
    if (drag?.ink?.removed)
      active = {...active, layers: active.layers.filter(l => !drag.ink.removed.has(l.id))};
    const draft = crop && (ghost?.items?.[0] || crop.draft);
    cropPreview(cropCanvas, viewer, paper, draft, draft && pictures.get(draft.source), scale);
    if (draft) {
      paint(canvas, active, s.size, pictures, {maxSide, omit: draft.id});
      return;
    }
    if (drop?.source || hoverLayer) {
      const item = drop?.source ? drop : hoverLayer;
      active = {...active, layers: s.layers.map(l => (l.id === item.id ? item : l))};
    } else if (ghost?.items) {
      const changed = new Map(ghost.items.map(l => [l.id, l]));
      active = {...active, layers: s.layers.map(l => changed.get(l.id) ?? l)};
    } else if (fontPreview) {
      const {id, from, font, all, range} = fontPreview;
      active = {
        ...active,
        layers: s.layers.map(l => {
          if (l.type !== 'text' || l.locked || !(all || l.id === id) || !typefaces(l).includes(from))
            return l;
          const copy = structuredClone(l);
          if (all) replaceFont(copy, from, font);
          else formatRange(copy, 'font', font, range?.from, range?.to);
          return copy;
        })
      };
    }
    paint(canvas, active, s.size, pictures, {maxSide, omit: fontPreview ? undefined : edit.active});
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
    for (const g of values) {
      if (g.gaps) {
        gapMarks(guides, g, scale);
        continue;
      }
      const {axis, value} = g;
      const line = document.createElement('span');
      line.className = 'gd-line-' + axis;
      line.style[axis === 'x' ? 'left' : 'top'] = px(value * scale);
      guides.append(line);
    }
  }
  function overlay() {
    hover.hidden = true;
    const items = ghost?.items || (crop ? [crop.draft] : s.selected.filter(l => !l.hidden));
    const selectedNode =
      editingNodes && !s.locked && items.length === 1 && items[0].shape === 'ink' ? items[0] : null;
    drawControls(controls, selectedNode, scale);
    const axis = editingFill && !edit.active && !crop && !drop ? gradientsFor(s) : null;
    if (axis && ghost?.gradient) axis.fill = ghost.gradient;
    drawFillAxis(gradAxis, axis, scale);
    const box = drawing || selectedNode || axis ? null : ghost?.marquee || selectionBox(items);
    const state = ghost?.marquee
      ? 'marquee'
      : edit.active
        ? 'edit'
        : s.locked
          ? 'lock'
          : crop
            ? 'crop'
            : 'select';
    place(frame, box, scale);
    frame.dataset.state = state;
    frame.classList.toggle('gd-selection-empty', s.item?.type === 'blank');
    frame.classList.toggle('gd-small-x', !!box && box.w * scale < 56);
    frame.classList.toggle('gd-small-y', !!box && box.h * scale < 56);
    frame.dataset.busy = String(!!ghost);
    floating.hidden = !box || !!ghost || !!edit.active || !!crop || !!drop;
    frame.hidden ||= !!drop;
    place(dropFrame, drop, scale);
    if (!floating.hidden) {
      const next = brush
        ? btn('end-brush', 'brush', 'Stil übertragen · Abbrechen', 'gd-primary')
        : quickButtons(s, !!crop);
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
      if (state === 'select')
        frame.dataset.turn = turnHandle(
          box,
          scale,
          {
            left: screen.left - sheet.left,
            right: screen.right - sheet.left,
            top: screen.top - sheet.top,
            bottom: screen.bottom - sheet.top
          },
          {
            x: clamp(left, leftEdge, rightEdge),
            y: clamp(top, topEdge, bottomEdge),
            w: floating.offsetWidth,
            h: floating.offsetHeight
          }
        );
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
    // Measure the stable viewport, never the scrollbars created by the last
    // frame. On fractional desktop zoom they could alternately add/remove
    // enough space to trigger ResizeObserver on every frame.
    viewer.classList.toggle('gd-fitted', manual === null);
    const {width: w, height: h} = viewer.getBoundingClientRect();
    if (w < 1 || h < 1) return;
    const padX = w > 600 ? 58 : rulers.visible ? 50 : 32,
      padY = h > 500 ? 52 : rulers.visible ? 50 : 32;
    const auto = clamp(Math.min((w - padX) / s.size.width, (h - padY) / s.size.height), 0.015, 2);
    scale = manual ?? auto;
    Object.assign(room.style, {
      width: manual === null ? '100%' : px(s.size.width * scale + padX),
      height: manual === null ? '100%' : px(s.size.height * scale + padY)
    });
    Object.assign(paper.style, {width: px(s.size.width * scale), height: px(s.size.height * scale)});
    const readout = first('[data-gd="fit"] span');
    if (readout) readout.textContent = Math.round(scale * 100) + ' %';
    const zoom = first('[data-zoom]');
    if (zoom) zoom.value = Math.round(scale * 100);
    visibility();
    rulers.display();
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
    previewFont();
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
  function cropMode(enabled, apply = false) {
    stopText();
    const previous = crop;
    crop = enabled && s.item?.type === 'photo' && !s.locked ? {base: s.item, draft: {...s.item}} : null;
    if (!crop && apply && previous && previous.base === s.item && !s.locked) s.patch(previous.draft);
    paper.classList.toggle('gd-cropping', !!crop);
    overlay();
    schedule();
    update('crop');
  }
  function adjustCrop(values, redraw = false) {
    if (!crop) return;
    Object.assign(crop.draft, values);
    for (const input of root.querySelectorAll('[data-crop-range]')) {
      const value = Number(crop.draft[input.dataset.range] || 0);
      input.value = String(Math.round(value * Number(input.dataset.scale)));
      input.closest('label').querySelector('output').textContent = input.value + input.dataset.unit;
    }
    if (redraw) update('crop');
    overlay();
    schedule();
  }
  function layerPreview(item) {
    if (hoverLayer === item) return;
    hoverLayer = item || null;
    schedule();
  }
  function styleBrush(style) {
    brush = style;
    viewer.classList.toggle('gd-painting', !!brush);
    layerPreview(null);
    overlay();
  }
  function dropPreview(item, source) {
    if (item && drop?.id === item.id && (!source || drop.source === source)) return;
    if (!item && !drop) return;
    drop = item ? {...item} : null;
    if (drop && source && pictures.get(source)) replaceSource(drop, source);
    overlay();
    schedule();
  }
  function visualize() {
    rulers.refresh();
    previewFont();
    if (edit.active && edit.active !== s.item?.id) edit.end();
    if (crop && (crop.base !== s.item || s.locked)) crop = null;
    hoverLayer = drop = pagePreview = null;
    paper.classList.toggle('gd-cropping', !!crop);
    overlay();
    edit.layout(scale);
    schedule();
  }
  function cancel() {
    if (rulers.cancel()) return true;
    if (brush) {
      styleBrush(null);
      return true;
    }
    if (!drag && !pinch) return false;
    drag?.ink?.clear();
    nib.hidden = true;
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
  function editGradient(value) {
    if (editingFill === value) return;
    if (drag?.kind === 'gradient') cancel();
    editingFill = value;
    overlay();
  }
  function editNodes(value) {
    if (value === editingNodes) return;
    editingNodes = value;
    overlay();
  }
  function drawingMode(value = null) {
    if (drawing === value) return;
    if (drag?.ink) cancel();
    drawing = value;
    viewer.classList.toggle('gd-drawing', !!drawing);
    nib.hidden = true;
    overlay();
  }
  function showTip(e) {
    if (!drawing || grab || e.pointerType === 'touch' || pinch || (e.target !== canvas && !drag?.ink)) {
      nib.hidden = true;
      return;
    }
    const p = point(e);
    const erase = drawing.brush === 'erase';
    const width = erase ? 20 : Math.max(3, scale * drawing.width);
    nib.hidden = p.x < 0 || p.y < 0 || p.x > s.size.width || p.y > s.size.height;
    nib.style.left = px(p.x * scale);
    nib.style.top = px(p.y * scale);
    nib.style.width = nib.style.height = px(width);
    nib.style.backgroundColor = erase ? '#ffffff66' : drawing.color + '88';
  }
  function pointerDown(e) {
    if (rulers.busy) return;
    const node = e.target.closest('[data-ink-point]');
    const gradHandle = e.target.closest('[data-grad-point]');
    if (e.button > 1 || (!node && !gradHandle && e.target.closest('button,.gd-inline'))) return;
    if (e.pointerType === 'touch') {
      touches.set(e.pointerId, e);
      if (touches.size >= 2) {
        cancel();
        const [a, b] = [...touches.values()];
        pinch = {
          width: Math.max(1, Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)),
          scale,
          item: crop ? {...crop.draft} : null,
          at: point({clientX: (a.clientX + b.clientX) / 2, clientY: (a.clientY + b.clientY) / 2})
        };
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
    if (brush) {
      const item = paper.contains(e.target) && hits(s.layers, from)[0];
      if (!item) {
        styleBrush(null);
        return;
      }
      if (item.type !== brush.type) {
        notify({text: 'Wähle einen Text.', photo: 'Wähle ein Foto.', shape: 'Wähle eine Form.'}[brush.type]);
        return;
      }
      const style = brush;
      if (!e.shiftKey) styleBrush(null);
      s.change(() => applyStyle(item, style), {select: [item.id]});
      return;
    }
    if (grab || e.button === 1) {
      drag = {...start, kind: 'hand', left: viewer.scrollLeft, top: viewer.scrollTop};
      viewer.classList.add('gd-grabbing');
      return;
    }
    stopText();
    if (crop) {
      const item = crop.draft;
      if (handle || containsPoint({...item, frame: 'rect', radius: 0}, from)) {
        const gesture = gestureFor(s, handle ? 'cropZoom' : 'crop', from, pictures.get(item.source));
        drag = {...start, ...gesture, items: [{...item}]};
      } else cropMode(false, true);
      return;
    }
    if (drawing) {
      if (!paper.contains(e.target)) return;
      try {
        lastTap = null;
        drag = {...start, kind: 'ink', ink: startStroke(s, from, drawing, scale, drawingCanvas, schedule)};
        showTip(e);
      } catch (error) {
        notify(error.message);
      }
      return;
    }
    if (gradHandle && editingFill) {
      const active = gradientsFor(s);
      if (active) {
        drag = {...start, kind: 'gradient', ...active, index: Number(gradHandle.dataset.gradPoint)};
        lastTap = null;
      }
      return;
    }
    if (node && editingNodes && s.item?.shape === 'ink' && !s.locked) {
      drag = {...start, kind: 'node', item: s.item, index: Number(node.dataset.inkPoint)};
      return;
    }
    if (handle && s.ids.length && !s.locked) {
      drag = {...start, ...gestureFor(s, handle, from)};
      return;
    }
    const matches = paper.contains(e.target) ? hits(s.layers, from) : [];
    const item = e.altKey
      ? matches[(matches.findIndex(l => s.ids.includes(l.id)) + 1) % matches.length]
      : matches[0];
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
      if (crop && pinch.item) {
        const img = pictures.get(pinch.item.source);
        if (img)
          adjustCrop(
            zoomPhoto(
              pinch.item,
              sourceBox(img, pinch.item.source),
              (pinch.item.zoom * width) / pinch.width,
              pinch.at
            )
          );
        return;
      }
      zoom((pinch.scale * width) / pinch.width, {
        clientX: (a.clientX + b.clientX) / 2,
        clientY: (a.clientY + b.clientY) / 2
      });
      return;
    }
    if (drawing) {
      showTip(e);
      if (!drag) return;
      if (drag.ink) {
        if (drag.pointer === e.pointerId) {
          for (const sample of e.getCoalescedEvents?.() || []) drag.ink.move(point(sample), e.shiftKey);
          drag.ink.move(point(e), e.shiftKey);
        }
        return;
      }
    }
    if (!drag) {
      const inside =
        !crop && e.pointerType !== 'touch' && !e.buttons && !edit.active && !grab && e.target === canvas;
      const item = inside ? hits(s.layers, point(e))[0] : null;
      if (brush) {
        if (item?.type === brush.type) {
          const sample = {...item};
          applyStyle(sample, brush);
          layerPreview(sample);
        } else layerPreview(null);
      }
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
    if (drag.kind === 'gradient') ghost = previewAxis(drag, to);
    else if (drag.kind === 'node')
      ghost = {items: [moveControl(drag.item, drag.index, to.x - drag.from.x, to.y - drag.from.y)]};
    else if (drag.kind === 'box') ghost = {marquee: marquee(drag.from, to)};
    else ghost = previewTransform(drag, to, e, s.size, scale, rulers.coords());
    overlay();
    schedule();
  }
  function pointerUp(e) {
    touches.delete(e.pointerId);
    if (touches.size < 2) pinch = null;
    if (!drag || drag.pointer !== e.pointerId) return;
    const prior = drag,
      final = ghost;
    if (prior.ink && e.type === 'pointerup') prior.ink.move(point(e), e.shiftKey);
    cancel();
    if (e.type !== 'pointerup') return;
    try {
      if (prior.ink) return prior.ink.finish();
      if (prior.kind === 'gradient') {
        if (final?.gradient && (s.item || s.page) === prior.layer && !s.locked)
          s.change(() => assignFill(prior.layer, final.gradient));
        return;
      }
      if (crop && final?.items) {
        adjustCrop(final.items[0]);
      } else if (final?.items) {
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
        if (double && item.type === 'chart' && !item.locked) dispatch('edit-chart');
        if (double && item.type === 'qr' && !item.locked) dispatch('edit-qr');
        if (double && item.shape === 'ink' && !item.locked) dispatch('edit-stroke');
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
    nib.hidden = true;
    hover.hidden = true;
    if (brush) layerPreview(null);
  });
  listen(
    viewer,
    'scroll',
    () => {
      if (!drag) overlay();
      rulers.refresh();
      if (crop) schedule();
    },
    {passive: true}
  );
  listen(
    viewer,
    'wheel',
    e => {
      if (crop && !e.ctrlKey && !e.metaKey) {
        const img = pictures.get(crop.draft.source);
        if (!img) return;
        e.preventDefault();
        const item = crop.draft;
        adjustCrop(
          zoomPhoto(item, sourceBox(img, item.source), item.zoom * Math.exp(-e.deltaY * 0.002), point(e))
        );
        return;
      }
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
    if (drawing || editingNodes || crop || pinch || ghost || rulers.busy || e.target.closest('button'))
      return;
    if (drag || brush) cancel();
    stopText();
    lastTap = null;
    const ids = paper.contains(e.target) ? canvasSelection(s, point(e)) : [];
    if (ids.length !== s.ids.length || ids.some((id, i) => s.ids[i] !== id)) s.select(ids);
    dispatch('tools', '', e);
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
  observer.observe(viewer, {box: 'border-box'});
  fit();
  return {
    rulers,
    fit,
    zoom,
    load,
    visualize,
    edit,
    stopText,
    startText,
    space,
    cropMode,
    adjustCrop,
    layerPreview,
    styleBrush,
    get painting() {
      return !!brush;
    },
    dropPreview,
    previewOutline(item) {
      place(hover, item ? selectionBox([item]) : null, scale);
    },
    cancel,
    point,
    editNodes,
    editGradient,
    drawingMode,
    get drawing() {
      return drawing;
    },
    previewPage,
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
      return crop?.draft;
    },
    get cropBase() {
      return crop?.base;
    },
    get busy() {
      return !!(drag || pinch || rulers.busy);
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

import {isSavedImage} from '../saved-images.js';
import {btn, esc, icon, popup, small, tabs} from './ui.js';
import {canFill, photoFill, attachPhotoFill, panFill, patternSource, imageSource} from './photo-fill.js';
import {imageDirectory} from './series-fields.js';
import {chooseSeriesImage} from './series-images.js';
import {thumbnails} from './thumbnails.js';
import {isProduct, previewArt} from './photos.js';
import {paint} from './render.js';
import {clamp, radians} from './layers.js';

const defaults = ['coast', 'cosmos', 'alley', 'gelato', 'fireworks', 'foliage'].map(id => 'art:' + id);
function chosen(page, images, item) {
  const onPage = page.layers
    .filter(l => !l.hidden && l.opacity)
    .map(imageSource)
    .filter(Boolean);
  const stock = onPage.filter(x => x.startsWith('media:') || !isProduct(x.slice(4)));
  const own = images.entries
    .filter(x => x.source.startsWith('media:'))
    .slice(0, 2)
    .map(x => x.source);
  return [...new Set([item.photoFill?.source, ...stock, ...own, ...defaults].filter(Boolean))].slice(0, 6);
}
function picker(images, options) {
  return options
    .map(source => {
      const title = esc(images.name(source) || 'Foto');
      return `<button type="button" class="gd-pic" title="${title}" aria-label="${title}" data-gd="pick-fill" data-value="${esc(source)}">
   <canvas data-art="${esc(source)}" aria-hidden="true"></canvas></button>`;
    })
    .join('');
}
function layout() {
  return `<div class="gd-fill-workspace">
  <div class="gd-fill-view">
   <div class="gd-mode-row">${tabs(
     [
       ['item', 'Detail', 'search'],
       ['page', 'Im Design', 'design']
     ],
     'item',
     'fill-view'
   )}</div>
   <div class="gd-fill-stage"><canvas data-ink-photo tabindex="0" aria-label="Foto im Ausschnitt verschieben. Mit Pfeiltasten oder durch Ziehen."></canvas></div>
  </div>
  <div class="gd-fill-form">
   <div class="gd-pictures"></div>
   ${btn('browse-fill', 'image-plus', 'Foto auswählen', 'gd-outline')}
   <label class="gd-slider"><span>Zoom<output></output></span>
   <input type="range" min="100" max="600" step="1" value="100" data-fill-scale aria-label="Fotozoom in Prozent"></label>
   <div class="gd-row">${btn('flip-fill', 'flip', 'Spiegeln', 'gd-soft')}${small('reset-fill', 'undo', 'Ausschnitt zurücksetzen')}</div>
  </div>
 </div>
 <footer class="gd-pop-foot"><small role="status"></small>${btn('dismiss', '', 'Abbrechen')}${btn('apply-fill', 'check', 'Übernehmen', 'gd-primary', '', 'disabled')}</footer>`;
}
export function fillDialog(ctx) {
  const {root, s, pictures, host} = ctx;
  const {page, item} = s;
  if (!canFill(item)) return;
  const images = imageDirectory(s.data, host.images().filter(isSavedImage));
  const choices = chosen(page, images, item);
  const modal = popup(root, 'Fotofüllung', layout(), 'gd-fill-modal');
  const q = sel => modal.querySelector(sel);
  const area = q('[data-ink-photo]'),
    slider = q('[data-fill-scale]'),
    status = q('[role=status]'),
    apply = q('[data-gd=apply-fill]');
  const thumbs = thumbnails(pictures, modal);
  let temp = {...(item.photoFill || photoFill(choices[0]))},
    mode = 'item',
    image,
    token = 0,
    drag,
    frame;
  function options() {
    thumbs.clear();
    const container = q('.gd-pictures');
    container.innerHTML = picker(images, choices);
    previewArt(container, thumbs);
  }
  function error(message) {
    status.textContent = message;
    status.classList.add('gd-batch-error');
    apply.disabled = true;
  }
  function render() {
    if (!modal.open || !image) return;
    const clone = {...item};
    attachPhotoFill(clone, temp);
    const focus = mode === 'item';
    const data = focus
      ? {background: 'transparent', layers: [{...clone, x: 0, y: 0, angle: 0, opacity: 1, blend: 'normal'}]}
      : {...page, layers: page.layers.map(l => (l === item ? clone : l))};
    const dim = focus ? {width: item.w, height: item.h} : s.size;
    const scale = focus ? Math.max(1, 930 / Math.max(dim.width, dim.height)) : 1;
    const view =
      focus && scale > 1
        ? {
            ...data,
            layers: [
              {
                ...data.layers[0],
                w: item.w * scale,
                h: item.h * scale,
                ...(item.type === 'text' ? {size: item.size * scale} : {})
              }
            ]
          }
        : data;
    const missing = paint(area, view, {width: dim.width * scale, height: dim.height * scale}, pictures, {
      maxSide: 1200
    });
    if (missing.size) {
      error('Ein Foto ist nicht verfügbar.');
      return;
    }
    area.dataset.ready = 'true';
    slider.value = String(Math.round(temp.zoom * 100));
    q('output').textContent = slider.value + ' %';
    q('[data-gd=flip-fill]').setAttribute('aria-pressed', String(temp.flip));
    for (const b of modal.querySelectorAll('[data-gd=pick-fill]'))
      b.setAttribute('aria-pressed', String(b.dataset.value === temp.source));
    status.classList.remove('gd-batch-error');
    status.textContent = 'Foto zum Verschieben ziehen';
    apply.disabled = false;
  }
  function update() {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      try {
        render();
      } catch (e) {
        error(e.message);
      }
    });
  }
  async function load(source, keep = false) {
    const stamp = ++token;
    apply.disabled = true;
    image = null;
    drag = null;
    delete area.dataset.ready;
    status.textContent = 'Foto wird geladen …';
    try {
      const [asset] = await Promise.all([
        pictures.load(source),
        pictures.page({layers: [{...item, photoFill: undefined}]})
      ]);
      if (!modal.open || stamp !== token) return;
      if (!keep) temp = photoFill(source);
      image = patternSource(temp, asset);
      if (!choices.includes(source)) {
        choices.unshift(source);
        choices.length = Math.min(6, choices.length);
        options();
      }
      render();
    } catch (e) {
      if (stamp === token) error(e.message);
    }
  }
  function zoom(z) {
    if (!image) return;
    temp.zoom = Math.round(clamp(z, 1, 6) * 100) / 100;
    update();
  }
  function shift(base, dx, dy) {
    if (!image) return;
    const box = area.getBoundingClientRect();
    const detail = mode === 'item';
    const x = (dx * (detail ? item.w : s.size.width)) / box.width,
      y = (dy * (detail ? item.h : s.size.height)) / box.height;
    const r = detail ? 0 : radians(-item.angle);
    temp = panFill(item, base, image, x * Math.cos(r) - y * Math.sin(r), x * Math.sin(r) + y * Math.cos(r));
    update();
  }
  area.onpointerdown = e => {
    if (!image || e.button !== 0 || drag) return;
    area.setPointerCapture(e.pointerId);
    drag = {id: e.pointerId, x: e.clientX, y: e.clientY, before: {...temp}};
    area.focus({preventScroll: true});
  };
  area.onpointermove = e => {
    if (drag?.id === e.pointerId) shift(drag.before, e.clientX - drag.x, e.clientY - drag.y);
  };
  area.onpointerup = e => {
    if (drag?.id !== e.pointerId) return;
    shift(drag.before, e.clientX - drag.x, e.clientY - drag.y);
    drag = null;
  };
  area.onpointercancel = area.onlostpointercapture = () => {
    if (drag) {
      temp = drag.before;
      drag = null;
      update();
    }
  };
  area.onwheel = e => {
    e.preventDefault();
    zoom(temp.zoom * Math.exp(-e.deltaY * 0.002));
  };
  area.onkeydown = e => {
    const a = {ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1]}[e.key];
    const distance = e.shiftKey ? 16 : 2;
    if (a) {
      e.preventDefault();
      shift(temp, a[0] * distance, a[1] * distance);
    }
    if (['+', '=', '-'].includes(e.key)) {
      e.preventDefault();
      zoom(temp.zoom + (e.key === '-' ? -0.1 : 0.1));
    }
  };
  slider.oninput = () => zoom(slider.valueAsNumber / 100);
  modal.onclick = e => {
    const button = e.target.closest('button');
    if (!button) return;
    const {gd: key, value} = button.dataset;
    if (key === 'fill-view') {
      mode = value;
      for (const b of modal.querySelectorAll('[data-gd=fill-view]'))
        b.setAttribute('aria-pressed', String(button === b));
      update();
      return;
    }
    if (key === 'pick-fill') {
      void load(value);
      return;
    }
    if (key === 'browse-fill') {
      chooseSeriesImage(
        ctx,
        modal,
        images,
        0,
        null,
        source => {
          if (source) void load(source);
        },
        'Foto auswählen'
      );
      return;
    }
    if (!image) return;
    if (key === 'flip-fill') {
      temp.flip = !temp.flip;
      update();
    }
    if (key === 'reset-fill') {
      temp = photoFill(temp.source);
      update();
    }
    if (key === 'apply-fill' && item === s.item && s.page === page && !apply.disabled) {
      try {
        s.patch(l => attachPhotoFill(l, temp));
        modal.close();
      } catch (e) {
        error(e.message);
      }
    }
  };
  modal.addEventListener(
    'close',
    () => {
      token++;
      cancelAnimationFrame(frame);
      thumbs.clear();
      area.width = area.height = 1;
    },
    {once: true}
  );
  options();
  void load(temp.source, true);
}

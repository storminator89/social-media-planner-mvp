import {fieldLayer, fillField} from '../workflows/design-model.mjs';
import {subjectRegion} from './series-subject.js';
import {hits} from './layers.js';
import {paint} from './render.js';
import {esc, icon} from './ui.js';
import {photoRepair} from './series-ui.js';

export function seriesPreview({s, pictures}, modal, {choose, fields, noun = 'Zeile'}) {
  const frame = modal.querySelector('.gd-batch-frame'),
    box = frame.firstElementChild;
  const canvas = box.querySelector('canvas'),
    outline = box.querySelector('i');
  const strip = modal.querySelector('.gd-batch-thumbs');
  const repair = document.createElement('div');
  const ids = new Set(fields.map(f => f.id));
  const subject = fields.find(f => f.subject);
  let region;
  const {size} = s;
  let page,
    serial = 0;
  frame.append(repair);
  repair.className = 'gd-batch-issue';
  const fit = () => {
    const scale = Math.min(frame.clientWidth / size.width, frame.clientHeight / size.height);
    box.style.width = scale * size.width + 'px';
    box.style.height = scale * size.height + 'px';
  };
  const resize = new ResizeObserver(fit);
  resize.observe(frame);
  modal.addEventListener(
    'close',
    () => {
      serial++;
      resize.disconnect();
      pictures.trim(s.data.pages);
    },
    {once: true}
  );
  function highlight(id) {
    const item =
      subject && id === subject.id ? region?.bounds : page?.layers.find(l => l.id === fieldLayer(id));
    outline.hidden = !item;
    if (!item) return;
    Object.assign(outline.style, {
      left: (100 * item.x) / size.width + '%',
      top: (100 * item.y) / size.height + '%',
      width: (100 * item.w) / size.width + '%',
      height: (100 * item.h) / size.height + '%',
      transform: 'rotate(' + item.angle + 'deg)'
    });
  }
  function find(event) {
    if (!page || !modal.hasAttribute('data-loaded')) return;
    const r = canvas.getBoundingClientRect();
    const point = {
      x: ((event.clientX - r.left) * size.width) / r.width,
      y: ((event.clientY - r.top) * size.height) / r.height
    };
    for (const layer of hits(page.layers, point)) {
      if (region?.items.includes(layer)) return subject.id;
      if (ids.has(layer.id)) return layer.id;
      if (ids.has(fillField(layer.id))) return fillField(layer.id);
    }
  }
  canvas.onpointermove = event => {
    if (event.pointerType === 'mouse') highlight(find(event));
  };
  canvas.onpointerleave = () => highlight();
  canvas.onclick = event => {
    const id = find(event);
    if (id) choose(id);
  };
  function preview(result) {
    page = result.page;
    region = subject && page ? subjectRegion(page) : null;
    box.hidden = !page;
    repair.hidden = !!page;
    highlight();
    if (!page) {
      repair.innerHTML = result.error.photo
        ? photoRepair(result.error)
        : `<p>${icon('alert')}${esc(result.error.message)}</p>`;
      return;
    }
    repair.replaceChildren();
    fit();
    paint(canvas, page, size, pictures, {maxSide: 900});
  }
  function focus(index) {
    let active;
    for (const button of strip.children) {
      const on = Number(button.dataset.value) === index;
      button.setAttribute('aria-pressed', String(on));
      if (on) active = button;
    }
    if (active) strip.scrollLeft = active.offsetLeft + (active.offsetWidth - strip.clientWidth) / 2;
  }
  async function refresh(pages, selected, focusIndex, errors) {
    const id = ++serial;
    strip.innerHTML = selected
      .map(
        i => `<button type="button" aria-label="${esc(noun)} ${i + 1} ansehen" data-gd="batch-view" data-value="${i}">
    ${errors.has(i) ? icon('alert') : '<canvas aria-hidden="true"></canvas>'}<span>${i + 1}</span></button>`
      )
      .join('');
    focus(focusIndex);
    const draw = async (index, canvas) => {
      try {
        await pictures.page(pages.get(index));
        if (serial !== id || !modal.open) return;
        if (canvas) paint(canvas, pages.get(index), size, pictures, {maxSide: 145});
      } catch (error) {
        errors.set(index, error);
      }
    };
    const previews = [...strip.children];
    for (let i = 0; i < previews.length; i += 2) {
      if (id !== serial) return false;
      await Promise.all(
        previews.slice(i, i + 2).map(b => {
          const row = Number(b.dataset.value);
          if (!errors.has(row)) return draw(row, b.querySelector('canvas'));
        })
      );
    }
    if (!selected.includes(focusIndex) && !errors.has(focusIndex)) await draw(focusIndex);
    return serial === id && modal.open;
  }
  function reset() {
    serial++;
    strip.replaceChildren();
    preview({page: s.page});
    const current = serial;
    pictures
      .page(s.page)
      .then(() => {
        if (current === serial && modal.open) preview({page: s.page});
      })
      .catch(() => {});
  }
  return {focus, highlight, preview, refresh, reset};
}

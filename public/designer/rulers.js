import {axes, changeGuide, dimension, fromPixel, markPixel, applyGuides, pixelGuides} from './guide-math.js';
import {rulerScale} from './ruler-paint.js';
import {btn} from './ui.js';

const label = {x: 'Senkrechte', y: 'Waagerechte'};
const px = x => x + 'px';
const prop = axis => (axis === 'x' ? 'left' : 'top');
export function createRulers({s, viewer, paper, signal, notify, scale, busy, stopText, dispatch}) {
  const host = document.createElement('div'),
    lines = document.createElement('div');
  host.className = 'gd-rulers';
  lines.className = 'gd-pinned-lines';
  host.innerHTML = `<canvas data-ruler="x" title="Waagerechte Hilfslinie herausziehen" aria-hidden="true"></canvas>
 <canvas data-ruler="y" title="Senkrechte Hilfslinie herausziehen" aria-hidden="true"></canvas>
 <div class="gd-guide-tabs"></div>
 ${btn('panel', 'gridlines', '', 'gd-icon', 'guides', 'title="Hilfslinien" aria-label="Hilfslinien bearbeiten"')}
 <output hidden></output>`;
  viewer.parentElement.append(host);
  paper.querySelector('.gd-clip').append(lines);
  const tabs = host.querySelector('.gd-guide-tabs'),
    hint = host.querySelector('output');
  const bars = axes.map(axis => host.querySelector('[data-ruler="' + axis + '"]'));
  let enabled,
    drag,
    lastKey = '',
    lastLines = '',
    frame;
  const visible = () => enabled ?? !!s.page.guides;
  const coords = () => (visible() ? pixelGuides(s.page.guides, s.size) : null);
  function display() {
    cancelAnimationFrame(frame);
    const show = visible();
    lines.hidden = host.hidden = !show;
    if (!show) {
      lastKey = lastLines = '';
      return;
    }
    const area = host.getBoundingClientRect(),
      rect = paper.getBoundingClientRect();
    const k = scale(),
      offset = {x: rect.left - area.left, y: rect.top - area.top};
    const key = [area.width, area.height, k, s.size.width, s.size.height, offset.x, offset.y].join(':');
    if (lastKey !== key) {
      for (const [i, axis] of axes.entries())
        rulerScale(bars[i], axis, offset[axis], k, dimension(s.size, axis));
      lastKey = key;
    }
    const data = s.page.guides;
    const signature = key + JSON.stringify(data) + JSON.stringify(drag && [drag.axis, drag.prev, drag.value]);
    if (signature === lastLines) return;
    lastLines = signature;
    const active = document.activeElement;
    const focus = active?.dataset?.guideMark;
    tabs.replaceChildren();
    lines.replaceChildren();
    function draw(axis, value, preview = false) {
      const size = dimension(s.size, axis);
      const n = markPixel(value, size);
      const loc = n * k;
      const line = document.createElement('i');
      line.className = 'gd-pin gd-pin-' + axis;
      line.style[prop(axis)] = px(loc);
      if (preview) line.dataset.preview = '';
      lines.append(line);
      if (preview) return;
      const tab = document.createElement('button');
      tab.type = 'button';
      tab.dataset.guideAxis = axis;
      tab.dataset.guideValue = String(value);
      tab.dataset.guideMark = axis + value;
      tab.style[prop(axis)] = px(loc + offset[axis]);
      tab.setAttribute('aria-label', label[axis] + ' Hilfslinie bei ' + n + ' Pixel');
      tab.title = n + ' px · ' + (data.locked ? 'Gesperrt' : 'Verschieben oder mit Entf entfernen');
      tab.disabled = data.locked;
      tabs.append(tab);
    }
    if (data)
      for (const axis of axes)
        for (const value of data[axis]) {
          if (!drag || drag.axis !== axis || drag.prev !== value) draw(axis, value);
        }
    if (drag && drag.value) draw(drag.axis, drag.value, true);
    if (focus && !drag) tabs.querySelector('[data-guide-mark="' + focus + '"]')?.focus({preventScroll: true});
  }
  function refresh() {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(display);
  }
  function cancel() {
    if (!drag) return false;
    drag = null;
    hint.hidden = true;
    display();
    return true;
  }
  function commit(axis, previous, value, refocus = false) {
    try {
      const result = changeGuide(s.page.guides, axis, previous, value);
      s.change((_, page) => applyGuides(page, result), {event: 'guides'});
      display();
      if (refocus)
        (tabs.querySelector('[data-guide-mark="' + axis + value + '"]') || viewer).focus({
          preventScroll: true
        });
    } catch (error) {
      notify(error.message, true);
    }
  }
  function move(e) {
    if (!drag || drag.pointer !== e.pointerId) return;
    const {axis} = drag,
      length = dimension(s.size, axis);
    const area = host.getBoundingClientRect(),
      box = paper.getBoundingClientRect();
    const x = e.clientX - area.left,
      y = e.clientY - area.top;
    let position = (axis === 'x' ? e.clientX - box.left : e.clientY - box.top) / scale();
    if (!e.altKey) position = Math.round(position / (e.shiftKey ? 10 : 1)) * (e.shiftKey ? 10 : 1);
    const inside = position > 0 && position < length;
    drag.value = inside ? fromPixel(position, length) : null;
    drag.moved ||= Math.hypot(drag.x - e.clientX, drag.y - e.clientY) > 3;
    hint.hidden = !drag.moved;
    hint.textContent = inside
      ? Math.round(position * 100) / 100 + ' px'
      : drag.prev
        ? 'Entfernen'
        : 'Auf die Seite ziehen';
    hint.style.left = px(Math.max(4, Math.min(x + 12, area.width - hint.offsetWidth - 5)));
    hint.style.top = px(Math.max(4, Math.min(y - 32, area.height - hint.offsetHeight - 4)));
    display();
  }
  host.addEventListener(
    'pointerdown',
    e => {
      const {ruler, guideAxis, guideValue} = e.target.dataset;
      if (e.button !== 0 || drag || (!ruler && !guideAxis) || busy()) return;
      if (s.page.guides?.locked) {
        notify('Hilfslinien sind gesperrt.');
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      stopText();
      host.setPointerCapture(e.pointerId);
      drag = {
        pointer: e.pointerId,
        x: e.clientX,
        y: e.clientY,
        page: s.page,
        axis: guideAxis || (ruler === 'x' ? 'y' : 'x'),
        prev: Number(guideValue) || null,
        value: Number(guideValue) || null
      };
      host.tabIndex = -1;
      host.focus({preventScroll: true});
    },
    {signal}
  );
  host.addEventListener('pointermove', move, {signal});
  host.addEventListener(
    'pointerup',
    e => {
      if (!drag || drag.pointer !== e.pointerId) return;
      const d = drag;
      move(e);
      cancel();
      if (d.page !== s.page) return;
      if (d.moved) commit(d.axis, d.prev, d.value);
      else if (d.prev)
        tabs.querySelector('[data-guide-mark="' + d.axis + d.prev + '"]')?.focus({preventScroll: true});
      else dispatch('panel', 'guides');
    },
    {signal}
  );
  for (const type of ['pointercancel', 'lostpointercapture'])
    host.addEventListener(type, () => cancel(), {signal});
  host.addEventListener(
    'keydown',
    e => {
      const {guideValue, guideAxis: axis} = e.target.dataset;
      if (!guideValue || drag || e.ctrlKey || e.metaKey || e.altKey) return;
      const prev = Number(guideValue),
        length = dimension(s.size, axis);
      const sign = ['ArrowUp', 'ArrowLeft'].includes(e.key)
        ? -1
        : ['ArrowDown', 'ArrowRight'].includes(e.key)
          ? 1
          : 0;
      if (!sign && !['Delete', 'Backspace'].includes(e.key)) return;
      e.preventDefault();
      e.stopPropagation();
      const value = sign
        ? fromPixel(
            Math.max(1, Math.min(length - 1, markPixel(prev, length) + (e.shiftKey ? 10 : 1) * sign)),
            length
          )
        : null;
      commit(axis, prev, value, true);
    },
    {signal}
  );
  signal.addEventListener(
    'abort',
    () => {
      cancelAnimationFrame(frame);
      host.remove();
      lines.remove();
    },
    {once: true}
  );
  return {
    display,
    refresh,
    coords,
    cancel,
    show(on = true) {
      enabled = on;
      display();
    },
    get visible() {
      return visible();
    },
    get busy() {
      return !!drag;
    }
  };
}

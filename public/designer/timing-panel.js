import {btn} from './ui.js';
import {itemMotion, frameAt} from './motion.js';
import {arrangeTiming, hasOffer, timingHistory, retime, spanOf} from './timing-model.js';
import {
  trackLayout,
  trackRows,
  trackMarkup,
  describeTrack,
  paintTrack,
  drawScale,
  trackClock
} from './timing-view.js';
import {trackInput} from './timing-input.js';
import {clamp} from './layers.js';

export function timingPanel({
  modal,
  player,
  pages,
  indices,
  index,
  selection,
  select,
  build,
  mark,
  report,
  reduced
}) {
  const q = key => modal.querySelector(key);
  q('.gd-motion-foot').insertAdjacentHTML('beforebegin', trackLayout());
  q('.gd-pop-title h2').insertAdjacentHTML(
    'afterend',
    btn('motion-timing', 'timeline', 'Zeitleiste', 'gd-soft', '', 'aria-pressed="false"')
  );
  const toggle = q('[data-gd=motion-timing]');
  const command = name => q('[data-gd=time-' + name + ']');
  const panel = q('.gd-tracks'),
    list = q('.gd-track-list'),
    scroll = q('.gd-track-scroll');
  const bed = q('.gd-track-bed'),
    scale = q('[data-scale]'),
    needle = q('.gd-track-needle b');
  const history = timingHistory(pages);
  let rows = [],
    lines = [],
    expanded = new Set(),
    scene = -1,
    previous = '',
    mute = false,
    zoom = 1,
    snapping = true;
  const track = () => player.line.tracks[index()];
  const current = () => ({rows, track: track(), page: pages[index()]});
  const visible = () => !panel.hidden;
  const selected = () => rows.find(row => row.id === selection());
  const localFrame = () => clamp(player.frame - track().start, 0, track().frames - 1);
  function guide(at) {
    needle.hidden = at === undefined;
    if (!needle.hidden) needle.style.left = (at * 100) / track().frames + '%';
  }
  function tick(state) {
    if (!visible()) return;
    const t = track();
    const f = clamp(state.frame - t.start, 0, t.frames - 1);
    const progress = f / t.frames;
    bed.style.setProperty('--at', progress * 100 + '%');
    q('[data-track-current]').textContent = trackClock(f);
    if (player.running && zoom > 1) {
      const offset = progress * scale.clientWidth - scroll.scrollLeft;
      const room = scroll.clientWidth - q('.gd-track-title').offsetWidth;
      if (offset < 0 || offset > room - 10) scroll.scrollLeft = progress * scale.clientWidth - room * 0.14;
    }
  }
  function buttons() {
    const row = selected();
    command('undo').disabled = !history.undo;
    command('redo').disabled = !history.redo;
    command('arrange').disabled = !rows.length;
    command('arrange').querySelector('span').textContent = hasOffer(pages[index()])
      ? 'Preisfolge'
      : 'Nacheinander';
    for (const key of ['keys', 'start', 'end', 'all']) command(key).disabled = !row;
    q('[data-time-span]').textContent = row ? describeTrack(row, track().frames).span : '';
    command('minus').disabled = zoom === 1;
    command('plus').disabled = zoom === 6;
    command('zoom').textContent = zoom * 100 + ' %';
    command('snap').setAttribute('aria-pressed', String(snapping));
  }
  function reveal(line) {
    if (!line) return;
    const {top, bottom} = line.getBoundingClientRect();
    const bounds = scroll.getBoundingClientRect();
    const edge = bounds.top + q('.gd-track-top').offsetHeight;
    if (top < edge) scroll.scrollTop -= edge - top;
    else if (bottom > bounds.top + scroll.clientHeight)
      scroll.scrollTop += bottom - bounds.top - scroll.clientHeight;
  }
  function highlight(jump) {
    const row = selected();
    if (row?.parent) expanded.add(row.parent);
    rows.forEach((r, i) => {
      const line = lines[i];
      line.hidden = !!r.parent && !expanded.has(r.parent);
      line.querySelector('[data-gd=time-pick]').setAttribute('aria-pressed', String(row === r));
      line.classList.toggle('is-current', row === r);
      if (r.group) {
        const button = line.querySelector('[data-gd=time-expand]');
        button.setAttribute('aria-expanded', String(expanded.has(r.id)));
        button.title = expanded.has(r.id) ? 'Gruppe schließen' : 'Gruppe öffnen';
        button.setAttribute('aria-label', button.title + ' · ' + r.caption);
      }
    });
    buttons();
    if (jump && row) reveal(lines[rows.indexOf(row)]);
  }
  function draw() {
    const frames = track().frames;
    drawScale(scale, frames);
    rows.forEach((row, i) => paintTrack(lines[i], row, frames));
    buttons();
    tick(frameAt(player.line, player.frame));
  }
  function sync() {
    if (!visible()) return;
    const rebuild = scene !== index();
    if (rebuild) {
      scene = index();
      rows = trackRows(pages[scene]);
      expanded = new Set();
      list.innerHTML =
        rows.map(trackMarkup).join('') || '<div class="gd-empty">Keine bearbeitbaren Ebenen</div>';
      lines = [...list.querySelectorAll('[data-row]')];
      q('[data-track-page]').textContent = 'Seite ' + (indices[scene] + 1);
      scroll.scrollTop = 0;
      scroll.scrollLeft = 0;
      draw();
    }
    const jump = rebuild || previous !== selection();
    previous = selection();
    highlight(jump);
  }
  function pick(row, seek = true) {
    player.pause();
    if (!row) return;
    if (selection() !== row.id) select(row.id);
    if (seek) {
      const {start, end} = spanOf(row.layers.map(itemMotion), track().frames);
      player.show(track().start + Math.floor((start + end - 1) / 2));
    }
  }
  function setOpen(value) {
    if (visible() === value) return;
    player.pause();
    if (!value) input.cancel();
    modal.classList.toggle('gd-time-open', value);
    panel.hidden = !value;
    toggle.setAttribute('aria-pressed', String(value));
    toggle.querySelector('span').textContent = value ? 'Effekte' : 'Zeitleiste';
    if (value) {
      player.show(clamp(player.frame, track().start, track().end - 1));
      scene = -1;
      sync();
    }
  }
  function changeZoom(n) {
    const old = scale.clientWidth;
    const center = localFrame() / track().frames;
    zoom = clamp(n, 1, 6);
    bed.style.setProperty('--zoom', String(zoom));
    drawScale(scale, track().frames);
    scroll.scrollLeft += (scale.clientWidth - old) * center;
    buttons();
  }
  function changed(key = '') {
    if (mute) return;
    history.record(key);
    if (visible()) {
      sync();
      draw();
    }
  }
  function reset(frame) {
    mute = true;
    try {
      player.reset(frame);
    } finally {
      mute = false;
    }
  }
  function release(key = '') {
    if (history.record(key)) mark();
    buttons();
  }
  function live(row, frame) {
    reset(frame);
    rows.forEach((r, i) => {
      if (r === row || r.id === row.parent || r.parent === row.id) paintTrack(lines[i], r, track().frames);
    });
    buttons();
  }
  const input = trackInput({
    panel,
    player,
    current,
    pick,
    live,
    release,
    snapping: () => snapping,
    guide,
    rebuild: build
  });
  function undo(delta) {
    input.cancel();
    const held = localFrame();
    if (!history.step(delta)) return;
    mark();
    const durations = pages.map(p => p.motion?.frames ?? 100);
    const start = durations.slice(0, index()).reduce((a, v) => a + v, 0);
    reset(start + Math.min(held, durations[index()] - 1));
    build();
    draw();
  }
  function trim(mode) {
    const row = selected();
    if (!row) return;
    const frames = track().frames;
    const controls = row.layers.map(itemMotion),
      range = spanOf(controls, frames);
    const values =
      mode === 'all'
        ? controls.map(c => ({...c, start: 0, end: 1000}))
        : retime(controls, frames, mode, localFrame() + (mode === 'end' ? 1 : 0) - range[mode]);
    row.layers.forEach((l, i) => {
      l.motion = values[i];
    });
    live(row, player.frame);
    release();
    build();
  }
  function arrange() {
    const items = arrangeTiming(pages[index()]);
    if (!items.length) return;
    const deal = hasOffer(pages[index()]);
    const price = rows.find(row => row.kind === 'price' && items.includes(row.layers[0]));
    const t = track();
    reset(t.start + Math.floor(t.frames * 0.85));
    release();
    draw();
    if (price) select(price.id);
    else build();
    report(
      deal ? 'Preisfolge · Seite ' + (indices[index()] + 1) : 'Nacheinander · Seite ' + (indices[index()] + 1)
    );
    if (!reduced()) player.start(t.start, t.end);
  }
  panel.addEventListener('click', e => {
    const button = e.target.closest('button');
    if (!button || input.active) return;
    const {gd, value} = button.dataset;
    const row = rows[Number(value)];
    switch (gd) {
      case 'time-expand':
        if (expanded.has(row.id)) {
          expanded.delete(row.id);
          if (selected()?.parent === row.id) pick(row, false);
        } else expanded.add(row.id);
        highlight();
        return;
      case 'time-pick':
        return pick(row);
      case 'time-undo':
        return undo(-1);
      case 'time-redo':
        return undo(1);
      case 'time-arrange':
        return arrange();
      case 'time-start':
      case 'time-end':
      case 'time-all':
        return trim(gd.slice(5));
      case 'time-minus':
        return changeZoom(zoom - 1);
      case 'time-plus':
        return changeZoom(zoom + 1);
      case 'time-zoom':
        return changeZoom(1);
      case 'time-snap':
        snapping = !snapping;
        buttons();
        return;
    }
  });
  modal.addEventListener('keydown', e => {
    if (!visible() || e.target.closest('dialog') !== modal) return;
    if (e.key === 'Escape' && input.active) {
      e.preventDefault();
      input.cancel();
      return;
    }
    if (e.target.closest('input,textarea,select') || !(e.ctrlKey || e.metaKey)) return;
    const key = e.key.toLowerCase();
    if (['z', 'y'].includes(key)) {
      e.preventDefault();
      undo(key === 'z' && !e.shiftKey ? -1 : 1);
    }
  });
  const observer = new ResizeObserver(() => {
    if (visible()) drawScale(scale, track().frames);
  });
  observer.observe(scale);
  return {
    sync,
    tick,
    changed,
    setOpen,
    visible,
    destroy() {
      observer.disconnect();
      input.destroy();
    }
  };
}

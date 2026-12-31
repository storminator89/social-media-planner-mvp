import {popup, icon} from './ui.js';
import {keyframeLimit} from '../workflows/design-model.mjs';
import {fps, itemMotion, pageMotion} from './motion.js';
import {spanOf} from './timing-model.js';
import {trackClock} from './timing-view.js';
import {keyAtFrame} from './keyframes.js';
import {keySession} from './key-session.js';
import {keyBounds, keyLayout, keyButtons, keyMarkers} from './key-controls.js';
import {keyStage} from './key-stage.js';
import {keyInput} from './key-input.js';
import {clamp} from './layers.js';

export function keyDialog(parent, options, commit) {
  const {page, target, local} = options;
  const {frames} = pageMotion(page);
  const {start: first, end} = spanOf(target.layers.map(itemMotion), frames);
  const last = end - 1;
  const seed = target.layers.find(l => l.motion?.keys)?.motion.keys.points || [];
  const mixed = target.layers.some(
    l => JSON.stringify(l.motion?.keys?.points || []) !== JSON.stringify(seed)
  );
  const initial = seed.length ? seed[0].at : keyAtFrame(local, first, last);
  const session = keySession(seed, first, last, initial);
  const dialog = popup(parent, 'Keyframes', keyLayout(target.name, first, last), 'gd-keys');
  const q = k => dialog.querySelector(k);
  q('.gd-pop-title h2').insertAdjacentHTML('afterend', keyButtons());
  const button = k => q('[data-gd=key-' + k + ']');
  const stage = keyStage(dialog, options, session);
  const seek = q('[data-key-seek]'),
    markers = q('[data-key-points]'),
    ease = q('[data-key-ease]'),
    note = q('[role=status]');
  const fields = [...dialog.querySelectorAll('[data-prop]')];
  let playing = false,
    request = 0,
    changed = false,
    clipboard;
  const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  function clock(f, at) {
    q('[data-key-clock]').textContent = trackClock(f);
    q('.gd-key-lane').style.setProperty('--key-at', at / 100 + '%');
    seek.value = String(f);
    seek.setAttribute('aria-valuetext', trackClock(f));
  }
  function render(refresh = true, skip) {
    if (refresh) stage.refresh();
    stage.paint(session.frame);
    clock(session.frame, session.at);
    const value = session.value;
    for (const input of fields) {
      input.disabled = session.full;
      if (input === skip) continue;
      const k = input.dataset.prop;
      input.value = String(k === 'x' || k === 'y' ? value[k] / 100 : value[k]);
    }
    ease.value = value.ease;
    ease.disabled = session.full || (session.index >= 0 && session.index === session.points.length - 1);
    keyMarkers(markers, session);
    const count = session.points.length;
    q('[data-key-count]').textContent = count
      ? session.index >= 0
        ? 'Keyframe ' + (session.index + 1) + ' / ' + count
        : count + ' Keyframes'
      : '';
    changed = JSON.stringify(session.points) !== JSON.stringify(seed);
    button('add').disabled = session.full || session.index >= 0;
    button('add').classList.toggle('is-set', session.index >= 0);
    button('remove').disabled = session.index < 0;
    button('undo').disabled = !session.undo;
    button('redo').disabled = !session.redo;
    button('loop').disabled = !count || (count >= keyframeLimit && session.points.at(-1).at < 10000);
    button('reverse').disabled = count < 2;
    button('clear').disabled = !count;
    button('use').disabled = !changed;
    button('prev').disabled = session.at === 0;
    button('next').disabled = session.at === 10000;
    note.textContent = session.full
      ? 'Bis zu ' + keyframeLimit + ' Keyframes.'
      : mixed && changed
        ? 'Ersetzt die Keyframes dieser Gruppe.'
        : '';
  }
  function playLabel() {
    const b = button('play');
    b.title = playing ? 'Pause' : 'Abspielen';
    b.setAttribute('aria-label', b.title);
    b.innerHTML = icon(playing ? 'pause' : 'play');
  }
  function pause() {
    cancelAnimationFrame(request);
    if (!playing) return;
    playing = false;
    playLabel();
    render(false);
  }
  function play() {
    if (playing) return pause();
    const start = performance.now();
    playing = true;
    playLabel();
    const hold = session.at;
    function draw(now) {
      if (!dialog.open || !playing) return;
      if (document.hidden) return pause();
      const f = first + Math.floor((Math.max(0, now - start) * fps) / 1000);
      if (f > last) {
        session.go(hold);
        pause();
        return;
      }
      session.seek(f);
      stage.paint(f, true);
      clock(f, keyAtFrame(f, first, last));
      request = requestAnimationFrame(draw);
    }
    request = requestAnimationFrame(draw);
  }
  function update(patch, merge = '', skip) {
    if (session.patch(patch, merge)) render(true, skip);
  }
  const cancel = keyInput(dialog, {session, stage, pause, render, update, first, last});
  q('[data-key-first]').textContent = trackClock(first);
  q('[data-key-last]').textContent = trackClock(last);
  seek.oninput = () => {
    const f = seek.valueAsNumber;
    pause();
    session.seek(f);
    render(false);
  };
  ease.onchange = () => {
    const value = ease.value;
    pause();
    update({ease: value});
  };
  for (const input of fields) {
    const k = input.dataset.prop;
    const [, min, max, , step] = keyBounds[k];
    const slider = input.type === 'range';
    const apply = () => {
      const v = input.valueAsNumber;
      const n = clamp(Math.round(clamp(v, min, max) / step), min / step, max / step);
      if (!Number.isFinite(n)) return;
      pause();
      update({[k]: n}, k + '-' + session.at, input);
    };
    if (slider) input.oninput = apply;
    input.onchange = () => {
      apply();
      render(false);
    };
    input.onkeydown = e => {
      if (!slider && e.key === 'Enter') {
        e.preventDefault();
        input.blur();
      }
    };
  }
  const preset = q('[data-key-presets]');
  preset.onchange = () => {
    const id = preset.value;
    pause();
    session.preset(id);
    preset.value = '';
    render();
    if (!reduced()) play();
  };
  dialog.addEventListener('keydown', e => {
    if (e.key === 'Escape' && session.active) {
      e.preventDefault();
      cancel();
      return;
    }
    if (session.active || e.target.closest('input[type=number],select')) return;
    if ((e.metaKey || e.ctrlKey) && ['c', 'v'].includes(e.key.toLowerCase())) {
      e.preventDefault();
      pause();
      if (e.key.toLowerCase() === 'c') {
        clipboard = session.value;
        note.textContent = 'Keyframe kopiert.';
      } else if (clipboard) update(clipboard);
      return;
    }
    if ((e.metaKey || e.ctrlKey) && ['z', 'y'].includes(e.key.toLowerCase())) {
      e.preventDefault();
      pause();
      session.restore(e.shiftKey || e.key.toLowerCase() === 'y');
      render();
      return;
    }
    if (e.key === ' ' && !e.target.closest('button')) {
      e.preventDefault();
      play();
      return;
    }
    if (e.key === 'Delete' && session.index >= 0) {
      e.preventDefault();
      pause();
      session.remove();
      render();
    }
  });
  dialog.addEventListener('click', e => {
    const action = e.target.closest('button')?.dataset.gd;
    if (!action?.startsWith('key-') || session.active) return;
    if (action === 'key-play') return play();
    pause();
    switch (action) {
      case 'key-add':
        session.patch({});
        break;
      case 'key-loop':
        session.loop();
        break;
      case 'key-next':
        session.step(1);
        return render(false);
      case 'key-prev':
        session.step(-1);
        return render(false);
      case 'key-reverse':
        session.reverse();
        break;
      case 'key-remove':
        session.remove();
        break;
      case 'key-clear':
        session.clear();
        break;
      case 'key-undo':
      case 'key-redo':
        session.restore(action === 'key-redo');
        break;
      case 'key-use':
        if (!changed) return;
        commit(
          session.points.length
            ? {points: structuredClone(session.points), group: target.layers.length > 1}
            : null
        );
        dialog.close();
        return;
    }
    render();
  });
  dialog.addEventListener(
    'close',
    () => {
      cancelAnimationFrame(request);
      stage.close();
    },
    {once: true}
  );
  render(false);
}

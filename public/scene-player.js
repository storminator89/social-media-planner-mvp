import {createActionIcon} from './takt-icons.js';

// The editor can temporarily exceed the 60 s export limit, e.g. while
// redistributing time between scenes. Always preview the entered lengths.
export function sceneTimeline(scenes) {
  let total = 0;
  const cuts = scenes.map(({seconds}) => {
    const start = total;
    total += seconds;
    return {start, seconds, end: total};
  });
  return {cuts, total};
}

export function previewFrame({cuts,total},time) {
  if (!cuts.length) return null;
  const elapsed = Math.min(total, Math.max(time,0));
  const index = elapsed === total ? cuts.length - 1 : cuts.findIndex(cut => elapsed < cut.end);
  const local = elapsed - cuts[index].start;
  return {index, elapsed, local, progress:local / cuts[index].seconds};
}

export function timecode(value) {
  return [Math.floor(value / 60), Math.floor(value % 60)].map(n => String(n).padStart(2,'0')).join(':');
}

// One clock for the canvas and the scrubber. The editor owns the media URLs.
// Playback is silent. Stop as soon as the user returns to editing.
export function scenePlayer(root, {onScene, paint}) {
  const button = root.querySelector('button');
  const range = root.querySelector('input');
  const clock = root.querySelector('time');
  const chapter = root.querySelector('.scene-number');
  const ticks = root.querySelector('.scene-ticks');
  let timeline, frame, playing = false, animation, startedAt, lastDraw;
  function showButton() {
    button.replaceChildren(createActionIcon(playing ? 'pause' : 'play'));
    button.title = playing ? 'Vorschau pausieren' : 'Szenen ohne Ton abspielen';
    button.setAttribute('aria-label', button.title);
  }
  function jump(time) {
    const previous = frame;
    frame = previewFrame(timeline, time);
    if (!frame) return;
    if (previous?.index !== frame.index) {
      chapter.textContent = 'Szene ' + (frame.index + 1) + ' / ' + timeline.cuts.length;
      if (previous) onScene(frame.index);
    }
    const label = timecode(frame.elapsed);
    if (clock.textContent !== label) clock.textContent = label;
    range.value = frame.elapsed;
    range.setAttribute('aria-valuetext', chapter.textContent + ' · ' + label + ' von ' + timecode(timeline.total));
    ticks.style.setProperty('--played', (100 * frame.elapsed / timeline.total) + '%');
    paint(frame, playing);
  }
  function pause() {
    if (!playing) return;
    playing = false;
    cancelAnimationFrame(animation);
    showButton();
    paint(frame, false);
  }
  function tick(now) {
    if (!playing) return;
    const time = (now - startedAt) / 1000;
    if (time >= timeline.total) {
      pause();
      jump(timeline.total);
      return;
    }
    if (now - lastDraw >= 1000 / 30) {
      lastDraw = now;
      jump(time);
    }
    animation = requestAnimationFrame(tick);
  }
  function reset(scenes, index) {
    playing = false;
    cancelAnimationFrame(animation);
    frame = null;
    root.hidden = !scenes.length;
    timeline = sceneTimeline(scenes);
    if (root.hidden) return;
    showButton();
    range.max = timeline.total;
    root.querySelector('.scene-duration').textContent = timecode(timeline.total);
    ticks.replaceChildren(...timeline.cuts.slice(1).map(({start}) => {
      const cut = document.createElement('i');
      cut.style.left = (100 * start / timeline.total) + '%';
      return cut;
    }));
    jump(timeline.cuts[index].start);
  }
  button.addEventListener('click', () => {
    if (playing) return pause();
    if (!frame) return;
    if (frame.elapsed >= timeline.total) jump(0);
    playing = true;
    showButton();
    lastDraw = performance.now();
    startedAt = lastDraw - frame.elapsed * 1000;
    paint(frame,true);
    animation = requestAnimationFrame(tick);
  });
  range.addEventListener('input', () => {
    const time = range.valueAsNumber;
    pause();
    jump(time);
  });
  const leave = event => { if (!root.contains(event.target)) pause(); };
  document.addEventListener('focusin', leave);
  document.addEventListener('pointerdown', leave);
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
  window.addEventListener('pagehide', pause);
  return {reset, pause, repaint:() => {if (frame) paint(frame, playing);}};
}

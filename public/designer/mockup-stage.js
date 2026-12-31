import {paint} from './render.js';
import {mockupPage, smartFit, printId, sceneSource, scenes} from './mockup-model.js';

export function mockupStage(dialog, size, pictures, ready) {
  const q = sel => dialog.querySelector(sel);
  const target = q('[data-mock-preview]');
  const frame = q('.gd-mock-frame'),
    message = q('[data-mock-note]');
  let token = 0,
    page = null,
    source = null,
    original = false;
  let previousProof;
  const previews = new Map();
  function draw() {
    token = 0;
    if (!page || !source || !dialog.open) return;
    const k = Math.min(frame.clientWidth / size.width, frame.clientHeight / size.height);
    if (k <= 0) return;
    target.style.width = Math.floor(k * size.width) + 'px';
    target.style.height = Math.floor(k * size.height) + 'px';
    const maxSide = Math.min(
      1160,
      Math.ceil(k * Math.max(size.width, size.height) * Math.max(1.35, window.devicePixelRatio || 1))
    );
    paint(target, page, size, source.pictures, {maxSide, omit: original ? printId : undefined});
  }
  function queue() {
    if (!token) token = requestAnimationFrame(draw);
  }
  function tile(key, proof) {
    const button = q('[data-gd="mock-scene"][data-value="' + key + '"]');
    const canvas = button.querySelector('canvas'),
      source = sceneSource(key);
    if (!pictures.get(source)) return;
    const dimensions = {width: 320, height: 400};
    const side = mockupPage(dimensions, key, proof?.source || source, smartFit(key, proof));
    paint(canvas, side, dimensions, proof?.pictures || pictures, {
      maxSide: 220,
      omit: proof ? undefined : printId
    });
    button.removeAttribute('title');
    button.classList.remove('gd-unavailable');
  }
  function loadScene(key) {
    const source = sceneSource(key);
    if (previews.has(key)) return previews.get(key);
    const task = pictures
      .load(source)
      .then(image => {
        if (!image || !dialog.open) return;
        if (typeof key === 'string') tile(key, previousProof);
        ready();
      })
      .catch(() => {
        previews.delete(key);
        if (!dialog.open) return;
        if (typeof key !== 'string') {
          ready();
          return;
        }
        const btn = q('[data-value="' + key + '"]');
        btn.classList.add('gd-unavailable');
        btn.title = 'Erneut laden';
        ready();
      });
    previews.set(key, task);
    return task;
  }
  const resize = new ResizeObserver(queue);
  resize.observe(frame);
  dialog.addEventListener('close', () => {
    cancelAnimationFrame(token);
    resize.disconnect();
    previews.clear();
  });
  for (const key of Object.keys(scenes)) void loadScene(key);
  return {
    target,
    loadScene,
    message(text = '') {
      message.hidden = !text;
      message.textContent = text;
    },
    update(next, proof, before) {
      target.hidden = !next || !proof;
      page = next;
      source = proof;
      original = before;
      if (proof && previousProof !== proof) {
        previousProof = proof;
        for (const key of Object.keys(scenes)) tile(key, proof);
      }
      queue();
    }
  };
}

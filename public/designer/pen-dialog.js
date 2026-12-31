import {decide, popup} from './ui.js';
import {centerBox, createLayer, shorter, clamp} from './layers.js';
import {penSession} from './pen-session.js';
import {canTrace, penFromLayer, moveNode, penPoint} from './pen-geometry.js';
import {penControls, linkPen} from './pen-controls.js';
import {penView} from './pen-view.js';
import {penInput} from './pen-input.js';

export function penDialog(ctx, item = null) {
  const {root, s} = ctx;
  if (item && (!canTrace(item) || item.hidden || item.locked)) return;
  const session = penSession(s, item);
  const state = {mode: item ? 'edit' : 'pen', hover: null, clean: false};
  const dlg = popup(root, item ? 'Pfad bearbeiten' : 'Pfad zeichnen', penControls(ctx, item), 'gd-pen');
  const canvas = dlg.querySelector('.gd-pen-view canvas');
  const view = penView(canvas, ctx, session, item);
  const {sync, message} = linkPen(dlg, session, state, view);
  let frame = null,
    asking = false;
  function draw() {
    frame = null;
    if (!dlg.open) return;
    view.render(state);
    sync();
  }
  function update() {
    if (frame === null) frame = requestAnimationFrame(draw);
  }
  function mode(next) {
    state.mode = next;
    state.clean = false;
    state.hover = null;
    canvas.style.cursor = {pen: 'crosshair', edit: 'default', hand: 'grab'}[next];
  }
  function command(key, value) {
    if (input.busy) return;
    message('');
    session.finish();
    const active = session.selected;
    if (key === 'mode') {
      mode(value);
      if (value === 'pen' && session.path?.closed) session.select(-1);
      if (value === 'pen' && session.selected && session.point > 0)
        session.select(session.index, session.path.knots.length - 6);
    }
    if (key === 'delete' && active) {
      session.change(session.remove);
      if (!session.data.paths.length) mode('pen');
    }
    if (key === 'curve' && active) {
      session.curve(value === 'smooth');
      mode('edit');
    }
    if (key === 'close' && active) {
      session.change(session.toggleClosed);
      mode(session.path.closed ? 'edit' : 'pen');
    }
    if (key === 'new' && session.valid) {
      session.select(-1);
      mode('pen');
    }
    if (key === 'swatch') session.change(() => (session.data.color = value));
    if (key === 'kind') session.change(() => (session.data.outline = value === 'outline'));
    if (key === 'clean') {
      state.clean = !state.clean;
      state.hover = null;
    }
    if (key === 'undo' || key === 'redo') {
      session[key]();
      mode(!session.valid || (!session.path?.closed && state.mode === 'pen') ? 'pen' : 'edit');
    }
    if (key === 'seed' && !session.data.paths.length) {
      const w = shorter(s.size) * 0.56;
      const h = value === 'wave' ? w * 0.32 : value === 'ticket' ? w * 0.61 : w;
      const seed = penFromLayer(createLayer('shape', centerBox(s.size, w, h), {shape: value}), s.size);
      session.change(() => {
        session.data.paths = seed.paths;
        session.data.outline = false;
        session.select(0, 0);
      });
      mode('edit');
    }
    if (key === 'zoom') view.zoom(value === 'in' ? 1.25 : 0.8);
    if (key === 'fit' || key === 'detail') view.fit(key === 'detail');
    if (key === 'apply') {
      try {
        if (!session.valid) return;
        session.commit();
        dlg.close();
        if (ctx.narrow()) ctx.selectPanel('');
      } catch (error) {
        message(error.message);
        update();
      }
      return;
    }
    if (key === 'dismiss') {
      void leave();
      return;
    }
    canvas.focus({preventScroll: true});
    update();
  }
  const input = penInput({canvas, view, session, state, update, message});
  async function leave() {
    if (asking) return;
    if (input.busy) {
      input.cancel();
      return;
    }
    if (!session.dirty) {
      dlg.close();
      return;
    }
    asking = true;
    const discard = await decide(
      dlg,
      'Pfad verwerfen?',
      'Die Änderungen am Pfad gehen verloren.',
      'Verwerfen',
      {danger: true, cancel: 'Weiterzeichnen'}
    );
    asking = false;
    if (discard) dlg.close();
  }
  // Keep the popup's shared close button, protecting local edits on every exit.
  dlg.addEventListener(
    'click',
    e => {
      const el = e.target.closest('[data-gd]');
      if (e.target.closest('dialog') !== dlg) return;
      if (e.target === dlg || el?.dataset.gd === 'dismiss') {
        e.stopImmediatePropagation();
        void leave();
        return;
      }
      if (el?.dataset.gd.startsWith('pen-')) command(el.dataset.gd.slice(4), el.dataset.value);
    },
    true
  );
  dlg.oncancel = e => {
    e.preventDefault();
    void leave();
  };
  dlg.oninput = e => {
    const el = e.target;
    if (el.closest('dialog') !== dlg || input.busy) return;
    if (el.matches('[data-pen-width],[data-pen-ink]')) {
      session.begin();
      if (el.matches('[data-pen-ink]')) session.data.color = el.value;
      else session.data.weight = Number(el.value);
      update();
    }
  };
  dlg.onchange = e => {
    const el = e.target;
    if (el.closest('dialog') !== dlg || input.busy) return;
    session.finish();
    if (el.matches('[data-pen-cut]'))
      session.change(() => (session.data.rule = el.checked ? 'evenodd' : 'nonzero'));
    if (el.matches('[data-pen-field]')) session.change(() => (session.data[el.dataset.penField] = el.value));
    if (el.matches('[data-pen-pos]') && session.selected) {
      const k = session.path.knots,
        p = penPoint(k, session.point);
      const v = Number(el.value);
      if (el.value && Number.isFinite(v)) {
        p[el.dataset.penPos === '0' ? 'x' : 'y'] = clamp(v, -16384, 32768);
        session.change(() => moveNode(k, session.point, p));
      }
    }
    update();
  };
  dlg.onkeydown = e => {
    if (e.target.closest('dialog,input,select,textarea') !== dlg || e.isComposing || e.altKey || input.busy)
      return;
    const key = e.key.toLowerCase(),
      mod = e.ctrlKey || e.metaKey;
    function run(name, value) {
      e.preventDefault();
      command(name, value);
    }
    if (mod) {
      if (key === 'z') run(e.shiftKey ? 'redo' : 'undo');
      if (key === 'y') run('redo');
      if (key === 'enter') run('apply');
      return;
    }
    if (key === ' ' && e.target === canvas) {
      e.preventDefault();
      input.space(true);
      return;
    }
    if (key === 'delete' || key === 'backspace') run('delete');
    if (key === 'v') run('mode', 'edit');
    if (key === 'b') run('mode', 'pen');
    if (key === 'c' && session.selected) run('close');
    if (key === '0') run('fit');
    if (key === '+' || key === '-') run('zoom', key === '+' ? 'in' : 'out');
    if (key === 'enter' && e.target === canvas && session.valid) run('mode', 'edit');
    const dirs = {arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1]};
    if (Object.hasOwn(dirs, key) && session.selected) {
      e.preventDefault();
      const step = e.shiftKey ? 10 : 1;
      const [dx, dy] = dirs[key];
      session.nudge(dx * step, dy * step);
      update();
    }
  };
  dlg.onkeyup = e => {
    if (e.key === ' ') input.space(false);
  };
  const resize = new ResizeObserver(() => {
    view.resize();
    update();
  });
  resize.observe(canvas);
  dlg.addEventListener(
    'close',
    () => {
      resize.disconnect();
      if (frame !== null) cancelAnimationFrame(frame);
      view.close();
    },
    {once: true}
  );
  view.background();
  view.resize();
  mode(state.mode);
  draw();
  canvas.focus({preventScroll: true});
  void ctx.pictures.page(s.page).then(
    () => {
      if (dlg.open) {
        view.background();
        update();
      }
    },
    () => {}
  );
}

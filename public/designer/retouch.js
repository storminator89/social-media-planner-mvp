import {decide, popup} from './ui.js';
import {controls, paintOptions} from './retouch-controls.js';
import {photoStudio, saveRetouch} from './retouch-studio.js';
import {retouchView} from './retouch-view.js';

export async function retouchPhoto(ctx) {
  const {s, pictures, root} = ctx,
    item = s.item;
  if (item?.type !== 'photo' || s.locked) return;
  const source = item.source,
    image = await pictures.load(source);
  if (!image || s.item !== item || source !== item.source || s.locked || !root.isConnected) return;
  const studio = photoStudio(image, source);
  const dialog = popup(root, 'Retusche', controls(), 'gd-matte gd-rt');
  const settings = paintOptions(dialog, studio);
  const get = selector => dialog.querySelector(selector);
  get('.gd-pop-title h2').after(get('.gd-rt-undo'));
  const button = key => get('[data-gd="' + key + '"]');
  const busy = () => ctx.busy() || studio.busy;
  let mode = 'heal',
    pin = null,
    stroke = null,
    leaving = false;
  function refresh() {
    const focused = document.activeElement;
    button('retouch-undo').disabled = !studio.history.canUndo || studio.busy;
    button('retouch-redo').disabled = !studio.history.canRedo || studio.busy;
    button('retouch-apply').disabled = !studio.touched || studio.busy;
    button('retouch-reset').disabled = (!studio.touched && !studio.history.canRedo) || studio.busy;
    button('retouch-compare').disabled = !studio.touched || studio.busy;
    get('[data-rt-busy]').hidden = !studio.busy;
    dialog.setAttribute('aria-busy', String(studio.busy));
    settings.refresh(mode, pin);
    view.brush(settings.current(mode, pin).diameter);
    view.source(mode === 'stamp' ? pin : null);
    if (focused?.disabled && dialog.contains(focused)) studio.mask.focus({preventScroll: true});
  }
  const view = retouchView(dialog, studio, {
    start(point, alt) {
      if (busy() || leaving) return false;
      if (mode === 'stamp' && (!pin || alt)) {
        pin = point;
        refresh();
        return false;
      }
      stroke = {settings: settings.current(mode, pin), points: [point]};
      studio.paint(stroke.settings.diameter, point);
      return true;
    },
    move(point) {
      if (!stroke) return;
      const prev = stroke.points.at(-1);
      if (Math.hypot(point.x - prev.x, point.y - prev.y) < 0.2) return;
      studio.paint(stroke.settings.diameter, prev, point);
      stroke.points.push(point);
      if (mode === 'stamp')
        view.source({x: pin.x + point.x - stroke.points[0].x, y: pin.y + point.y - stroke.points[0].y});
    },
    cancel() {
      stroke = null;
      studio.clear();
      view.source(mode === 'stamp' ? pin : null);
    },
    async end() {
      if (!stroke) return;
      const {settings: options, points} = stroke;
      stroke = null;
      const job = studio.apply(points, options);
      refresh();
      try {
        const changed = await job;
        if (!dialog.open) return;
        refresh();
        if (!changed) settings.message('An dieser Stelle ist das Foto bereits unverändert.');
      } catch (error) {
        if (dialog.open) {
          refresh();
          settings.message(error.message, true);
        }
      }
    }
  });
  async function dismiss() {
    if (leaving || ctx.busy()) return;
    view.stop();
    if (!studio.touched && !studio.busy) return dialog.close();
    leaving = true;
    const leave = await decide(dialog, 'Retusche verwerfen?', 'Das Original bleibt erhalten.', 'Verwerfen', {
      cancel: 'Weiter bearbeiten',
      danger: true
    });
    if (leave) dialog.close();
    leaving = false;
  }
  dialog.addEventListener(
    'click',
    e => {
      if (e.target !== dialog && !e.target.closest('[data-gd=dismiss]')) return;
      if (e.target.closest('dialog') !== dialog) return;
      e.stopImmediatePropagation();
      e.preventDefault();
      void dismiss();
    },
    true
  );
  dialog.addEventListener('cancel', e => {
    e.preventDefault();
    void dismiss();
  });
  dialog.addEventListener('close', () => studio.close(), {once: true});
  function undo(redo) {
    if (view.drawing || busy() || !dialog.open || dialog.querySelector('dialog[open]')) return;
    view.edited();
    studio.history.travel(redo);
    refresh();
  }
  dialog.onkeydown = e => {
    if (e.key === 'Escape' && view.drawing) {
      e.preventDefault();
      view.stop();
      return;
    }
    if (e.ctrlKey || e.metaKey) {
      const key = e.key.toLowerCase();
      if (key === 'z' || key === 'y') {
        e.preventDefault();
        undo(key === 'y' || e.shiftKey);
      }
    }
  };
  dialog.addEventListener('input', () => {
    if (!busy()) {
      view.edited();
      refresh();
    }
  });
  dialog.addEventListener('click', e => {
    const el = e.target.closest('button');
    if (!el || el.closest('dialog') !== dialog || el.disabled || view.drawing || busy()) return;
    const {gd: key, value} = el.dataset;
    if (!['retouch-compare', 'retouch-zoom', 'retouch-pan'].includes(key)) view.edited();
    switch (key) {
      case 'tint-swatch':
        view.pan(false);
        get('[data-tint]').value = value;
        refresh();
        break;
      case 'retouch-mode':
        view.pan(false);
        mode = value;
        refresh();
        break;
      case 'clone-source':
        view.pan(false);
        pin = null;
        refresh();
        break;
      case 'retouch-pan':
        view.pan();
        break;
      case 'retouch-compare':
        view.toggle();
        view.source(mode === 'stamp' ? pin : null);
        break;
      case 'retouch-zoom':
        view.zoom(value);
        break;
      case 'retouch-undo':
        return undo(false);
      case 'retouch-redo':
        return undo(true);
      case 'retouch-reset':
        void decide(
          dialog,
          'Alle Pinselstriche entfernen?',
          'Der Verlauf dieser Retusche wird geleert.',
          'Zurücksetzen',
          {danger: true}
        ).then(yes => {
          if (!yes || !dialog.open || busy()) return;
          studio.reset();
          pin = null;
          refresh();
        });
        break;
      case 'retouch-apply':
        if (!studio.touched) return;
        return ctx.task('Kopie wird gespeichert …', async () => {
          await saveRetouch(ctx, item, source, studio.display);
          dialog.close();
          ctx.notify('Retusche in der Mediathek gespeichert.');
        });
    }
  });
  refresh();
}

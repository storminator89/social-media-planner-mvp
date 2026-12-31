import {vectorDialog} from './vector-dialog.js';
import {clipboardPayload, pasteClip, plainLayer} from './clipboard.js';
import {nudgeAxis} from './gradient-handles.js';
import {insertElement} from './element-panel.js';
import {nudgeControl} from './stroke-nodes.js';
import {action, inputAction, keepTyping} from './actions.js';
import {hits} from './layers.js';
import {uploadPhoto, insertPhoto} from './photos.js';
import {popup, esc} from './ui.js';
import {previewOriginal} from './photo-tools.js';
import {presetPhoto} from './photo-presets.js';

const keyMap = [
  ['Strg + K · /', 'Im Designer suchen'],
  ['Strg + F', 'Suchen und ersetzen'],
  ['T · R · C', 'Text, Rechteck, Kreis'],
  ['D', 'Zeichnen ein/aus'],
  ['B', 'Pfad zeichnen'],
  ['G', 'Seitenübersicht'],
  ['P', 'Beitragsvorschau'],
  ['Umschalt + R', 'Lineale und Hilfslinien ein/aus'],
  ['Alt + Ziehen', 'Beim Verschieben frei platzieren'],
  ['Umschalt + Ziehen', 'Gerader Strich beim Zeichnen'],
  ['Doppelklick', 'Text oder Ausschnitt bearbeiten'],
  ['Umschalt + Klick', 'Mehrfachauswahl'],
  ['Strg + Klick', 'Element in Gruppe auswählen'],
  ['Rechtsklick · ⇧ + F10', 'Aktionen und überlagerte Ebenen'],
  ['Alt + Klick', 'Darunterliegendes Element'],
  ['Enter', 'Text bearbeiten oder abschließen'],
  ['Strg + B / I / U', 'Fett, kursiv, unterstrichen'],
  ['Strg + ⇧ + 7 / 8 / 9', 'Nummern, Punkte, Checkliste'],
  ['⇧ + Enter', 'Zeilenumbruch ohne Listenpunkt'],
  ['Strg + Enter', 'Textbearbeitung beenden'],
  ['Foto ziehen', 'Im Rahmen ersetzen · ⇧ für neue Ebene'],
  ['Mausrad im Zuschnitt', 'Bild am Zeiger vergrößern'],
  ['Strg + G', 'Gruppieren'],
  ['Strg + Umschalt + G', 'Gruppe auflösen'],
  ['Strg + ⇧ + V', 'Zwischenablage öffnen'],
  ['Strg + D', 'Duplizieren'],
  ['Strg + C / V / X', 'Kopieren, einfügen, ausschneiden'],
  ['Alt + Strg + C / V', 'Stil kopieren und einsetzen'],
  ['Pinsel + Klick', 'Stil übertragen · ⇧ für mehrere Elemente'],
  ['Pfeiltasten', 'Verschieben · Umschalt für 10 px'],
  ['Bild ↑ / Bild ↓', 'Ebene nach vorn oder hinten'],
  ['Leertaste + Ziehen', 'Ansicht verschieben'],
  ['Strg + Mausrad', 'Zoom zum Mauszeiger'],
  ['Strg + 0', 'Einpassen'],
  ['Strg + Z / ⇧ Z', 'Rückgängig, wiederholen'],
  ['Strg + S', 'Speichern'],
  ['F2', 'Ebene umbenennen'],
  ['Esc', 'Auswahl schließen']
];
export function keyboardHelp(root) {
  const mac = /Mac|iPhone|iPad/.test(navigator.platform);
  popup(
    root,
    'Tastenkürzel',
    `<div class="gd-pop-body gd-keymap">${keyMap.map(([keys, title]) => `<div class="gd-row"><kbd>${esc(mac ? keys.replaceAll('Strg', '⌘') : keys)}</kbd><span>${esc(title)}</span></div>`).join('')}</div>`,
    'gd-shortcuts'
  );
}
function shortcuts(e, ctx) {
  const {s, stage, dispatch} = ctx;
  const cmd = e.ctrlKey || e.metaKey,
    k = e.key.toLowerCase(),
    shift = e.shiftKey;
  const inline = !!e.target.closest('.gd-inline');
  const field = e.target.closest('input,textarea,select');
  const fire = (name, value) => {
    e.preventDefault();
    dispatch(name, value);
  };
  if (e.isComposing) return;
  if (e.key === 'Escape') {
    e.preventDefault();
    ctx.escape();
    return;
  }
  if (cmd && k === 's') return fire('save');
  if (cmd && k === 'f') return fire('find');
  if (cmd && !e.altKey && !shift && k === 'k' && !stage.busy && !stage.crop) return fire('command');
  if (field) {
    if (k === 'enter' && e.target.matches('input:not([type=checkbox])')) {
      e.preventDefault();
      field.blur();
      if (stage.edit.active) stage.edit.focus();
    }
    return;
  }
  if (stage.busy) return;
  if (
    !inline &&
    !stage.crop &&
    !stage.drawing &&
    (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10'))
  )
    return fire('tools');
  if (nudgeAxis(ctx, e) || nudgeControl(ctx, e)) return;
  if (stage.crop && k === 'enter' && !e.target.closest('button')) return fire('finish-crop');
  if (stage.crop && !cmd && !e.target.closest('button')) return;
  if (cmd && shift && s.item?.type === 'text' && !s.locked && ['Digit7', 'Digit8', 'Digit9'].includes(e.code))
    return fire('letters', {Digit7: 'number', Digit8: 'bullet', Digit9: 'check'}[e.code]);
  if (cmd && (k === 'z' || k === 'y')) return fire(k === 'z' && !shift ? 'undo' : 'redo');
  if (cmd && s.item?.type === 'text' && ['b', 'i', 'u'].includes(k))
    return fire('mark', {b: 'bold', i: 'italic', u: 'underline'}[k]);
  if (inline) {
    if (k === 'enter' && cmd) {
      e.preventDefault();
      stage.stopText();
      stage.focus();
    }
    return;
  }
  if ((k === 'enter' || k === ' ') && e.target.closest('button')) return;
  if (!cmd && !e.altKey && shift && k === 'r') return fire('guide-visible');
  if (!cmd && !e.altKey && !shift && k === 'g') return fire('page-grid');
  if (!cmd && !e.altKey && k === 'd') return fire('start-draw');
  if (stage.drawing && k === 'enter') return fire('close-panel');
  if (stage.drawing && ![' ', '?', '0'].includes(k)) return;
  if (cmd) {
    if (k === '0') return fire('fit');
    if (k === 'a') {
      e.preventDefault();
      stage.stopText();
      s.select(s.layers.filter(l => !l.hidden && !l.locked).map(l => l.id));
      return;
    }
    if (k === 'g') return fire(shift ? 'ungroup' : 'group');
    if (e.altKey && ['c', 'v'].includes(k)) return fire(k === 'c' ? 'copy-style' : 'paste-style');
    if (k === 'v' && shift && !stage.crop) return fire('clipboard');
    if (s.ids.length && k === 'd') return fire('duplicate');
    return;
  }
  if (k === ' ') {
    e.preventDefault();
    stage.space(true);
    return;
  }
  if (k === '?') return fire('help');
  if (!cmd && !e.altKey && k === '/') return fire('command');
  if (!shift && !e.altKey && k === 'p') return fire('post-preview');
  if (!shift && !e.altKey && k === 'b') return fire('new-pen');
  if (k === 't') return fire('add-type', 'body');
  if (k === 'r' || k === 'c') return fire('shape', k === 'r' ? 'rect' : 'ellipse');
  if (!s.ids.length) return;
  if (k === 'f2' && s.item && !s.locked) return fire('rename-layer');
  if (k === 'enter' && s.item?.type === 'text') return fire('edit');
  if (k === 'backspace' || k === 'delete') return fire('remove');
  if (k === 'pageup' || k === 'pagedown')
    return fire('order', k === 'pageup' ? (shift ? 'front' : 'up') : shift ? 'back' : 'down');
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k) && !s.locked) {
    e.preventDefault();
    const step = shift ? 10 : 1;
    const dx = k === 'arrowleft' ? -step : k === 'arrowright' ? step : 0;
    const dy = k === 'arrowup' ? -step : k === 'arrowdown' ? step : 0;
    s.patch(item => {
      item.x += dx;
      item.y += dy;
    }, 'nudge');
  }
}
export function eventBindings(ctx) {
  const {root, stage, s, task, notify, library} = ctx;
  const controller = new AbortController();
  const listen = (name, fn) =>
    root.addEventListener(
      name,
      e => {
        try {
          fn(e);
        } catch (error) {
          notify(error.message);
          ctx.update('change');
        }
      },
      {signal: controller.signal}
    );
  let dragged = null;
  const dispatch = (key, value, e) => {
    if (ctx.busy()) return;
    void action(ctx, key, value, e)
      .catch(error => {
        notify(error.message);
        ctx.update('change');
      })
      .finally(() => {
        // Re-rendering a toolbar can remove the focused button. Keep shortcuts
        // in the active designer, without stealing focus from a dialog or field.
        if (
          root.open &&
          root.contains(stageNode) &&
          !root.querySelector('dialog[open]') &&
          (document.activeElement === document.body ||
            (root.contains(document.activeElement) && document.activeElement.matches('button:disabled'))) &&
          !ctx.busy()
        )
          stage.focus();
      });
  };
  const stageNode = root.querySelector('.gd-viewer');
  ctx.dispatch = dispatch;
  ctx.resumeShortcut = e => shortcuts(e, ctx);
  const presets =
    '[data-gd="filter"],[data-gd="frame"],[data-gd="effect"],[data-gd="photo-preset"]:not([data-reset-fx])';
  let previewButton = null;
  listen('pointermove', e => {
    const option = e.target.closest(presets);
    const item = s.item;
    if (
      !option ||
      option === previewButton ||
      e.pointerType !== 'mouse' ||
      stage.crop ||
      stage.edit.active ||
      s.locked ||
      ctx.busy()
    )
      return;
    previewButton = option;
    const {gd, value} = option.dataset;
    if (item?.type === 'photo' && gd === 'filter') stage.layerPreview({...item, filter: value, intensity: 1});
    if (item?.type === 'photo' && gd === 'frame') stage.layerPreview({...item, frame: value, radius: 0});
    if (item?.type === 'photo' && gd === 'photo-preset')
      stage.layerPreview(presetPhoto(item, ...value.split(':')));
    if (item?.type === 'text' && gd === 'effect') stage.layerPreview({...item, effect: value});
  });
  listen('pointerout', e => {
    if (previewButton && !previewButton.contains(e.relatedTarget)) {
      stage.layerPreview(null);
      previewButton = null;
    }
  });
  listen('pointerdown', e => {
    const button = e.target.closest('[data-gd="compare"]');
    if (button) {
      button.setPointerCapture(e.pointerId);
      previewOriginal(ctx, true);
    }
  });
  for (const name of ['pointerup', 'pointercancel', 'lostpointercapture'])
    listen(name, e => {
      if (e.target.closest('[data-gd="compare"]')) previewOriginal(ctx, false);
    });
  listen('keydown', e => {
    if (e.target.closest('[data-gd="compare"]') && [' ', 'Enter'].includes(e.key)) previewOriginal(ctx, true);
  });
  for (const name of ['keyup', 'focusout'])
    listen(name, e => {
      if (e.target.closest('[data-gd="compare"]')) previewOriginal(ctx, false);
    });
  listen('focusin', e => {
    const id = e.target.dataset?.quick;
    if (id && !ctx.busy()) {
      stage.stopText();
      s.select([id], 'field');
    }
  });
  function upload(file, target = ctx.photoTarget, point) {
    if (!file || ctx.busy()) return;
    stage.stopText();
    if (file.type === 'image/svg+xml' || /\.svg$/i.test(file.name)) return vectorDialog(ctx, file, point);
    void task('Bild wird gespeichert', async () => {
      const source = await uploadPhoto(library, file);
      await insertPhoto(ctx, source, target, point);
    });
  }
  listen('pointerdown', e => {
    if (!stage.edit.active || e.target.closest('.gd-inline')) return;
    if (e.target.closest('[data-tool-scroll]')) {
      e.preventDefault();
      return;
    }
    const button = e.target.closest('button[data-gd]');
    if (button && keepTyping(button.dataset.gd, button.dataset.value)) {
      e.preventDefault();
      return;
    }
    if (!e.target.closest('.gd-toolbar,.gd-panel-body,.gd-viewer')) stage.stopText();
  });
  listen('click', e => {
    const button = e.target.closest('button[data-gd]');
    if (button && !button.disabled) dispatch(button.dataset.gd, button.dataset.value, e);
  });
  listen('keydown', e => {
    e.stopPropagation();
    if (!ctx.busy()) shortcuts(e, ctx);
  });
  listen('keyup', e => {
    if (e.key === ' ') stage.space(false);
  });
  listen('input', e => {
    if (e.target.matches('input,textarea,select')) inputAction(ctx, e.target);
  });
  listen('cancel', e => {
    if (e.target.matches('[data-photo-input]')) ctx.uploadTarget = null;
  });
  listen('change', e => {
    const field = e.target;
    if (field.matches('[data-photo-input]')) {
      const file = field.files?.[0];
      field.value = '';
      const target = ctx.uploadTarget;
      ctx.uploadTarget = null;
      upload(file, target || ctx.photoTarget);
    } else if (field.matches('input,textarea,select')) inputAction(ctx, field, true);
  });
  function canvasEvent(e) {
    return (
      !e.defaultPrevented &&
      !e.target.closest('input,textarea,select,.gd-inline,[contenteditable=true],.gd-popup') &&
      !ctx.busy() &&
      !stage.busy &&
      !stage.drawing &&
      !stage.edit.active &&
      !stage.crop &&
      !root.querySelector('dialog[open]')
    );
  }
  for (const name of ['copy', 'cut'])
    listen(name, e => {
      if (!canvasEvent(e) || !s.ids.length || !window.getSelection()?.isCollapsed) return;
      dispatch(name, '', e);
    });
  listen('paste', e => {
    if (!canvasEvent(e)) return;
    const incoming = clipboardPayload(ctx.board, e.clipboardData);
    if (!incoming) return;
    e.preventDefault();
    if (incoming.clip) return pasteClip(ctx, incoming.clip);
    if (incoming.text) {
      const layer = plainLayer(s, incoming.text);
      if (layer) s.add([layer]);
      return;
    }
    if (incoming.expired) return notify('Das kopierte Element ist nicht mehr in der Ablage.');
    if (incoming.file) {
      upload(
        incoming.file,
        ctx.photoTarget ||
          (s.item?.type === 'blank' && !s.locked
            ? {blank: s.item, asLayer: true}
            : s.item?.type === 'photo' && !s.locked
              ? {id: s.item.id}
              : null)
      );
    }
  });
  listen('dragstart', e => {
    const target = e.target.closest('[draggable=true]');
    if (!target || target.closest('.gd-popup')) return;
    const {layerId, gd, value} = target.dataset;
    dragged = layerId
      ? {layerId}
      : gd === 'page'
        ? {page: Number(value)}
        : gd === 'use-image'
          ? {source: value}
          : gd === 'use-element'
            ? {element: value}
            : gd === 'paste-clip'
              ? {clip: value}
              : null;
    if (dragged) e.dataTransfer.setData('text/plain', 'Takt');
  });
  function layerDrop(e) {
    const row = e.target.closest('[data-layer-id]');
    if (!row) return;
    const {top, height} = row.getBoundingClientRect();
    return {row, above: e.clientY < top + height / 2};
  }
  function clearDrop() {
    root.querySelector('[data-drop-side]')?.removeAttribute('data-drop-side');
    root.classList.remove('gd-dropping');
    stage.dropPreview(null);
  }
  function targetAt(e) {
    if (e.shiftKey) return null;
    return hits(s.layers, stage.point(e)).find(l => l.type === 'photo') || null;
  }
  listen('dragend', () => {
    dragged = null;
    clearDrop();
  });
  listen('dragover', e => {
    const inside = e.target.closest('.gd-viewer');
    if ((inside && e.dataTransfer.types.includes('Files')) || dragged) {
      e.preventDefault();
      if (dragged?.layerId) {
        const place = layerDrop(e);
        const active = root.querySelector('[data-drop-side]');
        if (active !== place?.row) active?.removeAttribute('data-drop-side');
        if (place && place.row.dataset.layerId !== dragged.layerId)
          place.row.dataset.dropSide = place.above ? 'above' : 'below';
        return;
      }
      if (inside && (dragged?.element || dragged?.clip) && !stage.crop) {
        root.classList.add('gd-dropping');
        return;
      }
      if (inside && (dragged?.source || e.dataTransfer.types.includes('Files')) && !stage.crop) {
        const target = targetAt(e);
        root.classList.toggle('gd-dropping', !target);
        stage.dropPreview(target, dragged?.source);
      } else clearDrop();
    }
  });
  listen('dragleave', e => {
    if (!e.relatedTarget?.closest?.('.gd-viewer')) clearDrop();
  });
  listen('drop', e => {
    clearDrop();
    const current = dragged;
    dragged = null;
    e.preventDefault();
    if (e.target.closest('.gd-popup') || ctx.busy() || stage.crop) return;
    if (current?.page != null) {
      const target = e.target.closest('[data-gd="page"]');
      if (target) s.pageAction('move', current.page, Number(target.dataset.value));
      return;
    }
    if (current?.layerId) {
      const place = layerDrop(e);
      if (place)
        s.moveLayer(
          s.layers.find(l => l.id === current.layerId),
          s.layers.find(l => l.id === place.row.dataset.layerId),
          place.above
        );
      return;
    }
    if (!e.target.closest('.gd-viewer')) return;
    const at = stage.point(e);
    const item = targetAt(e);
    const target = item ? {id: item.id} : null;
    stage.stopText();
    if (current?.clip) return pasteClip(ctx, ctx.board.get(current.clip), 'auto', at);
    if (current?.element) {
      void task('Element wird eingefügt', () => insertElement(ctx, current.element, at));
      return;
    }
    if (current?.source) void task('Bild wird geladen', () => insertPhoto(ctx, current.source, target, at));
    else upload(e.dataTransfer.files[0], target, at);
  });
  return {
    close() {
      ctx.closeMenu?.();
      controller.abort();
    }
  };
}

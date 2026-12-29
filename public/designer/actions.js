import {clamp, uid, normalizeLayer, orderLayers} from './layers.js';
import {fitPhoto, layerStyle} from './styling.js';
import {offerAction, offerInput} from './retail.js';
import {filters, shapeElement} from './appearances.js';
import {newType, changeCase, insertPair, resizeType, listFonts, matchingType} from './typography.js';
import {searchImages, insertPhoto} from './photos.js';
import {loadFont} from './render.js';
import {insertTemplate} from './panels.js';
import {activeValue} from './toolbar.js';
import {pickFormat} from './formats.js';
import {resizeDesign} from './templates.js';
import {decide} from './ui.js';
import {copyWeek} from './market.js';
import {outputOptions} from './export.js';

const offerKeys = [
  'offer',
  'brand-card',
  'offer-table',
  'offer-import',
  'offer-logo',
  'offer-image',
  'offer-no-logo',
  'logo-colors',
  'calc-base',
  'remember-market',
  'forget-market'
];
const keepInline = [
  'mark',
  'case',
  'colors',
  'font-step',
  'swatch',
  'font',
  'font-group',
  'favorite',
  'align-text',
  'effect',
  'normal-space',
  'no-mark',
  'eyedropper',
  'close-panel',
  'zoom',
  'fit',
  'safe'
];

export function keepTyping(key, value) {
  return (
    keepInline.includes(key) ||
    (key === 'panel' && ['effects', 'fonts', 'spacing', 'colors', 'opacity'].includes(value))
  );
}
export function editColor(ctx, color, event = 'change') {
  const {s, stage, ink} = ctx;
  if (ink === 'background' || !s.item) {
    s.change(
      (doc, page) => {
        page.background = color;
      },
      {event, key: 'background'}
    );
  } else if (!s.locked) {
    s.property(ink, color, stage.edit.range, {key: 'color/' + ink, event});
  }
}
function onSelection(ctx, key, value, e) {
  const {s, stage} = ctx;
  const item = s.item;
  switch (key) {
    case 'duplicate':
      return s.duplicate();
    case 'remove':
      return s.remove();
    case 'group':
      return s.group(false);
    case 'ungroup':
      return s.group(true);
    case 'align':
      return s.align(value);
    case 'order':
      return s.order(value);
    case 'lock': {
      const locked = !s.locked;
      return s.change(() => {
        for (const l of s.selected) l.locked = locked;
      });
    }
    case 'hide':
      return s.change(
        () => {
          for (const l of s.selected) l.hidden = true;
        },
        {select: []}
      );
    case 'layer':
      return s.select(
        e?.shiftKey ? (s.ids.includes(value) ? s.ids.filter(k => k !== value) : [...s.ids, value]) : [value]
      );
    case 'layer-lock':
    case 'visible': {
      const layer = s.layers.find(l => l.id === value);
      const field = key === 'visible' ? 'hidden' : 'locked';
      if (layer)
        s.change(() => {
          layer[field] = !layer[field];
        });
      return;
    }
    case 'edit':
      return stage.startText(item);
    case 'copy-style':
      ctx.style = layerStyle(item);
      ctx.notify('Stil kopiert.');
      return;
    case 'paste-style': {
      if (!ctx.style || s.selected.some(l => l.type !== ctx.style.type))
        throw Error('Zuerst den Stil eines passenden Elements kopieren.');
      return s.patch(l => {
        if (l.type === 'text') delete l.weight;
        Object.assign(l, ctx.style.values);
      });
    }
    case 'copy':
    case 'cut':
      ctx.clipboard = structuredClone(s.selected);
      if (key === 'cut') s.remove();
      return;
    case 'paste':
      if (ctx.clipboard?.length) s.duplicate(ctx.clipboard);
      return;
    case 'background-photo':
      if (item?.type === 'photo' && !s.locked)
        s.change(
          (doc, page) => {
            Object.assign(item, {
              x: 0,
              y: 0,
              w: doc.size.width,
              h: doc.size.height,
              fit: 'cover',
              angle: 0,
              radius: 0,
              locked: true
            });
            page.layers = orderLayers(page.layers, [item.id], 'back');
          },
          {select: []}
        );
      return;
    case 'replace':
      if (item?.type === 'photo') ctx.choosePhoto({id: item.id});
      return;
    case 'photo-fit':
      return s.patch({fit: value, zoom: 1, panX: 0.5, panY: 0.5});
    case 'flip':
      return s.patch(l => (l.flip = !l.flip));
    case 'crop':
      if (item?.type === 'photo') {
        const current = !!stage.crop;
        stage.cropMode(!current);
        ctx.selectPanel(current && ctx.narrow() ? '' : 'photo');
      }
      return;
    case 'finish-crop':
      stage.cropMode(false);
      ctx.selectPanel('');
      return;
    case 'filter': {
      const [, brightness, contrast, saturation] = filters[value];
      return s.patch({brightness, contrast, saturation});
    }
    case 'reset-photo':
      return s.patch(fitPhoto);
    case 'outline':
      return s.patch(l => (l.outline = !l.outline));
    case 'mark': {
      if (item?.type !== 'text') return;
      const selection = stage.edit.range;
      const next = !activeValue(item, selection, value);
      return s.property(value, next, selection);
    }
    case 'font-step':
      return s.patch(l => resizeType(l, l.size + Number(value)), 'font-size');
    case 'case':
      return s.patch(l => changeCase(l, stage.edit.range));
    case 'align-text':
      return s.patch({align: value});
    case 'effect':
      return s.patch({effect: value});
    case 'normal-space':
      return s.patch(l => {
        delete l.weight;
        l.leading = 1.04;
        l.tracking = 0;
      });
  }
}

export async function action(ctx, key, value = '', e) {
  const {s, stage, root, selectPanel, task, notify} = ctx;
  const hadText = !!stage.edit.active;
  if (!keepTyping(key, value)) stage.stopText();
  if (offerKeys.includes(key)) return offerAction(ctx, key, value);
  switch (key) {
    case 'back':
      return ctx.leave(true);
    case 'exit':
      return ctx.leave(false);
    case 'save':
      return ctx.save();
    case 'export':
      return outputOptions(ctx);
    case 'help':
      return ctx.shortcuts();
    case 'fit':
      return stage.zoom(null);
    case 'zoom':
      return stage.zoom(stage.scale * (value === 'in' ? 1.2 : 1 / 1.2));
    case 'safe':
      stage.toggleSafe();
      ctx.update('tools');
      return;
    case 'panel':
      if (value === 'colors') ctx.ink = s.item?.color && !s.locked ? 'color' : 'background';
      return selectPanel(value === ctx.panel ? '' : value);
    case 'close-panel':
      return selectPanel('');
    case 'tools':
      return selectPanel(ctx.panel === 'actions' ? '' : 'actions');
    case 'undo':
    case 'redo':
      return s.travel(key);
    case 'page':
      return s.navigate(Number(value));
    case 'remove-page':
      if (
        s.data.pages.length > 1 &&
        (await decide(root, 'Seite löschen?', 'Seite ' + (s.index + 1) + ' aus dem Design entfernen?', 'Löschen', {
          danger: true,
          icon: 'trash'
        }))
      )
        s.pageAction('remove');
      return;
    case 'duplicate-page':
      return s.pageAction('duplicate');
    case 'page-left':
      return s.pageAction('move', s.index, s.index - 1);
    case 'page-right':
      return s.pageAction('move', s.index, s.index + 1);
    case 'add-page':
      s.pageAction('add');
      selectPanel('templates');
      return;
    case 'week-copy':
      return ctx.copy(copyWeek(s.data));
    case 'format': {
      const result = await pickFormat(root, s.size, true);
      if (!result) return;
      const next = resizeDesign(s.data, result.size);
      if (result.copy) {
        next.name = s.data.name.slice(0, 63).toWellFormed() + ' · ' + next.size.width + ' × ' + next.size.height;
        return ctx.copy(next);
      }
      return s.change(doc => Object.assign(doc, next), {event: 'format', select: []});
    }
    case 'template':
      return insertTemplate(ctx, value);
    case 'add-type': {
      const layer = newType(s, value);
      s.add([layer]);
      if (ctx.narrow()) selectPanel('');
      stage.startText(layer);
      return;
    }
    case 'pair':
      return task('Schrift wird geladen', async () => {
        await insertPair(s, Number(value));
        if (ctx.narrow()) selectPanel('');
      });
    case 'shape':
      if (ctx.panel === 'shape' && s.item?.type === 'shape') s.patch({shape: value});
      else {
        s.add([shapeElement(s, value)]);
        if (ctx.narrow()) selectPanel('');
      }
      return;
    case 'add-mode':
      ctx.photoTarget = null;
      return selectPanel(ctx.narrow() ? '' : 'photos');
    case 'upload':
      return root.querySelector('[data-photo-input]').click();
    case 'use-image':
      return task('Bild wird geladen', () => insertPhoto(ctx, value, ctx.photoTarget));
    case 'assist': {
      const {page, item} = s;
      const target = value === 'text' ? root.querySelector('[data-edit-text]') : null;
      const photo = value === 'image' ? ctx.photoTarget : null;
      if (value === 'text' && (!target || item?.locked)) return;
      s.history.reset();
      const stillCurrent = () => root.open && page === s.page && item === s.item && !ctx.busy();
      ctx.host.assist({
        mode: value,
        target,
        source: target?.value ?? '',
        task: 'Grafiktext',
        artwork: true,
        stillCurrent,
        imageLabel: photo ? 'Bild ersetzen' : 'Ins Design',
        async attach(media) {
          if (!stillCurrent())
            throw Error('Das Design hat sich geändert. Bitte das Bild in der Mediathek auswählen.');
          await insertPhoto(ctx, 'media:' + media.id, photo);
        }
      });
      return;
    }
    case 'font': {
      const id = s.item?.id,
        index = s.index;
      const all = root.querySelector('[name="replace-font"]:checked'),
        prior = s.item?.font;
      await loadFont(value);
      if (s.item?.id !== id || index !== s.index || s.item?.type !== 'text' || s.item.font !== prior || s.locked)
        return;
      if (all?.isConnected) {
        s.change(
          doc => {
            for (const l of matchingType(doc, prior)) l.font = value;
          },
          {event: 'format'}
        );
      } else s.patch({font: value});
      if (ctx.narrow()) selectPanel('');
      if (hadText) stage.edit.focus();
      return;
    }
    case 'favorite':
      ctx.prefs.toggle(value);
      return listFonts(root, ctx);
    case 'font-group':
      ctx.prefs.filter = value;
      return selectPanel('fonts');
    case 'colors':
      ctx.ink = value;
      return selectPanel('colors');
    case 'swatch':
      return editColor(ctx, value);
    case 'transparent':
      ctx.ink = 'background';
      return editColor(ctx, 'transparent');
    case 'no-mark':
      return editColor(ctx, null);
    case 'eyedropper': {
      if (!window.EyeDropper) return;
      try {
        const result = await new window.EyeDropper().open();
        editColor(ctx, result.sRGBHex);
      } catch {
        /* cancelled */
      }
      return;
    }
    default:
      return onSelection(ctx, key, value, e);
  }
}

export function inputAction(ctx, input, commit = false) {
  const {s, root, stage} = ctx;
  const has = k => input.hasAttribute('data-' + k);
  if (has('filename')) {
    const name = input.value.trim();
    if (name) s.change(doc => (doc.name = name), {key: 'name', event: 'input'});
    if (commit) input.value = s.data.name;
  } else if (has('zoom')) stage.zoom(input.valueAsNumber / 100);
  else if (has('template-filter')) {
    ctx.filter = input.value;
    ctx.selectPanel('templates');
  }
  // The change event on blur occurs between pointerdown and click. Replacing
  // the results at that point would discard the first font click after typing.
  else if (has('font-query')) {
    if (ctx.prefs.query !== input.value) {
      ctx.prefs.query = input.value;
      listFonts(root, ctx);
    }
  } else if (has('image-search')) searchImages(root, input.value);
  else if (has('edit-text') && s.item?.type === 'text') s.setText(s.item.id, input.value);
  else if (has('range')) {
    if (!Number.isFinite(input.valueAsNumber)) return;
    const value = input.valueAsNumber / Number(input.dataset.scale);
    input.closest('label').querySelector('output').textContent = input.value + input.dataset.unit;
    if (input.dataset.range === 'weight') {
      s.patch(
        l => {
          l.weight = value;
          l.bold = value >= 600;
        },
        'weight',
        'input'
      );
      if (commit) ctx.update('tools');
    } else s.property(input.dataset.range, value, null, {event: 'input', key: input.dataset.range});
  } else if (has('position') || has('font-size')) {
    if (!commit) return;
    const n = input.valueAsNumber;
    if (!Number.isFinite(n) || !input.validity.valid) {
      ctx.update('change');
      return;
    }
    if (has('font-size')) s.patch(l => resizeType(l, n), 'font-size');
    else s.patch({[input.dataset.position]: n});
  } else if (has('hex') || has('hue')) {
    const hex = input.value.trim().replace(/^#/, '');
    if (!/^[a-f0-9]{6}$/i.test(hex)) {
      if (commit) input.value = root.querySelector('[data-hue]').value;
      return;
    }
    const color = '#' + hex;
    editColor(ctx, color, 'input');
    const other = root.querySelector(has('hue') ? '[data-hex]' : '[data-hue]');
    if (other) other.value = color;
  } else if (ctx.panel === 'offers') offerInput(ctx, input, commit);
}

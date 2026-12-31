import {applyInks, selectIllustration} from './vector-palette.js';
import {mockupDialog} from './mockup-dialog.js';
import {combineDialog} from './combine-dialog.js';
import {penDialog} from './pen-dialog.js';
import {vectorDialog, vectorSave} from './vector-dialog.js';
import {versionDialog} from './version-dialog.js';
import {postPreview} from './post-preview.js';
import {canvasMenu} from './canvas-menu.js';
import {rememberSelection, clipboardDialog} from './clipboard-ui.js';
import {pasteClip} from './clipboard.js';
import {pageLayersDialog} from './page-layers-dialog.js';
import {pageDialog} from './page-dialog.js';
import {brandHub} from './brand-dialog.js';
import {commandDialog} from './command-dialog.js';
import {chartDialog} from './chart-dialog.js';
import {qrDialog} from './qr-dialog.js';
import {fillDialog} from './fill-dialog.js';
import {designBlends} from '../workflows/design-model.mjs';
import {letterDialog} from './letter-dialog.js';
import {motionDialog} from './motion-dialog.js';
import {seriesDialog} from './series-dialog.js';
import {gradientAction, gradientInput} from './gradient-panel.js';
import {clearFill} from './gradients.js';
import {elementAction, editElementColor} from './element-panel.js';
import {reshapeStroke} from './stroke-nodes.js';
import {chooseTip, strokeInput} from './stroke-panel.js';
import {styleAction} from './style-panel.js';
import {clamp, uid, normalizeLayer, orderLayers} from './layers.js';
import {layerStyle, applyStyle} from './styling.js';
import {photoPaintColors} from './photo-presets.js';
import {collage} from './collage.js';
import {exchangePhotos} from './grids.js';
import {offerAction, offerInput} from './retail.js';
import {shapeElement, currentColor} from './appearances.js';
import {colorTargets} from './palette.js';
import {
  newType,
  changeCase,
  insertPair,
  resizeType,
  listFonts,
  matchingType,
  replaceFont
} from './typography.js';
import {clearStyles, toggleList} from './text-tools.js';
import {partial, atStyle} from './text.js';
import {searchImages, insertPhoto} from './photos.js';
import {loadFont} from './render.js';
import {switchLayout, switchSubject, switchScene} from './switch-dialog.js';
import {copyPrintLink} from './print-link.js';
import {insertTemplate} from './panels.js';
import {addLayer, newLayerMenu, renameLayer} from './layer-panel.js';
import {activeValue} from './toolbar.js';
import {pickFormat} from './formats.js';
import {variantDialog} from './variant-dialog.js';
import {formatSet} from './format-set.js';
import {formatFor} from '../workflows/design-formats.mjs';
import {formatTitle, pixels} from './ui.js';
import {decide} from './ui.js';
import {copyWeek} from './market.js';
import {panoramaDialog} from './panorama-dialog.js';
import {masterAction, saveTemplate} from './master-dialog.js';
import {arrangeDialog} from './arrange-panel.js';
import {guideAction} from './ruler-panel.js';
import {outputOptions} from './export.js';
import {findAndReplace} from './quick-edit.js';
import {cropAction, photoAction} from './photo-tools.js';

const offerKeys = [
  'offer',
  'brand-card',
  'offer-table',
  'product-slides',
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
  'undo',
  'redo',
  'text-height',
  'mark',
  'case',
  'colors',
  'font-step',
  'letters',
  'script',
  'valign',
  'clear-styles',
  'swatch',
  'font',
  'font-group',
  'favorite',
  'align-text',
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
    (key === 'panel' && ['fonts', 'spacing', 'colors', 'opacity', 'lists'].includes(value))
  );
}
export function editColor(ctx, color, event = 'change') {
  const {s, stage, ink} = ctx;
  const before = currentColor(s, ink, stage.edit.range);
  if (color !== before) {
    const from = ctx.colorSwap?.to === before ? ctx.colorSwap.from : before;
    ctx.colorSwap =
      ink !== 'highlight' && color && color !== 'transparent' && from !== 'transparent'
        ? {from, to: color}
        : null;
  }
  if (ink === 'background' || !s.item) {
    s.change(
      (doc, page) => {
        delete page.gradient;
        page.background = color;
      },
      {event, key: 'background'}
    );
  } else if (!s.locked) {
    if (s.item.gradient && ink === 'accent' && s.item.type === 'text') {
      s.patch(
        l => {
          l.accent = color;
          l.gradient.stops.at(-1).color = color;
        },
        'color/accent',
        event
      );
    } else s.property(ink, color, stage.edit.range, {key: 'color/' + ink, event});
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
        ctx.multiLayers || e?.shiftKey || e?.ctrlKey || e?.metaKey
          ? s.ids.includes(value)
            ? s.ids.filter(k => k !== value)
            : [...s.ids, value]
          : [value]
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
    case 'paint-style':
      ctx.board.style = layerStyle(item);
      stage.styleBrush(ctx.board.style);
      return;
    case 'copy-style':
      ctx.board.style = layerStyle(item);
      ctx.notify('Stil kopiert.');
      return;
    case 'paste-style': {
      if (!ctx.board.style || s.selected.some(l => l.type !== ctx.board.style.type))
        throw Error('Zuerst den Stil eines passenden Elements kopieren.');
      return s.patch(l => applyStyle(l, ctx.board.style));
    }
    case 'copy':
    case 'cut':
      return rememberSelection(ctx, key === 'cut', e);
    case 'background-photo':
      if (item?.type === 'photo' && !s.locked)
        s.change(
          (doc, page) => {
            for (const name of ['grid', 'frame', 'border', 'edgeColor']) delete item[name];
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
    case 'flip':
      return s.patch(l => (l.flip = !l.flip));
    case 'outline':
      return s.patch(l => (l.outline = !l.outline));
    case 'mark': {
      if (item?.type !== 'text') return;
      const selection = stage.edit.range;
      const next = !activeValue(item, selection, value);
      return s.property(value, next, selection);
    }
    case 'font-step': {
      const range = stage.edit.range;
      const scale = partial(item, range) ? atStyle(item, range.from, 'scale') : 1;
      return s.patch(l => resizeType(l, l.size * scale + Number(value), range), 'font-size');
    }
    case 'script': {
      const range = stage.edit.range;
      const before = atStyle(item, range?.from || 0, 'script');
      return s.property('script', before === value ? null : value, range);
    }
    case 'valign':
      return s.patch({valign: value});
    case 'text-height':
      return s.patch({autoHeight: value === 'auto'});
    case 'clear-styles':
      return s.patch(l => clearStyles(l, stage.edit.range));
    case 'case':
    case 'letters': {
      if (item?.type !== 'text' || s.locked) return;
      const range = stage.edit.range;
      let next;
      s.patch(l => {
        next = key === 'case' ? changeCase(l, range) : toggleList(l, range, value);
      });
      if (stage.edit.active && next) stage.edit.setRange(next);
      if (key === 'letters') ctx.selectPanel('');
      return;
    }
    case 'align-text':
      return s.patch(l => {
        l.align = value;
        if (l.letterPath?.trip === 'once' && !l.letterPath.distributed)
          l.letterPath.offset = {left: 0, center: 500, right: 1000}[value];
      });
    case 'adjust-fill':
    case 'photo-fill':
      return fillDialog(ctx);
    case 'photo-fill-reset':
      return s.patch(l => delete l.photoFill);
    case 'blend':
      if (!Object.hasOwn(designBlends, value) || !s.item || s.item.type === 'blank') return;
      stage.layerPreview(null);
      return s.patch(l => {
        if (value === 'normal') delete l.blend;
        else l.blend = value;
      });
    case 'effect':
      return s.patch(l => {
        if (value === 'gradient' || value === 'hollow') delete l.photoFill;
        if (value !== 'gradient') clearFill(l);
        l.effect = value;
      });
    case 'bend':
      return s.patch({bend: Number(value)});
    case 'normal-space':
      return s.patch(l => {
        delete l.weight;
        l.leading = 1.04;
        l.tracking = 0;
      });
    default:
      return photoAction(ctx, key, value);
  }
}

export async function action(ctx, key, value = '', e) {
  const {s, stage, root, selectPanel, task, notify} = ctx;
  const hadText = !!stage.edit.active;
  if (
    (key === 'command' || key === 'versions' || key === 'page-grid' || key === 'post-preview') &&
    stage.crop
  )
    return notify('Schließe zuerst den Zuschnitt ab.');
  if (cropAction(ctx, key, value)) return;
  if (stage.painting && key !== 'paint-style') {
    stage.styleBrush(null);
    if (key === 'end-brush') return;
  }
  if (!keepTyping(key, value)) stage.stopText();
  if (key === 'clipboard') return clipboardDialog(ctx);
  if (key === 'paste' || key === 'paste-clip') {
    pasteClip(ctx, key === 'paste' ? ctx.board.latest : ctx.board.get(value));
    if (ctx.narrow()) ctx.selectPanel('');
    return;
  }
  if (key === 'brands') {
    const changed = await brandHub(ctx);
    if (changed) {
      ctx.retail.colors = !!ctx.library.index.market?.profile?.colors.length;
      ctx.retail.fonts = !!ctx.library.index.market?.profile?.fonts;
      if (ctx.panel) ctx.selectPanel(ctx.panel);
    }
    return;
  }
  if (key === 'versions') return versionDialog(ctx);
  if (key === 'post-preview') return postPreview(ctx);
  if (key === 'command') return commandDialog(ctx);
  if (key === 'page-grid') return pageDialog(ctx);
  if (key === 'pass-layers') return pageLayersDialog(ctx);
  if (key === 'arrange') return arrangeDialog(ctx);
  if (key === 'animate-timeline') return motionDialog(ctx, {timing: true});
  if (key === 'animate') return motionDialog(ctx);
  if (key === 'text-path') return letterDialog(ctx);
  if (key === 'unbend')
    return s.patch(l => {
      if (l.type === 'text') {
        delete l.letterPath;
        delete l.bend;
      }
    });
  if (key.startsWith('guide-')) return guideAction(ctx, key, value);
  if (key === 'panel' && value === 'guides' && ctx.panel !== 'guides') {
    stage.rulers.show();
    stage.fit();
  }
  if (offerKeys.includes(key)) return offerAction(ctx, key, value);
  if (key === 'open-gradient' || key.startsWith('grad-')) return gradientAction(ctx, key, value);
  switch (key) {
    case 'browse-elements':
    case 'use-element':
    case 'manage-element':
    case 'save-element':
    case 'element-type':
    case 'element-photo':
      return elementAction(ctx, key, value);
    case 'start-draw':
      if (ctx.panel === 'draw') return selectPanel('');
      if (s.ids.length) s.select([]);
      selectPanel('draw');
      stage.focus();
      return;
    case 'curve-preset':
      if (s.item?.shape === 'ink' && !s.locked) return s.patch(reshapeStroke(s.item, value));
      return;
    case 'edit-stroke':
      return selectPanel('stroke');
    case 'choose-tip':
    case 'tip-color':
      return chooseTip(ctx, key, value);
    case 'new-style':
    case 'style-mode':
    case 'use-style':
    case 'remix-style':
    case 'edit-style':
      return styleAction(ctx, key, value, e);
    case 'new-chart':
      return chartDialog(ctx, null, value || 'bars');
    case 'edit-chart': {
      const target = value ? s.layers.find(l => l.id === value) : s.item;
      if (target?.type === 'chart') return chartDialog(ctx, target);
      return;
    }
    case 'combine-shapes':
      return combineDialog(ctx);
    case 'new-pen':
      return penDialog(ctx);
    case 'edit-pen':
      return penDialog(ctx, s.item);
    case 'new-vector':
      return vectorDialog(ctx);
    case 'vector-export':
      return vectorSave(s.selected, s.data.name);
    case 'new-qr':
      return qrDialog(ctx);
    case 'edit-qr': {
      const target = value ? s.layers.find(l => l.id === value) : s.item;
      if (target?.type === 'qr') return qrDialog(ctx, target);
      return;
    }
    case 'new-layer':
      return newLayerMenu(ctx);
    case 'add-layer':
    case 'fill-layer':
      if (value === 'chart') return chartDialog(ctx, key === 'fill-layer' ? s.item : null);
      if (value === 'qr') return qrDialog(ctx, key === 'fill-layer' ? s.item : null);
      return addLayer(ctx, value, key === 'fill-layer');
    case 'multi-layers':
      ctx.multiLayers = !ctx.multiLayers;
      return ctx.update('change');
    case 'rename-layer':
      return renameLayer(ctx);
    case 'back':
      return ctx.leave(true);
    case 'series':
      return seriesDialog(ctx);
    case 'find':
      return findAndReplace(ctx);
    case 'mockup':
      return mockupDialog(ctx);
    case 'panorama':
      if (value) s.select([value]);
      return panoramaDialog(ctx);
    case 'collage':
      return collage(ctx, value === 'edit');
    case 'show-frames': {
      const area = root.querySelector('[data-frames]');
      area.hidden = !area.hidden;
      root.querySelector('[data-gd="show-frames"]').setAttribute('aria-expanded', String(!area.hidden));
      return;
    }
    case 'new-frame':
      return ctx.choosePhoto({frame: value});
    case 'swap-images':
      if (s.selected.length === 2) return s.change(() => exchangePhotos(...s.selected));
      return;
    case 'change-scene':
      return ctx.choosePhoto({id: 'print-scene', back: ctx.panel});
    case 'quick-photo':
      if (s.layers.find(l => l.id === value)?.photoFill) {
        s.select([value]);
        return fillDialog(ctx);
      }
      return ctx.choosePhoto({id: value, quick: true});
    case 'quick-type':
      s.select([value]);
      if (ctx.narrow()) selectPanel('');
      return stage.startText(s.item);
    case 'exit':
      return ctx.leave(false);
    case 'save':
      return ctx.save();
    case 'use-master':
      return masterAction(ctx, 'use-master', value);
    case 'save-master':
      return saveTemplate(ctx, s.data, () => {
        ctx.filter = 'Eigene';
        ctx.templateQuery = '';
        ctx.selectPanel('templates');
      });
    case 'print-pdf':
    case 'export-video':
    case 'export':
      return outputOptions(ctx, key);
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
      return canvasMenu(ctx, e);
    case 'undo':
    case 'redo': {
      const owner = stage.edit.active,
        index = s.index,
        range = stage.edit.range;
      const before = s.item?.text;
      s.travel(key);
      if (
        !owner ||
        !range ||
        s.index !== index ||
        s.item?.id !== owner ||
        s.locked ||
        s.item.hidden ||
        s.item.type !== 'text' ||
        stage.edit.active
      )
        return;
      const item = s.item;
      const delta = item.text.length - before.length;
      const at = clamp(range.to + delta, 0, item.text.length);
      stage.startText(item);
      stage.edit.setRange(before === item.text ? range : {from: at, to: at});
      return;
    }
    case 'page':
      return s.navigate(Number(value));
    case 'remove-page':
      if (
        s.data.pages.length > 1 &&
        (await decide(
          root,
          'Seite löschen?',
          'Seite ' + (s.index + 1) + ' aus dem Design entfernen?',
          'Löschen',
          {
            danger: true,
            icon: 'trash'
          }
        ))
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
    case 'variant-sets':
    case 'format': {
      const indices = s.data.pages.map((_, i) => i);
      const type = s.data.pages.some(p => p.background === 'transparent') ? 'image/png' : 'image/jpeg';
      if (key === 'variant-sets') return formatSet(root, ctx, indices, type);
      const initial = s.data;
      while (root.isConnected && initial === s.data) {
        const result = await pickFormat(root, s.size, true);
        if (!result || !root.isConnected || s.data !== initial) return;
        if (result.multiple) return formatSet(root, ctx, indices, type);
        const size = formatFor(result.size);
        const answer = await variantDialog(root, {
          pictures: ctx.pictures,
          data: initial,
          size,
          indices,
          at: s.index,
          action: result.copy ? 'Kopie öffnen' : 'Größe ändern'
        });
        if (!answer) continue;
        if (!root.isConnected || initial !== s.data) return;
        const {doc, at} = answer;
        if (result.copy) {
          doc.name =
            initial.name.slice(0, 43).trim().toWellFormed() +
            ' · ' +
            (size.platform ? formatTitle(size) : pixels(size)).slice(0, 43).toWellFormed();
          return ctx.copy(doc, at);
        }
        return s.change(next => Object.assign(next, doc), {event: 'format', index: at, select: []});
      }
      return;
    }
    case 'print-inks':
      return selectIllustration(ctx);
    case 'apply-inks':
    case 'flip-inks':
      return applyInks(ctx, value, key === 'flip-inks');
    case 'print-link':
      return copyPrintLink(ctx);
    case 'switch-scene':
      return switchScene(ctx);
    case 'switch-subject':
    case 'print-picture':
      return switchSubject(ctx, key === 'print-picture');
    case 'switch-layout':
      return switchLayout(ctx);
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
      if (ctx.panel === 'shape' && s.item?.type === 'shape')
        s.patch(l => {
          delete l.vector;
          l.shape = value;
        });
      else {
        s.add([shapeElement(s, value)]);
        if (ctx.narrow()) selectPanel('');
      }
      return;
    case 'add-mode':
      if (ctx.photoTarget?.back) return selectPanel(ctx.photoTarget.back);
      if (ctx.photoTarget?.asLayer) return selectPanel('layers');
      if (ctx.photoTarget?.parts) return selectPanel('adjust');
      if (ctx.photoTarget?.quick) return selectPanel('quick');
      ctx.photoTarget = null;
      return selectPanel(ctx.narrow() ? '' : 'photos');
    case 'upload':
      ctx.uploadTarget = null;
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
      if (s.item?.type !== 'text' || s.locked) return;
      const range = stage.edit.range;
      const all = root.querySelector('[name="replace-font"]:checked'),
        prior = partial(s.item, range) ? atStyle(s.item, range.from, 'font') : s.item.font;
      const before = s.item;
      const serial = (ctx.fontRequest = (ctx.fontRequest || 0) + 1);
      await loadFont(value);
      if (
        s.item?.id !== id ||
        index !== s.index ||
        before !== s.item ||
        s.locked ||
        ctx.fontRequest !== serial ||
        ctx.panel !== 'fonts' ||
        range !== stage.edit.range
      )
        return;
      if (all?.isConnected) {
        s.change(
          doc => {
            for (const l of matchingType(doc, prior)) replaceFont(l, prior, value);
          },
          {event: 'format'}
        );
      } else s.property('font', value, range);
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
      ctx.colorSwap = null;
      return selectPanel('colors');
    case 'replace-ink': {
      if (!ctx.colorSwap) return;
      const {from, to} = ctx.colorSwap;
      ctx.colorSwap = null;
      return s.change(
        doc => {
          for (const {owner, key} of colorTargets(doc, from)) owner[key] = to;
        },
        {event: 'format'}
      );
    }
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
  if (has('grad-input')) return gradientInput(ctx, input, commit);
  if (has('piece-text') && ctx.panel === 'adjust' && s.ids.includes(input.dataset.pieceText)) {
    if (!commit) s.setText(input.dataset.pieceText, input.value);
    return;
  }
  if (has('piece-color')) return editElementColor(ctx, input, commit);
  if (has('stroke')) return strokeInput(ctx, input, commit);
  if (has('filename')) {
    const name = input.value.trim();
    if (name) s.change(doc => (doc.name = name), {key: 'name', event: 'input'});
    if (commit) input.value = s.data.name;
  } else if (has('zoom')) stage.zoom(input.valueAsNumber / 100);
  else if (has('template-filter') && ctx.filter !== input.value) {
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
  } else if (has('quick')) s.setText(input.dataset.quick, input.value);
  else if (has('image-search')) searchImages(root, input.value);
  else if (has('picture-topic')) {
    if (ctx.photoTarget?.id === 'print-scene') ctx.photoTarget.topic = input.value;
    else ctx.pictureTopic = input.value;
    searchImages(root, root.querySelector('[data-image-search]')?.value || '');
  } else if (has('edit-text') && s.item?.type === 'text') s.setText(s.item.id, input.value);
  else if (has('fx-ink')) {
    const key = input.dataset.fxInk;
    if (s.item?.type === 'photo' && photoPaintColors.includes(key) && /^#[0-9a-f]{6}$/i.test(input.value)) {
      s.patch({[key]: input.value}, key, 'input');
      if (commit) ctx.update('change');
    }
  } else if (has('edge')) {
    if (s.item?.type === 'photo')
      s.patch(
        l => {
          l.edgeColor = input.value;
          if (!l.border) l.border = 0.025;
        },
        'edgeColor',
        'input'
      );
    const slider = root.querySelector('[data-range="border"]');
    if (slider) {
      slider.value = String(100 * s.item.border);
      slider.closest('label').querySelector('output').textContent = slider.value + '%';
    }
  } else if (has('range')) {
    if (!Number.isFinite(input.valueAsNumber)) return;
    const value = input.valueAsNumber / Number(input.dataset.scale);
    input.closest('label').querySelector('output').textContent = input.value + input.dataset.unit;
    if (has('crop-range')) {
      stage.adjustCrop({[input.dataset.range]: value});
      return;
    }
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
    } else {
      const field = input.dataset.range;
      // Slider properties may be absent on designs saved with older versions.
      s.patch({[field]: value}, field, 'input');
      if (field === 'bend') {
        for (const b of root.querySelectorAll('[data-gd="bend"]'))
          b.setAttribute('aria-pressed', String(Number(b.dataset.value) === value));
      }
    }
  } else if (has('position') || has('font-size')) {
    if (!commit) return;
    const n = input.valueAsNumber;
    if (!Number.isFinite(n) || !input.validity.valid) {
      ctx.update('change');
      return;
    }
    if (has('font-size')) s.patch(l => resizeType(l, n, stage.edit.range), 'font-size');
    else
      s.patch(l => {
        l[input.dataset.position] = n;
        if (l.type === 'text' && input.dataset.position === 'h' && l.autoHeight) l.autoHeight = false;
      });
  } else if (has('hex') || has('hue')) {
    const hex = input.value.trim().replace(/^#/, '');
    if (!/^[a-f0-9]{6}$/i.test(hex)) {
      if (commit) input.value = root.querySelector('[data-hue]').value;
      return;
    }
    const color = '#' + hex;
    editColor(ctx, color, 'input');
    if (commit) ctx.update('change');
    const other = root.querySelector(has('hue') ? '[data-hex]' : '[data-hue]');
    if (other) other.value = color;
  } else if (ctx.panel === 'offers') offerInput(ctx, input, commit);
}

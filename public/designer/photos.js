import {editableScene} from './switch-scene.js';
import {isScene, sceneTerms, sceneChoices} from './atelier-library.js';
import {topics, topicById} from './topics.js';
import {searchTerms} from './template-search.js';
import {inspectFile} from './raster-file.js';
import {seasonalProduct} from './season-stock.js';
import {designArtwork, marketArtwork, stockPhotos, aiMarks, aiPhotos} from '../workflows/design-model.mjs';
import {isSavedImage} from '../saved-images.js';
import {centerBox, createLayer, shorter, clamp} from './layers.js';
import {replaceProductPhoto, replaceSource} from './offers.js';
import {setShopLogo, weeklyPage} from './market.js';
import {sourceBox} from './render.js';
import {changeText} from './text.js';
import {frameOptions} from './photo-tools.js';
import {presetPhoto} from './photo-presets.js';
import {btn, icon, esc} from './ui.js';

export const uploadControl =
  '<input type="file" data-photo-input hidden accept="image/png,image/jpeg,image/webp">';
function picture(key, title) {
  return `<button type="button" class="gd-pic" data-gd="use-image" data-value="${esc(key)}"
    title="${esc(title)}" aria-label="${esc(title)}" draggable="true"><canvas data-art="${esc(key)}" aria-hidden="true"></canvas></button>`;
}
export const isProduct = (key) =>
  marketArtwork.includes(key) ||
  [
    'burger',
    'butterroll',
    'smoothie',
    'mango',
    'ramenrush',
    'apfelkiste',
    'krustenbrot',
    'bergkaese',
    'pilzpasta',
    'berrywave',
    'smokybit',
    'orbitbeat',
    'dewglass',
    'marketrush'
  ].includes(key) ||
  !!seasonalProduct(key);
function example(key, current) {
  const title = esc(designArtwork[key]);
  const active = current === 'art:' + key;
  return `<button type="button" class="gd-pic gd-scene-choice" data-gd="use-image" data-value="art:${key}" title="${title}" aria-label="${title}" aria-pressed="${active}">
   <canvas data-art="art:${key}" data-scene-preview aria-hidden="true"></canvas>
   ${active ? '<span>' + icon('check') + '</span>' : ''}
   </button>`;
}
export function photosPanel({host, photoTarget: target, pictureTopic, s}) {
  const own = host.images().filter(isSavedImage);
  const items = Object.entries(designArtwork);
  const products = items.filter(([k]) => isProduct(k));
  const changingScene = target?.id === 'print-scene';
  const selected = changingScene
    ? (target.topic ?? 'atelier')
    : target?.slot && pictureTopic === 'atelier'
      ? ''
      : pictureTopic;
  const marks = Object.entries(aiMarks);
  const ai = Object.entries(aiPhotos);
  const changingMark = target?.id?.startsWith('ai-logo');
  const art = items.filter(([k]) => !isProduct(k) && !isScene(k) && !Object.hasOwn(aiMarks, k) && !Object.hasOwn(aiPhotos, k));
  const choices = changingScene && editableScene(s?.page) ? sceneChoices(s.page) : [];
  const active = changingScene && s?.page?.layers.find((l) => l.id === 'print-scene')?.source;
  const scenes = items.filter(([k]) => isScene(k) && !choices.includes(k));
  const set = (name, body, compare = false) =>
    `<div class="gd-photo-set">${compare ? `<div class="gd-scene-heading"><h3>${name}</h3>${btn('switch-scene', 'eye', 'Vergleichen', 'gd-textual', '', 'aria-label="Kulissen vergleichen"')}</div>` : `<h3>${name}</h3>`}<div class="gd-pictures">${body}</div></div>`;
  const stock = (entries) => entries.map(([key, title]) => picture('art:' + key, title)).join('');
  const section = () =>
    (choices.length
      ? set('Mit deinem Motiv', choices.map((key) => example(key, active)).join(''), true)
      : '') + set(choices.length ? 'Weitere Kulissen' : 'Kulissen', stock(scenes));
  return `<div class="gd-panel-stack">
    ${target ? `<div class="gd-row gd-photo-target"><b>${changingScene ? 'Kulisse wechseln' : target.asLayer ? 'Foto für Ebene' : target.logo || changingMark ? 'Logo wählen' : target.slot ? 'Produktfoto wählen' : target.frame ? 'Rahmen füllen' : 'Foto ersetzen'}</b>${btn('add-mode', '', 'Abbrechen')}</div>` : ''}
    ${btn('upload', 'upload', target?.logo || changingMark ? 'Logo hochladen' : 'Bild hochladen', 'gd-primary')}
    ${
      target
        ? ''
        : `<div class="gd-row gd-photo-edits">
      ${btn('collage', 'design', 'Collage', 'gd-soft')}
      ${btn('show-frames', 'mask', 'Rahmen', 'gd-soft', '', 'aria-expanded="false"')}
      </div><div class="gd-row gd-photo-edits">${btn('mockup', 'mockup', 'Mockups', 'gd-outline')}${btn('panorama', 'panorama', 'Panorama', 'gd-outline', '', 'aria-label="Panorama-Karussell"')}</div><div data-frames hidden>${frameOptions()}</div>`
    }
    ${host.assist && !target?.logo && !target?.slot ? btn('assist', 'sparkles', 'KI-Bild erstellen', 'gd-outline', 'image') : ''}
    <label class="gd-search">${icon('search')}<input data-image-search type="search" aria-label="Bilder suchen" placeholder="Bilder suchen"></label>
    ${target?.logo ? '' : `<select aria-label="Bildthema" data-picture-topic><option value="">Alle Themen</option>${own.length ? '<option value="media" ' + (selected === 'media' ? 'selected' : '') + '>Mediathek</option>' : ''}<option value="fotografie" ${selected === 'fotografie' ? 'selected' : ''}>Fotografie</option><option value="atelier" ${selected === 'atelier' ? 'selected' : ''}>Kulissen</option>${topics.map((t) => `<option value="${esc(t.id)}" ${selected === t.id ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select>`}
    ${changingScene ? section() : ''}
    ${own.length ? set('Mediathek', own.map((item) => picture('media:' + item.id, item.alt || item.name)).join('')) : ''}
    ${target?.logo ? '' : set('Firmenlogos', stock(marks))}
    ${target?.logo || changingMark ? '' : set('KI-Motive', stock(ai))}
    ${target?.logo || changingMark ? '' : target?.slot ? set('Produkte', stock(products)) + set('Motive', stock(art)) : set('Motive', stock(art)) + set('Produkte', stock(products))}
    ${changingScene || target?.logo || changingMark ? '' : section()}
    <small data-no-photos hidden>Kein passendes Foto gefunden.</small>
    </div>`;
}
export function searchImages(panel, text) {
  let count = 0;
  const topic = panel.querySelector('[data-picture-topic]')?.value;
  const filter = topicById(topic);
  const match = searchTerms(text);
  for (const set of panel.querySelectorAll('.gd-photo-set')) {
    let any = false;
    for (const button of set.querySelectorAll('.gd-pic')) {
      const source = button.dataset.value || '';
      const art = source.startsWith('art:') ? source.slice(4) : '';
      const outside =
        topic === 'media'
          ? !!art
          : topic === 'atelier'
            ? !isScene(art)
            : topic === 'fotografie'
              ? !Object.hasOwn(stockPhotos, art)
              : filter && art && !filter.pictures.includes(art);
      button.hidden =
        !!outside ||
        !match(
          button.title + ' ' + sceneTerms(art) + (button.dataset.terms ? ' ' + button.dataset.terms : '')
        );
      if (!button.hidden) {
        any = true;
        count++;
      }
    }
    set.hidden = !any;
  }
  panel.querySelector('[data-no-photos]').hidden = !!count;
}
export function previewArt(container, thumbs, item, page, size) {
  for (const canvas of container.querySelectorAll('canvas[data-art]')) {
    const source = canvas.dataset.art;
    if (canvas.hasAttribute('data-scene-preview') && size && page) {
      thumbs.add(
        canvas,
        () => {
          const look = structuredClone(page);
          replaceSource(
            look.layers.find((l) => l.id === 'print-scene'),
            source
          );
          return look;
        },
        size,
        320
      );
      continue;
    }
    const section =
      canvas.dataset.layerPreview &&
      page?.layers.find((l) => l.id === canvas.dataset.layerPreview && l.type === 'photo' && l.panorama);
    if (section) {
      const adjusted = {...section, x: 0, y: 0, angle: 0, opacity: 1, blend: 'normal'};
      thumbs.add(
        canvas,
        () => ({background: 'transparent', layers: [adjusted]}),
        {width: section.w, height: section.h},
        256
      );
      continue;
    }
    const filter = canvas.dataset.filter || 'original';
    const contain =
      !canvas.dataset.filter &&
      (isProduct(source.slice(4)) ||
        designArtwork[source.slice(4)]?.includes('Freigestellt') ||
        canvas.closest('.gd-logo-image') ||
        canvas.closest('.gd-product-photo'));
    const photo = createLayer(
      'photo',
      {x: 0, y: 0, w: 220, h: 220},
      {source, fit: contain ? 'contain' : 'cover', filter, frame: canvas.dataset.mask || 'rect'}
    );
    if (
      item?.type === 'photo' &&
      item.source === source &&
      item.recolor &&
      (canvas.dataset.filter || canvas.dataset.mask)
    )
      photo.recolor = item.recolor;
    const preset = canvas.dataset.fx;
    const shadow = preset?.startsWith('shadow:');
    const example =
      preset && item?.type === 'photo'
        ? presetPhoto({...item, x: 0, y: 0, w: 220, h: 220, angle: 0, opacity: 1}, ...preset.split(':'))
        : photo;
    if (shadow) Object.assign(example, {x: 31, y: 29, w: 158, h: 158});
    thumbs.add(
      canvas,
      () => ({background: shadow ? '#e4e1f3' : 'transparent', layers: [example]}),
      {width: 220, height: 220},
      220
    );
  }
}
export async function uploadPhoto(library, file) {
  await inspectFile(file);
  const name = (file.name || 'Bild')
    .replace(/[\u0000-\u001f\u007f/\\]/g, ' ')
    .trim()
    .slice(0, 200)
    .toWellFormed();
  const safe = name || 'Bild';
  const alt =
    safe
      .replace(/\.\w+$/, '')
      .replace(/[_-]+/g, ' ')
      .trim() || 'Bild';
  const saved = await library.upload(new File([file], safe, {type: file.type}), alt);
  return 'media:' + saved.id;
}
export async function insertPhoto(ctx, source, target, position) {
  const {s, pictures, selectPanel} = ctx;
  const image = await pictures.load(source);
  if (!image) return;
  if (target?.logo) {
    if (!source.startsWith('media:')) throw Error('Bitte ein eigenes Logo wählen.');
    s.change(
      (doc) => {
        for (const page of doc.pages.filter(weeklyPage)) setShopLogo(page, doc.size, source);
      },
      {select: []}
    );
    ctx.retail.brand = true;
    selectPanel('offers');
  } else if (target?.slot) {
    s.change(
      (doc, page) => {
        if (!replaceProductPhoto(page, target.slot, source)) throw Error('Der Bildrahmen fehlt.');
      },
      {select: []}
    );
    ctx.retail.slot = target.slot;
    selectPanel('offers');
  } else if (target?.id) {
    s.change(
      (doc, page) => {
        const item = page.layers.find((l) => l.id === target.id);
        if (!item || item.type !== 'photo' || item.locked) throw Error('Bildrahmen nicht verfügbar.');
        const column = item.id === 'ai-logo' ? 'label-1' : item.id === 'ai-logo-second' ? 'label-2' : '';
        const label = column && page.layers.find(l => l.id === column && l.type === 'text' && !l.locked);
        const defaultName = aiMarks[item.source.slice(4)]?.split(' · ')[0];
        const pickedName = aiMarks[source.slice(4)]?.split(' · ')[0];
        if (label && pickedName && label.text === defaultName) changeText(label, pickedName);
        replaceSource(item, source);
      },
      {select: target.parts ?? [target.id]}
    );
    selectPanel(
      target.back || (target.parts ? 'adjust' : target.quick ? 'quick' : ctx.narrow() ? '' : 'photo')
    );
  } else {
    const {w, h} = sourceBox(image, source),
      k = (shorter(s.size) * 0.65) / Math.max(w, h);
    const frame = centerBox(
      s.size,
      w * k,
      h * k,
      position ? clamp(position.x / s.size.width, 0.05, 0.95) : 0.5,
      position ? clamp(position.y / s.size.height, 0.05, 0.95) : 0.5
    );
    const shape = target?.frame;
    const box = shape ? centerBox(s.size, shorter(s.size) * 0.66, shorter(s.size) * 0.66) : frame;
    const photo = createLayer('photo', box, shape ? {source, frame: shape} : {source});
    if (target?.blank) s.fill(target.blank, photo);
    else s.add([photo]);
    if (shape) ctx.photoTab = 'frame';
    selectPanel(ctx.narrow() ? '' : target?.asLayer ? 'layers' : shape ? 'photo' : 'photos');
  }
  ctx.photoTarget = null;
}

import {designLimits, inspectDesign} from '../workflows/design-model.mjs';
import {createLayer, uid, clamp} from './layers.js';
import {blankPage} from './templates.js';

export const panoramaFrames = {full: 'Vollflächig', middle: 'Bildband', top: 'Oben', bottom: 'Unten'};

export function panoramaGroup(data, index, source) {
  if (!source?.panorama || source.type !== 'photo') return null;
  const {count, part} = source.panorama;
  const start = index - part;
  if (start < 0 || start + count > data.pages.length) return null;
  const layers = data.pages
    .slice(start, start + count)
    .map((page, i) =>
      page.layers.find(
        l => l.id === source.id && l.type === 'photo' && l.panorama?.part === i && l.panorama.count === count
      )
    );
  if (!layers.every(Boolean)) return null;
  const locked = layers.some(l => l.locked || l.hidden);
  const different = layers.some(l => l.source !== source.source);
  return {layers, count, start, locked, different};
}

export function panoramaFrame(size, placement, amount) {
  const part = placement === 'full' ? 1 : amount / 100;
  const y =
    placement === 'top' || placement === 'full' ? 0 : placement === 'bottom' ? 1 - part : (1 - part) / 2;
  return {x: 0, y: size.height * y, w: size.width, h: size.height * part};
}

export function panoramaCrop(layer) {
  return {
    panX: layer?.panX ?? 0.5,
    panY: layer?.panY ?? 0.5,
    zoom: layer?.zoom ?? 1,
    flip: !!layer?.flip,
    flipY: !!layer?.flipY,
    tilt: layer?.tilt ?? 0
  };
}

export function detachPanorama(l) {
  if (!l.panorama) return;
  delete l.panorama;
  Object.assign(l, panoramaCrop(), {fit: 'cover'});
}

export function panoramaPlan(s) {
  const data = s.data,
    index = s.index,
    size = data.size;
  const source = s.item?.type === 'photo' && !s.item.hidden ? s.item : null;
  const group = panoramaGroup(data, index, source);
  const id = uid();
  const original = JSON.stringify(data);
  const initial = {
    mode: group && !group.locked ? 'edit' : 'new',
    source: source?.source || 'art:alpinerail',
    frame: 'full',
    amount: 56,
    count: group?.count || 3,
    behind: true,
    start: Math.min(index, Math.max(0, data.pages.length - 2)),
    ...panoramaCrop(group && source)
  };
  function range(settings) {
    if (settings.mode === 'edit') {
      if (!group) throw Error('Das Panorama ist unvollständig.');
      if (group.locked) throw Error('Bitte zuerst alle Panoramafotos einblenden und entsperren.');
      return {count: group.count, start: group.start};
    }
    const {mode, count} = settings;
    const start = mode === 'new' ? 0 : settings.start;
    const max = mode === 'new' ? designLimits.pages : data.pages.length;
    if (
      !['new', 'here'].includes(mode) ||
      !Number.isInteger(start) ||
      start < 0 ||
      !Number.isInteger(count) ||
      count < 2 ||
      start + count > max
    )
      throw Error('Wähle mindestens zwei aufeinanderfolgende Seiten.');
    if (!Object.hasOwn(panoramaFrames, settings.frame) || !(settings.amount >= 15 && settings.amount <= 100))
      throw Error('Bitte die Bildhöhe prüfen.');
    return {start, count};
  }
  function preview(settings) {
    const {count, start} = range(settings);
    const edit = settings.mode === 'edit',
      fresh = settings.mode === 'new';
    const frame = panoramaFrame(size, settings.frame, settings.amount);
    const pages = [],
      photos = [];
    for (let i = 0; i < count; i++) {
      const origin = fresh ? blankPage() : data.pages[start + i];
      const page = {...origin, layers: origin.layers.slice()};
      const shared = {
        source: settings.source,
        ...panoramaCrop(settings),
        fit: 'cover',
        panorama: {part: i, count}
      };
      let photo;
      if (edit) {
        const layer = group.layers[i];
        photo = {...layer, ...shared};
        if (layer.source !== settings.source) delete photo.matte;
        page.layers[page.layers.indexOf(layer)] = photo;
      } else {
        photo = createLayer('photo', frame, {...shared, id, label: 'Panorama'});
        if (page.layers.length >= designLimits.layers)
          throw Error('Seite ' + (start + i + 1) + ' hat keinen Platz mehr.');
        if (settings.behind) page.layers.unshift(photo);
        else page.layers.push(photo);
      }
      photos.push(photo);
      pages.push(page);
    }
    return {pages, photos, count, start};
  }
  function prepare(settings) {
    if (JSON.stringify(s.data) !== original || s.index !== index)
      throw Error('Das Design wurde geändert. Bitte öffne das Panorama erneut.');
    const {start, count, pages, photos} = preview(settings);
    const next =
      settings.mode === 'new'
        ? {schema: 1, size, name: 'Panorama · ' + count + ' Seiten', pages}
        : {...data, pages: data.pages.slice()};
    if (settings.mode !== 'new') next.pages.splice(start, count, ...pages);
    inspectDesign(next);
    return {next, start, count, photos};
  }
  function apply(settings) {
    const {next, start, count, photos} = prepare(settings);
    if (settings.mode === 'new') return next;
    const cursor = clamp(index, start, start + count - 1);
    return s.change(
      doc => {
        doc.pages = next.pages;
      },
      {index: cursor, event: 'all-styles', select: [photos[cursor - start].id]}
    );
  }
  return {group, initial, preview, prepare, apply};
}

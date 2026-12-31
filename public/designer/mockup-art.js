import {isSavedImage} from '../saved-images.js';
import {union} from './layers.js';
import {paint, sourceBox} from './render.js';
import {checkCodes} from './qr-paint.js';
import {exportName} from './output.js';
import {currentMockup} from './mockup-model.js';

export function mockupSources({s, library, host}, index) {
  const list = [],
    seen = new Set(),
    existing = currentMockup(s.data.pages[index]);
  function add(name, source, group) {
    if (!source || seen.has(source)) return;
    list.push({name, source, group});
    seen.add(source);
  }
  if (existing) add('Aktueller Aufdruck', existing.print.source, 'Motiv');
  const selected =
    index === s.index ? s.selected.filter(l => !l.hidden && l.opacity > 0 && l.type !== 'blank') : [];
  if (selected.length && !existing) {
    const bounds = union(selected);
    list.push({
      name: 'Auswahl · ' + selected.length + (selected.length === 1 ? ' Ebene' : ' Ebenen'),
      group: 'Motiv',
      page: {layers: selected, background: 'transparent'},
      region: {x: bounds.x, y: bounds.y, width: bounds.w, height: bounds.h},
      selection: true
    });
  }
  const pages = s.data.pages.map((page, i) => ({name: 'Seite ' + (i + 1), group: 'Design', page, index: i}));
  if (!existing) list.push(pages[index]);
  list.push(...pages.filter(p => p.index !== index));
  const market = library.index.market || {};
  for (const entry of market.kits?.length ? market.kits : [market.profile].filter(Boolean)) {
    const logos = [entry.logo, ...(entry.variants || [])].filter(Boolean);
    logos.forEach((source, i) => add((entry.brand || 'Logo') + (i ? ' · ' + (i + 1) : ''), source, 'Marken'));
  }
  for (const media of host.images().filter(isSavedImage))
    add(media.name || media.alt, 'media:' + media.id, 'Mediathek');
  return list;
}
// A private preview is drawn in a transient canvas. A single immutable PNG
// is only needed when the user explicitly adds or updates an editable page.
const temporary = 'media:mockup-preview';
export async function proofArtwork({s, pictures}, input, files) {
  if (input.local) {
    const image = await files.load(input.local);
    return {
      image,
      box: sourceBox(image, temporary),
      source: temporary,
      alt: input.name,
      local: input.local,
      pictures: {
        get: source => (source === temporary ? image : pictures.get(source)),
        page: value => pictures.page({...value, layers: value.layers.filter(l => l.source !== temporary)})
      }
    };
  }
  const {size} = s.data;
  if (input.source) {
    const image = await pictures.load(input.source);
    if (!image) throw Error('Das Motiv konnte nicht geladen werden.');
    return {image, box: sourceBox(image, input.source), source: input.source, pictures, alt: input.name};
  }
  const {page, region} = input;
  checkCodes(page, input.index);
  await pictures.page(page);
  const image = document.createElement('canvas');
  if (paint(image, page, size, pictures, {region, maxSide: 2240}).size)
    throw Error('Ein Foto im Motiv fehlt.');
  const alt = page.alt || s.data.name + ' · ' + input.name;
  return {
    image,
    source: temporary,
    box: {w: image.width, h: image.height},
    alt,
    fingerprint: JSON.stringify([size, page, region]),
    pictures: {
      get: source => (source === temporary ? image : pictures.get(source)),
      page: value => pictures.page({...value, layers: value.layers.filter(l => l.source !== temporary)})
    }
  };
}
const saved = new WeakMap();
export async function saveArtwork({library, pictures, s}, proof, valid, files) {
  if (!valid()) throw Error('Das Design wurde geändert. Bitte erneut öffnen.');
  if (proof.local) {
    const {logo} = await files.save({logo: proof.local, variants: []});
    if (!(await pictures.load(logo))) throw Error('Das Motiv konnte nicht geladen werden.');
    return logo;
  }
  if (!proof.fingerprint) return proof.source;
  let cache = saved.get(pictures);
  if (!cache) saved.set(pictures, (cache = new Map()));
  let source = cache.get(proof.fingerprint);
  if (!source) {
    const blob = await new Promise((resolve, reject) =>
      proof.image.toBlob(
        value => (value?.size ? resolve(value) : reject(Error('Der Aufdruck konnte nicht erstellt werden.'))),
        'image/png'
      )
    );
    if (!valid()) throw Error('Das Design wurde geändert. Bitte erneut öffnen.');
    if (blob.size > 20 * 1024 * 1024) throw Error('Das Motiv ist größer als 20 MiB.');
    const file = new File([blob], exportName(s.data.name) + '-Aufdruck.png', {type: 'image/png'});
    const record = await library.upload(file, proof.alt);
    source = 'media:' + record.id;
    cache.set(proof.fingerprint, source);
    if (cache.size > 10) cache.delete(cache.keys().next().value);
  }
  try {
    if (!(await pictures.load(source))) throw Error('Bitte das Motiv erneut öffnen.');
  } catch (error) {
    cache.delete(proof.fingerprint);
    throw error;
  }
  return source;
}

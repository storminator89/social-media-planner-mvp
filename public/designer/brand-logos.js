import {isSavedImage} from '../saved-images.js';
import {inspectFile} from './raster-file.js';
import {imagePalette} from './palette.js';
import {uploadPhoto} from './photos.js';
import {svgFile} from './vector-file.js';
import {placeGraphic} from './vector-assembly.js';
import {union, uid} from './layers.js';
import {paint, pictureUrl} from './render.js';
import {popup, btn, esc} from './ui.js';

// A kit logo is a media reference. Rasterize accepted numeric SVG paths
// once, never hand arbitrary XML to a browser image or to the media API.
async function asPng(file) {
  const parts = await svgFile(file);
  const layers = placeGraphic(parts, {width: 2240, height: 2240}, {scale: 100});
  const {x, y, w, h} = union(layers);
  const canvas = document.createElement('canvas');
  paint(canvas, {background: 'transparent', layers}, {width: 2240, height: 2240}, null, {
    region: {x: x - 3, y: y - 3, width: w + 6, height: h + 6},
    maxSide: 2048
  });
  const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
  canvas.width = 0;
  if (!blob) throw Error('Das Logo konnte nicht gerendert werden.');
  return new File([blob], file.name.replace(/\.svg$/i, '') + '.png', {type: 'image/png'});
}
export function localLogos({library, pictures}) {
  const staged = new Map();
  async function add(file) {
    const svg = file.type === 'image/svg+xml' || /\.svg$/i.test(file.name);
    const img = svg ? await asPng(file) : file;
    const picture = await inspectFile(img);
    const key = 'local:' + uid();
    staged.set(key, {file: img, image: picture, svg});
    return key;
  }
  const source = key => staged.get(key)?.image || pictures.get(key);
  async function load(key) {
    return source(key) || pictures.load(key);
  }
  async function colors(key) {
    const img = await load(key);
    return imagePalette(img, key).slice(0, 8);
  }
  async function save(kit) {
    const resolve = async key => {
      const recent = staged.get(key);
      if (!recent) return key;
      if (!recent.saved) recent.saved = await uploadPhoto(library, recent.file);
      return recent.saved;
    };
    const logo = await resolve(kit.logo),
      variants = [];
    for (const v of kit.variants) variants.push(await resolve(v));
    return {...kit, logo, variants};
  }
  function keep(keys) {
    for (const k of staged.keys()) if (!keys.includes(k)) staged.delete(k);
  }
  function status() {
    if ([...staged.values()].some(entry => entry.svg))
      return 'SVG wird als PNG in der Mediathek gespeichert.';
    return staged.size ? 'Neue Logos werden in der Mediathek gespeichert.' : '';
  }
  return {add, colors, load, save, keep, status};
}
export function chooseLogo(parent, host) {
  const images = host.images().filter(isSavedImage);
  const dlg = popup(
    parent,
    'Aus der Mediathek',
    `<label class="gd-search"><input type="search" placeholder="Bilder suchen" aria-label="Bilder suchen"></label>
 <div class="gd-kit-library-items"></div>
 <footer class="gd-pop-foot">${btn('dismiss', '', 'Abbrechen', 'gd-plain')}</footer>`,
    'gd-kit-library'
  );
  const box = dlg.querySelector('.gd-kit-library-items');
  const input = dlg.querySelector('input');
  const render = () => {
    const text = input.value.toLowerCase().trim();
    const items = images.filter(i => (i.name + ' ' + i.alt).toLowerCase().includes(text));
    box.innerHTML =
      items
        .map(
          i => `<button type="button" data-kit-source="media:${esc(i.id)}" title="${esc(i.name)}">
     <img alt="" loading="lazy" decoding="async" src="${esc(pictureUrl('media:' + i.id))}"><span>${esc(i.name)}</span></button>`
        )
        .join('') || '<p>Keine passenden Bilder.</p>';
  };
  render();
  input.oninput = render;
  input.focus();
  return new Promise(resolve => {
    let picked = null;
    dlg.addEventListener('click', e => {
      const key = e.target.closest('[data-kit-source]')?.dataset.kitSource;
      if (key) {
        picked = key;
        dlg.close();
      }
    });
    dlg.addEventListener('close', () => resolve(picked), {once: true});
  });
}

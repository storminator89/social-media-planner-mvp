import {keepScene} from './atelier-scene.js';
import {printPhoto} from './illustration-templates.js';
import {union, scaleItems} from './layers.js';
import {changeText} from './text.js';
import {setReference} from './offers.js';
import {setShopLogo} from './market.js';

// A poster drawing is content in its own right. Reuse the edited curves and
// their stacking order instead of placing stock shapes under the old ones.
export function printContent(page, base) {
  const photo = printPhoto(page);
  const images = [],
    fields = [];
  for (const item of page.layers) {
    const initial = base.get(item.id);
    if (!initial) continue;
    if (item.id === 'print-scene' && initial.type === 'photo' && item.type === 'photo') {
      fields.push(item);
      continue;
    }
    if (item === photo || (initial.shape === 'vector' && item.shape === 'vector')) images.push(item);
    else if (
      (item.type === 'text' && initial.type === 'text') ||
      (item.id === 'logo' && item.type === 'photo')
    )
      fields.push(item);
  }
  const members = [...images, ...fields, ...page.layers.filter(item => item.id === 'item0-seal')];
  return {images, fields, members, photo};
}
function fitPicture(layers, target) {
  if (!layers.length) return [];
  const bounds = union(layers);
  const factor = Math.min(target.w / bounds.w, target.h / bounds.h);
  const w = bounds.w * factor,
    h = bounds.h * factor;
  return scaleItems(structuredClone(layers), bounds, {
    x: target.x + (target.w - w) / 2,
    y: target.y + (target.h - h) / 2,
    w,
    h
  });
}
export function printReflow(source, choice, {colors}) {
  const {images, fields, photo} = source.print;
  const page = choice.template.create(source.size);
  keepScene(page, source.page);
  const logo = fields.find(item => item.id === 'logo');
  if (logo) setShopLogo(page, source.size, logo.source);
  if (source.sales) setReference(page, 'item0', source.sales.entries[0].reference);
  const ref = new Map(fields.map(item => [item.id, item]));
  const frame = photo && printPhoto(page);
  const parts = frame ? [frame] : page.layers.filter(l => l.shape === 'vector');
  const drawing = frame
    ? [{...structuredClone(photo), x: frame.x, y: frame.y, w: frame.w, h: frame.h}]
    : fitPicture(images, union(parts));
  if (colors) {
    page.background = source.page.background;
    if (source.page.gradient) page.gradient = structuredClone(source.page.gradient);
    else delete page.gradient;
  }
  const pairs = [];
  const layers = [];
  for (const item of page.layers) {
    if (item === frame || item.shape === 'vector') {
      if (item === parts[0]) layers.push(...drawing);
      continue;
    }
    if (item.type === 'text' || item.id === 'logo' || item.id === 'item0-seal') {
      const from =
        item.id === 'item0-seal' ? source.page.layers.find(l => l.id === item.id) : ref.get(item.id);
      if (!from || from.type !== item.type) continue;
      if (item.type === 'text') changeText(item, from.text);
      if (colors && from.color) item.color = from.color;
      if (from.locked) item.locked = true;
      pairs.push([from, item]);
    }
    layers.push(item);
  }
  page.layers = layers;
  return {page, pairs};
}

import {createLayer} from './layers.js';
import {asElement} from './elements.js';
import {designFonts} from '../workflows/design-model.mjs';
import {icon} from './ui.js';

export function commandPreview(box, row, ctx, thumbs, grid) {
  const draw = (page, size) => {
    const c = document.createElement('canvas');
    box.append(c);
    box.classList.add('gd-command-art');
    thumbs.add(c, page, size, grid ? 350 : 136);
  };
  const sample = l => {
    const edge = Math.max(l.w, l.h);
    const item = {...l, x: (edge - l.w) / 2, y: (edge - l.h) / 2, hidden: false, opacity: 1, angle: 0};
    draw(() => ({background: 'transparent', layers: [item]}), {width: edge, height: edge});
  };
  if (row.group === 'layer' && row.item.type !== 'blank' && row.item.type !== 'text') return sample(row.item);
  if (row.saved) return draw(async () => (await ctx.library.get(row.saved.id)).data.pages[0], row.saved.size);
  if (row.template) return draw(() => row.template.create(ctx.s.size), ctx.s.size);
  if (row.recipe) {
    const data = asElement(row.recipe.create(), row.title);
    return draw(() => data.pages[0], data.size);
  }
  const square = {x: 0, y: 0, w: 240, h: 240};
  if (row.action === 'shape')
    return sample(createLayer('shape', square, {shape: row.value, color: '#6145ce'}));
  if (row.action === 'use-image')
    return sample(createLayer('photo', square, {source: row.value, fit: 'contain'}));
  if (row.action === 'font') {
    box.textContent = 'Aa';
    box.style.fontFamily = designFonts[row.value];
    box.classList.add('gd-command-font');
    return;
  }
  box.innerHTML = icon(row.icon);
}

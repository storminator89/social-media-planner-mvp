import {artboard} from './artboard.js';
import {briefPresets} from './brief-presets.js';
import {contrastInk} from '../brand-style.js';

function split(rect, column, ratio, gap = 2) {
  const [x, y, w, h] = rect;
  const start = column ? (w - gap) * ratio : (h - gap) * ratio;
  return column
    ? [
        [x, y, start, h],
        [x + start + gap, y, w - gap - start, h]
      ]
    : [
        [x, y, w, start],
        [x, y + start + gap, w, h - gap - start]
      ];
}
const fieldKey = i => 'panel-' + i;
const percent = (area, rect) => {
  const {w, h} = area.box(rect);
  return w / h;
};
// Carve out dedicated rectangles for codes, tables and additional photos.
// Keep tables intact and codes square. Never put a caption over data.
function placeMedia(area, items, frame, style) {
  const ordered = items
    .map((item, i) => ({item, i}))
    .sort(
      (a, b) =>
        Number(b.item.type === 'chart') - Number(a.item.type === 'chart') ||
        Number(a.item.type === 'qr') - Number(b.item.type === 'qr')
    );
  function group(list, box) {
    if (list.length === 1) {
      const {item, i} = list[0],
        id = fieldKey(i);
      if (item.type === 'photo') {
        area.photo(id, item.source, box, {
          fit: item.fit,
          radius: style === 'frame' ? 10 : style === 'postcard' ? 3 : 1
        });
      } else {
        const data = {...structuredClone(item), id, ...area.box(box, item.type === 'qr'), angle: 0};
        if (item.type === 'chart' && data.paper === 'transparent') data.paper = contrastInk(data.ink);
        delete data.group;
        area.page.layers.push(data);
      }
      return;
    }
    const first = list[0].item.type;
    const last = list.at(-1).item.type;
    const column = percent(area, box) > (first === 'chart' ? 2.35 : 1.04);
    const pivot = first === 'chart' ? 1 : last === 'qr' ? list.length - 1 : Math.ceil(list.length / 2);
    const balance =
      first === 'chart' ? 0.65 : last === 'qr' ? 0.7 : list.length === 2 ? 0.5 : pivot / list.length;
    const [a, b] = split(box, column, style === 'split' ? 1 - balance : balance, 1.8);
    const [left, right] = style === 'split' ? [b, a] : [a, b];
    group(list.slice(0, pivot), left);
    group(list.slice(pivot), right);
  }
  if (items.length) group(ordered, frame);
}
export function featurePage(size, layout, {title, body, brand, logo, media, folio}) {
  const preset = briefPresets.find(p => p.id === layout);
  if (!preset) return;
  const [bg, ink, primary, second] = preset.colors;
  const [headline, copy] = preset.fonts;
  const area = artboard('feature-' + layout, size, bg);
  const {page, wide, banner, text, shape, photo} = area;
  const panel = [4, 12, 92, 84];
  const head = layout === 'frame' || layout === 'punch';
  const opposite = layout === 'split' || layout === 'postcard';
  const focus = layout === 'focus';
  const side = wide || (layout === 'split' && percent(area, panel) > 1.1);
  const artRatio = side ? (banner ? 0.65 : 0.59) : body ? 0.58 : 0.7;
  const [areas, textBox] = opposite
    ? split(panel, side, artRatio, 4)
    : split(panel, side, 1 - artRatio, 4).reverse();
  const align = head ? 'center' : 'left';
  const stampColor = layout === 'punch' ? ink : primary;
  if (logo)
    photo('brand-logo', logo.source, [4, 2, 12, 7], {
      fit: 'contain',
      ...(logo.matte ? {matte: logo.matte} : {})
    });
  else
    shape(
      'symbol',
      focus ? 'spark' : head ? 'bolt' : layout === 'postcard' ? 'heart' : 'ring',
      stampColor,
      [4, 2, 6, 6],
      {square: true}
    );
  const edge = logo ? 18 : 12;
  if (brand)
    text('brand', brand, [edge, 2, 63, 7], banner ? 6 : 3.3, ink, copy, {align: 'left', weight: 700});
  if (folio)
    text('folio', folio, [79, 2, 17, 7], banner ? 5.8 : 2.9, ink, 'mono', {align: 'right', weight: 700});
  if (layout === 'journal' || focus || layout === 'postcard') area.rule('top-rule', ink, 4, 10, 92);
  let [x, y, w, h] = textBox,
    fg = ink;
  if (layout === 'frame' || layout === 'split') {
    shape('ribbon', 'rect', second, textBox, {radius: layout === 'frame' ? 7 : 2});
    fg = contrastInk(second);
    x += 2;
    y += 2;
    w -= 4;
    h -= 4;
  }
  if (focus) shape('glow', 'haze', primary, [-25, 3, 111, 85], {opacity: 0.33});
  const titleHeight = body ? h * (side ? 0.53 : 0.54) : h;
  text('title', title, [x, y, w, titleHeight], banner ? 20 : 14, fg, headline, {
    align,
    weight: 750,
    leading: 1.04,
    tracking: -0.034,
    valign: body ? 'bottom' : 'middle'
  });
  if (body)
    text('body', body, [x, y + titleHeight + 1.5, w, h - titleHeight - 1.5], banner ? 6 : 4.5, fg, copy, {
      align,
      weight: 500,
      leading: 1.12,
      valign: 'top'
    });
  placeMedia(area, media, areas, layout);
  page.style = {colors: [bg, ink, primary, second, bg], fonts: [headline, copy]};
  return page;
}
export function featureFrame(page, size) {
  if (!page.template?.startsWith('feature-')) return;
  const find = id => page.layers.find(l => l.id === id);
  const media = page.layers
    .filter(l => /^panel-\d+$/.test(l.id) && ['photo', 'qr', 'chart'].includes(l.type))
    .sort((a, b) => Number(a.id.slice(6)) - Number(b.id.slice(6)));
  const seed = featurePage(size, page.template.slice(8), {
    title: 'A',
    body: find('body')?.text,
    brand: find('brand')?.text,
    logo: page.layers.find(l => l.id === 'brand-logo' && l.type === 'photo'),
    media,
    folio: find('folio')?.text
  });
  if (seed)
    for (const l of seed.layers) {
      if (/^panel-\d+$/.test(l.id)) l.id = media[Number(l.id.slice(6))].id;
    }
  return seed;
}

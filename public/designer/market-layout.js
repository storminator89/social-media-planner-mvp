import {left, right} from './artboard.js';
import {marketArtwork} from '../workflows/design-model.mjs';

export function storeHeader(area, options, theme) {
  const {text, shape, photo, label, wide, banner} = area;
  const {brand, range, address = '', logo = '', title, total, page} = options;
  const hasLead = theme.layout && !banner;
  const logoBox = logo ? [3.5, 1, 15, 8] : hasLead ? [3.5, 2, 7, 7] : [3, 3, 7, 8];
  if (logo) photo('logo', logo, logoBox, {fit: 'contain'});
  else shape('logo', 'flower', theme.accent, logoBox, {square: true, angle: -12});
  label('brand', brand, [logo ? 20 : 11.5, hasLead ? 2 : 3, logo ? 35 : 44, hasLead ? 7 : 8], theme.accent, {
    ...left,
    tracking: 0.065
  });
  text('week', range, [56, hasLead ? 2 : 3, 40, hasLead ? 7 : 8], banner ? 7 : 4, theme.accent, 'sans', {
    ...right,
    bold: true
  });
  const align = theme.layout === 'split' ? 'center' : 'left';
  text(
    'title',
    title,
    [3.5, hasLead ? 9 : 11, 93, hasLead ? 12 : 10],
    banner ? 14 : wide ? 12 : 11,
    theme.title,
    theme.head,
    {align, tracking: theme.head === 'poster' ? 0 : -0.04}
  );
  text('address', address, [4, 94, 77, 5], banner ? 5.4 : 3.1, theme.accent, 'sans', {...left, bold: true});
  if (total > 1) label('number', `${page} / ${total}`, [78, 94, 18, 5], theme.accent, right);
  else shape('star', 'spark', theme.accent, [90, 94, 6, 5], {square: true});
}
function featureCard(area, frame, product, theme) {
  const {photo, shape, text} = area;
  const [x, y, w, h] = frame;
  const box = (a, b, c, d) => [x + (w * a) / 100, y + (h * b) / 100, (w * c) / 100, (h * d) / 100];
  const rect = area.box(frame);
  const stack = rect.w / rect.h < 1.38;
  const k = Math.min(rect.w, rect.h) / area.scaled(100);
  const group = 'item0';
  const big = theme.head === 'poster';
  const sticker = theme.layout === 'hero';
  shape('item0-card', 'rect', theme.hero || theme.card, frame, {radius: 5, group});
  const food = marketArtwork.includes(product.source?.slice(4));
  const figure = stack ? box(2, 0, 96, 50.5) : box(0, 0, 41, 100);
  const back = stack ? box(9, 3, 82, 46) : box(4, 6, 36, 88);
  shape('item0-glow', sticker ? 'burst' : 'ellipse', theme.card, back, {group, square: true, opacity: 0.61});
  if (product.source) photo('item0-photo', product.source, figure, {group, fit: 'contain', angle: food ? -4 : 0});
  else shape('item0-photo', 'orbit', theme.tag, back, {group, square: true, opacity: 0.6});
  const heading = stack ? box(4, 52, 92, 10) : box(49, 8, 48, 20);
  text('item0-name', product.name, heading, 22 * k, theme.color, theme.head === 'serif' ? 'serif' : 'black', {
    group,
    tracking: -0.045
  });
  text('item0-unit', product.unit, stack ? box(4, 63, 92, 6) : box(49, 29, 48, 10), 10 * k, theme.color, 'sans', {
    group,
    bold: true
  });
  // A tilted ticket extends past the nominal rectangle at both corners.
  // Leave the unit line and the price per kg clear even in short, wide cards.
  const tag = stack ? box(29, 72.5, 65, 16) : box(58, 44, 37, 35);
  shape('item0-ticket', 'rect', theme.tag, tag, {group, radius: sticker ? 13 : 44, angle: sticker ? -3 : 0});
  const price = stack ? box(32, 73.5, 59, 14) : box(60, 47, 33, 29);
  text('item0-price', product.price, price, 27 * k, theme.price, big ? 'poster' : 'black', {
    group,
    tracking: -0.03,
    angle: sticker ? -3 : 0
  });
  text('item0-old', product.old, stack ? box(4, 76, 22, 9) : box(43, 55, 13, 13), 11 * k, theme.color, 'sans', {
    group,
    bold: true,
    strike: true
  });
  text('item0-base', product.base, stack ? box(4, 92.4, 92, 6.4) : box(48, 84, 49, 11), 9 * k, theme.color, 'sans', {
    group
  });
}

// A wide banner and the short last page need their own grids. Keep slot
// names stable so size changes carry over edits, crops and individual prices.
export function arrangeProducts(area, products, theme, draw) {
  const {wide, banner} = area;
  const n = products.length,
    gap = banner ? 1 : 1.75;
  let left = 3.5,
    top = 23,
    width = 93,
    height = 70,
    start = 0;
  let cols = banner
    ? n
    : n === 1
      ? 1
      : n === 2
        ? wide
          ? 2
          : 1
        : n > 4
          ? wide
            ? 3
            : 2
          : n === 3 && wide
            ? 3
            : 2;
  if (theme.layout && !banner && n <= 4) {
    start = 1;
    const split = wide || (theme.layout === 'split' && n > 1);
    if (n === 1) {
      featureCard(area, [left, top, width, height], products[0], theme);
      return;
    }
    if (split) {
      const fw = wide ? 38 : 46;
      featureCard(area, [left, top, fw, height], products[0], theme);
      left += fw + gap;
      width -= fw + gap;
      cols = n > 3 && wide ? 2 : 1;
    } else {
      const fh = 36;
      featureCard(area, [left, top, width, fh], products[0], theme);
      top += fh + gap;
      height -= fh + gap;
      cols = n - 1;
    }
  }
  const rows = Math.ceil((n - start) / cols);
  const h = (height - gap * (rows - 1)) / rows;
  for (let i = 0; i < n - start; i++) {
    const row = Math.floor(i / cols);
    const count = Math.min(cols, n - start - row * cols);
    const w = (width - gap * (count - 1)) / count;
    draw(
      area,
      [left + (i % cols) * (w + gap), top + row * (h + gap), w, h],
      products[start + i],
      i + start,
      theme,
      n === 1
    );
  }
}

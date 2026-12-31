import {designSize} from '../workflows/design-formats.mjs';
import {inspectDesign} from '../workflows/design-model.mjs';
import {contrastInk} from '../brand-style.js';
import {artboard} from './artboard.js';
import {briefPresets} from './brief-presets.js';
import {contrast, paletteFrom} from './style-engine.js';

export function briefColors(preset, palette, index) {
  if (!palette?.length) return preset.colors;
  const colors = [...new Set(palette)];
  const step = index % colors.length;
  const [paper, ink, pop, soft, neutral] = paletteFrom([...colors.slice(step), ...colors.slice(0, step)]);
  return [paper, ink, pop, contrast(paper, soft) < 1.9 ? pop : soft, neutral];
}
export function briefPage(size, options) {
  const {layout, slide, source, position = 0, total = 1, kit, palette} = options;
  const number = briefPresets.findIndex(p => p.id === layout);
  if (number < 0) throw Error('Bitte Layout wählen.');
  const preset = briefPresets[number];
  const [paper, ink, accent, soft] = briefColors(preset, palette ?? kit?.colors, number);
  const fonts = kit?.fonts ? [kit.fonts.title, kit.fonts.name] : preset.fonts;
  const a = artboard('brief-' + layout, size, paper);
  const {page, banner} = a;
  page.style = {colors: [paper, ink, accent, soft, paper], fonts: [...fonts]};
  const readable = background => (contrast(ink, background) >= 4.5 ? ink : contrastInk(background));
  const frame = {
    paper,
    ink,
    accent,
    soft,
    onSoft: readable(soft),
    source,
    photo: source ? (box, props) => a.photo('hero', source, box, props) : null,
    body: !!slide.body,
    title: (box, n, props) =>
      a.text('title', slide.title, box, n, ink, fonts[0], {align: 'left', weight: 700, ...props}),
    detail: (box, n, props) =>
      a.text('body', slide.body, box, n * (banner ? 1.5 : 1), ink, fonts[1], {
        align: 'left',
        weight: 500,
        leading: 1.16,
        ...props
      }),
    byline: (brandBox, counterBox, color = ink) => {
      const [x, y, w, h] = brandBox;
      const logo = !!kit?.logo;
      const unit = a.box([0, 0, 1, 1]);
      const gap = logo ? Math.min(w * 0.41, (h * unit.h) / unit.w + 2) : 0;
      if (logo)
        a.photo('brand-logo', kit.logo, [x, y, Math.max(1, gap - 1), h], {
          fit: 'contain',
          ...(kit.matte ? {matte: kit.matte} : {})
        });
      if (kit?.brand)
        a.text('brand', kit.brand, [x + gap, y, w - gap, h], banner ? 5.8 : 3.4, color, fonts[1], {
          weight: 700,
          align: 'left',
          tracking: 0.02
        });
      else if (!logo) {
        const width = Math.min(w * 0.25, banner ? 6 : 10);
        const motif = {
          journal: 'ring',
          punch: 'checkers',
          focus: 'spark',
          postcard: 'heart',
          frame: 'bolt',
          split: 'arrow'
        }[layout];
        a.shape('mark', motif, color, [x, y, layout === 'punch' ? width * 2 : width, h], {
          square: layout !== 'punch',
          angle: layout === 'split' ? -32 : 0
        });
        if (layout === 'focus')
          a.shape('echo', 'spark', color, [x + width * 0.76, y + h * 0.23, width * 0.62, h * 0.62], {
            square: true,
            opacity: 0.68
          });
      }
      if (total > 1) {
        const pad = i => String(i).padStart(2, '0');
        a.text(
          'folio',
          pad(position + 1) + '  /  ' + pad(total),
          counterBox,
          Math.min(banner ? 6 : 3.15, counterBox[2] * 0.169),
          color,
          'mono',
          {align: 'right', weight: 700}
        );
      } else {
        const [x, y, w, h] = counterBox;
        const width = Math.min(w, banner ? 5 : 9);
        a.shape('detail', 'line', color, [x + w - width, y + h * 0.5, width, Math.min(0.45, h / 5)]);
      }
    }
  };
  preset.draw(a, frame);
  return page;
}

export function briefDesign({size, slides, images = [], ...opts}) {
  const name = slides[0]?.title.replace(/\s+/gu, ' ').trim().slice(0, 90).toWellFormed();
  const result = {
    schema: 1,
    name,
    size: designSize(size),
    pages: slides.map((slide, i) =>
      briefPage(size, {...opts, slide, source: images[i], position: i, total: slides.length})
    )
  };
  inspectDesign(result);
  return result;
}

// Reconstruct the original frame for regular reflow. The actual content,
// edits, removed layers, crop, marks and effects stay in the document.
export function briefFrame(page, size) {
  if (!page.template?.startsWith('brief-')) return;
  const layout = page.template.slice(6);
  if (!briefPresets.some(p => p.id === layout)) return;
  const item = id => page.layers.find(l => l.id === id);
  return briefPage(size, {
    layout,
    slide: {title: 'A', body: item('body') ? 'B' : ''},
    source: item('hero')?.source,
    total: item('folio') ? 2 : 1,
    kit: {brand: item('brand')?.text, logo: item('brand-logo')?.source}
  });
}

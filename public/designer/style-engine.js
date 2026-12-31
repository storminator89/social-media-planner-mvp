import {contrastInk} from '../brand-style.js';
import {validColor, validFont} from './style-catalog.js';

const rgb = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));
function light(color) {
  const [r, g, b] = rgb(color)
    .map(n => n / 255)
    .map(v => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
export function contrast(a, b) {
  const x = light(a) + 0.05,
    y = light(b) + 0.05;
  return Math.max(x, y) / Math.min(x, y);
}
function blend(a, b, amount) {
  const end = rgb(b);
  return (
    '#' +
    rgb(a)
      .map((v, i) =>
        Math.round(v + (end[i] - v) * amount)
          .toString(16)
          .padStart(2, '0')
      )
      .join('')
  );
}
function readable(bg, ...choices) {
  return choices.find(c => contrast(c, bg) >= 4.5) || contrastInk(bg);
}
function accentFor(bg, ...choices) {
  return choices.find(c => contrast(c, bg) >= 1.6) || contrastInk(bg);
}

const heading = /^(title|subtitle|sub|headline|heading|hook|hero|head|item\d+-name)$/;
const price = /^item\d+-(price|now|saving)$/;
const detail = /^(brand|week|address|number|folio|item\d+-.+)$/;
const visible = l => !l.hidden && !!l.opacity;
const mutable = l => !l.locked && visible(l);

export function paletteFrom(colors) {
  const [paper = '#f7f6f2', ...rest] = [...new Set(colors.filter(validColor))];
  const ink = readable(paper, ...rest);
  const primary = rest.find(c => c !== ink && contrast(c, paper) > 1.45) || rest[0] || ink;
  const alternate =
    rest.find(c => c !== primary && c !== ink && contrast(paper, c) > 1.25) || blend(primary, paper, 0.58);
  return [paper, ink, primary, alternate, blend(paper, ink, 0.1)];
}

export function newLayerStyle(page, kind) {
  const {colors, fonts} = page.style || {};
  const patch = {};
  const shape = kind === 'shape';
  if (!shape && fonts?.length) patch.font = kind === 'title' ? fonts[0] : fonts[1];
  if (colors?.length) {
    const [paper, ink, primary, second] = colors;
    const bg = page.background === 'transparent' ? paper : page.background;
    patch.color = shape
      ? accentFor(bg, primary, second, ink, paper)
      : kind === 'title'
        ? readable(bg, primary, second, ink, paper)
        : readable(bg, ink, paper);
  }
  return patch;
}

export function currentStyle(page) {
  const items = page.layers.filter(visible);
  const text = items.filter(l => l.type === 'text' && l.text);
  const title = text.find(l => l.id === 'title') || text.slice().sort((a, b) => b.size - a.size)[0];
  const body =
    text.find(l => l.id === 'copy') ||
    text.find(l => l !== title && !price.test(l.id) && !heading.test(l.id));
  const pick = id => items.find(l => l.id === id)?.color;
  const colors = [
    page.background,
    title?.color,
    pick('item0-ticket'),
    pick('item0-seal'),
    ...items.filter(l => l.type === 'shape' && !l.id.endsWith('-card')).map(l => l.color),
    ...text.map(l => l.color)
  ].filter(validColor);
  const [paper = '#fffdf8', ink, primary, alternate] = [...new Set(colors)];
  const fallback = paletteFrom(colors);
  return {
    colors: page.style?.colors.length
      ? [...page.style.colors]
      : [
          paper,
          ink || fallback[1],
          primary || fallback[2],
          alternate || fallback[3],
          pick('item1-card') || pick('item0-card') || fallback[4]
        ],
    fonts: page.style?.fonts.length
      ? page.style.fonts.slice(0, 2)
      : [title?.font || 'fraunces', body?.font || 'sans']
  };
}

export function brandPair(profile) {
  if (!profile?.colors?.length && !profile?.fonts) return null;
  const colors = paletteFrom(profile.colors || []);
  const fonts = [profile.fonts?.title, profile.fonts?.name, profile.fonts?.price];
  return {
    id: 'market',
    name: 'Meine Marke',
    colors,
    fonts: fonts.map((f, i) => (validFont(f) ? f : ['black', 'sans', 'black'][i])),
    only: !profile.colors?.length ? 'fonts' : !profile.fonts ? 'colors' : undefined
  };
}

// Four deliberate variations. Repeated clicks cycle back to the same
// starting palette, without gradually changing the user's chosen colors.
export function styleVariant(style, step = 0) {
  const [p, i, a, b, s] = style.colors;
  const colors = [
    [p, i, a, b, s],
    [i, p, b, a, s],
    [a, i, p, b, s],
    [b, p, a, i, s]
  ][step % 4];
  return {...style, colors};
}

function setType(layer, fonts, largest) {
  const title = heading.test(layer.id) || (!detail.test(layer.id) && layer.size >= largest * 0.8);
  const number = price.test(layer.id);
  const [display, body, amount] = fonts;
  const productName = !!amount && /^item\d+-name$/.test(layer.id);
  const font = number ? amount || body : title && !productName ? display : body;
  const previous = layer.font;
  if (previous === font) return;
  layer.font = font;
  if (title || number) layer.weight = number ? 850 : 750;
  // Explicitly styled words stay independent. Runs using the layer face
  // follow the layer, including a run with a separate color or underline.
  for (const mark of layer.marks) if (mark.style.font === previous) mark.style.font = font;
}

function substrate(page, index, layer, colors) {
  const [bg] = colors;
  const hit = /^(item\d+)-(.+)$/.exec(layer.id);
  if (hit) {
    const [, prefix, part] = hit;
    const lookup = suffix =>
      page.layers.find(l => l.id === prefix + '-' + suffix && l.type === 'shape' && visible(l))?.color;
    if (part === 'saving') return lookup('seal') || bg;
    const card = lookup('card');
    if (['price', 'now'].includes(part)) return lookup('ticket') || lookup('tag') || card || bg;
    return card || bg;
  }
  // Resolve lettering on badges and rotated labels in local coordinates.
  const x = layer.x + layer.w / 2,
    y = layer.y + layer.h / 2;
  for (let j = index - 1; j >= 0; j--) {
    const item = page.layers[j];
    if (!visible(item) || item.opacity < 0.65 || item.outline) continue;
    if (
      item.type !== 'photo' &&
      !(
        item.type === 'shape' &&
        ['rect', 'ellipse', 'arch', 'flower', 'star', 'heart', 'burst', 'sun'].includes(item.shape)
      )
    )
      continue;
    const a = (item.angle * Math.PI) / 180,
      dx = x - item.x - item.w / 2,
      dy = y - item.y - item.h / 2;
    if (
      Math.abs(dx * Math.cos(a) + dy * Math.sin(a)) > item.w / 2 ||
      Math.abs(dy * Math.cos(a) - dx * Math.sin(a)) > item.h / 2
    )
      continue;
    if (item.type === 'photo') return item.fit === 'cover' ? null : bg;
    if (item.w >= layer.w * 0.55 && item.h >= layer.h * 0.45) return item.color;
  }
  return page.background === 'transparent' ? null : bg;
}

function recolor(layer, original, surface, colors, prominent) {
  const [paper, ink, accent, alt, card] = colors;
  // A photo isn't a solid background. Keep the existing foreground tone
  // unless the new palette offers a close match in relative luminance.
  if (!surface) {
    const tone = light(original.color);
    layer.color =
      [ink, paper, accent, card, alt].find(c => Math.abs(light(c) - tone) < 0.1) || original.color;
    return;
  }
  const bright = readable(surface, accent, alt, ink, paper);
  const regular = readable(surface, ink, paper, card);
  const strong = prominent || price.test(layer.id);
  layer.color = strong ? bright : regular;
  if (layer.effect === 'highlight') {
    layer.accent = accentFor(surface, accent, alt, regular);
    layer.color = readable(layer.accent, ink, paper);
  } else if (layer.effect === 'gradient') layer.accent = readable(surface, alt, paper, regular);
  else if (!['none', 'hollow'].includes(layer.effect))
    layer.accent = accentFor(layer.color, accent, alt, paper, ink);
  for (const {style} of layer.marks) {
    const fill = style.highlight ? accentFor(surface, alt, accent, light(surface) > 0.5 ? ink : paper) : null;
    if (fill) style.highlight = fill;
    if (style.color || fill)
      style.color = readable(
        fill || surface,
        style.color === original.color ? layer.color : bright,
        regular,
        paper
      );
  }
}

// A broad headline can wrap onto the top of a decorative arch, sun or
// cutout. Keep the artwork, but tint its partially overlapping edge when
// the palette assigns it the same tone as the lettering.
function protectHeadings(page) {
  if (page.background === 'transparent') return;
  for (const [index, title] of page.layers.entries()) {
    if (title.type !== 'text' || !['title', 'headline'].includes(title.id) || !mutable(title)) continue;
    if (contrast(title.color, page.background) < 4.5) continue;
    for (const mat of page.layers.slice(0, index)) {
      if (
        mat.type !== 'shape' ||
        !mutable(mat) ||
        mat.shape === 'vector' ||
        mat.outline ||
        mat.opacity < 0.55 ||
        /^item\d+-/.test(mat.id)
      )
        continue;
      const w = Math.min(mat.x + mat.w, title.x + title.w) - Math.max(mat.x, title.x);
      const h = Math.min(mat.y + mat.h, title.y + title.h) - Math.max(mat.y, title.y);
      if (w < title.w * 0.12 || h < title.h * 0.06 || w * h > title.w * title.h * 0.84) continue;
      if (contrast(title.color, mat.color) >= 4.5) continue;
      const base = mat.color;
      for (const shade of [0.52, 0.34, 0.2, 0.1, 0.05, 0]) {
        mat.color = blend(page.background, base, shade);
        if (contrast(title.color, mat.color) >= 4.5) break;
      }
    }
  }
}

export function styledPage(original, spec, mode = 'both') {
  const page = structuredClone(original);
  const {fonts, colors} = spec;
  const paint = mode !== 'fonts' && spec.only !== 'fonts',
    type = mode !== 'colors' && spec.only !== 'colors';
  const [bg, ink, accent, alt, card] = colors;
  // Keep just the applied defaults, never the name or a reference to
  // account-local preferences. Empty designs also retain their type choices.
  page.style = {
    colors: paint ? [...colors] : page.style?.colors || [],
    fonts: type ? [...fonts] : page.style?.fonts || []
  };
  if (paint && page.background !== 'transparent') page.background = bg;
  const shapes = new Map();
  const text = page.layers.filter(l => l.type === 'text' && mutable(l));
  const largest = Math.max(0, ...text.map(l => l.size));
  const choices = [accent, alt, ink, card].filter(c => contrast(c, bg) > 1.25);
  const hero = page.layers.some(l => l.id === 'item0-glow');
  for (const [i, l] of page.layers.entries()) {
    // A multi-path drawing or an imported logo has its own palette.
    // Mapping its parts to four decorative roles would erase detail.
    if (!mutable(l) || l.shape === 'vector') continue;
    if (l.type === 'chart') {
      if (type) l.font = fonts[1] || fonts[0] || l.font;
      if (paint) {
        if (l.paper !== 'transparent') l.paper = card;
        const surface = l.paper === 'transparent' ? substrate(page, i, l, colors) || bg : l.paper;
        l.ink = readable(surface, ink, bg);
        const first = accentFor(surface, accent, alt, ink);
        const second = accentFor(surface, alt, ink, accent);
        const base = first === second ? blend(second, l.ink, 0.58) : second;
        l.swatches = [
          first,
          base,
          l.ink,
          blend(first, l.ink, 0.48),
          blend(base, l.ink, 0.45),
          blend(first, base, 0.4)
        ];
      }
    }
    if (l.type === 'shape' && paint) {
      if (/^item\d+-card$/.test(l.id))
        l.color = hero && l.id === 'item0-card' ? blend(card, alt, 0.32) : card;
      else if (/^item\d+-(seal|ticket|tag)$/.test(l.id)) l.color = accent;
      else if (l.id === 'item0-glow') l.color = alt;
      else if (l.color === original.background) l.color = bg;
      else {
        if (!shapes.has(l.color))
          shapes.set(l.color, choices[shapes.size % choices.length] || accentFor(bg, ink));
        l.color = shapes.get(l.color);
      }
    }
    if (l.type !== 'text') continue;
    if (paint)
      recolor(
        l,
        original.layers[i],
        substrate(page, i, l, colors),
        colors,
        l.id === 'title' || l.id === 'headline'
      );
    if (type) setType(l, fonts, largest);
  }
  if (paint) {
    protectHeadings(page);
    // Keep the user's direction, opacity and stop positions when changing a
    // palette. Tinted surfaces stay close to the foreground's contrast base.
    for (const layer of [page, ...page.layers]) {
      if (!layer.gradient || layer.shape === 'vector' || (layer.type && !mutable(layer))) continue;
      const start = layer.type ? layer.color : page.background;
      const end =
        layer.type === 'text'
          ? layer.accent
          : blend(start, start.toLowerCase() === accent.toLowerCase() ? alt : accent, 0.28);
      for (const stop of layer.gradient.stops) stop.color = blend(start, end, stop.at / 100);
    }
  }
  return page;
}

// Keep the roles from the original page when cycling between styles. The
// signature also protects edits made in-place while the panel was closed.
export function styleSession() {
  const memory = new WeakMap();
  function base(page, spec, mode) {
    const last = memory.get(page);
    return last && last.uses === (spec.only || mode) && last.snapshot === JSON.stringify(page)
      ? last.source
      : page;
  }
  function preview(page, spec, mode) {
    return styledPage(base(page, spec, mode), spec, mode);
  }
  function apply(s, spec, mode, all, beforeChange) {
    const pages = s.data.pages.map(page => {
      if (!all && s.page !== page) return page;
      const source = base(page, spec, mode);
      const styled = styledPage(source, spec, mode);
      memory.set(styled, {source, uses: spec.only || mode, snapshot: JSON.stringify(styled)});
      return styled;
    });
    beforeChange?.(pages[s.index]);
    const changed = s.change(
      doc => {
        doc.pages = pages;
      },
      {event: all ? 'all-styles' : 'change'}
    );
    // Text sizing may have changed a newly styled layer during the commit.
    for (const page of pages) if (all || page === s.page) memory.get(page).snapshot = JSON.stringify(page);
    return changed;
  }
  return {preview, apply};
}

import {template, left, right} from './artboard.js';
import {edge} from './edition-shared.js';
import {aiMarks} from '../workflows/design-model.mjs';
import {aiCarouselStories} from './ai-carousel-stories.js';

export const aiCarouselFamily = 'carousel';
const category = 'KI-Redaktion';
const bodyFont = 'manrope';

function frame(hero, title, sub, options = {}) {
  return {hero, title, sub, ...options};
}

// A series keeps its masthead and palette. Each page has a different
// editorial job, with a matching photo and a silent placement for captions.
const frames = {
  hero: [
    frame([0, 0, 100, 100], [10, 58, 80, 20], [10, 81, 80, 11], {
      full: true, plate: [5, 49, 90, 47], mast: 51, scale: 13.5
    }),
    frame([0, 0, 100, 100], [8, 24, 45, 37], [8, 66, 43, 22], {
      full: true, plate: [4, 6, 54, 88], mast: 9, headerWidth: 42, headerInset: 8, scale: 14.5
    })
  ],
  split: [
    frame([46, 16, 54, 84], [6, 24, 51, 30], [6, 59, 49, 21], {
      plate: [0, 19, 62, 66], bleed: 'rb', scale: 12.1
    }),
    frame([61, 0, 39, 100], [6, 20, 50, 37], [6, 63, 49, 24], {
      bleed: 'trb', mast: 6, headerWidth: 49, scale: 13
    })
  ],
  photo: [
    frame([0, 13, 100, 47], [6, 64, 88, 18], [6, 84, 88, 12], {
      bleed: 'lr', scale: 13.4
    }),
    frame([0, 0, 49, 100], [54, 23, 41, 38], [54, 66, 41, 24], {
      bleed: 'ltb', headerInset: 54, headerWidth: 40, scale: 13.5
    })
  ],
  band: [
    frame([5, 43, 90, 31], [5, 15, 90, 24], [6, 78, 88, 18], {
      radius: 5, scale: 13.8
    }),
    frame([0, 59, 100, 41], [5, 15, 58, 39], [67, 16, 27, 38], {
      bleed: 'lrb', scale: 13.8
    })
  ],
  close: [
    frame([5, 61, 90, 39], [5, 16, 90, 23], [6, 42, 87, 15], {
      bleed: 'lrb', scale: 13.3
    }),
    frame([63, 0, 37, 100], [5, 20, 53, 38], [5, 62, 53, 27], {
      bleed: 'trb', headerWidth: 52, scale: 14.2
    })
  ],
  duel: [
    frame([0, 0, 100, 100], [10, 15, 81, 21], [10, 37, 80, 12], {
      full: true, plate: [5, 3, 90, 49], mast: 5, scale: 13.8,
      marks: [[5, 72, 44, 23], [51, 72, 44, 23]]
    }),
    frame([49, 0, 51, 100], [5, 19, 41, 39], [5, 61, 40, 26], {
      bleed: 'trb', headerWidth: 39, scale: 13.5,
      marks: [[51, 70, 21, 24], [74, 70, 21, 24]]
    })
  ]
};

function brandName(key) {
  return aiMarks['ai-logo-' + key]?.split(' · ')[0] || '';
}

function masthead(area, name, number, markup, colors, logo) {
  const x = markup.headerInset ?? 6;
  const y = markup.mast ?? 4;
  const w = markup.headerWidth ?? (markup.full ? 75 : 88);
  const mark = logo ? Math.min(w * .24, area.wide ? 7 : 10) : 0;
  const counterWidth = area.wide ? 13 : 18;
  if (logo) {
    area.shape('ai-logo-paper', 'rect', '#ffffff', [x, y, mark, 7], {radius: 5});
    area.photo('ai-logo', 'ai-logo-' + logo, [x + mark * .12, y + .84, mark * .76, 5.32], {fit: 'contain'});
  }
  const offset = mark ? mark + 2 : 0;
  area.text('kicker', name, [x + offset, y, w - offset - counterWidth - 1, 7], area.banner ? 6.4 : 3.65, colors.accent, bodyFont,
    {...left, bold: true, tracking: .025});
  area.text('number', number, [x + w - counterWidth, y, counterWidth, 7], area.banner ? 5.4 : 3.4, colors.accent, 'jetbrainsmono',
    {...right, weight: 650});
}

function logos(area, keys, marks) {
  keys.forEach((key, index) => {
    const id = index ? 'ai-logo-second' : 'ai-logo';
    const [x, y, w, h] = marks[index];
    area.shape(id + '-paper', 'rect', index ? '#ffe4bf' : '#e1faf0', [x, y, w, h], {radius: 8});
    const side = area.box(marks[index]).w > area.box(marks[index]).h * 1.65;
    const logoBox = side ? [x + w * .08, y + h * .12, w * .31, h * .76] : [x + w * .22, y + h * .08, w * .56, h * .59];
    const labelBox = side ? [x + w * .45, y + h * .12, w * .49, h * .76] : [x + w * .07, y + h * .69, w * .86, h * .24];
    area.photo(id, 'ai-logo-' + key, logoBox, {fit: 'contain'});
    area.text('label-' + (index + 1), brandName(key), labelBox, area.banner ? 6.2 : 3.8, '#172132', bodyFont,
      {align: side ? 'left' : 'center', bold: true});
  });
}

function colorsFor(palette, layout) {
  const [ink, paper, accent, panel, light, dark] = palette;
  return layout === 'photo' || layout === 'close'
    ? {bg: light, ink: dark, accent: dark, panel: paper}
    : {bg: ink, ink: paper, accent, panel};
}

function drawPage(area, topic, row, index) {
  const [section, title, summary, layout, keys = []] = row;
  const colors = colorsFor(topic.palette, layout);
  const design = frames[layout][area.wide ? 1 : 0];
  const art = 'ai-carousel-' + topic.key + '-' + (index + 1);
  if (design.full) area.full('hero', art);
  else {
    const photo = area.photo('hero', art, design.hero, {radius: design.radius || 0});
    if (area.inset && design.bleed) edge(area, photo, design.bleed);
  }
  if (design.plate) area.shape('reading-field', 'rect', colors.panel, design.plate, {radius: design.full ? 6 : 0});
  masthead(area, section, (index + 1) + ' / ' + topic.pages.length, design, colors, keys.length === 1 && keys[0]);
  const font = ['weekly', 'creator', 'videonews'].includes(topic.key) && (index === 0 || layout === 'close')
    ? 'fraunces'
    : 'spacegrotesk';
  area.text('title', title, design.title, area.banner ? 18 : design.scale, colors.ink, font,
    {...left, weight: 730, tracking: -.053, leading: .98});
  area.text('sub', summary, design.sub, area.banner ? 7 : 4.65, colors.ink, bodyFont, {...left, leading: 1.12});
  if (design.marks) logos(area, keys, design.marks);
}

export const aiCarousels = aiCarouselStories.map(topic => {
  const [cover, ...slides] = topic.pages.map((row, i) => {
    const id = 'ki-karussell-' + topic.key + (i ? '-' + (i + 1) : '');
    return template(id, topic.name, category, colorsFor(topic.palette, row[3]).bg,
      area => drawPage(area, topic, row, i),
      {aiFamily: aiCarouselFamily, tags: topic.tags + ' KI-News Karussell'});
  });
  return {...cover, slides, slideLabels: topic.pages.map(([label]) => label)};
});

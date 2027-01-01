import {template, left, right} from './artboard.js';
import {edge} from './edition-shared.js';
import {artDirected, aiCoverColor} from './ai-art-direction.js';
import {drawNews, newsPalette} from './ai-news-layouts.js';
import {aiStories} from './ai-stories.js';
import {aiMarks} from '../workflows/design-model.mjs';

export const aiCategory = 'KI-Redaktion';
export const aiFamilies = aiStories.map(([name, key]) => [key, name]);

// [x, y, width, height] in the format's safe area. Wide layouts give
// the picture its own column. Feed and story layouts have separate crops.
const editions = {
  release: {
    fonts: ['spacegrotesk', 'manrope'],
    palette: [['#141b2b', '#f4f4e7', '#bbd7ff'], ['#211610', '#fff2db', '#fcc08d'], ['#102521', '#e4f7eb', '#8ee9c3']],
    pictures: 'materials',
    portrait: {image: [0, 52, 100, 48], title: [5, 15, 90, 22], body: [5, 38, 90, 10]},
    landscape: {image: [57, 0, 43, 100], title: [5, 21, 48, 47], body: [5, 71, 48, 20]}
  },
  dispatch: {
    fonts: ['sourceserif4', 'manrope'],
    palette: [['#f7f3e7', '#1d372e', '#22513c'], ['#f5e9db', '#502328', '#802f32'], ['#e7ebf1', '#1e2844', '#3b538a']],
    pictures: 'research',
    portrait: {image: [5, 18, 90, 40], title: [5, 61, 90, 22], body: [5, 84, 90, 10]},
    landscape: {image: [5, 17, 43, 76], title: [53, 12, 42, 48], body: [53, 63, 42, 23]}
  },
  visual: {
    fonts: ['fraunces', 'manrope'],
    palette: [['#e2cbf4', '#29213c', '#5e2874'], ['#ffd4c0', '#3e231d', '#8c3d41'], ['#e0e9b9', '#213827', '#3b5b22']],
    pictures: 'creative',
    portrait: {image: [18, 15, 77, 50], title: [5, 68, 90, 16], body: [5, 86, 90, 10]},
    landscape: {image: [48, 9, 47, 82], title: [5, 21, 40, 50], body: [5, 73, 40, 22]}
  },
  motion: {
    fonts: ['barlowcondensed', 'inter'],
    palette: [['#171b26', '#fff6db', '#f2ba7e'], ['#211528', '#ffe8f0', '#ff92c9'], ['#172932', '#e8ffff', '#83d9e8']],
    pictures: 'creative',
    portrait: {image: [0, 15, 100, 52], title: [5, 70, 90, 16], body: [5, 87, 90, 10]},
    landscape: {image: [0, 0, 49, 100], title: [54, 18, 41, 52], body: [54, 73, 41, 20]}
  },
  compare: {
    fonts: ['spacegrotesk', 'manrope'],
    palette: [['#eaf0f3', '#112d37', '#285168'], ['#eee7f6', '#382045', '#663879'], ['#f7ede6', '#452728', '#853a37']]
  },
  metric: {
    fonts: ['archivonarrow', 'jetbrainsmono'],
    palette: [['#142a22', '#f4f8e6', '#b9eb82'], ['#162340', '#eff2ff', '#a2b9f5'], ['#282326', '#fff1db', '#ffc089']],
    pictures: 'infrastructure',
    portrait: {image: [55, 59, 40, 33], title: [5, 16, 90, 38], body: [5, 61, 44, 26]},
    landscape: {image: [69, 13, 26, 74], title: [5, 16, 58, 51], body: [5, 72, 58, 19]}
  },
  workflow: {
    fonts: ['manrope', 'inter'],
    palette: [['#fff0d9', '#2f2829', '#7a382d'], ['#e8efe2', '#1b392d', '#285947'], ['#eae8fa', '#30263d', '#633c82']],
    pictures: 'practice',
    portrait: {image: [0, 0, 100, 47], title: [5, 59, 90, 25], body: [5, 85, 90, 11]},
    landscape: {image: [0, 0, 46, 100], title: [51, 22, 44, 46], body: [51, 71, 44, 22]}
  },
  technical: {
    fonts: ['spacegrotesk', 'jetbrainsmono'],
    palette: [['#081e2f', '#ecf9ff', '#9cdee2'], ['#202624', '#f3fad8', '#c4e48b'], ['#252040', '#f2eaf9', '#d2affe']],
    pictures: 'infrastructure',
    portrait: {image: [5, 55, 90, 39], title: [5, 18, 90, 25], body: [5, 44, 90, 9]},
    landscape: {image: [57, 12, 38, 76], title: [5, 18, 47, 48], body: [5, 68, 47, 23]}
  },
  brief: {
    fonts: ['sourceserif4', 'manrope'],
    palette: [['#f3eddf', '#242b25', '#315844'], ['#e9edf0', '#263345', '#3c6087'], ['#f4e5e3', '#43252b', '#8b3f55']],
    pictures: 'research',
    portrait: {image: [5, 22, 42, 70], title: [52, 21, 43, 45], body: [52, 70, 43, 24]},
    landscape: {image: [5, 17, 39, 73], title: [49, 18, 46, 46], body: [49, 68, 46, 23]}
  },
  editorial: {
    fonts: ['fraunces', 'manrope'],
    palette: [['#dce7f1', '#1d324c', '#284973'], ['#f2dfbf', '#382924', '#76452c'], ['#f8e1e6', '#462939', '#833655']],
    pictures: 'materials',
    portrait: {image: [5, 55, 90, 40], title: [5, 17, 90, 25], body: [5, 44, 90, 8]},
    landscape: {image: [54, 5, 41, 90], title: [5, 19, 44, 45], body: [5, 68, 44, 24]}
  }
};

function nameOf(key) {
  return aiMarks['ai-logo-' + key]?.split(' · ')[0] || '';
}

function mark(area, id, key, box) {
  if (!key) return;
  const [x, y, width, height] = box;
  area.shape(id + '-paper', 'rect', '#ffffff', box, {radius: 9});
  area.photo(id, 'ai-logo-' + key, [x + width * 0.13, y + height * 0.13, width * 0.74, height * 0.74], {fit: 'contain'});
}

function comparison(area, copy, colors, fonts) {
  const {text, shape, wide, banner} = area;
  const [, ink, accent] = colors;
  const [, title, body, first, second] = copy;
  const label = wide ? [5, 7, 42, 10] : [5, 5, 90, 8];
  text('kicker', 'MODELLVERGLEICH', label, banner ? 7 : 3.8, accent, fonts[1], {...left, bold: true, tracking: 0.075});
  text('title', title, wide ? [5, 22, 42, 44] : [5, 16, 90, 25], banner ? 17 : 10, ink, fonts[0], {...left, weight: 690, tracking: -0.055});
  text('sub', body, wide ? [5, 70, 42, 18] : [5, 44, 90, 10], banner ? 6.7 : 4.2, ink, fonts[1], left);
  for (const [i, key] of [first, second].entries()) {
    const id = i === 0 ? 'ai-logo' : 'ai-logo-second';
    const x = wide ? 51 + i * 23 : 5 + i * 46;
    const y = wide ? 24 : 62;
    const w = wide ? 21 : 44;
    const h = wide ? 53 : 30;
    shape(id + '-card', 'rect', '#ffffff', [x, y, w, h], {radius: 8});
    area.photo(id, 'ai-logo-' + key, [x + w * 0.28, y + h * 0.14, w * 0.44, h * 0.50], {fit: 'contain'});
    text('label-' + (i + 1), nameOf(key), [x + 1, y + h * 0.69, w - 2, h * 0.24], banner ? 7 : 3.8, '#172132', fonts[1], {bold: true});
  }
}

// The story's interactive top and bottom zones can hold photography.
// Type stays in the safe area supplied by the selected channel preset.
const storyBleed = {
  release: 'lrb',
  dispatch: 'lr',
  visual: 'r',
  motion: 'lr',
  workflow: 'tlr',
  technical: 'lrb',
  editorial: 'lrb'
};

const portraitSubjects = new Set([
  'ai-creative-1', 'ai-creative-3', 'ai-creative-7', 'ai-creative-8',
  'ai-infrastructure-2', 'ai-infrastructure-7',
  'ai-research-1', 'ai-research-2', 'ai-research-3', 'ai-research-4', 'ai-research-7',
  'ai-practice-1', 'ai-practice-2', 'ai-practice-4', 'ai-practice-6', 'ai-practice-8'
]);

function design(area, family, style, copy, colors, photo) {
  if (family === 'compare') return comparison(area, copy, colors, style.fonts);
  const {text, photo: picture, shape, wide, banner} = area;
  const [name, title, body, logo] = copy;
  const [, ink, accent] = colors;
  const [display, type] = style.fonts;
  const frame = wide ? style.landscape : style.portrait;
  const image = picture('hero', photo, frame.image, {panY: portraitSubjects.has(photo) ? 0.28 : 0.5});
  if (area.inset) {
    const sides = storyBleed[family];
    if (sides) edge(area, image, sides);
  }
  const nearRight = family === 'motion' || family === 'workflow';
  const low = family === 'workflow' && !wide;
  const start = wide && nearRight ? (family === 'motion' ? 54 : 51) : 5;
  const end = !wide || nearRight ? 95 : family === 'dispatch' || family === 'brief' ? 48 : frame.image[0] - 4;
  const y = low ? 49 : 4;
  const row = wide ? 10 : 9;
  const logoBox = [start, y, wide ? 8 : 10, row];
  const inset = logo ? logoBox[2] + 2 : 0;
  mark(area, 'ai-logo', logo, logoBox);
  text('kicker', name, [start + inset, y, end - start - inset, row], banner ? 6.9 : 3.65, accent, type, {...left, bold: true, tracking: 0.025});
  if (family === 'technical' || family === 'metric')
    shape('rule', 'rect', accent, [start, y + row + 1, wide ? 47 : 90, 0.26]);
  if (family === 'visual' && !wide)
    shape('folio-rule', 'rect', accent, [7, 18, 0.35, 44]);
  text('title', title, frame.title, banner ? 16.8 : family === 'brief' && !wide ? 8 : 10.1, ink, display, {
    ...left, weight: 650, tracking: -0.052, leading: 1
  });
  text('sub', body, frame.body, banner ? 6.3 : 4.1, ink, type, {...left, leading: 1.13});
}

const featuredPhotos = {
  release: [1, 2, 4, 6, 3, 5, 8, 7, 9, 1],
  dispatch: [5, 1, 7, 8, 2, 9, 5, 4, 3, 6],
  visual: [5, 4, 6, 7, 6, 5, 8, 4, 7, 1],
  motion: [3, 2, 8, 3, 1, 1, 9, 7, 2, 9],
  metric: [1, 3, 8, 9, 5, 6, 7, 2, 4, 1],
  workflow: [1, 3, 4, 2, 7, 8, 6, 5, 9, 4],
  technical: [7, 5, 3, 9, 8, 2, 6, 4, 1, 7],
  brief: [1, 9, 5, 6, 4, 3, 8, 7, 2, 6],
  editorial: [4, 9, 5, 7, 8, 2, 3, 1, 6, 5]
};

const legacyAiTemplates = aiStories.flatMap(([label, family, stories]) => stories.map((copy, i) => {
  const style = editions[family];
  const colors = style.palette[i % style.palette.length];
  const id = 'ki-' + family + '-' + (i + 1);
  const photo = style.pictures && 'ai-' + style.pictures + '-' + featuredPhotos[family][i];
  return template(
    id, copy[0], aiCategory, colors[0],
    (area) => design(area, family, style, copy, colors, photo),
    {aiFamily: family, copy, hero: photo, tags: [label, 'Künstliche Intelligenz GenAI AI News', ...copy.slice(3).map(nameOf)].join(' ')}
  );
}));

// Keep the catalogue IDs for links and favourites. New documents carry a
// separate page layout ID so previous documents still resize against the
// layout they were created with.
const legacyLayouts = new Map(legacyAiTemplates.map(item => [item.id, item]));
export const legacyAiLayout = id => legacyLayouts.get(id);

const previousCovers = legacyAiTemplates.map(({copy, hero, ...item}) => {
  const pageId = item.id + '-cover';
  const create = template(pageId, item.name, aiCategory, aiCoverColor(item.aiFamily, copy[3]),
    area => artDirected(area, item.aiFamily, copy, hero, nameOf, portraitSubjects.has(hero) ? .28 : .5)
  ).create;
  return {...item, create, pageId};
});

for (const item of previousCovers) legacyLayouts.set(item.pageId, item);

export const aiTemplates = aiStories.flatMap(([, family, entries]) => entries.map((copy, index) => {
  const id = 'ki-' + family + '-' + (index + 1);
  const old = legacyLayouts.get(id);
  const pageId = id + '-edition';
  const create = template(pageId, old.name, aiCategory, newsPalette(family, index)[0],
    area => drawNews(area, family, copy, index, nameOf)
  ).create;
  return {id, name: old.name, category: aiCategory, aiFamily: family, tags: old.tags, create, pageId};
}));

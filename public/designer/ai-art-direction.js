import {left} from './artboard.js';
import {edge} from './edition-shared.js';

const navy = '#111c30';
const paper = '#fcf6ec';
const white = '#ffffff';

// Each family has a distinct composition. Coordinates stay inside the
// placement's text-safe area, while photographs may extend to the trim.
const treatments = {
  release: {
    fonts: ['spacegrotesk', 'manrope'],
    colors: [navy, paper, '#b8e3fc'],
    tall: {image: [0, 47, 100, 53], panel: [0, 0, 100, 46], header: [6, 4, 80, 8], title: [6, 13, 88, 25], body: [6, 39, 86, 7], bleed: 'lrb'},
    wide: {image: [51, 0, 49, 100], panel: [0, 0, 51, 100], header: [5, 6, 42, 9], title: [5, 19, 42, 49], body: [5, 71, 41, 18], bleed: 'trb'}
  },
  dispatch: {
    fonts: ['manrope', 'manrope'],
    colors: ['#142c3d', '#fbf7f0', '#b6e4ff'],
    tall: {image: [33, 17, 67, 83], panel: [0, 24, 67, 59], header: [6, 4, 85, 10], title: [6, 29, 57, 34], body: [6, 66, 54, 13], bleed: 'rb'},
    wide: {image: [54, 0, 46, 100], panel: [0, 0, 58, 100], header: [5, 6, 46, 10], title: [5, 22, 48, 47], body: [5, 72, 45, 20], bleed: 'trb'}
  },
  visual: {
    fonts: ['fraunces', 'manrope'],
    colors: ['#ffc9a9', '#382042', '#672851'],
    tall: {image: [8, 30, 92, 70], panel: [0, 0, 93, 35], header: [6, 3, 83, 8], title: [5, 12, 86, 22], body: [6, 87, 81, 8], bleed: 'rb', caption: true},
    wide: {image: [56, 1, 44, 99], panel: [0, 0, 56, 100], header: [5, 6, 44, 9], title: [4, 21, 47, 46], body: [5, 72, 46, 20], bleed: 'trb'}
  },
  motion: {
    fonts: ['barlowcondensed', 'inter'],
    colors: ['#21182b', paper, '#fbc978'],
    tall: {image: [0, 15, 100, 52], panel: [0, 62, 100, 38], header: [6, 4, 87, 8], title: [6, 65, 87, 21], body: [6, 88, 87, 8], bleed: 'lr'},
    wide: {image: [0, 0, 52, 100], panel: [49, 0, 51, 100], header: [54, 6, 42, 10], title: [54, 22, 42, 47], body: [54, 72, 41, 20], bleed: 'ltb'}
  },
  metric: {
    fonts: ['archivonarrow', 'jetbrainsmono'],
    colors: ['#e1f19a', '#172b24', '#294a31'],
    tall: {image: [53, 47, 47, 53], panel: [0, 0, 100, 45], header: [6, 4, 87, 8], title: [6, 15, 88, 27], body: [6, 61, 43, 26], bleed: 'rb'},
    wide: {image: [66, 0, 34, 100], panel: [0, 0, 65, 100], header: [5, 6, 54, 9], title: [5, 20, 54, 48], body: [5, 72, 52, 20], bleed: 'trb'}
  },
  workflow: {
    fonts: ['manrope', 'inter'],
    colors: ['#2340bf', '#ffffff', '#deedff'],
    tall: {image: [0, 0, 100, 60], panel: [0, 51, 88, 49], header: [6, 54, 75, 8], title: [6, 64, 76, 22], body: [6, 88, 75, 9], bleed: 'tlr'},
    wide: {image: [0, 0, 54, 100], panel: [47, 0, 53, 100], header: [52, 6, 43, 9], title: [52, 20, 43, 50], body: [52, 73, 43, 20], bleed: 'ltb'}
  },
  technical: {
    fonts: ['spacegrotesk', 'jetbrainsmono'],
    colors: ['#122d36', '#edfaff', '#a8efd3'],
    tall: {image: [6, 52, 88, 48], panel: [0, 0, 100, 51], header: [6, 4, 88, 8], title: [6, 15, 88, 25], body: [6, 40, 88, 10], bleed: 'b'},
    wide: {image: [62, 6, 33, 89], panel: [0, 0, 57, 100], header: [5, 6, 49, 9], title: [5, 21, 49, 46], body: [5, 71, 47, 20], bleed: ''}
  },
  brief: {
    fonts: ['sourceserif4', 'manrope'],
    colors: ['#f3d9d4', '#442034', '#792f4e'],
    tall: {image: [0, 21, 40, 79], panel: [40, 21, 60, 79], header: [6, 4, 86, 9], title: [45, 25, 50, 45], body: [45, 74, 49, 22], bleed: 'lb'},
    wide: {image: [0, 0, 41, 100], panel: [41, 0, 59, 100], header: [46, 6, 49, 9], title: [46, 21, 49, 47], body: [46, 72, 48, 20], bleed: 'ltb'}
  },
  editorial: {
    fonts: ['fraunces', 'manrope'],
    colors: ['#fae575', '#311c3f', '#61233e'],
    tall: {image: [52, 58, 48, 42], panel: [0, 0, 100, 57], header: [6, 4, 88, 8], title: [5, 17, 90, 38], body: [6, 62, 40, 27], bleed: 'rb'},
    wide: {image: [66, 0, 34, 100], panel: [0, 0, 66, 100], header: [5, 6, 54, 9], title: [4, 20, 56, 48], body: [5, 73, 54, 20], bleed: 'trb'}
  }
};

const labColors = {
  openai: ['#153c34', paper, '#bde7d3'],
  anthropic: ['#4c2929', paper, '#ffcca8'],
  google: ['#23346f', white, '#c5d6ff'],
  meta: ['#15446b', white, '#cae9ff'],
  microsoft: ['#182a8b', paper, '#c4e6ff'],
  nvidia: ['#304222', paper, '#dbf0a6'],
  aws: ['#3b2b45', paper, '#ffce9c']
};

function palette(family, key) {
  if (family === 'compare') return ['#241638', paper, '#dfc7fb'];
  if (family === 'dispatch' && Object.hasOwn(labColors, key)) return labColors[key];
  return treatments[family].colors;
}

export function aiCoverColor(family, key) {
  return palette(family, key)[0];
}

function leadMark(area, key, box) {
  const [x, y, w, h] = box;
  area.shape('ai-logo-paper', 'rect', white, box, {radius: 8});
  area.photo('ai-logo', 'ai-logo-' + key, [x + w * .12, y + h * .12, w * .76, h * .76], {fit: 'contain'});
}

function comparison(area, copy, nameOf) {
  const {wide, banner, text, shape, photo} = area;
  const [, title, body, first, second] = copy;
  text('kicker', 'MODELLVERGLEICH', [6, 5, 87, 9], banner ? 7 : 4, '#dfc7fb', 'manrope', {...left, bold: true, tracking: .06});
  text('title', title, wide ? [6, 20, 39, 48] : [5, 15, 89, 24], banner ? 17 : 12, paper, 'spacegrotesk', {...left, weight: 700, tracking: -.055, leading: .97});
  text('sub', body, wide ? [6, 72, 38, 17] : [6, 42, 86, 9], banner ? 7 : 4.5, paper, 'manrope', left);
  for (const [i, key] of [first, second].entries()) {
    const id = i === 0 ? 'ai-logo' : 'ai-logo-second';
    const x = wide ? 49 + i * 23 : 5 + i * 46;
    const y = wide ? 21 : 57;
    const w = wide ? 21 : 44;
    const h = wide ? 60 : 39;
    const surface = i === 0 ? '#eaf2ff' : '#f7d8ba';
    shape(id + '-card', 'rect', surface, [x, y, w, h], {radius: 8});
    photo(id, 'ai-logo-' + key, [x + w * .18, y + h * .11, w * .64, h * .58], {fit: 'contain'});
    text('label-' + (i + 1), nameOf(key), [x + w * .08, y + h * .73, w * .84, h * .19], banner ? 7 : 4, '#21172b', 'manrope', {bold: true});
  }
}

export function artDirected(area, family, copy, photo, nameOf, cropY) {
  if (family === 'compare') return comparison(area, copy, nameOf);
  const design = treatments[family];
  const {wide, banner, inset, text, shape} = area;
  const frame = wide ? design.wide : design.tall;
  const microsoft = copy[3] === 'microsoft';
  const [base, ink, accent] = palette(family, copy[3]);
  const [name, title, body, logo] = copy;
  const image = area.photo('hero', microsoft ? 'ai-workdesk' : photo, frame.image, {panY: microsoft ? .57 : cropY});
  if (inset && frame.bleed) edge(area, image, frame.bleed);
  shape('title-field', 'rect', base, frame.panel);
  if (frame.caption) {
    const [x, y, w, h] = frame.body;
    shape('caption-field', 'rect', base, [x - 2, y - 2, w + 4, h + 4], {radius: 3});
  }
  const [x, y, w, h] = frame.header;
  const badge = Math.min(w * .25, wide ? 7.5 : 10);
  if (logo) leadMark(area, logo, [x, y, badge, h]);
  const offset = logo ? badge + 2.2 : 0;
  text('kicker', name, [x + offset, y, w - offset, h], banner ? 7 : 4, accent, design.fonts[1], {...left, bold: true});
  const [tx, ty, tw] = frame.title;
  shape('hairline', 'rect', accent, [tx, ty - 1.3, Math.min(20, tw), .37]);
  text('title', microsoft ? 'Copilot im Arbeitsalltag' : title, frame.title, banner ? 17 : 12.4, ink, design.fonts[0], {...left, weight: 720, tracking: -.055, leading: 1});
  const summary = microsoft ? 'Zugriff, Freigaben und Kontrolle im Unternehmen' : body;
  text('sub', summary, frame.body, banner ? 7 : 4.6, ink, design.fonts[1], {...left, leading: 1.11});
}

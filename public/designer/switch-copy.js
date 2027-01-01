import {detailFrame} from './switch-details.js';
import {featurePage} from './feature-layout.js';
import {briefPage} from './brief-layout.js';
import {briefPresets} from './brief-presets.js';
import {currentStyle, styledPage} from './style-engine.js';
import {templates} from './templates.js';

import {changeText} from './text.js';
import {seasons} from './seasons.js';

const folio = l => l.id === 'folio' && /^\d{2}  \/  \d{2}$/.test(l.text);
const usable = l => !l.locked && !l.hidden && l.opacity > 0;
const logo = l => ['logo', 'brand-logo'].includes(l.id) && l.type === 'photo';
const first = l => /^(?:sub|subtitle|title2|second)$/.test(l.id);
const reading = (a, b) => Number(first(b)) - Number(first(a)) || a.y - b.y || a.x - b.x;
export function articleFields(page, base) {
  const images = page.layers.filter(l => usable(l) && l.type === 'photo' && !logo(l));
  const visible = page.layers.filter(l => usable(l) && l.type === 'text' && l.text.trim() && !folio(l));
  const brand =
    visible.find(l => l.id === 'brand') || visible.find(l => l.id === 'kicker' || l.id === 'host');
  const body = visible.filter(l => l !== brand);
  const mark = page.layers.find(l => usable(l) && logo(l));
  const title = body.find(l => l.id === 'title') || [...body].sort((a, b) => b.size - a.size)[0];
  if (!title) return;
  const extra = body.filter(l => l !== title);
  const rest = extra.filter(l => !base || base.has(l.id)).sort(reading);
  const hero = images.find(l => l.id === 'hero') || images.find(l => base?.has(l.id)) || images[0];
  const inline = page.layers.filter(l => usable(l) && (l.type === 'chart' || l.type === 'qr'));
  const assets = [...images, ...inline].sort((a, b) =>
    a.id.startsWith('panel-') && b.id.startsWith('panel-') ? Number(a.id.slice(6)) - Number(b.id.slice(6)) : 0
  );
  const media = assets.length > 1 || inline.length ? assets.slice(0, 8) : [];
  const fields = [title, ...rest, brand, mark, ...(media.length ? media : [hero])].filter(Boolean);
  const members = fields.concat(page.layers.filter(l => usable(l) && folio(l)));
  return {
    title,
    media,
    details: rest,
    body: rest.map(l => l.text).join('\n'),
    brand,
    logo: mark,
    hero,
    fields,
    members
  };
}
const targets = templates.filter(
  t => !t.slides && !t.retail && ['Events', 'Aktionen', 'Edition', 'Fotografie'].includes(t.category)
);
// Besides flexible layouts, match existing covers by their actual roles.
// A date or address is only placed into its corresponding field.
function pairSlots(content, page) {
  if (!page.layers.every(l => !l.photoFill && ['photo', 'shape', 'text'].includes(l.type))) return;
  const images = page.layers.filter(l => l.type === 'photo');
  if (images.length !== Number(!!content.hero) || content.logo) return;
  const free = page.layers.filter(l => l.type === 'text');
  const inputs = [content.title, content.brand, ...content.details].filter(Boolean);
  if (free.length !== inputs.length) return;
  const pairs = [];
  for (const from of inputs) {
    let index = free.findIndex(l => l.id === from.id);
    if (index < 0 && /^(sub|body|copy|subtitle|caption|info)$/.test(from.id))
      index = free.findIndex(l => /^(sub|body|copy|subtitle|caption|info)$/.test(l.id));
    if (index < 0) return;
    pairs.push([from, free.splice(index, 1)[0]]);
  }
  if (content.hero) pairs.push([content.hero, images[0]]);
  return pairs;
}
export function articleChoices(article, size) {
  const choices = [];
  if (article.details.length <= 8) {
    for (const p of briefPresets)
      choices.push({id: 'brief-' + p.id, layout: p.id, name: p.name, group: 'Layout', label: p.name});
  }
  if (article.media.length) return choices;
  for (const t of targets) {
    if (!pairSlots(article, t.create(size))) continue;
    choices.push({
      id: t.id,
      template: t,
      name: t.name,
      group: t.category,
      label: seasons.find(s => s.id === t.season)?.name || t.name
    });
  }
  return choices;
}
function coverPage(source, layout, options) {
  const {page, size, article} = source;
  let result = layout.template.create(size);
  if (options.colors) result = styledPage(result, currentStyle(page), 'colors');
  const pairs = pairSlots(article, result);
  if (!pairs) throw Error('Die Textfelder passen nicht zur Auswahl.');
  for (const [from, to] of pairs) {
    if (to.type === 'text') changeText(to, from.text);
    else to.source = from.source;
  }
  return {page: result, pairs};
}
export function articleReflow(source, layout, options) {
  if (layout.template) return coverPage(source, layout, options);
  const {page, size, index, count, article} = source;
  const {logo, brand, hero, title, details, body, media} = article;
  const result = media.length
    ? featurePage(size, layout.layout, {
        title: title.text,
        body,
        brand: brand?.text,
        logo,
        media,
        folio: count > 1 ? String(index + 1).padStart(2, '0') + '  /  ' + String(count).padStart(2, '0') : ''
      })
    : briefPage(size, {
        layout: layout.layout,
        position: index,
        total: count,
        source: hero?.source,
        slide: {title: title.text, body},
        kit: {brand: brand?.text, logo: logo?.source, matte: logo?.matte}
      });
  const output = options.colors ? styledPage(result, currentStyle(page), 'colors') : result;
  const pairs = media.map((item, i) => [item, output.layers.find(l => l.id === 'panel-' + i)]);
  for (const [item, key] of [
    [logo, 'brand-logo'],
    [brand, 'brand'],
    [hero, 'hero'],
    [title, 'title']
  ]) {
    const to = output.layers.find(l => l.id === key);
    if (item && to) pairs.push([item, to]);
  }
  const fields = detailFrame(output, details);
  if (fields.length !== details.length) throw Error('Diese Textfelder passen nicht ins Layout.');
  fields.forEach((item, i) => pairs.push([details[i], item]));
  return {page: output, pairs};
}

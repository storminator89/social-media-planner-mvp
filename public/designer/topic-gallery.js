import {designArtwork, marketArtwork, stockPhotos} from '../workflows/design-model.mjs';
import {frameStockPhoto} from './photo-focus.js';
import {pictureUrl} from './render.js';
import {centerBox, createLayer, shorter} from './layers.js';
import {newDesign} from './templates.js';
import {sceneKeys, sceneTerms} from './atelier-library.js';
import {topics, topicById} from './topics.js';
import {searchTerms} from './template-search.js';
import {small, tabs, icon, esc, btn} from './ui.js';

export function topicBar({topic, topicView}) {
  const current = topicById(topic);
  if (!current) return '';
  return `${small('topic', 'chevron-left', 'Zur Themenübersicht', '')}
  <label class="gd-topic-name"><b>${esc(current.name)}</b>${icon('chevron-down')}
   <select aria-label="Thema wechseln">${topics.map((t) => `<option value="${t.id}" ${topic === t.id ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select>
  </label>
  <div class="gd-topic-views" aria-label="Themenansicht">${tabs(
    [
      ['design', 'Vorlagen · ' + current.designs.length],
      ['art', 'Motive · ' + current.pictures.length]
    ],
    topicView,
    'topic-view'
  )}</div>`;
}
const isCut = (id) => designArtwork[id]?.includes('Freigestellt') || marketArtwork.includes(id);
function cover(item) {
  const image = item.pictures[0];
  return `<button type="button" class="gd-topic-tile gd-tone-${item.tint}" data-gd="topic" data-value="${item.id}">
  <span class="gd-topic-cover${isCut(image) ? ' gd-object' : ''}">
    <img alt="" loading="lazy" decoding="async" src="${esc(pictureUrl('art:' + image))}">
  </span>
  <span class="gd-topic-label"><b>${esc(item.name)}</b><small>${item.designs.length} Vorlagen · ${item.pictures.length} Motive</small>${icon('chevron-right')}</span>
 </button>`;
}

// Reuse the renderer for individual pictures so a fruit clipped from an
// atlas and a freestanding WebP behave the same in both views.
export function pictureDesign(id, size) {
  if (!Object.hasOwn(designArtwork, id)) return;
  const data = newDesign(null, size);
  data.name = designArtwork[id].split(' · ')[0];
  const page = data.pages[0];
  const cut = isCut(id),
    edge = shorter(size) * 0.82;
  const box = cut ? centerBox(size, edge, edge) : {x: 0, y: 0, w: size.width, h: size.height};
  page.layers.push(
    frameStockPhoto(
      createLayer('photo', box, {id: 'hero', source: 'art:' + id, fit: cut ? 'contain' : 'cover'})
    )
  );
  return data;
}

export function topicContent(cards, settings, thumbs) {
  const {category, section, topic, query, topicView} = settings;
  const active = category === 'Themen' && section === 'templates';
  const current = active && topicById(topic);
  const grid = active && !current;
  const scenes = section === 'templates' && category === 'Illustrationen' && topicView === 'scenes';
  const photos = section === 'templates' && category === 'Fotografie' && topicView === 'art';
  const pictures = scenes || photos || (current && topicView === 'art');
  cards.classList.toggle('gd-topic-grid', grid);
  cards.classList.toggle('gd-topic-images', !!pictures);
  if (!grid && !pictures) return false;
  cards.classList.remove('gd-wide', 'gd-tall', 'gd-season-cards', 'gd-mixed');
  const matches = searchTerms(query);
  if (grid)
    cards.innerHTML = topics
      .filter((t) => matches([t.name, t.hint, ...t.pictures.map((id) => designArtwork[id])].join(' ')))
      .map(cover)
      .join('');
  else {
    const ids = (scenes ? sceneKeys(topic) : photos ? Object.keys(stockPhotos) : current.pictures).filter(
      (id) => matches(designArtwork[id] + ' ' + sceneTerms(id))
    );
    cards.innerHTML = ids
      .map(
        (
          id
        ) => `<button class="gd-card" type="button" data-gd="topic-art" data-value="${id}" title="${esc(designArtwork[id])}">
    <span class="gd-sheet"><canvas aria-hidden="true"></canvas></span><b>${esc(designArtwork[id].split(' · ')[0])}</b></button>`
      )
      .join('');
    for (const [i, canvas] of cards.querySelectorAll('canvas').entries()) {
      const key = ids[i],
        size = scenes || photos ? {width: 320, height: 400} : {width: 400, height: 400};
      thumbs.add(canvas, () => pictureDesign(key, size).pages[0], size, 400);
    }
  }
  if (!cards.children.length)
    cards.innerHTML = `<div role="status" class="gd-empty">Keine Treffer${
      photos
        ? btn('clear-photo-query', 'chevron-left', 'Alle Fotos', 'gd-soft')
        : btn('topic', 'chevron-left', 'Alle Themen', 'gd-soft', '')
    }</div>`;
  return true;
}

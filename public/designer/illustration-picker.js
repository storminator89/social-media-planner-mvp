import {illustrations} from './illustration-index.js';
import {sceneKeys} from './atelier-library.js';
import {topics} from './topics.js';
import {esc, tabs, icon} from './ui.js';
import {illustrationLayers, previewIllustration} from './illustration-art.js';
import {newDesign} from './templates.js';
import {uid} from './layers.js';

const byId = new Map(illustrations.map(art => [art.id, art]));
const counts = new Map();
for (const art of illustrations) counts.set(art.topic, (counts.get(art.topic) || 0) + 1);
export function illustrationPicker(id, withScenes = false) {
  const choices = [
    ['', 'Alle Themen', illustrations.length],
    ...(withScenes ? [['atelier', 'Atelier', sceneKeys().length]] : []),
    ...topics.filter(t => counts.has(t.id)).map(t => [t.id, t.name, counts.get(t.id)])
  ];
  return `<label class="gd-drawing-topic"><select data-illustration-topic aria-label="Illustrationen nach Thema">${choices.map(([key, label, count]) => `<option value="${key}" ${id === key ? 'selected' : ''}>${esc(label)} · ${count}</option>`).join('')}</select>${icon('chevron-down')}</label>`;
}

export function illustrationBar({topic, topicView}) {
  return (
    illustrationPicker(topic, true) +
    `<div class="gd-topic-views" role="group" aria-label="Illustrationen anzeigen">${tabs(
      [
        ['design', 'Vorlagen'],
        ['art', 'Einzelmotive'],
        ['clips', 'Clips'],
        ...(sceneKeys(topic).length ? [['scenes', 'Kulissen']] : [])
      ],
      topicView,
      'topic-view'
    )}</div>`
  );
}

export function illustrationCards(cards, matches, thumbs) {
  const art = matches.map(item => byId.get(item.id.slice('motiv-'.length))).filter(Boolean);
  cards.innerHTML = art
    .map(
      item => `<button type="button" class="gd-card gd-drawing" data-gd="open-drawing" data-value="${item.id}">
    <span class="gd-sheet"><canvas aria-hidden="true"></canvas></span>
    <b>${esc(item.label)}</b><small>${icon('layers')} ${item.labels.length} Ebenen</small>
  </button>`
    )
    .join('');
  for (const [i, canvas] of cards.querySelectorAll('canvas').entries())
    previewIllustration(thumbs, canvas, art[i]);
}

// A drawing is an ordinary editable document. Do not copy a source photo,
// brand kit, product fields or saved template from the opener into it.
export function isolatedIllustration(id, size = {id: 'custom', width: 1600, height: 1600}) {
  const art = byId.get(id);
  if (!art) return;
  const data = newDesign(null, size);
  const page = data.pages[0];
  data.name = art.label;
  page.background = 'transparent';
  page.alt = art.label;
  const {width, height} = size;
  page.layers = illustrationLayers(art, {
    x: 0.025 * width,
    y: 0.025 * height,
    w: 0.95 * width,
    h: 0.95 * height
  });
  return {id: uid(), version: null, selectDrawing: true, data};
}

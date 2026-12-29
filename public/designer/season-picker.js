import {designFormats, designSize, formatFor} from '../workflows/design-formats.mjs';
import {pictureUrl} from './render.js';
import {esc, icon} from './ui.js';
import {seasons} from './seasons.js';

export function seasonPicker(active) {
  function tab(id, name, art) {
    return `<button type="button" class="gd-season" data-gd="season" data-value="${esc(id)}"
         aria-pressed="${active === id}">${art}<b>${esc(name)}</b></button>`;
  }
  const options = [{id: '', name: 'Alle ' + seasons.length + ' Themen'}, ...seasons];
  // Small screens use the platform picker and keep the first designs in view.
  const compact = `<label class="gd-season-picker">
    ${icon('design')}
    <select aria-label="Saisonthema wählen">${options
      .map(
        ({id, name}) => `<option value="${esc(id)}" ${id === active ? 'selected' : ''}>${esc(name)}</option>`
      )
      .join('')}</select>${icon('chevron-down')}
  </label>`;
  return (
    compact +
    tab('', 'Alle Themen', icon('design')) +
    seasons
      .map(t =>
        tab(
          t.id,
          t.name,
          `<img loading="lazy" decoding="async" src="${esc(pictureUrl('art:' + t.image))}" alt="">`
        )
      )
      .join('')
  );
}

// The main tile always honours the chosen format. Offer a second, explicit
// shortcut only for a platform with a first-class story size.
export function storySize(size) {
  const format = formatFor(size);
  if (!format || format.usage === 'story') return;
  const story = designFormats.find(s => s.platform === format.platform && s.usage === 'story');
  return story && designSize(story);
}

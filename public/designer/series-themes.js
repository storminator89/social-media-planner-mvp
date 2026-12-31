import {popup, esc, icon} from './ui.js';
import {thumbnails} from './thumbnails.js';
import {previewIllustration} from './illustration-art.js';
import {topics} from './topics.js';
import {subjectSets, illustrationExample, atelierShelf} from './series-subject.js';

export function seriesEntry(modal, pictures, field) {
  const button = modal.querySelector('[data-gd=batch-sample]');
  const {retail, choices} = field.subject;
  const groups = subjectSets(field);
  const shelf = atelierShelf(field);
  const items = shelf.length
    ? shelf.slice(0, 3)
    : retail
      ? choices.filter(c => ['citrusbox', 'avocadopair', 'milklove'].includes(c.art.id)).map(c => c.art)
      : Array.from(groups.values(), entries => entries[0]).slice(0, 3);
  const count =
    groups.size +
    ' ' +
    (groups.size === 1 ? 'Thema' : 'Themen') +
    ' · ' +
    choices.length +
    ' ' +
    (choices.length === 1 ? 'Motiv' : 'Motive');
  button.className = 'gd-series-start';
  button.innerHTML = `<span><b>${retail ? 'Angebotsserie' : 'Motivserien'}</b><small>${retail ? (shelf.length || 4) + ' Beispielangebote' : esc(count)}</small></span>
    <span aria-hidden="true">${items.map(() => '<canvas></canvas>').join('')}</span>${icon('chevron-right')}`;
  if (!retail) button.setAttribute('aria-haspopup', 'dialog');
  modal.querySelector('.gd-batch-start').prepend(button);
  const thumbs = thumbnails(pictures, modal.querySelector('.gd-batch-input'), 2);
  for (const [i, canvas] of button.querySelectorAll('canvas').entries())
    previewIllustration(thumbs, canvas, items[i]);
  modal.addEventListener('close', () => thumbs.clear(), {once: true});
}

// Build the picker from compatible drawings only. No spreadsheet or
// network request is needed to start a themed series.
export function pickSeriesTheme(parent, pictures, field, review) {
  const groups = subjectSets(field);
  const items = Array.from(groups, ([id, entries]) => ({topic: topics.find(t => t.id === id), entries}));
  const tiles = items
    .map(
      ({topic, entries}) => `
    <button class="gd-set-choice gd-tone-${esc(topic.tint)}" type="button" data-series-theme="${esc(topic.id)}">
      <span aria-hidden="true">${entries
        .slice(0, 3)
        .map(() => '<canvas></canvas>')
        .join('')}</span>
      <b>${esc(topic.name)}</b><small>${entries.length} ${entries.length === 1 ? 'Seite' : 'Seiten'}</small>
    </button>`
    )
    .join('');
  const modal = popup(
    parent,
    'Motivserien',
    `<div class="gd-pop-body gd-set-options">${tiles}</div>`,
    'gd-topic-series'
  );
  const body = modal.querySelector('.gd-set-options');
  const thumbs = thumbnails(pictures, body, 3);
  for (const [index, button] of body.querySelectorAll('button').entries()) {
    const {entries, topic} = items[index];
    for (const [i, canvas] of button.querySelectorAll('canvas').entries())
      previewIllustration(thumbs, canvas, entries[i]);
    button.onclick = () => {
      if (!modal.open || !parent.open) return;
      modal.close();
      review(illustrationExample(field, topic.id));
    };
  }
  modal.addEventListener('close', () => thumbs.clear(), {once: true});
}

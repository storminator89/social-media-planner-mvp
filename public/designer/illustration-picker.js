import {illustrations} from './illustration-index.js';
import {topics} from './topics.js';
import {esc} from './ui.js';

const counts = new Map();
for (const art of illustrations) counts.set(art.topic, (counts.get(art.topic) || 0) + 1);
export function illustrationPicker(id) {
  const choices = [
    ['', 'Alle Themen', illustrations.length],
    ...topics.filter(t => counts.has(t.id)).map(t => [t.id, t.name, counts.get(t.id)])
  ];
  return `<select data-illustration-topic aria-label="Illustrationen nach Thema">${choices.map(([key, label, count]) => `<option value="${key}" ${id === key ? 'selected' : ''}>${esc(label)} · ${count}</option>`).join('')}</select>`;
}

import {escapeText as esc} from './html.js';
import {actionIcon as icon, channelIconName} from './takt-icons.js';
import {CHANNELS} from './model.js';

const channelCatalog = new Map(CHANNELS.map(c => [c.id, c]));
export function channelName(id) {
  return channelCatalog.get(id)?.name;
}
export const platform = (id, size = '') => {
  const c = channelCatalog.get(id);
  return c
    ? `<span class="platform-icon ${esc(size)}" data-platform-color="${c.id}" title="${esc(c.name)}" ${size === 'small' ? `role="img" aria-label="${esc(c.name)}"` : 'aria-hidden="true"'}>${icon(channelIconName(id))}</span>`
    : '';
};

export const stack = channels =>
  `<span class="platform-stack">${channels.map(id => platform(id, 'small')).join('')}</span>`;

export const days = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag'];

// The planner only uses a small family of built-in formats. Bound the cache
// so its lifetime is independent of the number of posts or view switches.
const formats = new Map();
export function dateLabel(date, options = {}) {
  const key = JSON.stringify(options);
  let format = formats.get(key);
  if (!format) {
    format = new Intl.DateTimeFormat('de-DE', options);
    if (formats.size >= 32) formats.delete(formats.keys().next().value);
    formats.set(key, format);
  }
  const value = new Date(date);
  return Number.isFinite(value.getTime()) ? format.format(value) : value.toLocaleDateString('de-DE', options);
}

export function postLabels(post) {
  const tags = post.tags || [];
  return tags.length
    ? `<span class="post-labels" aria-label="Redaktionelle Labels: ${esc(tags.join(', '))}">${tags
        .slice(0, 2)
        .map(tag => `<span title="${esc(tag)}">${esc(tag)}</span>`)
        .join('')}${tags.length > 2 ? `<span>+${tags.length - 2}</span>` : ''}</span>`
    : '';
}

export function byLocalDay(items, local = item => item.calendarTime?.local) {
  const result = new Map();
  for (const item of items) {
    const key = local(item)?.slice(0, 10);
    if (!key) continue;
    if (!result.has(key)) result.set(key, []);
    result.get(key).push(item);
  }
  return result;
}

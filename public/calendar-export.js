import {instant, validId} from './data-client/domain.mjs';
import {CHANNELS} from './model.js';

const encoder = new TextEncoder();

function escapeCalendarText(value) {
  return value
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')
    .replaceAll('\\', '\\\\')
    .replace(/\r\n?|\n/g, '\\n')
    .replaceAll(',', '\\,')
    .replaceAll(';', '\\;');
}

function foldCalendarLine(line) {
  if (encoder.encode(line).length <= 75) return line;
  const rows = [];
  let row = '';
  let bytes = 0;
  for (const character of line) {
    const length = encoder.encode(character).length;
    if (bytes + length > 75) {
      rows.push(row);
      row = ' ';
      bytes = 1;
    }
    row += character;
    bytes += length;
  }
  rows.push(row);
  return rows.join('\r\n');
}

function utcCalendarTime(iso) {
  return iso.slice(0, 19).replace(/[-:]/g, '') + 'Z';
}

export function createCalendarFile(posts, {now = new Date()} = {}) {
  const stamp = utcCalendarTime(now.toISOString());
  const events = [];
  const seen = new Set();
  let skipped = 0;
  for (const post of posts) {
    if (post?.status !== 'scheduled') continue;
    let id, start;
    try {
      id = validId(post.id);
      start = instant(post.calendarTime?.instant);
      if (!start || !/^\d{4}-/.test(start) || seen.has(id)) throw new Error('Ungültiger Kalendereintrag.');
    } catch {
      skipped++;
      continue;
    }
    seen.add(id);
    const title = typeof post.title === 'string' ? escapeCalendarText(post.title.trim()).trim() : '';
    const channels = Array.isArray(post.channels) ? post.channels : [];
    const channelNames = CHANNELS.filter(channel => channels.includes(channel.id)).map(channel => channel.name);
    const description = ['Geplanter Social-Media-Termin', channelNames.join(', ')].filter(Boolean).join('\n');
    events.push({id, start, title: title || 'Geplanter Beitrag', description: escapeCalendarText(description)});
  }
  events.sort((a, b) => a.start.localeCompare(b.start, 'en') || a.id.localeCompare(b.id, 'en'));
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Takt//Social-Media-Planer//DE',
    'CALSCALE:GREGORIAN'
  ];
  for (const event of events) {
    lines.push(
      'BEGIN:VEVENT',
      `UID:${event.id}@takt.local`,
      `DTSTAMP:${stamp}`,
      `DTSTART:${utcCalendarTime(event.start)}`,
      'TRANSP:TRANSPARENT',
      `SUMMARY:${event.title}`,
      `DESCRIPTION:${event.description}`,
      'END:VEVENT'
    );
  }
  lines.push('END:VCALENDAR');
  return {text: lines.map(foldCalendarLine).join('\r\n') + '\r\n', count: events.length, skipped};
}

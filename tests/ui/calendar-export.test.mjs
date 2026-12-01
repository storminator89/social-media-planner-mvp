import test from 'node:test';
import assert from 'node:assert/strict';
import {createCalendarFile} from '../../public/calendar-export.js';

const now = new Date('2027-01-03T08:15:30.789Z');
const appointment = (id, value, options = {}) => ({
  id,
  status: 'scheduled',
  title: 'Editorial',
  channels: ['instagram'],
  calendarTime: {instant: value},
  ...options
});
const unfold = text => text.replaceAll('\r\n ', '');

test('exports a transparent planning event using the resolved UTC instant and title', () => {
  const post = appointment('fall-back', '2027-10-31T02:30:18.125+01:00', {
    title: 'Presse, Studio; September',
    channels: ['instagram', 'linkedin', 'custom-account-secret'],
    text: 'Interner Entwurfstext',
    publishedUrl: 'https://provider.test/internal',
    calendarTime: {instant: '2027-10-31T02:30:18.125+01:00', local: '2027-10-31T09:30'}
  });
  const {text, count, skipped} = createCalendarFile([post], {now});
  assert.equal(count, 1);
  assert.equal(skipped, 0);
  assert.deepEqual(text.split('\r\n'), [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Takt//Social-Media-Planer//DE',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    'UID:fall-back@takt.local',
    'DTSTAMP:20270103T081530Z',
    'DTSTART:20271031T013018Z',
    'TRANSP:TRANSPARENT',
    'SUMMARY:Presse\\, Studio\\; September',
    'DESCRIPTION:Geplanter Social-Media-Termin\\nInstagram\\, LinkedIn',
    'END:VEVENT',
    'END:VCALENDAR',
    ''
  ]);
  assert.doesNotMatch(text, /Entwurfstext|custom-account-secret|provider\.test|ATTENDEE|ORGANIZER|STATUS:CONFIRMED/);
});

test('uses stable event IDs and sorts by instant and ID without altering input', () => {
  const posts = [
    appointment('zebra', '2027-04-04T08:45:00Z'),
    appointment('airport', '2027-04-04T08:45:00.000Z'),
    appointment('older', '2026-03-08T19:00:00.000Z')
  ];
  const snapshot = structuredClone(posts);
  Object.freeze(posts);
  posts.forEach(post => {
    Object.freeze(post);
    Object.freeze(post.calendarTime);
    Object.freeze(post.channels);
  });
  const output = createCalendarFile(posts, {now});
  assert.deepEqual(posts, snapshot);
  assert.equal(output.text, createCalendarFile([...posts].reverse(), {now}).text);
  assert.deepEqual([...output.text.matchAll(/^UID:(.+)$/gm)].map(match => match[1]), [
    'older@takt.local', 'airport@takt.local', 'zebra@takt.local'
  ]);
  const changed = appointment('older', '2027-08-03T14:00:00Z', {title: 'Neuer Titel'});
  assert.match(createCalendarFile([changed], {now}).text, /^UID:older@takt\.local$/m);
});

test('folds UTF-8 lines without losing characters and escapes injected content lines', () => {
  const prefix = 'a'.repeat(65);
  const title = prefix + '😊'.repeat(14) + '\\ München, Größe;\r\nATTACH:https://provider.test';
  const id = 'x'.repeat(100);
  const {text} = createCalendarFile([appointment(id, '2027-04-04T08:45:00Z', {title})], {now});
  for (const line of text.split('\r\n')) assert.ok(Buffer.byteLength(line) <= 75, line);
  assert.ok(text.includes('SUMMARY:' + prefix + '\r\n 😊'));
  assert.ok(unfold(text).includes('UID:' + id + '@takt.local'));
  const summary = unfold(text).split('\r\n').find(line => line.startsWith('SUMMARY:'));
  assert.equal(summary, 'SUMMARY:' + prefix + '😊'.repeat(14) + '\\\\ München\\, Größe\\;\\nATTACH:https://provider.test');
  assert.doesNotMatch(text, /^ATTACH:/m);
});

test('keeps unsent stages out, counts malformed scheduled rows and never derives a title from text', () => {
  const posts = [
    appointment('draft', '2027-04-04T08:45:00Z', {status: 'draft'}),
    appointment('idea', '2027-04-04T08:45:00Z', {status: 'idea'}),
    appointment('archived', '2027-04-04T08:45:00Z', {status: 'archived'}),
    appointment('no-time', null),
    appointment('local-only', '2027-04-04T08:45:00'),
    appointment('invalid-date', '2027-02-29T08:45:00.000Z'),
    appointment('UID:\r\nATTENDEE:malicious', '2027-04-04T08:45:00Z'),
    appointment('scheduled', '2027-04-04T08:45:00Z', {title: '   ', text: 'Canonischer Inhalt', channels: null}),
    appointment('scheduled', '2027-04-04T08:45:00Z')
  ];
  const {text, count, skipped} = createCalendarFile(posts, {now});
  assert.equal(count, 1);
  assert.equal(skipped, 5);
  assert.match(text, /^SUMMARY:Geplanter Beitrag$/m);
  assert.doesNotMatch(text, /Canonischer Inhalt|^ATTENDEE:|draft@|idea@|archived@/m);
});

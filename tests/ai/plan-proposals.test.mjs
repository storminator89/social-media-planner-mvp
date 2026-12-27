import test from 'node:test';
import assert from 'node:assert/strict';
import {proposalTag, proposalLabel, proposedLocal, reviewPlanSlots} from '../../modules/workflows/ai-week.mjs';
import {planDrafts, proposalTime} from '../../public/plan-proposals.js';
import {calendarBatch} from '../../public/campaign-core.js';

const zone = 'Europe/Berlin';
const now = new Date('2027-01-01T10:00:00Z');
const local = '2027-01-08T11:00';
const channels = [
  {id: 'facebook', enabled: true, postingSchedule: {minimumGapMinutes: 45}},
  {id: 'linkedin', enabled: true}
];
const draft = {status: 'draft', tags: [proposalTag(local)], channels: ['facebook'], timeZone: zone};
const request = (local, targets, zone = 'UTC') => ({local, zone, targets});

test('labels round-trip across campaigns, calendar and weekly preparation without reserving unrelated labels', () => {
  const label = proposalTag(local);
  assert.equal(label, 'Vorschlag 2027-01-08 11:00');
  for (const other of ['Vorschlag', 'Vorschlag 2027-01-08', 'Vorschlag 2027-01-08 11:00 Text', {}, null]) {
    assert.equal(proposalLabel(other), false);
    assert.equal(proposedLocal([other, label]), local);
  }
  assert.deepEqual(proposalTime(draft, 'America/New_York'), {
    instant: '2027-01-08T10:00:00.000Z',
    local: '2027-01-08T05:00'
  });
  assert.equal(proposalTime({...draft, tags: ['Vorschlag 2027-03-28 02:30']}, zone), null);
});

test('group review ignores only the selected booking, never an overlapping hold or a copied proposal', () => {
  const review = posts =>
    reviewPlanSlots({
      posts,
      channels,
      now: now.getTime(),
      requests: [{...request(local, draft.channels, zone), post: draft}]
    })[0];
  assert.equal(review([draft]).reason, null);
  assert.equal(review([draft, {...draft}]).reason, 'Belegt');
  const held = {
    stage: 'planned',
    variants: [{channelId: 'facebook'}],
    scheduledAt: '2027-01-08T09:30:00Z',
    timezone: 'UTC'
  };
  assert.equal(review([draft, held]).reason, 'Mindestabstand');
  assert.equal(review([draft, {...held, scheduledAt: '2027-01-08T09:15:00Z'}]).reason, null);
});

test('in-memory reservations are atomic across targets, respect time zones and do not leak across reviews', () => {
  const input = {
    posts: [draft],
    channels,
    now: now.getTime(),
    requests: [
      request('2027-01-08T10:00', ['linkedin', 'facebook']),
      request('2027-01-08T10:00', ['linkedin']),
      request('2027-01-08T05:00', ['linkedin'], 'America/New_York'),
      request('2027-03-28T02:30', ['facebook'], zone),
      request('2027-01-08T10:45', ['facebook']),
      request('2027-01-08T11:00', ['facebook'])
    ]
  };
  const before = structuredClone(input);
  const review = reviewPlanSlots(input);
  assert.deepEqual(
    review.map(row => row.reason),
    ['Belegt', null, 'Belegt', 'Zeitumstellung', null, 'Mindestabstand']
  );
  assert.deepEqual(reviewPlanSlots(input), review);
  assert.deepEqual(input, before);
});

test('campaign approval indexes unrelated draft holds once per batch, preserving order and user labels', () => {
  const requests = Array.from({length: 10}, (_, i) => ({
    local: '2027-01-' + (10 + i) + 'T10:00',
    title: 'Titel ' + i,
    text: 'Inhalt ' + i,
    selected: true
  }));
  const drafts = planDrafts(requests, ['facebook'], zone, [], now);
  drafts[0].tags.push('Vorschlag für das Team');
  const ids = drafts.map(p => p.id);
  let reads = 0;
  const unrelated = {
    ...draft,
    id: 'previous',
    get tags() {
      reads++;
      return draft.tags;
    }
  };
  const approved = calendarBatch([...drafts, unrelated], channels, [...ids].reverse(), now);
  assert.equal(reads, 1);
  assert.equal(approved.at(-1), unrelated);
  assert.deepEqual(
    approved.slice(0, -1).map(p => p.id),
    ids
  );
  assert.deepEqual(approved[0].tags, ['Vorschlag für das Team']);
  assert.equal(drafts[0].status, 'draft');
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  releaseWeek,
  weekEntries,
  entryProviders,
  releaseRows,
  upcomingWeek,
  createDeliveryStatus,
  weekProposals
} from '../../public/week-release-model.js';
import {calendarDeliveryBadges, weekFrame, weekReviewButton} from '../../public/week-release-view.js';
import {scheduleLocalTime} from '../../public/workflows/posting-schedules.mjs';

const zone = 'Europe/Berlin';
const now = Date.parse('2027-03-20T08:00:00.000Z');
const iso = ms => new Date(ms).toISOString();
const week = releaseWeek(new Date('2027-03-24T12:00'));
const jpeg = {
  id: 'art',
  name: 'Druck.jpg',
  alt: 'Sonnenaufgang',
  url: '/api/planner/media/art',
  type: 'image/jpeg'
};
const mp4 = {...jpeg, id: 'film', url: '/api/planner/media/film', type: 'video/mp4', name: 'Bild.mp4'};
function entry(id, channels, instant = '2027-03-24T09:00:00.000Z', timeZone = zone) {
  return {
    id,
    status: 'scheduled',
    title: 'Atelier',
    channels,
    text: 'Hallo',
    scheduledInstant: instant,
    scheduledAt: scheduleLocalTime(instant, timeZone),
    timeZone,
    scheduleBinding: null,
    mediaItems: []
  };
}
function fixture(posts) {
  const ids = [...new Set(posts.flatMap(p => p.channels))];
  const plan = {
    revision: 4,
    settings: {timezone: zone},
    channels: ids.map(id => ({id, name: id, enabled: true, platform: id})),
    posts
  };
  const journal = {
    phase: 'ready',
    plannerState: plan,
    manual: [],
    meta: [],
    social: [],
    historyCoverage: {
      manual: true,
      meta: true,
      schedule: true,
      social: true,
      mastodon: true,
      youtube: true,
      bluesky: true
    },
    loginRoutes: {facebook: 'linked', instagram: 'linked'},
    readyProviders: ['linkedin', 'pinterest', 'threads'],
    schedule: {enabled: true, runnerReady: true, hasMore: false, jobs: []}
  };
  const entries = weekEntries(plan, week, zone);
  const rows = (options = {}) =>
    releaseRows(plan, entries, journal, {now, getStoredMediaSize: () => 2460, ...options});
  return {plan, journal, entries, rows};
}

test('civil weeks include both boundary days but never an adjacent instant, including the two DST changes and New Year', () => {
  for (const [anchor, first, last, before, after] of [
    ['2027-03-25', '2027-03-22', '2027-03-28', '2027-03-21T23:00Z', '2027-03-28T22:00Z'],
    ['2027-10-31', '2027-10-25', '2027-10-31', '2027-10-24T22:00Z', '2027-10-31T23:00Z'],
    ['2026-12-31', '2026-12-28', '2027-01-03', '2026-12-27T23:00Z', '2027-01-03T23:00Z']
  ]) {
    const range = releaseWeek(new Date(anchor + 'T12:00'));
    assert.equal(range.start, first);
    assert.equal(range.end, last);
    const plan = {
      posts: [Date.parse(after), Date.parse(before) - 1, Date.parse(after) - 1, Date.parse(before)].map(
        (t, index) => entry('p' + index, ['facebook'], iso(t), 'America/New_York')
      )
    };
    const beforeRead = structuredClone(plan);
    const items = weekEntries(plan, range, zone);
    assert.deepEqual(
      items.map(row => [row.post.id, row.day]),
      [
        ['p3', first],
        ['p2', last]
      ]
    );
    assert.equal(upcomingWeek(plan, zone, new Date(before)).start, first);
    assert.deepEqual(plan, beforeRead);
  }
  assert.equal(upcomingWeek({posts: []}, zone, new Date('2027-03-21T23:10:00Z')).start, week.start);
});

test('the week shows proposed drafts without approving them, respects the saved source zone and individual texts/media', () => {
  const draft = {
    id: 'd',
    status: 'draft',
    text: 'Entwurf',
    channels: ['threads'],
    mediaItems: [],
    tags: ['Vorschlag 2027-03-23 09:00'],
    timeZone: zone
  };
  const first = entry('one', ['facebook'], '2027-03-22T00:30:00.000Z', 'America/New_York');
  const second = entry('two', ['instagram', 'threads', 'x', 'facebook', 'linkedin']);
  second.variantTexts = {instagram: 'Bildtext', threads: 'Umfrage'};
  second.channelMediaItems = {instagram: [jpeg], threads: [], x: [], facebook: [mp4], linkedin: [mp4]};
  second.mediaItems = [jpeg];
  const {plan, entries, rows} = fixture([second, first, draft, {...draft, id: 'other', tags: []}]);
  const before = structuredClone(plan);
  assert.deepEqual(entryProviders(entries, plan.channels), ['facebook', 'threads', 'instagram', 'x', 'linkedin']);
  const result = rows();
  assert.deepEqual(
    result.map(r => r.state),
    ['loading', 'draft', 'loading', 'loading', 'manual', 'loading', 'loading']
  );
  assert.equal(result[0].local, '2027-03-22T01:30');
  assert.equal(result[0].item.timezone, 'America/New_York');
  assert.equal(result[0].item.scheduledAt, first.scheduledInstant);
  assert.equal(result[1].item, undefined);
  assert.equal(result[2].item.text, 'Bildtext');
  assert.equal(result[2].item.media.id, 'art');
  assert.equal(result[3].item.media, null);
  assert.equal(result[3].item.text, 'Umfrage');
  assert.equal(result[4].item, undefined);
  assert.ok(result.slice(-2).every(r => r.item.media.type === 'video/mp4' && Object.isFrozen(r.item)));
  assert.deepEqual(plan, before);
});

test('the first proposed week is reachable from the Queue, with a single calendar save for valid future drafts only', () => {
  const draft = (id, date) => ({
    id,
    status: 'draft',
    text: 'Entwurf',
    title: 'Atelier',
    channels: ['threads'],
    mediaItems: [],
    scheduleBinding: null,
    tags: ['Vorschlag ' + date],
    timeZone: zone,
    scheduledInstant: null,
    scheduledAt: null
  });
  const {plan, entries} = fixture([
    draft('today', '2027-03-22 08:00'),
    draft('tomorrow', '2027-03-23 09:00'),
    draft('later', '2027-03-25 12:00'),
    draft('outside', '2027-03-29 12:00'),
    entry('next', ['threads'], '2027-04-04T12:00:00.000Z')
  ]);
  const snapshot = structuredClone(plan);
  const current = new Date('2027-03-22T07:01:00Z');
  assert.equal(upcomingWeek(plan, zone, current).start, week.start);
  assert.deepEqual(weekProposals(plan, entries, current), {ids: ['tomorrow', 'later']});
  assert.deepEqual(plan, snapshot);
  assert.equal(weekProposals(plan, entries, new Date('2027-03-28T07:00Z')), null);
  plan.posts.push(entry('busy', ['threads'], '2027-03-23T08:00:00.000Z'));
  const collision = weekProposals(plan, entries, current);
  assert.deepEqual(collision.ids, []);
  assert.ok(collision.message);
  plan.channels[0].enabled = false;
  assert.deepEqual(weekProposals(plan, entries, current).ids, []);
});

test('existing jobs, completed versions, uncertain transfers, withdrawals and incomplete reads never re-enter weekly approval', () => {
  const post = entry('one', ['facebook', 'instagram', 'linkedin', 'threads', 'x']);
  const {journal, rows, plan} = fixture([post]);
  const base = {
    postId: 'one',
    scheduledAt: post.scheduledInstant,
    recordedAt: iso(now),
    timezone: zone,
    sourceMatches: true
  };
  journal.schedule.jobs.push({
    ...base,
    provider: 'facebook',
    channelId: 'facebook',
    state: 'scheduled',
    id: 'a'.repeat(64)
  });
  journal.social.push({
    ...base,
    provider: 'linkedin',
    channelId: 'linkedin',
    state: 'published',
    id: 'b'.repeat(43)
  });
  journal.manual.push({...base, provider: 'x', channelId: 'x', confirmedAt: iso(now)});
  assert.deepEqual(
    rows().map(r => r.state),
    ['scheduled', 'blocked', 'published', 'loading', 'published']
  );
  assert.equal(rows()[0].href, '/meta.html#receipt=' + 'a'.repeat(64));
  for (const state of [
    'scheduled',
    'published',
    'processing',
    'unconfirmed',
    'blocked',
    'expired',
    'rejected',
    'cancelled'
  ]) {
    journal.schedule.jobs[0].state = state;
    assert.equal(rows()[0].item, undefined, state);
  }
  journal.schedule.jobs[0].state = 'scheduled';
  journal.schedule.jobs[0].scheduledAt = iso(now + 86400000);
  assert.equal(rows()[0].state, 'blocked');
  journal.social[0].sourceMatches = false;
  assert.equal(rows()[2].state, 'blocked');
  journal.historyCoverage.social = false;
  assert.equal(rows()[3].state, 'blocked');
  journal.historyCoverage.social = true;
  journal.historyCoverage.manual = false;
  assert.equal(rows()[3].state, 'blocked');
  journal.historyCoverage.manual = true;
  journal.plannerState = {...plan};
  assert.ok(rows().every(r => !r.item));
});

test('blocked accounts, ambiguous media, stale snapshots and invalid windows fail closed per variant', () => {
  const post = entry('saved', ['instagram', 'facebook', 'threads']);
  post.mediaItems = [jpeg];
  post.channelMediaItems = {threads: [], instagram: [jpeg], facebook: [jpeg]};
  const {plan, journal, rows} = fixture([post]);
  assert.ok(rows().every(r => r.item));
  assert.deepEqual(
    rows({getStoredMediaSize: () => null}).map(r => !!r.item),
    [false, false, true]
  );
  journal.schedule.runnerReady = false;
  assert.deepEqual(
    rows().map(r => !!r.item),
    [false, false, true]
  );
  journal.schedule.nativeFacebook = true;
  assert.deepEqual(
    rows().map(r => !!r.item),
    [false, true, true]
  );
  const due = Date.parse(post.scheduledInstant);
  assert.equal(rows({now: due - 11 * 60000})[1].state, 'loading');
  assert.equal(rows({now: due - 11 * 60000 + 1})[1].state, 'blocked');
  assert.equal(rows({now: due - 60000})[2].state, 'loading');
  assert.ok(rows({now: due - 59999}).every(r => !r.item));
  assert.ok(rows({now: due - 30 * 86400000 - 1}).every(r => !r.item));
  journal.loginRoutes.facebook = 'start';
  journal.readyProviders = [];
  assert.ok(rows().every(r => !r.item));
  journal.readyProviders = ['threads'];
  plan.channels[2].enabled = false;
  assert.equal(rows()[2].action, 'connections');
  plan.channels[2].enabled = true;
  post.scheduledAt = '2027-03-24T15:40';
  assert.ok(rows().every(r => !r.item));
});

test('calendar badges distinguish confirmed, pending, manual and blocked destinations without trusting provider strings', () => {
  const post = entry('one', ['facebook', 'linkedin', 'x', 'threads']);
  const {plan, journal, entries} = fixture([post]);
  journal.schedule.jobs = [
    {
      id: 'a'.repeat(64),
      state: 'scheduled',
      postId: 'one',
      provider: 'facebook',
      channelId: 'facebook',
      scheduledAt: post.scheduledInstant
    }
  ];
  journal.readyProviders = ['linkedin'];
  const status = createDeliveryStatus(plan, journal, now);
  assert.deepEqual(
    post.channels.map(id => status(post, id).state),
    ['scheduled', 'waiting', 'manual', 'blocked']
  );
  plan.channels[0].name = '"><img src=x>';
  const badge = calendarDeliveryBadges(plan, journal, 'facebook')(post);
  assert.match(badge.html, /Freigegeben/);
  assert.match(badge.description, /Freigegeben/);
  assert.doesNotMatch(badge.html, /<img|linkedin/i);
  assert.doesNotMatch(weekFrame(week, '"><svg onload=1>', entries), /<svg onload=/);
  assert.match(weekReviewButton(true), /Ganze Woche prüfen/);
});

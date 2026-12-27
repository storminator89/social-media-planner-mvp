import {test} from 'node:test';
import assert from 'node:assert/strict';
import {renderMonth, renderWeek} from '../../public/planner-calendar.js';
import {createPostCards} from '../../public/planner-cards.js';
import {dateLabel} from '../../public/planner-presentation.js';

const anchor = new Date(2028, 1, 29, 12);
const now = new Date('2028-02-29T23:15:00Z');
const zone = 'Europe/Berlin';
const entry = (id, local) => ({id, calendarTime: {local}});

test('one render per weekly item feeds both layouts in chronological order across a month boundary', () => {
  const rows = Object.freeze([
    entry('before', '2028-02-27T23:30'),
    entry('a', '2028-02-29T07:00'),
    entry('b', '2028-02-29T12:00'),
    entry('after', '2028-03-06T00:01')
  ]);
  const slots = [{candidate: {local: '2028-02-29T09:00'}}];
  let cards = 0,
    buttons = 0;
  const result = renderWeek(rows, slots, {
    anchor,
    zone,
    now,
    postCard: row => {
      cards++;
      return '<b>' + row.id + '</b>';
    },
    renderSlotButton: () => {
      buttons++;
      return '<i>slot</i>';
    }
  });
  assert.equal(cards, 2);
  assert.equal(buttons, 1);
  for (const layout of result.split('<div class="mobile-agenda">')) {
    assert.ok(layout.includes('<b>a</b><i>slot</i><b>b</b>'));
    assert.doesNotMatch(layout, /<b>before|<b>after|data-new-date="2028-02-29"/);
    assert.match(layout, /data-new-date="2028-03-01"/);
  }
});

test('month grid shows adjacent days, while the mobile agenda receives only this month', () => {
  const rows = [
    entry('left', '2028-01-31T12:00'),
    entry('leap', '2028-02-29T15:00'),
    entry('right', '2028-03-01T10:00')
  ];
  const html = renderMonth(rows, {
    anchor,
    zone,
    now,
    monthCard: row => '<b>' + row.id + '</b>',
    renderAgenda: posts => {
      assert.deepEqual(posts, [rows[1]]);
      return '<i>agenda</i>';
    }
  });
  assert.match(html, /<b>left<\/b>[\s\S]*<b>leap<\/b>[\s\S]*<b>right<\/b>/);
  assert.match(html, /<i>agenda<\/i>/);
});

test('date label reuses German formats without mixing different formats', () => {
  const options = [{weekday: 'short'}, {day: 'numeric', month: 'long'}, {year: 'numeric'}];
  for (const choice of [...options, ...options])
    assert.equal(dateLabel(anchor, choice), anchor.toLocaleDateString('de-DE', choice));
});

test('a calendar projection and its original-draft badge cannot change a different view', () => {
  const options = {state: {channels: []}, zone, channel: 'all', cover: () => '', scheduleNeedsReview: () => false};
  const scheduled = {
    ...entry('a', '2028-02-29T07:00'),
    channels: ['facebook'],
    tags: ['<label>'],
    text: 'Published <copy>',
    status: 'scheduled'
  };
  scheduled.calendarTime.sourceZone = zone;
  const draft = {...scheduled, status: 'draft', calendarTime: null};
  const cards = createPostCards({...options, view: 'drafts', isPreservedOriginalCopy: () => true});
  const queue = createPostCards({...options, view: 'queue', isPreservedOriginalCopy: () => true});
  assert.match(cards.postCard(draft), /Original-Entwurf/);
  assert.doesNotMatch(
    queue.renderAgenda([scheduled], {renderDelivery: () => '<b>OK</b>'}),
    /Original-Entwurf|data-reschedule-post|<label>/
  );
  assert.match(cards.postCard(draft), /Published &lt;copy&gt;/);
});

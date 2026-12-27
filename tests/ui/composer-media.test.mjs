import test from 'node:test';
import assert from 'node:assert/strict';
import {createComposerMedia} from '../../public/composer-media.js';
const saved = (id = 'shared', alt = 'Original') => ({
  id,
  url: '/api/planner/media/' + id,
  name: id + '.png',
  type: 'image/png',
  alt
});
const local = () => ({dataUrl: 'data:image/png;base64,AAAA', name: 'local.png', type: 'image/png', alt: 'Local'});
function setup(items = []) {
  let key = 0;
  const c = createComposerMedia({key: () => `local-${++key}`});
  c.reset(items);
  return c;
}
test('0,1,10,11 never truncate; keys never enter persisted media', () => {
  const c = setup();
  assert.deepEqual(c.items, []);
  for (let i = 0; i < 10; i++) c.commit(c.ticket(), saved(String(i)));
  const before = c.items;
  assert.equal(c.length, 10);
  assert.throws(() => c.commit(c.ticket(), saved('11')), /10/);
  assert.deepEqual(c.items, before);
  assert.throws(() => c.reset([...before, saved('11')]), /10/);
  assert.deepEqual(c.items, before);
  assert.ok(c.items.every(item => !('key' in item)));
});
test('shared IDs have distinct local keys, selected alt change never mutates source or siblings', () => {
  const source = saved('same', 'x'.repeat(2000));
  const c = setup([source, source]);
  assert.notEqual(c.rows[0].key, c.rows[1].key);
  c.updateAlt('New');
  assert.equal(source.alt.length, 2000);
  assert.equal(c.items[1].alt.length, 2000);
  assert.equal(c.items[0].alt, 'New');
});
test('replace selected preserves exact position and other mixed media; move preserves key', () => {
  const c = setup([saved('a'), local(), saved('b')]);
  const key = c.rows[1].key;
  c.select(key);
  c.commit(c.ticket('replace'), saved('replacement'));
  assert.deepEqual(
    c.items.map(x => x.id),
    ['a', 'replacement', 'b']
  );
  assert.equal(c.selectedKey, key);
  c.move(1);
  assert.deepEqual(
    c.items.map(x => x.id),
    ['a', 'b', 'replacement']
  );
  assert.equal(c.selectedKey, key);
  c.remove();
  assert.deepEqual(
    c.items.map(x => x.id),
    ['a', 'b']
  );
});
for (const mutation of ['move', 'remove', 'select', 'alt', 'new-session', 'replace'])
  test(`late producer cannot adopt after ${mutation}`, () => {
    const c = setup([saved('a'), saved('b')]);
    const t = c.ticket('replace');
    if (mutation === 'move') c.move(1);
    if (mutation === 'remove') c.remove();
    if (mutation === 'select') c.select(c.rows[1].key);
    if (mutation === 'alt') c.updateAlt('New');
    if (mutation === 'new-session') c.reset([saved('a'), saved('b')]);
    if (mutation === 'replace') c.commit(c.ticket('replace'), local());
    const before = c.items;
    assert.equal(c.current(t), false);
    assert.throws(() => c.commit(t, saved('late')));
    assert.deepEqual(c.items, before);
  });
test('whole-array rollback restores all items only when no newer mutation intervened', () => {
  const c = setup([saved('a'), local()]),
    before = c.items,
    checkpoint = c.checkpoint();
  c.commit(c.ticket(), saved('b'));
  assert.equal(c.rollback(checkpoint), true);
  assert.deepEqual(c.items, before);
  const newer = c.checkpoint();
  c.commit(c.ticket(), saved('b'));
  c.move(-1);
  assert.equal(c.rollback(newer), false);
  assert.deepEqual(
    c.items.map(x => x.id),
    ['a', 'b', undefined]
  );
});
test('snapshot and reset isolate dirty comparison from later selected edit and clear continuation', () => {
  const c = setup([saved('a'), local()]),
    snapshot = JSON.stringify(c.items);
  c.updateAlt('Changed');
  assert.notEqual(JSON.stringify(c.items), snapshot);
  const output = c.items;
  output[0].alt = 'External';
  assert.equal(c.selected.alt, 'Changed');
  const pending = c.ticket();
  c.reset();
  assert.deepEqual(c.items, []);
  assert.equal(c.selected, null);
  assert.equal(c.current(pending), false);
});

test('dirty snapshots use exact local byte identities without serializing image content', () => {
  const item = {...local(), dataUrl: local().dataUrl + 'Y'.repeat(1024 * 1024)};
  const c = setup([item]);
  const snapshot = () => JSON.stringify(c.comparisonItems);
  const initial = snapshot();
  assert.ok(initial.length < 300);
  assert.doesNotMatch(initial, /data:image/);
  assert.equal(c.items[0].dataUrl, item.dataUrl);
  c.updateAlt('Different');
  assert.notEqual(snapshot(), initial);
  c.updateAlt(item.alt);
  assert.equal(snapshot(), initial);
  c.commit(c.ticket('replace'), {...item, dataUrl: item.dataUrl.slice(0, -1) + 'X'});
  assert.notEqual(snapshot(), initial);
  c.remove();
  assert.equal(snapshot(), '[]');
  c.commit(c.ticket(), {...item});
  assert.equal(snapshot(), initial);
  assert.deepEqual(c.items, [item]);
});
test('byte identity follows the content across selection, reordering and rollback, and stays local to one editor', () => {
  const a = local(),
    b = {...local(), dataUrl: 'data:image/png;base64,BBBB'};
  const c = setup([a, b, a]);
  const initial = c.comparisonItems;
  assert.deepEqual(initial[0], initial[2]);
  assert.notDeepEqual(initial[0], initial[1]);
  c.move(1);
  assert.deepEqual(c.comparisonItems, [initial[1], initial[0], initial[2]]);
  c.move(-1);
  const original = c.checkpoint({retainMedia: true});
  c.commit(c.ticket('replace'), b);
  assert.notDeepEqual(c.comparisonItems, initial);
  assert.equal(c.rollback(original), true);
  assert.deepEqual(c.comparisonItems, initial);
  c.reset([a, b, a]);
  assert.notDeepEqual(c.comparisonItems, initial);
  assert.deepEqual(c.items, [a, b, a]);
});
test('an in-place change of bytes or metadata is visible and neither kind of public read aliases nested metadata', () => {
  const c = setup([{...local(), extra: {values: [1, 2]}}]),
    initial = c.comparisonItems;
  for (const copy of [c.items, c.comparisonItems]) {
    copy[0].extra.values[0] = 42;
    copy[0].dataUrl = 'bad';
    assert.deepEqual(c.selected.extra.values, [1, 2]);
    assert.equal(c.selected.dataUrl, local().dataUrl);
  }
  c.selected.dataUrl = 'data:image/png;base64,BBBB';
  assert.notDeepEqual(c.comparisonItems, initial);
  c.selected.dataUrl = local().dataUrl;
  assert.deepEqual(c.comparisonItems, initial);
  c.selected.extra.values.reverse();
  assert.notDeepEqual(c.comparisonItems, initial);
});

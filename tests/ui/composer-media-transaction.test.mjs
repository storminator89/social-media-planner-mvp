import test from 'node:test';
import assert from 'node:assert/strict';
import {getEventListeners} from 'node:events';
import {createComposerMedia} from '../../public/composer-media.js';
import {createMediaTransaction} from '../../public/composer-media-transaction.js';

function setup() {
  const calls = [];
  const images = createComposerMedia();
  const previous = {generation: 1, missing: true, cover: 'cover'};
  const state = {...previous};
  const composer = {open: true};
  const warning = {hidden: false};
  const transaction = createMediaTransaction({
    images,
    read: () => state,
    query: selector => (selector === '#composer' ? composer : warning),
    select: selection => Object.assign(state, selection),
    activity: loading => calls.push(loading ? 'busy' : 'idle'),
    renderEditor: () => calls.push('editor'),
    renderPreview: () => calls.push('preview'),
    capture: () => calls.push('capture')
  });
  return {images, state, transaction, calls, warning};
}
test('taking over an unfinished gallery read releases listeners and never unlocks the newer job', () => {
  const {transaction, calls} = setup();
  const picker = new AbortController();
  const first = transaction.start('gallery', picker.signal);
  assert.equal(getEventListeners(picker.signal, 'abort').length, 1);
  const next = transaction.start('image');
  assert.equal(getEventListeners(picker.signal, 'abort').length, 0);
  assert.ok(first.signal.aborted);
  first.finish();
  picker.abort();
  assert.ok(next.live());
  assert.deepEqual(calls, ['busy', 'busy']);
  next.finish();
  next.finish();
  assert.deepEqual(calls, ['busy', 'busy', 'idle']);
});
test('picker cancellation aborts the decoder and normal completion also releases the listener', () => {
  const {transaction} = setup();
  for (const cancel of [true, false]) {
    const picker = new AbortController();
    const job = transaction.start('gallery', picker.signal);
    if (cancel) picker.abort();
    assert.equal(job.live(), !cancel);
    assert.equal(job.signal.aborted, cancel);
    job.finish();
    assert.equal(getEventListeners(picker.signal, 'abort').length, 0);
    assert.equal(job.live(), false);
  }
});
test('a valid commit updates warning, cover, editor and preview together before the single capture', async () => {
  const {transaction, images, state, calls, warning} = setup();
  const ticket = images.ticket('add');
  await transaction.prepare(ticket);
  transaction.apply(transaction.checkpoint(), () => images.commit(ticket, {name: 'photo.png'}));
  assert.equal(state.media.name, 'photo.png');
  assert.equal(state.cover, null);
  assert.equal(state.missing, false);
  assert.equal(warning.hidden, true);
  assert.deepEqual(calls, ['editor', 'preview', 'capture']);
  await assert.rejects(transaction.prepare(ticket), /geändert/);
});
test('the ten-image limit still permits replacing the selected image', async () => {
  const {transaction, images} = setup();
  images.reset(Array.from({length: 10}, (_, i) => ({name: i + '.png'})));
  await assert.rejects(transaction.prepare(images.ticket('add')), /10 Bilder/);
  await transaction.prepare(images.ticket('replace'));
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {createLocalPostTemplateStore} from '../public/post-template-store.js';

function setup() {
  let raw = null, serial = 0;
  const storage = () => ({
    getItem: () => raw,
    setItem: (_, value) => { raw = value; }
  });
  const create = () => createLocalPostTemplateStore({storage, locks: () => null, id: () => 'draft-' + ++serial});
  return {create, overwrite: value => { raw = value; }};
}

test('custom template names and text are durable and ordering controls preserve content', async () => {
  const {create} = setup();
  const first = create();
  const one = await first.save(first.read(), {title: ' Winter ', text: '#Winter\r\nBeste Grüße\n'});
  await first.save(one, {title: 'Ankündigung', text: 'Am Montag ist es so weit.'});
  const fresh = create();
  const both = fresh.read();
  const moved = await fresh.move(both, one[0].id, 1);
  assert.deepEqual(moved.map(row => row.title), ['Ankündigung', 'Winter']);
  assert.equal(moved[1].text, '#Winter\nBeste Grüße\n');
  const edited = await fresh.save(moved, {...moved[1], text: 'Schönen Winter!'});
  assert.equal(edited[1].id, one[0].id);
  assert.equal(create().read()[1].text, 'Schönen Winter!');
});

test('stale tab writes do not replace newer changes, and invalid input leaves data intact', async () => {
  const {create} = setup();
  const tab = create(), stale = create().read();
  const first = await tab.save(stale, {title: 'Grüße', text: 'Hallo!'});
  await assert.rejects(tab.save(stale, {title: 'Andere', text: '#Andere'}), /inzwischen geändert/);
  await assert.rejects(tab.save(first, {title: 'GRÜßE', text: 'Doppelt!'}), /bereits/);
  await assert.rejects(tab.save(first, {title: 'Leere Vorlage', text: '\n '}), /Vorlagentext/);
  assert.deepEqual(tab.read(), first);
});

test('corrupt local state is reported without replacing it and blocked storage is recoverable', async () => {
  const {create, overwrite} = setup();
  overwrite('{?');
  const bad = create();
  assert.throws(() => bad.read(), /nicht geladen/);
  await assert.rejects(bad.save([], {title:'Neu',text:'Text'}), /nicht geladen/);
  const readonly = createLocalPostTemplateStore({
    storage: () => ({getItem: () => null, setItem: () => { throw Error('quota'); }}),
    locks: () => null
  });
  await assert.rejects(readonly.save([], {title:'Neu',text:'Text'}), /nicht gespeichert/);
  assert.deepEqual(readonly.read(), []);
});

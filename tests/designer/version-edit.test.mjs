import test from 'node:test';
import assert from 'node:assert/strict';
import {newDesign, templateById} from '../../public/designer/templates.js';
import {editorState} from '../../public/designer/state.js';
import {autosave} from '../../public/designer/library.js';
import {versionLibrary} from '../../public/designer/version-library.js';
import {designChanges} from '../../public/designer/version-diff.js';

const size = {id: 'instagram-feed', width: 1080, height: 1350};
const build = id => newDesign(templateById(id), size);
const make = () => ({
  id: crypto.randomUUID(),
  version: crypto.randomUUID(),
  data: build('blackfriday-offer')
});
test('adopting an exact revision skips typesetting and duplicate writes, undo saves against the new head', async () => {
  const entry = make(),
    backup = structuredClone(entry.data);
  const old = build('offers-ernte-4');
  const version = crypto.randomUUID(),
    next = crypto.randomUUID();
  const writes = [];
  const saver = autosave(
    {
      async save(id, v, data) {
        writes.push([id, v, data]);
        return next;
      }
    },
    entry
  );
  const s = editorState(entry, 0, {
    onChange: saver.schedule,
    typeset() {
      assert.fail('restoration must not reflow older artwork');
    }
  });
  s.select(['item0-price']);
  saver.adopt(version, () => s.restoreVersion(old, 0));
  await saver.flush();
  assert.equal(writes.length, 0);
  assert.deepEqual(entry.data, old);
  assert.deepEqual(s.ids, []);
  assert.equal(entry.version, version);
  s.travel('undo');
  assert.deepEqual(s.ids, ['item0-price']);
  assert.deepEqual(entry.data, backup);
  assert.throws(() => saver.adopt(next, () => assert.fail()), /noch nicht gespeichert/);
  await saver.flush();
  assert.deepEqual(writes, [[entry.id, version, backup]]);
  assert.equal(entry.version, next);
  s.travel('redo');
  await saver.flush();
  assert.deepEqual(entry.data, old);
  saver.dispose();
});
test('interrupted restore is acknowledged by exact private readback only, without retrying writes', async () => {
  const entry = make(),
    old = build('offers-ernte-4'),
    next = crypto.randomUUID(),
    target = crypto.randomUUID();
  let requests = 0,
    saved;
  const call = async (path, method, payload) => {
    assert.equal(path, '/' + entry.id + '/history/' + target + '/restore');
    assert.equal(method, 'PUT');
    assert.deepEqual(payload, {version: entry.version});
    requests++;
    throw Error('Transport');
  };
  const writes = [];
  const api = versionLibrary(
    call,
    async () => saved,
    (row, data) => {
      writes.push([row, data]);
      return row.version;
    }
  );
  await assert.rejects(api.restore(entry, target, old), /Transport/);
  saved = {...entry, version: next};
  await assert.rejects(api.restore(entry, target, old), /Transport/);
  saved = {id: entry.id, version: next, updatedAt: '2026-12-05T16:30:00Z', data: old};
  assert.equal(await api.restore(entry, target, old), next);
  assert.equal(requests, 3);
  assert.deepEqual(writes, [[{id: entry.id, version: next, updatedAt: saved.updatedAt}, old]]);
  const rejected = versionLibrary(
    async () => {
      throw Object.assign(Error('Changed'), {status: 409});
    },
    () => assert.fail(),
    () => assert.fail()
  );
  await assert.rejects(rejected.restore(entry, target, old), /Changed/);
});
test('comparison reports retail fields, changed rows, media replacements and missing slides by position', () => {
  const base = make().data,
    after = structuredClone(base);
  assert.equal(designChanges(base, base).count, 0);
  const layers = after.pages[0].layers;
  layers.find(l => l.id === 'item0-price').text = '69,00 €';
  layers.find(l => l.id === 'item0-saving').text = '−30 %';
  layers.find(l => l.id === 'item0-photo').source = 'art:apple';
  after.pages.push(structuredClone(base.pages[0]));
  const diff = designChanges(base, after);
  assert.ok(diff.pages[0].some(c => c.title === 'Artikel 1 · Neuer Preis' && c.to === '69,00 €'));
  assert.ok(diff.pages[0].some(c => c.title === 'Artikel 1 · Rabatt' && c.to === '−30 %'));
  assert.ok(diff.pages[0].some(c => c.title.endsWith('Foto ersetzt')));
  assert.equal(diff.pages[1][0].title, 'Seite hinzugefügt');
  const menu = build('table-lunch'),
    newMenu = structuredClone(menu);
  const table = newMenu.pages[0].layers.find(l => l.type === 'chart');
  table.cells[1][1] = 'Lasagne';
  const lines = designChanges(menu, newMenu).pages[0];
  assert.ok(lines.some(c => c.title === 'Tabelle · Zeile 2' && c.to.includes('Lasagne')));
});

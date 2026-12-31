import test from 'node:test';
import assert from 'node:assert/strict';
import {art, fixture, expectCode} from './api-fixture.mjs';

async function setup(t) {
  let now = Date.parse('2026-12-01T10:00:00Z');
  const f = await fixture(t, () => now);
  const {id, send} = f;
  const path = '/designs/' + id + '/history';
  const query = (target = '', method = 'GET', body, options = {}) =>
    send(method, body, {path: path + (target ? '/' + target : ''), ...options});
  const ok = async response => {
    const body = await response.json();
    assert.equal(response.status, 200, JSON.stringify(body.error));
    return body;
  };
  let version = null;
  async function save(title, data = art()) {
    const body = await ok(await send('PUT', {version, data: {...data, name: title}}));
    return (version = body.version);
  }
  async function restore(target) {
    const body = await ok(await query(target + '/restore', 'PUT', {version}));
    return (version = body.version);
  }
  const label = (target, label, previous = null) => query(target, 'PUT', {version, label, previous});
  const remove = (target, previous) => query(target, 'DELETE', {version, previous});
  const index = async () => ok(await query());
  return {
    ...f,
    save,
    index,
    ok,
    query,
    restore,
    label,
    remove,
    wait: ms => {
      now += ms;
    }
  };
}

test('history lists metadata, restores exact content as a fresh head and keeps the pre-restore design', async t => {
  const {id, DB, save, query, send, index, ok, restore, media, list} = await setup(t);
  const first = await save('Erste Fassung');
  assert.deepEqual((await index()).versions, []);
  const a = await media();
  await ok(
    await send(
      'PUT',
      {version: first, items: [{mediaId: a.id, page: 0}]},
      {path: '/designs/' + id + '/outputs'}
    )
  );
  const b = art('art:coffee');
  b.pages.push({...structuredClone(b.pages[0]), background: '#FFFFFF'});
  const next = await save('Zwei Seiten', b);
  const {versions, version} = await index();
  assert.equal(version, next);
  assert.equal(versions.length, 1);
  assert.equal(versions[0].version, first);
  assert.equal(versions[0].name, 'Erste Fassung');
  assert.equal(versions[0].exported, true);
  assert.equal('document' in versions[0] || 'data' in versions[0], false);
  const snapshot = await ok(await query(first));
  assert.deepEqual(snapshot.data, {...art(), name: 'Erste Fassung'});
  const head = await restore(first);
  assert.ok(head !== first && head !== next);
  assert.deepEqual((await ok(await send('GET'))).data, snapshot.data);
  assert.deepEqual((await ok(await query(next))).data, {...b, name: 'Zwei Seiten'});
  assert.equal((await list()).outputs[0].version, first);
  await save('Noch eine Bearbeitung');
  const newest = await save('Weitere Bearbeitung');
  assert.ok((await index()).versions.some(v => v.version === next));
  await ok(await send('DELETE', {version: newest}));
  assert.equal(DB.sql.prepare('SELECT COUNT(*) AS n FROM planner_design_history').get().n, 0);
  assert.equal(DB.sql.prepare('SELECT COUNT(*) AS n FROM planner_media').get().n, 1);
});

test('pinning the active version, renaming, deleting and restoring all check stale preconditions', async t => {
  const {query, save, label, remove, ok, send, index} = await setup(t);
  const first = await save('Basis');
  await ok(await label(first, 'In Prüfung'));
  await expectCode(await label(first, 'Unbekannt'), 409, 'DESIGN_HISTORY_CHANGED');
  assert.equal((await index()).versions[0].label, 'In Prüfung');
  const second = await save('Neu');
  await expectCode(
    await query(first, 'PUT', {version: first, label: 'Neu', previous: 'In Prüfung'}),
    409,
    'DESIGN_HISTORY_CHANGED'
  );
  await ok(await label(first, 'Freigabe', 'In Prüfung'));
  await expectCode(await remove(first, 'In Prüfung'), 409, 'DESIGN_HISTORY_CHANGED');
  const third = await save('Final');
  const before = await index();
  await expectCode(await send('PUT', {version: second, data: art()}), 409, 'DESIGN_CHANGED');
  await expectCode(await query(first + '/restore', 'PUT', {version: second}), 409, 'DESIGN_CHANGED');
  await expectCode(await query(third + '/restore', 'PUT', {version: third}), 400, 'INVALID_DESIGN');
  assert.deepEqual(await index(), before);
  await ok(await remove(first, 'Freigabe'));
  await expectCode(await query(first), 404, 'DESIGN_VERSION_MISSING');
  await expectCode(await query(first + '/restore', 'PUT', {version: third}), 404, 'DESIGN_VERSION_MISSING');
  assert.equal((await index()).version, third);
});

test('autosave rolls rapidly changing snapshots, periodically checkpoints and never evicts named versions', async t => {
  const {save, index, label, wait, ok, remove} = await setup(t);
  const first = await save('A');
  const second = await save('B');
  const third = await save('C');
  await save('D');
  let {versions, limits} = await index();
  assert.deepEqual(
    versions.map(r => r.version),
    [third, first]
  );
  assert.ok(versions.every(r => r.version !== second));
  await ok(await label(third, 'Sichere Fassung'));
  const pins = [third];
  for (let n = 1; n < limits.named; n++) {
    const v = await save('Vorab ' + n);
    await ok(await label(v, 'Stand ' + n));
    pins.push(v);
  }
  const current = await save('Frei');
  await expectCode(await label(current, 'Neuer Stand'), 413, 'DESIGN_HISTORY_LIMIT');
  await ok(await label(pins[0], 'Erster Stand', 'Sichere Fassung'));
  for (let n = 0; n < limits.automatic + 5; n++) {
    wait(11 * 60 * 1000);
    await save('Entwurf ' + n);
  }
  versions = (await index()).versions;
  assert.equal(versions.length, limits.named + limits.automatic);
  for (const key of pins) assert.ok(versions.find(v => v.version === key)?.label);
  assert.equal(versions[0].name, 'Entwurf ' + (limits.automatic + 3));
  assert.ok(!versions.some(v => v.version === first));
  await ok(await remove(pins[0], 'Erster Stand'));
  await ok(await label(versions[0].version, 'Platz frei'));
  assert.equal((await index()).namedOverall, limits.named);
});

test('design history is only available to its owner in a matching session, including deletes', async t => {
  const {id, save, index, query, ok, send, list, media, DB} = await setup(t);
  const image = await media();
  const first = await save('Privates Angebot', art('media:' + image.id));
  const current = await save('Neu');
  const other = await list('bob');
  const before = await index();
  await expectCode(await query('', 'GET', undefined, {owner: 'bob'}), 409, 'DESIGN_ACCOUNT_CHANGED');
  await expectCode(await query(first, 'GET', undefined, {key: ''}), 409, 'DESIGN_ACCOUNT_CHANGED');
  const bob = {owner: 'bob', key: other.scope};
  await expectCode(await query('', 'GET', undefined, bob), 404, 'DESIGN_MISSING');
  const bobHead = await ok(await send('PUT', {data: art(), version: null}, bob));
  assert.deepEqual((await ok(await query('', 'GET', undefined, bob))).versions, []);
  await expectCode(await query(first, 'GET', undefined, bob), 404, 'DESIGN_VERSION_MISSING');
  await expectCode(
    await query(first + '/restore', 'PUT', {version: bobHead.version}, bob),
    404,
    'DESIGN_VERSION_MISSING'
  );
  await expectCode(
    await query(first, 'DELETE', {version: bobHead.version, previous: null}, bob),
    409,
    'DESIGN_HISTORY_CHANGED'
  );
  assert.deepEqual(await index(), before);
  DB.sql.prepare('DELETE FROM planner_media WHERE owner_id=? AND id=?').run('alice', image.id);
  await expectCode(await query(first + '/restore', 'PUT', {version: current}), 400, 'DESIGN_IMAGE_MISSING');
  assert.deepEqual(await index(), before);
  assert.equal((await list()).designs.find(d => d.id === id).name, 'Neu');
});

test('strict revision API rejects malformed writes, extra fields, controls and saved templates', async t => {
  const {save, label, query, ok, send, id} = await setup(t);
  const key = await save('Entwurf');
  for (const value of [
    false,
    null,
    {},
    ' ',
    ' Text',
    'Fassung\nZwei',
    'abc\u0000',
    'abc\u202e',
    'x'.repeat(61),
    '\ud811'
  ]) {
    await expectCode(await label(key, value), 400, 'INVALID_DESIGN');
  }
  await expectCode(
    await query(key, 'PUT', {version: key, previous: null, label: 'Abc', owner: 'bob'}),
    400,
    'INVALID_DESIGN'
  );
  await expectCode(await query(key, 'POST', {}), 405, 'METHOD_NOT_ALLOWED');
  await expectCode(await query(key + '/restore', 'GET'), 405, 'METHOD_NOT_ALLOWED');
  await expectCode(await query(key + '/restore', 'PUT', {version: null}), 400, 'INVALID_DESIGN');
  await expectCode(await query(key + '?invalid=true'), 400, 'INVALID_DESIGN');
  await ok(await send('DELETE', {version: key}));
  const template = await ok(
    await send('PUT', {version: null, data: {...art(), kind: 'template', prompts: []}})
  );
  await expectCode(await query(), 404, 'DESIGN_MISSING');
  await expectCode(
    await query(template.version, 'PUT', {version: template.version, previous: null, label: 'Vorlage'}),
    404,
    'DESIGN_MISSING'
  );
  const updated = await ok(
    await send('PUT', {
      version: template.version,
      data: {...art(), name: 'Aktualisiert', kind: 'template', prompts: []}
    })
  );
  assert.equal(updated.id, id);
});

test('a failed revision batch rolls back both the design and any automatic backup', async t => {
  const {DB, save, send, index, ok} = await setup(t);
  const old = await save('Nur dieser Stand');
  DB.sql.exec(
    "CREATE TRIGGER reject_test_design BEFORE UPDATE ON planner_designs BEGIN SELECT RAISE(ABORT,'rollback'); END"
  );
  const reply = await send('PUT', {version: old, data: art()});
  assert.ok(reply.status >= 500);
  assert.deepEqual((await index()).versions, []);
  assert.equal((await ok(await send('GET'))).version, old);
  DB.sql.exec('DROP TRIGGER reject_test_design');
  await save('Nächster Versuch');
  assert.equal((await index()).versions[0].version, old);
});

test('history limits are shared only within an owner and leave named revisions outside rolling eviction', async t => {
  const {DB, ok, index, send, list, wait, save} = await setup(t);
  await save('Aktuelles Design');
  const {limits} = await index();
  const ids = Array.from({length: 10}, () => crypto.randomUUID());
  const scope = (await list('bob')).scope;
  async function fill(owner, designs, named, auto) {
    const options = owner === 'bob' ? {owner, key: scope} : {owner};
    let latest;
    for (const id of designs) {
      let version = null;
      const path = '/designs/' + id;
      for (let i = 0; i < named + auto + 1; i++) {
        wait(13 * 60 * 1000);
        const data = {...art(), name: 'Prospekt ' + i};
        version = (await ok(await send('PUT', {version, data}, {...options, path}))).version;
        if (i < named)
          await ok(
            await send(
              'PUT',
              {version, previous: null, label: 'Version ' + i},
              {...options, path: path + '/history/' + version}
            )
          );
      }
      latest = version;
    }
    return latest;
  }
  await fill('bob', ids.slice(0, 1), 2, 3);
  const head = await fill('alice', ids, 4, 14);
  const counts = owner =>
    DB.sql
      .prepare(
        'SELECT label IS NULL as automatic,COUNT(*) AS n FROM planner_design_history WHERE owner_id=? GROUP BY automatic ORDER BY automatic'
      )
      .all(owner)
      .map(r => r.n);
  assert.deepEqual(counts('alice'), [limits.namedOverall, limits.automaticOverall]);
  assert.deepEqual(counts('bob'), [2, 3]);
  await expectCode(
    await send(
      'PUT',
      {version: head, previous: null, label: 'Zusatz'},
      {path: '/designs/' + ids.at(-1) + '/history/' + head}
    ),
    413,
    'DESIGN_HISTORY_LIMIT'
  );
  assert.equal((await index()).namedOverall, limits.namedOverall);
});

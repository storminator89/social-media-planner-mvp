import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {handlePlannerRequest} from '../../modules/data/api.mjs';
import {newDesign, templateById} from '../../public/designer/templates.js';
import {sceneData, asScene} from '../../public/designer/scene-model.js';
import {asElement} from '../../public/designer/elements.js';
import {designLimits} from '../../modules/workflows/design-model.mjs';
import {D1TestAdapter, R2TestAdapter, request, png} from '../data/support.mjs';

const photo = source => ({
  id: 'hero',
  type: 'photo',
  x: 10,
  y: 15,
  w: 1000,
  h: 1340,
  angle: 0,
  opacity: 1,
  locked: false,
  hidden: false,
  source,
  radius: 10,
  fit: 'cover',
  zoom: 1,
  panX: 0.5,
  panY: 0.5,
  flip: false,
  brightness: 1,
  contrast: 1,
  saturation: 1
});
function art(source = 'art:coffee') {
  return {
    schema: 1,
    name: 'Im Atelier',
    size: {id: 'instagram-feed', width: 1080, height: 1350},
    pages: [{alt: 'Atelier', template: 'blank', background: '#fffAbc', layers: [photo(source)]}]
  };
}
async function fixture(t) {
  const DB = new D1TestAdapter(),
    BUCKET = new R2TestAdapter();
  t.after(() => DB.sql.close());
  const sql = readFileSync(new URL('../../drizzle/0046_graphic_designs.sql', import.meta.url), 'utf8');
  assert.equal(sql, readFileSync(new URL('../../server/0017_graphic_designs.sql', import.meta.url), 'utf8'));
  DB.sql.exec(sql);
  const api = (path, options) => handlePlannerRequest(request(path, options), {DB, BUCKET});
  const list = async (owner = 'alice') => {
    const response = await api('/designs', {owner});
    assert.equal(response.status, 200);
    assert.match(response.headers.get('Cache-Control'), /no-store/);
    return response.json();
  };
  const id = crypto.randomUUID();
  const {scope} = await list();
  const send = async (
    method,
    body,
    {path = '/designs/' + id, owner = 'alice', key = scope, headers = {}} = {}
  ) => api(path, {owner, body, method, headers: {'X-Planner-Design-Scope': key, ...headers}});
  const media = async (owner = 'alice') =>
    (await api('/media', {method: 'POST', owner, body: png, headers: {'content-type': 'image/png'}})).json();
  return {DB, BUCKET, api, send, list, media, id, scope};
}
async function expectCode(response, status, code) {
  assert.equal(response.status, status);
  assert.equal((await response.json()).error.code, code);
}
test('private scenes keep a single owned photo, validate print geometry and stay separate from saved posts', async t => {
  const {id, send, list, media} = await fixture(t);
  const a = await media(),
    b = await media('bob');
  const plane = {
    width: 1050,
    height: 1550,
    aspect: 8200,
    corners: [2200, 2000, 8000, 2000, 8000, 8000, 2200, 8000],
    curve: 2,
    shade: 3,
    wrap: 26,
    radius: 5,
    ink: true
  };
  const scene = item => sceneData('Markt am Park', 'media:' + item.id, plane);
  await expectCode(await send('PUT', {version: null, data: scene(b)}), 400, 'DESIGN_IMAGE_MISSING');
  const data = scene(a);
  const {version} = await (await send('PUT', {version: null, data})).json();
  assert.ok(version);
  const [stored] = (await list()).designs;
  assert.equal(stored.kind, 'scene');
  assert.equal(stored.count, 1);
  assert.deepEqual(asScene((await (await send('GET')).json()).data), {
    name: data.name,
    source: 'media:' + a.id,
    surface: plane
  });
  const bob = await list('bob');
  assert.deepEqual(bob.designs, []);
  await expectCode(await send('GET', undefined, {owner: 'bob', key: bob.scope}), 404, 'DESIGN_MISSING');
  await expectCode(await send('PUT', {version, data: art()}), 409, 'DESIGN_CHANGED');
  assert.notEqual(
    (await send('POST', {version, items: [{mediaId: a.id, page: 0}]}, {path: '/designs/' + id + '/outputs'}))
      .status,
    200
  );
  assert.deepEqual((await list()).outputs, []);
  for (const patch of [
    {width: 1200},
    {height: 1},
    {wrap: 96},
    {ink: 1},
    {aspect: 0},
    {url: 'not-an-asset'},
    {corners: [0, 0, 500, 500, 0, 5000, 10000, 0]}
  ]) {
    const invalid = structuredClone(data);
    Object.assign(invalid.pages[0].layers[0].surface, patch);
    await expectCode(await send('PUT', {version, data: invalid}), 400, 'INVALID_DESIGN');
  }
  const next = await (await send('PUT', {version, data: {...data, name: 'Filiale Mitte'}})).json();
  assert.ok(next.version);
  await expectCode(await send('DELETE', {version}), 409, 'DESIGN_CHANGED');
  assert.equal((await send('DELETE', {version: next.version})).status, 200);
  assert.deepEqual((await list()).designs, []);
});
test('new designs are durable per owner, independently of planner revisions and across changes to the active account', async t => {
  const {id, api, send, list, scope, BUCKET} = await fixture(t);
  const data = art();
  const {scope: other} = await list('bob');
  assert.notEqual(scope, other);
  await expectCode(await api('/designs', {owner: null}), 401, 'SIGN_IN_REQUIRED');
  await expectCode(await send('PUT', {data, version: null}, {owner: 'bob'}), 409, 'DESIGN_ACCOUNT_CHANGED');
  await expectCode(
    await send('POST', png, {path: '/media', owner: 'bob', headers: {'Content-Type': 'image/png'}}),
    409,
    'DESIGN_ACCOUNT_CHANGED'
  );
  assert.equal(BUCKET.data.size, 0);
  const created = await (await send('PUT', {data, version: null})).json();
  assert.equal(created.id, id);
  const saved = await (await send('GET')).json();
  assert.deepEqual(saved.data, data);
  assert.equal(saved.count, 1);
  assert.equal((await list()).designs[0].version, created.version);
  assert.deepEqual((await list('bob')).designs, []);
  await expectCode(await send('GET', undefined, {owner: 'bob', key: other}), 404, 'DESIGN_MISSING');
  await expectCode(
    await send('DELETE', {version: created.version}, {owner: 'bob', key: other}),
    409,
    'DESIGN_CHANGED'
  );
  assert.deepEqual(await (await api('/revision')).json(), {revision: 0});
});
test('reusable elements are account-scoped, indexed separately and cannot be output receipts or regular designs', async t => {
  const {send, list, media, id} = await fixture(t);
  const part = asElement([photo('art:coffee')], 'Café');
  const response = await send('PUT', {version: null, data: part});
  assert.equal(response.status, 200);
  const {version} = await response.json();
  const [stored] = (await list()).designs;
  assert.equal(stored.kind, 'element');
  assert.deepEqual(stored.size, part.size);
  assert.deepEqual((await (await send('GET')).json()).data, part);
  const bob = await list('bob');
  assert.deepEqual(bob.designs, []);
  await expectCode(await send('GET', undefined, {owner: 'bob', key: bob.scope}), 404, 'DESIGN_MISSING');
  await expectCode(await send('PUT', {data: art(), version}), 409, 'DESIGN_CHANGED');
  const uploaded = await media();
  const link = await send(
    'POST',
    {version, items: [{mediaId: uploaded.id, page: 0}]},
    {path: '/designs/' + id + '/outputs'}
  );
  assert.notEqual(link.status, 200);
  assert.deepEqual((await list()).outputs, []);
  const renamed = await (await send('PUT', {version, data: {...part, name: 'Frühstück'}})).json();
  assert.ok(renamed.version);
  await expectCode(await send('DELETE', {version}), 409, 'DESIGN_CHANGED');
  assert.equal((await send('DELETE', {version: renamed.version})).status, 200);
  assert.deepEqual((await list()).designs, []);
});

test('private multi-page masters retain media ownership, type, scope and optimistic concurrency', async t => {
  const {send, list, media, id} = await fixture(t);
  const a = await media(),
    b = await media('bob');
  const template = record => {
    const doc = art('media:' + record.id);
    return {
      ...doc,
      kind: 'template',
      pages: [doc.pages[0], structuredClone(doc.pages[0])],
      prompts: [
        {
          label: 'Titelfoto',
          targets: [
            [0, 'hero'],
            [1, 'hero']
          ]
        }
      ]
    };
  };
  await expectCode(await send('PUT', {version: null, data: template(b)}), 400, 'DESIGN_IMAGE_MISSING');
  const data = template(a);
  const {version} = await (await send('PUT', {version: null, data})).json();
  assert.ok(version);
  const [stored] = (await list()).designs;
  assert.equal(stored.kind, 'template');
  assert.equal(stored.count, 2);
  assert.deepEqual((await (await send('GET')).json()).data, data);
  const bob = await list('bob');
  assert.deepEqual(bob.designs, []);
  await expectCode(await send('GET', undefined, {owner: 'bob', key: bob.scope}), 404, 'DESIGN_MISSING');
  await expectCode(await send('PUT', {data: art(), version}), 409, 'DESIGN_CHANGED');
  const replacement = asElement([photo('art:coffee')], 'Bild');
  await expectCode(await send('PUT', {version, data: replacement}), 409, 'DESIGN_CHANGED');
  await expectCode(
    await send('PUT', {version, data: {...data, prompts: [{label: 'X', targets: [[2, 'hero']]}]}}),
    400,
    'INVALID_DESIGN'
  );
  assert.notEqual(
    (await send('POST', {version, items: [{mediaId: a.id, page: 1}]}, {path: '/designs/' + id + '/outputs'}))
      .status,
    200
  );
  assert.deepEqual((await list()).outputs, []);
  const latest = await (await send('PUT', {version, data: {...data, name: 'Neue Fassung'}})).json();
  assert.ok(latest.version);
  await expectCode(await send('PUT', {version, data}), 409, 'DESIGN_CHANGED');
  await expectCode(await send('DELETE', {version}), 409, 'DESIGN_CHANGED');
  assert.equal((await send('DELETE', {version: latest.version})).status, 200);
  assert.deepEqual((await list()).designs, []);
});
test('photo fills obey media ownership checks on text and shape layers, including hidden ones', async t => {
  const {send, media} = await fixture(t);
  const own = await media(),
    other = await media('bob');
  let version = null;
  for (const [index, key] of ['mask-coast', 'mask-heart'].entries()) {
    const data = newDesign(templateById(key));
    const layer = data.pages[0].layers.find(l => l.photoFill);
    layer.hidden = !!index;
    layer.photoFill.source = 'media:' + other.id;
    await expectCode(await send('PUT', {version, data}), 400, 'DESIGN_IMAGE_MISSING');
    layer.photoFill.source = 'media:' + own.id;
    const saved = await send('PUT', {version, data});
    assert.equal(saved.status, 200);
    version = (await saved.json()).version;
    assert.deepEqual((await (await send('GET')).json()).data, data);
  }
});

test('elements check photo ownership and only allow the single transparent snapshot format', async t => {
  const {send, media} = await fixture(t);
  const theirs = await media('bob'),
    mine = await media();
  const asPiece = record => asElement([photo('media:' + record.id)], 'Produktfotos');
  await expectCode(await send('PUT', {version: null, data: asPiece(theirs)}), 400, 'DESIGN_IMAGE_MISSING');
  await expectCode(
    await send('PUT', {version: null, data: {...art(), kind: 'element'}}),
    400,
    'INVALID_DESIGN'
  );
  const data = asPiece(mine);
  assert.equal((await send('PUT', {version: null, data})).status, 200);
  assert.deepEqual((await (await send('GET')).json()).data, data);
});

test('optimistic concurrency excludes stale saves, deletes, retries and resurrection', async t => {
  const {send, list} = await fixture(t);
  const data = art();
  const {version} = await (await send('PUT', {data, version: null})).json();
  await expectCode(await send('PUT', {data, version: null}), 409, 'DESIGN_CHANGED');
  const results = await Promise.all(
    ['Eins', 'Zwei'].map(name => send('PUT', {data: {...data, name}, version}))
  );
  assert.deepEqual(results.map(r => r.status).sort(), [200, 409]);
  await expectCode(await send('DELETE', {version}), 409, 'DESIGN_CHANGED');
  const latest = (await list()).designs[0];
  assert.ok(['Eins', 'Zwei'].includes(latest.name));
  assert.equal((await send('DELETE', {version: latest.version})).status, 200);
  await expectCode(await send('PUT', {data, version: latest.version}), 409, 'DESIGN_CHANGED');
  assert.deepEqual((await list()).designs, []);
});
test('source images, linked renders and lookups stay in one account. Removing a design retains the final images', async t => {
  const {send, list, id, media, api} = await fixture(t);
  const mine = await media(),
    other = await media('bob'),
    second = await media();
  await expectCode(
    await send('PUT', {version: null, data: art('media:' + other.id)}),
    400,
    'DESIGN_IMAGE_MISSING'
  );
  const data = art('media:' + mine.id);
  data.pages.push(art().pages[0]);
  const {version} = await (await send('PUT', {version: null, data})).json();
  function link(...ids) {
    return send(
      'PUT',
      {version, items: ids.map((mediaId, page) => ({mediaId, page}))},
      {path: '/designs/' + id + '/outputs'}
    );
  }
  await expectCode(await link(mine.id, other.id), 409, 'DESIGN_CHANGED');
  assert.deepEqual((await list()).outputs, []);
  await expectCode(await link(mine.id, mine.id), 400, 'INVALID_DESIGN');
  assert.equal((await link(mine.id, second.id)).status, 200);
  assert.equal((await link(mine.id, second.id)).status, 200);
  assert.equal((await list()).outputs.length, 2);
  assert.deepEqual((await list('bob')).outputs, []);
  const latest = await (await send('PUT', {version, data})).json();
  await expectCode(await link(mine.id, second.id), 409, 'DESIGN_CHANGED');
  assert.equal((await send('DELETE', {version: latest.version})).status, 200);
  assert.deepEqual((await list()).outputs, []);
  for (const item of [mine, second]) {
    assert.equal((await api('/media/' + item.id)).status, 200);
    assert.equal((await api('/media/' + item.id, {owner: 'bob'})).status, 404);
  }
});
test('strict request and schema bounds reject URLs, forged preset sizes and unexpected properties before saving', async t => {
  const {send, list, api, id} = await fixture(t);
  await expectCode(
    await send('PUT', {}, {headers: {origin: 'https://elsewhere.example'}}),
    403,
    'CROSS_ORIGIN_REQUEST'
  );
  await expectCode(
    await send('GET', undefined, {headers: {'Sec-Fetch-Site': 'same-site'}}),
    403,
    'CROSS_ORIGIN_REQUEST'
  );
  await expectCode(
    await api('/designs/' + id, {method: 'PUT', body: {}, headers: {'X-Planner-Request': '0'}}),
    403,
    'CROSS_ORIGIN_REQUEST'
  );
  const put = data => send('PUT', {data, version: null});
  for (const value of [
    art('data:text/plain,x'),
    art('https://elsewhere.example/pixel'),
    art('art:constructor'),
    art('media:../path'),
    {...art(), size: {id: 'instagram-feed', width: 1080, height: 1000}},
    {...art(), size: {id: 'custom', width: 4096, height: 4096}},
    {...art(), owner: 'bob'},
    {...art(), pages: []},
    {...art(), pages: Array(11).fill(art().pages[0])}
  ])
    await expectCode(await put(value), 400, 'INVALID_DESIGN');
  for (const values of [
    {x: null},
    {w: 0},
    {angle: 270},
    {zoom: 6},
    {hidden: 1},
    {fit: 'url(a)'},
    {unknown: true},
    {type: 'constructor'}
  ]) {
    const data = art();
    Object.assign(data.pages[0].layers[0], values);
    await expectCode(await put(data), 400, 'INVALID_DESIGN');
  }
  await expectCode(
    await put({...art(), name: 'x'.repeat(designLimits.bytes + 300)}),
    413,
    'PAYLOAD_TOO_LARGE'
  );
  assert.deepEqual((await list()).designs, []);
});
test('limit is per account and still permits updates', async t => {
  const {send, id, DB} = await fixture(t);
  const data = art();
  const {version} = await (await send('PUT', {data, version: null})).json();
  for (let i = 1; i < designLimits.designs; i++)
    DB.sql
      .prepare(
        'INSERT INTO planner_designs SELECT owner_id,?,version,updated_at,name,size_json,page_count,product_photos,document FROM planner_designs WHERE id=?'
      )
      .run(crypto.randomUUID(), id);
  await expectCode(
    await send('PUT', {data, version: null}, {path: '/designs/' + crypto.randomUUID()}),
    413,
    'DESIGN_LIMIT'
  );
  assert.equal((await send('PUT', {version, data})).status, 200);
});
test('market defaults are optional and owner-specific, including their logo and revision', async t => {
  const {send, list, media} = await fixture(t);
  const own = await media(),
    other = await media('bob');
  const save = (profile, version = null) => send('PUT', {profile, version}, {path: '/designs/market'});
  const data = {
    brand: 'Gemüsekiste',
    address: 'Am Markt 5',
    logo: 'media:' + own.id,
    colors: ['#17342F', '#FFC655']
  };
  await expectCode(await save({...data, logo: 'media:' + other.id}), 400, 'INVALID_DESIGN');
  await expectCode(await save({...data, colors: ['red']}), 400, 'INVALID_DESIGN');
  const fonts = {title: 'sourceserif4', name: 'inter', price: 'black'};
  await expectCode(await save({...data, matte: 'blue'}), 400, 'INVALID_DESIGN');
  await expectCode(await save({...data, matte: 'light', logo: ''}), 400, 'INVALID_DESIGN');
  for (const invalid of [
    null,
    [],
    {...fonts, price: 'invalid'},
    {...fonts, title: 'constructor'},
    {price: 'black'},
    {...fonts, src: 'https://test.invalid'}
  ]) {
    await expectCode(await save({...data, fonts: invalid}), 400, 'INVALID_DESIGN');
  }
  const {version} = await (await save(data)).json();
  assert.deepEqual((await list()).market.profile, data);
  assert.deepEqual((await list('bob')).market, {version: null, profile: null});
  await expectCode(await save(null), 409, 'MARKET_CHANGED');
  const next = await (await save({...data, fonts, matte: 'dark'}, version)).json();
  assert.deepEqual((await list()).market.profile.fonts, fonts);
  assert.equal((await list()).market.profile.matte, 'dark');
  assert.equal((await list('bob')).market.profile, null);
  assert.equal((await save(null, next.version)).status, 200);
  assert.equal((await list()).market.profile, null);
  await expectCode(await save(data, version), 409, 'MARKET_CHANGED');
});

test('a single-market record upgrades on explicit write only and preserves other brands and their logos', async t => {
  const {DB, send, list, media} = await fixture(t);
  const logo = 'media:' + (await media()).id,
    alternate = 'media:' + (await media()).id;
  const profile = {brand: 'Markt im Tal', address: 'Ring 10', logo, colors: ['#17342F', '#FFC655']};
  const first = crypto.randomUUID();
  DB.sql
    .prepare('INSERT INTO planner_market_profiles VALUES(?,?,?)')
    .run('alice', first, JSON.stringify(profile));
  const before = (await list()).market;
  assert.deepEqual(before.profile, profile);
  assert.equal(before.active, first);
  assert.equal(
    DB.sql.prepare('SELECT profile FROM planner_market_profiles').get().profile,
    JSON.stringify(profile)
  );
  const second = {
    ...before.kits[0],
    id: crypto.randomUUID(),
    brand: 'West',
    colors: [...profile.colors, '#429951'],
    variants: [alternate],
    fonts: {title: 'sourceserif4', name: 'inter', price: 'black'},
    matte: 'dark'
  };
  const update = {version: first, active: second.id, kits: [before.kits[0], second]};
  const save = (value, options) => send('PUT', value, {path: '/designs/brands', ...options});
  const res = await save(update);
  assert.equal(res.status, 200);
  const edited = await res.json();
  assert.deepEqual((await list()).market, edited);
  assert.deepEqual(edited.kits, update.kits);
  assert.equal(edited.profile.brand, 'West');
  assert.ok(!('variants' in edited.profile));
  assert.deepEqual((await list('bob')).market, {version: null, profile: null});
  await expectCode(await save(update), 409, 'MARKET_CHANGED');
  await expectCode(
    await save({...update, version: edited.version}, {owner: 'bob'}),
    409,
    'DESIGN_ACCOUNT_CHANGED'
  );
  const remember = (version, profile) => send('PUT', {version, profile}, {path: '/designs/market'});
  const quick = await (
    await remember(edited.version, {...profile, brand: 'West', colors: ['#003040', '#fffccc']})
  ).json();
  assert.deepEqual(quick.kits[0], before.kits[0]);
  assert.deepEqual(quick.kits[1].variants, [alternate]);
  assert.equal(quick.profile.colors[2], '#429951');
  const clear = await (await remember(quick.version, null)).json();
  assert.equal(clear.profile, null);
  assert.equal(clear.active, null);
  assert.deepEqual(clear.kits, quick.kits);
  const third = await (await remember(clear.version, {...profile, address: 'Andere Filiale'})).json();
  assert.equal(third.kits.length, 3);
  assert.deepEqual(third.kits.slice(0, 2), quick.kits);
  const deleted = await (await save({version: third.version, active: null, kits: []})).json();
  assert.deepEqual((await list()).market, deleted);
  assert.equal(deleted.profile, null);
  assert.ok(!deleted.kits);
});
test('brands validate variants in the same scoped write and exclude deleted logo files on read', async t => {
  const {DB, send, list, media} = await fixture(t);
  const id = crypto.randomUUID(),
    logo = 'media:' + (await media()).id,
    other = 'media:' + (await media('bob')).id;
  const kit = {id, brand: 'Kleine Rösterei', address: '', logo: '', colors: ['#fe1234'], variants: [logo]};
  const store = body => send('PUT', body, {path: '/designs/brands'});
  const initial = {version: null, active: id, kits: [kit]};
  for (const value of [
    {...initial, active: crypto.randomUUID()},
    {...initial, kits: [kit, kit]},
    {...initial, kits: 'not a list'},
    {...initial, owner: 'bob'},
    {...initial, kits: []},
    {...initial, kits: Array.from({length: 21}, () => ({...kit, id: crypto.randomUUID()}))},
    ...[
      null,
      {...kit, id: 'a'},
      {...kit, brand: ''},
      {...kit, brand: ' '.repeat(3)},
      {...kit, address: 'a\nb'},
      {...kit, colors: Array(9).fill('#cccccc')},
      {...kit, variants: [other]},
      {...kit, logo: other},
      {...kit, variants: [logo, logo]},
      {...kit, variants: ['https://example.org/a']},
      {...kit, matte: 'dark'},
      {...kit, site: 'no'},
      {...kit, fonts: {title: '__proto__', name: 'inter', price: 'black'}}
    ].map(bad => ({...initial, kits: [bad]}))
  ])
    await expectCode(await store(value), 400, 'INVALID_DESIGN');
  assert.equal((await list()).market.version, null);
  const accepted = await store(initial);
  assert.equal(accepted.status, 200);
  const saved = await accepted.json();
  const second = {...kit, id: crypto.randomUUID(), logo, variants: [], matte: 'dark'};
  assert.equal((await store({version: saved.version, active: second.id, kits: [kit, second]})).status, 200);
  DB.sql.prepare('DELETE FROM planner_media WHERE owner_id=? AND id=?').run('alice', logo.slice(6));
  const {market} = await list();
  assert.equal(market.profile.logo, '');
  assert.equal(market.profile.matte, undefined);
  assert.deepEqual(market.kits[0].variants, []);
  assert.equal((await store({version: market.version, active: id, kits: market.kits})).status, 200);
});

test('only visible matching product photos are suggested, scoped by owner and removed with their design', async t => {
  const {send, list, media} = await fixture(t);
  const own = await media();
  const {newDesign, templateById} = await import('../../public/designer/templates.js');
  const data = newDesign(templateById('offers-ernte-4'));
  const layer = data.pages[0].layers.find(l => l.id === 'item0-photo');
  layer.source = 'media:' + own.id;
  const path = '/designs/product-photos';
  const recent = async (options = {}) => (await send('GET', undefined, {path, ...options})).json();
  const save = async (version = null) => (await send('PUT', {version, data})).json();
  let {version} = await save();
  assert.deepEqual(await recent(), {photos: [{name: 'Rispentomaten', mediaId: own.id}]});
  await expectCode(await send('GET', undefined, {path, owner: 'bob'}), 409, 'DESIGN_ACCOUNT_CHANGED');
  assert.deepEqual(await recent({owner: 'bob', key: (await list('bob')).scope}), {photos: []});
  layer.hidden = true;
  version = (await save(version)).version;
  assert.deepEqual(await recent(), {photos: []});
  layer.hidden = false;
  version = (await save(version)).version;
  assert.equal((await recent()).photos.length, 1);
  assert.equal((await send('DELETE', {version})).status, 200);
  assert.deepEqual(await recent(), {photos: []});
});

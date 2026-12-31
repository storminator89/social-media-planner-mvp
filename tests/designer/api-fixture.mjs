import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {handlePlannerRequest} from '../../modules/data/api.mjs';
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
async function fixture(t, clock = Date.now) {
  const DB = new D1TestAdapter(),
    BUCKET = new R2TestAdapter();
  t.after(() => DB.sql.close());
  const sql = readFileSync(new URL('../../drizzle/0046_graphic_designs.sql', import.meta.url), 'utf8');
  assert.equal(sql, readFileSync(new URL('../../server/0017_graphic_designs.sql', import.meta.url), 'utf8'));
  DB.sql.exec(sql);
  const history = readFileSync(new URL('../../drizzle/0047_design_history.sql', import.meta.url), 'utf8');
  assert.equal(
    history,
    readFileSync(new URL('../../server/0018_design_history.sql', import.meta.url), 'utf8')
  );
  DB.sql.exec(history);
  const api = (path, options) => handlePlannerRequest(request(path, options), {DB, BUCKET}, {clock});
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

export {photo, art, fixture, expectCode};

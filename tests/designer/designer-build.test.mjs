import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, mkdir, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {dirname, join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {collectAssets} from '../../scripts/build/assets.mjs';
import {packDesigner} from '../../scripts/build/designer.mjs';

const fixture = () => ({
  '/designer/index.js': {
    body: "import {one as first} from './first.js';\nexport const gallery = () => first;\nexport const load = () => import('./editor.js');"
  },
  '/designer/first.js': {body: "export const one = 'one';"},
  '/designer/editor.js': {body: "export {one as editor} from './first.js';"},
  '/other.js': {body: 'export default null;'}
});
test('two deterministic dependency-free entries reuse shared bindings and preserve original URLs', () => {
  const a = fixture(),
    b = fixture();
  const output = packDesigner(a);
  assert.deepEqual(output, packDesigner(b));
  assert.equal(a['/other.js'].body, 'export default null;');
  assert.match(a['/designer/index.js'].body, /import\('\.\/editor\.js'\)/);
  assert.match(a['/designer/first.js'].body, /from '\.\/index\.js'/);
  assert.match(a['/designer/editor.js'].body, /from '\.\/index\.js'/);
  assert.doesNotMatch(a['/designer/editor.js'].body, /const one =/);
});
test('rejects unknown modules, missing exports, cycles and unsupported syntax before altering assets', () => {
  for (const [text, reason] of [
    ["import {one} from './missing.js';", /Missing/],
    ["import {one} from 'remote';", /Unsupported/],
    ["import {unknown} from './first.js';", /Missing/],
    ["import {one} from './editor.js';", /Circular/],
    ['export default 1;', /Unsupported/],
    ['export let mutable = 42;', /Mutable/]
  ]) {
    const assets = fixture();
    assets['/designer/editor.js'].body = text;
    const before = structuredClone(assets);
    assert.throws(() => packDesigner(assets), reason);
    assert.deepEqual(assets, before);
  }
});
test('the hosted designer keeps the exports and editable output of every source template, and loads retouch independently', async t => {
  const assets = await collectAssets();
  const root = await mkdtemp(join(tmpdir(), 'takt-designer-build-'));
  t.after(() => rm(root, {recursive: true, force: true}));
  await writeFile(join(root, 'package.json'), '{"type":"module"}');
  const js = Object.keys(assets).filter(path => /\.m?js$/.test(path));
  await Promise.all(
    [...new Set(js.map(key => dirname(join(root, key))))].map(dir => mkdir(dir, {recursive: true}))
  );
  // Write only the same-origin script graph. The generated chunks contain
  // static ES modules and no asset paths or bound Worker environment values.
  for (let i = 0; i < js.length; i += 40)
    await Promise.all(js.slice(i, i + 40).map(key => writeFile(join(root, key), assets[key].body)));
  const release = path => import(pathToFileURL(join(root, path)).href);
  const direct = path => import(new URL('../../public' + path, import.meta.url));
  const chunk = path => assets['/designer/' + path + '.js'].body;
  assert.match(chunk('index'), /import\('\.\/editor\.js'\)/);
  assert.doesNotMatch(chunk('index'), /from '\.\/editor\.js'/);
  assert.doesNotMatch(chunk('editor'), /\/\/ \/designer\/templates\.js/);
  assert.doesNotMatch(chunk('retouch-engine'), /from '\.\/(index|editor)\.js'/);
  for (const name of ['trace-worker', 'trace-engine', 'trace-colors', 'trace-paths'])
    assert.doesNotMatch(chunk(name), /from '\.\/(index|editor)\.js'/);
  assert.doesNotMatch(chunk('retouch-worker'), /from '\.\/(index|editor)\.js'/);
  assert.equal(typeof (await release('/designer/index.js')).openDesigner, 'function');
  assert.equal(typeof (await release('/designer/editor.js')).editor, 'function');
  const modules = js.filter(
    path =>
      path.startsWith('/designer/') &&
      ![
        '/designer/trace-worker.js',
        '/designer/retouch-worker.js',
        '/designer/index.js',
        '/designer/editor.js'
      ].includes(path)
  );
  for (const key of modules) {
    const [packed, native] = await Promise.all([release(key), direct(key)]);
    assert.deepEqual(Object.keys(packed), Object.keys(native), key);
    for (const name of Object.keys(native))
      assert.equal(typeof packed[name], typeof native[name], key + ' ' + name);
  }
  const [out, source] = await Promise.all([
    release('/designer/templates.js'),
    direct('/designer/templates.js')
  ]);
  assert.deepEqual(
    out.templates.map(t => t.id),
    source.templates.map(t => t.id)
  );
  for (const template of source.templates) {
    const packed = out.newDesign(out.templateById(template.id));
    const native = source.newDesign(template);
    assert.deepEqual(packed, native, template.id);
  }
});

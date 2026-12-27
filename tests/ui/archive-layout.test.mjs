import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {renderArchivePage} from '../../public/planner-library.js';
import {renderLibrary} from './library-modes.mjs';
const read = p => readFileSync(new URL('../../public/' + p, import.meta.url), 'utf8');
test('archive cards have scoped padding, full-width wrapping actions and single narrow column', () => {
  const css = read('archive.css');
  assert.match(read('index.html'), /href="\.\/archive.css"/);
  assert.match(css, /archive-card\{[^}]*padding:18px/);
  assert.match(css, /\.button\{[^}]*min-width:0[^}]*min-height:44px[^}]*white-space:normal/);
  assert.match(css, /@media\(max-width:700px\)[\s\S]*grid-template-columns:minmax\(0,1fr\)/);
  assert.ok(
    css
      .split('\n')
      .filter(l => l.includes('{') && !l.startsWith('/*'))
      .every(l => l.includes('data-planner-view="archive"'))
  );
});
test('archive only offers read-only records and explicit new draft copies', () => {
  const app = read('app.js'),
    {archive, backlog} = renderLibrary();
  for (const body of [archive, backlog]) {
    assert.match(body, /Aktion archived/);
    assert.doesNotMatch(body, /Aktion draft|Aktion idea/);
    assert.match(body, /data-action="copy-archive" data-archive-id="archived&quot;"/);
    assert.doesNotMatch(body, /data-post-id|data-action="delete|data-action="archive-post"/);
  }
  assert.match(archive, /Als neuen Entwurf übernehmen/);
  assert.match(app, /if\(id&&\(!post\|\|post.status==='archived'\)\)return/);
  assert.match(app, /composerRestoredWorkspace\|\|editorSnapshot\(\)!==initialEditor/);
});

test('archive load failure renders unavailable without inspecting records or claiming empty', () => {
  const root = {};
  renderArchivePage(
    {
      plannerLoaded: false,
      state: {
        get posts() {
          assert.fail('unavailable archive must not inspect records');
        }
      }
    },
    {root}
  );
  assert.match(root.innerHTML, /Planung nicht verfügbar/);
  assert.doesNotMatch(root.innerHTML, /Keine archivierten|copy-archive/);
});

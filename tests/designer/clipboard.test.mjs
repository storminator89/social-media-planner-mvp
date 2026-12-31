import {test} from 'node:test';
import assert from 'node:assert/strict';
import {editorState} from '../../public/designer/state.js';
import {newDesign, templateById} from '../../public/designer/templates.js';
import {
  clipType,
  clipText,
  clipboardPayload,
  clipSample,
  designClipboard,
  plainLayer,
  pastedLayers,
  pasteClip
} from '../../public/designer/clipboard.js';
import {union} from '../../public/designer/layers.js';
import {inspectDesign} from '../../modules/workflows/design-model.mjs';

function open(id = 'school-series', keys = ['brand']) {
  const s = editorState({data: newDesign(templateById(id))});
  s.select(keys);
  return s;
}
test('copied layers retain their original content after further edits and history expires with the session', () => {
  const board = designClipboard(),
    s = open();
  const name = s.item.text;
  const first = board.save(s, 'one');
  assert.equal(board.save(s, 'one'), first);
  for (let i = 0; i < 8; i++) {
    s.item.text = 'Bäckerei ' + i;
    board.save(s, 'one');
  }
  assert.equal(clipText(first.items), name);
  assert.equal(board.entries.length, 8);
  assert.equal(board.get(first.token), undefined);
  assert.equal(board.latest.items[0].text, 'Bäckerei 7');
  const token = board.latest.token;
  board.remove(token);
  assert.equal(board.latest.items[0].text, 'Bäckerei 6');
  board.style = {type: 'text'};
  board.clear();
  assert.equal(board.style, null);
  assert.equal(board.entries.length, 0);
  assert.equal(board.latest, undefined);
});

test('native transfer only recognizes this session and still accepts external text and images after copying internally', () => {
  const board = designClipboard(),
    s = open(),
    clip = board.save(s, 'test');
  const data = (fields = {}, files = []) => ({files, getData: key => fields[key] ?? ''});
  const ref = {[clipType]: clip.token};
  assert.equal(clipboardPayload(board, data(ref)).clip, clip);
  assert.equal(clipboardPayload(designClipboard(), data(ref)).expired, true);
  assert.equal(clipboardPayload(board, data({'text/html': '<em>Text</em>'})), null);
  const image = {type: 'image/png'};
  assert.equal(clipboardPayload(board, data({'text/plain': 'Bild'}, [image])).file, image);
  assert.equal(clipboardPayload(board, data({'text/plain': '  '})), null);
  const text = 'Frisch & lokal';
  assert.equal(clipboardPayload(board, data({[clipType]: 'unknown', 'text/plain': text})).text, text);
  board.clear();
  assert.equal(clipboardPayload(board, data({...ref, 'text/plain': text})).text, text);
});

test('paste across designs keeps relative size, layer order, styling and groups and undoes as a single transaction', () => {
  const board = designClipboard(),
    source = open('school-series', ['hero', 'hint', 'title']);
  source.selected.forEach(l => {
    l.group = 'display';
    l.locked = true;
  });
  source.selected[1].angle = 17;
  const clip = board.save(source, 'one');
  assert.equal(clipText(clip.items), '');
  const sample = clipSample(clip);
  assert.ok(union(sample.page.layers).x > 0);
  assert.throws(() => board.save(source, 'one', true), /Entsperre/);
  const dest = open('blackfriday-offer');
  const before = structuredClone(dest.data);
  const output = pasteClip({s: dest, docId: 'two'}, clip);
  assert.equal(output.length, 3);
  assert.deepEqual(
    output.map(l => l.type),
    source.selected.map(l => l.type)
  );
  assert.equal(output[1].angle, 17);
  assert.equal(output[0].source, source.selected[0].source);
  assert.ok(
    output.every(
      l => l.group === output[0].group && l.group !== 'display' && !l.locked && !source.ids.includes(l.id)
    )
  );
  assert.deepEqual(source.selected, clip.items);
  inspectDesign(dest.data);
  dest.travel('undo');
  assert.deepEqual(dest.data, before);
  dest.travel('redo');
  assert.equal(dest.ids.length, 3);
  const smaller = {size: {width: source.size.width / 2, height: source.size.height / 2}};
  const reduced = pastedLayers(clip, smaller, 'two', 'center');
  const b = union(reduced);
  assert.ok(Math.abs(b.x + b.w / 2 - smaller.size.width / 2) < 0.1);
  assert.ok(Math.abs(b.y + b.h / 2 - smaller.size.height / 2) < 0.1);
  assert.ok(Math.abs(reduced[0].w - clip.items[0].w / 2) < 0.1);
});
test('copy and cut use different offsets, preserve explicit original placement, and support pointer drops', () => {
  const board = designClipboard(),
    s = open();
  const clip = board.save(s, 'one');
  assert.equal(pastedLayers(clip, s, 'one', 'origin')[0].x, s.item.x);
  assert.notEqual(pastedLayers(clip, s, 'one')[0].x, s.item.x);
  assert.equal(pastedLayers(clip, s, 'two')[0].x, s.item.x);
  const cut = board.save(s, 'one', true);
  assert.equal(pastedLayers(cut, s, 'one')[0].x, s.item.x);
  const dropped = pastedLayers(cut, s, 'one', 'auto', {x: s.size.width / 2, y: 400})[0];
  assert.ok(Math.abs(dropped.y + dropped.h / 2 - 400) < 0.03);
  s.item.hidden = true;
  assert.throws(() => board.save(s, 'one'), /sichtbare/);
  s.select([]);
  assert.throws(() => board.save(s, 'one'), /sichtbare/);
});
test('a pasted plain-text layer is bounded, Unicode-safe and never interprets markup', () => {
  const s = open(),
    first = s.item.text;
  const layer = plainLayer(s, '\r\n\x00<h1>Takt</h1> 🍏\r\nEinfach planen.\r');
  assert.equal(layer.text, '<h1>Takt</h1> 🍏\nEinfach planen.');
  assert.equal(s.item.text, first);
  s.add([layer]);
  inspectDesign(s.data);
  assert.equal(plainLayer(s, '\u0000 '), undefined);
  assert.throws(() => plainLayer(s, 'a'.repeat(1201)), /1200/);
  assert.equal(plainLayer(s, '🎁'.repeat(600)).text.length, 1200);
});

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {editorState} from '../../public/designer/state.js';
import {newDesign, templateById} from '../../public/designer/templates.js';
import {pageSet, preparedPages, pageTitle} from '../../public/designer/page-set.js';
import {designLimits, inspectDesign} from '../../modules/workflows/design-model.mjs';
import {designFormats, designSize} from '../../modules/workflows/design-formats.mjs';

const series = () => newDesign(templateById('school-series'));
const names = pages => pages.map(pageTitle);
const folio = p => p.layers.find(l => l.id === 'folio');

test('staging a range, reordering and duplication are isolated and commit as one cursor-aware edit', () => {
  const data = series(),
    before = structuredClone(data);
  let saves = 0;
  const s = editorState({data}, 1, {onChange: () => saves++});
  s.select(['title']);
  const pending = pageSet(data, s.index);
  pending.select(2, 'range');
  assert.deepEqual(pending.picked, [1, 2]);
  pending.move('first');
  pending.duplicate();
  pending.move('last');
  const [a, b, c, d] = names(data.pages);
  assert.deepEqual(names(pending.pages), [b, c, a, d, b, c]);
  assert.equal(folio(pending.pages[5]).text, '06  /  06');
  assert.equal(pending.active, 4);
  assert.deepEqual(data, before);
  assert.equal(pending.apply(s), true);
  assert.equal(saves, 1);
  assert.deepEqual(s.ids, []);
  assert.equal(s.index, 4);
  assert.notEqual(folio(s.data.pages[0]), folio(s.data.pages[4]));
  s.travel('undo');
  assert.deepEqual(s.data, before);
  assert.equal(s.index, 1);
  assert.deepEqual(s.ids, ['title']);
  s.travel('redo');
  assert.equal(s.index, 4);
  assert.deepEqual(names(s.data.pages), [b, c, a, d, b, c]);
});

test('sparse page drags preserve relative order, including selection across undo and redo', () => {
  const data = series(),
    [a, b, c, d] = names(data.pages);
  const p = pageSet(data);
  p.select(2, 'toggle');
  assert.equal(p.drop(4), true);
  assert.deepEqual(names(p.pages), [b, d, a, c]);
  assert.deepEqual(p.picked, [2, 3]);
  assert.equal(p.active, 3);
  assert.equal(p.drop(3), false);
  assert.equal(p.drop(-1), false);
  p.undo();
  assert.deepEqual(p.picked, [0, 2]);
  assert.equal(p.dirty, false);
  p.redo();
  assert.deepEqual(p.picked, [2, 3]);
  p.undo();
  p.move('next');
  assert.deepEqual(names(p.pages), [b, a, d, c]);
  assert.equal(p.canRedo, false);
  p.move('prev');
  assert.deepEqual(names(p.pages), [a, b, c, d]);
  p.select(1, 'toggle');
  p.select(3, 'toggle');
  assert.equal(p.move('prev'), false);
  assert.throws(() => p.remove(), /Eine Seite/);
  p.toggleAll();
  assert.equal(p.remove(), false);
  assert.equal(p.duplicate(), false);
});

test('all non-empty subsets and drop gaps follow the same stable block rule', () => {
  const doc = series();
  for (let mask = 1; mask < 16; mask++) {
    const indices = [0, 1, 2, 3].filter(i => mask & (1 << i));
    for (let gap = 0; gap <= 4; gap++) {
      const p = pageSet(doc, indices[0]);
      for (const i of indices.slice(1)) p.select(i, 'toggle');
      p.drop(gap);
      const rest = [0, 1, 2, 3].filter(k => !indices.includes(k));
      const expected = [...rest.filter(k => k < gap), ...indices, ...rest.filter(k => k >= gap)];
      assert.deepEqual(
        names(p.pages),
        expected.map(k => pageTitle(doc.pages[k]))
      );
    }
  }
});

test('import as independent pages at the requested size, with original media, motion and accessible text', () => {
  const source = series();
  const image = source.pages[0].layers.find(l => l.type === 'photo');
  source.pages[0].alt = 'Pausenbrot in einer grünen Dose';
  source.pages[0].guides = {x: [500000], y: [], locked: true};
  source.pages[0].motion = {frames: 50, look: 'burst', transition: 'cut', overlay: 'none'};
  const frozen = structuredClone(source);
  const target = newDesign(
    templateById('offers-school-4'),
    designSize(designFormats.find(f => f.id === 'instagram-story'))
  );
  const p = pageSet(target);
  const resized = preparedPages(source, target.size);
  assert.notEqual(resized[0].layers[0].y, source.pages[0].layers[0].y);
  p.insert([resized[0], resized[2]], 0);
  resized[0].layers.length = 0;
  assert.deepEqual(source, frozen);
  const s = editorState({data: target});
  p.apply(s);
  const pages = s.data.pages;
  assert.deepEqual(
    pages.map(page => page.template),
    ['school-series', 'school-series-3', 'offers-school-4']
  );
  assert.equal(pages[0].alt, source.pages[0].alt);
  assert.deepEqual(pages[0].motion, source.pages[0].motion);
  assert.notEqual(pages[0].guides, source.pages[0].guides);
  assert.equal(pages[0].layers.find(l => l.type === 'photo').source, image.source);
  assert.equal(folio(pages[1]).text, '02  /  03');
  inspectDesign(s.data);
});

test('locked and custom folios survive merging, and an obsolete modal cannot replace a newer edit', () => {
  const source = series();
  folio(source.pages[0]).locked = true;
  folio(source.pages[1]).text = 'Folge 2';
  const p = pageSet(source, 3);
  p.blank();
  assert.equal(folio(p.pages[0]).text, '01  /  04');
  assert.equal(folio(p.pages[1]).text, 'Folge 2');
  const s = editorState({data: source});
  s.change(doc => {
    doc.name = 'Neue Version';
  });
  assert.throws(() => p.apply(s), /geändert/);
  assert.equal(s.data.name, 'Neue Version');
  assert.equal(s.data.pages.length, 4);
});

test('invalid insertions and limits are atomic, and the final page cannot be removed', () => {
  const doc = series();
  const p = pageSet(doc);
  const page = doc.pages[0];
  assert.throws(() => p.insert([page], 5), /Einfügeposition/);
  assert.throws(() => p.insert([{...page, template: '<bad>'}]));
  assert.equal(p.canUndo, false);
  p.insert(Array(6).fill(page));
  assert.equal(p.free, 0);
  assert.throws(() => p.blank(), /zehn/);
  assert.equal(p.count, designLimits.pages);
  p.undo();
  assert.equal(p.count, 4);
  p.select(2, 'range');
  p.remove();
  assert.equal(p.count, 1);
  assert.equal(p.active, 0);
  assert.throws(() => p.remove(), /Eine Seite/);
  p.undo();
  assert.equal(p.count, 4);
});

test('viewing a page alone does not write or create history and blank pages inherit brand styles', () => {
  const doc = series();
  const s = editorState({data: doc});
  const p = pageSet(doc);
  p.select(2);
  assert.equal(p.apply(s), false);
  assert.equal(s.index, 2);
  assert.equal(s.history.canUndo, false);
  doc.pages[2].style = {colors: [], fonts: ['sans', 'serif']};
  const next = pageSet(doc, 2);
  next.blank();
  assert.deepEqual(next.pages[3].style, doc.pages[2].style);
  assert.equal(next.pages[3].background, doc.pages[2].background);
  assert.equal(next.pages[3].layers.length, 0);
});

test('import reflows seasonal retail offers and carousel spreads at each named size', () => {
  for (const id of ['offers-school-4', 'school-series']) {
    const doc = newDesign(templateById(id));
    for (const format of designFormats) {
      const size = designSize(format);
      const pages = preparedPages(doc, size);
      inspectDesign({...doc, size, pages});
      if (id === 'offers-school-4')
        assert.equal(
          pages[0].layers.find(l => l.id === 'item0-price').text,
          doc.pages[0].layers.find(l => l.id === 'item0-price').text
        );
    }
  }
});

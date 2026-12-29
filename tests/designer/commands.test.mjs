import test from 'node:test';
import assert from 'node:assert/strict';
import {editorState} from '../../public/designer/state.js';
import {newDesign, templateById} from '../../public/designer/templates.js';
import {commandIndex, commandSearch, layerChoices} from '../../public/designer/command-index.js';
import {chooseCommand} from '../../public/designer/command-action.js';
import {icon} from '../../public/designer/ui.js';
import {designFonts, designArtwork} from '../../modules/workflows/design-model.mjs';

const fixture = () => {
  const data = newDesign(templateById('offers-school-4'));
  const s = editorState({data});
  const host = {images: () => []};
  const library = {index: {elements: [], templates: []}};
  const events = [];
  const ctx = {
    s,
    host,
    library,
    stage: {focus: () => {}},
    root: {querySelectorAll: () => []},
    narrow: () => false,
    selectPanel: panel => events.push(['panel', panel]),
    dispatch: (key, value) => events.push([key, value]),
    notify: msg => events.push(['warning', msg])
  };
  return {ctx, s, events, find: () => commandSearch(commandIndex(ctx))};
};
test('German keywords, typographic spelling and related terms work in the right category', () => {
  const find = fixture().find();
  assert.equal(find('  HINTERGRUND   entfernen ')[0].action, 'cutout');
  assert.equal(find('Textpfad')[0].action, 'text-path');
  assert.equal(find('Fuer Mama', 'template')[0].value, 'offers-mothersday-4');
  assert.ok(find('Schule', 'template').length >= 5);
  assert.equal(find('PDF')[0].action, 'print-pdf');
  assert.equal(find('Farbtausch')[0].action, 'recolor');
  assert.equal(find('rucksack preis')[0].item.id, 'item0-price');
  assert.equal(find('rucksack streichpreis')[0].item.id, 'item0-old');
  assert.ok(find('streichpreis', 'piece').some(r => r.action === 'use-element'));
  assert.equal(find('', 'font').length, Object.keys(designFonts).length);
  assert.equal(find('', 'photo').length, Object.keys(designArtwork).length);
  assert.deepEqual(find('unbekanntxyzz'), []);
  for (const row of find('', 'tool'))
    if (row.icon !== 'file') assert.equal(icon(row.icon).includes('#file'), false, row.title);
});
test('editing targets respect lock and visibility while layer navigation still finds them', () => {
  const {s, find} = fixture();
  const photos = s.layers.filter(l => l.type === 'photo');
  assert.equal(photos.length, 4);
  photos[0].hidden = true;
  photos[1].locked = true;
  s.select([photos[2].id]);
  const search = find();
  const targets = search('Freistellen', 'tool')[0].select;
  assert.deepEqual(
    targets.map(l => l.item),
    photos.slice(2).reverse()
  );
  assert.equal(targets.find(l => l.active).item, photos[2]);
  assert.equal(search('', 'layer').filter(l => l.item.type === 'photo').length, 4);
  assert.equal(search('', 'layer').filter(l => l.item.hidden).length, s.layers.filter(l => l.hidden).length);
  photos.forEach(l => {
    l.hidden = true;
  });
  assert.deepEqual(find()('Freistellen', 'tool'), []);
});
test('multi-page results resolve repeating retail ids precisely and do not write to the design', () => {
  const {ctx, s, events} = fixture();
  s.data.pages.push(structuredClone(s.page));
  const snapshot = structuredClone(s.data);
  const result = layerChoices(s).filter(r => r.item.id === 'item0-price');
  assert.equal(result.length, 2);
  assert.match(result[1].detail, /Schulrucksack.*Seite 2/);
  chooseCommand(ctx, result[1]);
  assert.equal(s.index, 1);
  assert.equal(s.item, result[1].item);
  assert.deepEqual(s.data, snapshot);
  assert.deepEqual(events, [['panel', 'layers']]);
  const picker = commandIndex(ctx).find(r => r.action === 'text-path');
  assert.equal(picker.select.find(r => r.active).index, 1);
  chooseCommand(ctx, picker, result[0]);
  assert.equal(s.index, 0);
  assert.equal(s.item, result[0].item);
  assert.deepEqual(events.at(-1), ['text-path', '']);
  assert.deepEqual(s.data, snapshot);
  s.data.pages[0] = structuredClone(s.data.pages[0]);
  chooseCommand(ctx, picker, result[0]);
  assert.equal(events.at(-1)[0], 'warning');
});
test('typing a search never exposes arbitrary files or matches from another account', () => {
  const {ctx, find} = fixture();
  const media = {
    name: 'Schulhof.png',
    id: 'm-test',
    url: '/api/planner/media/m-test',
    alt: 'Tafel am Schultor',
    type: 'image/png'
  };
  ctx.host.images = () => [
    media,
    {...media, name: 'Fremdes Bild', url: 'https://example.com/image.png'},
    {...media, name: 'Unfertig', dataUrl: 'not stored'}
  ];
  ctx.library.index.elements = [{id: 'my-element', name: 'Pausenstempel'}];
  ctx.library.index.templates = [{id: 'my-template', name: 'Eigener Katalog Hochwald'}];
  const search = find();
  assert.equal(search('schultor', 'photo')[0].value, 'media:m-test');
  assert.deepEqual(search('Fremdes Bild', 'photo'), []);
  assert.deepEqual(search('Unfertig', 'photo'), []);
  assert.equal(search('Pausenstempel', 'piece')[0].value, 'my-element');
  assert.equal(search('Hochwald', 'template')[0].action, 'use-master');
  const other = fixture().find();
  for (const q of ['Pausenstempel', 'schultor', 'Hochwald']) assert.deepEqual(other(q), []);
});
test('new inserts are independent of replacement pickers and history is local to this editor', () => {
  const {ctx, events, find, s} = fixture();
  const search = find();
  ctx.panel = 'photos';
  ctx.photoTarget = {id: 'item0-photo'};
  const image = search('Apfel', 'photo')[0];
  chooseCommand(ctx, image);
  assert.equal(ctx.photoTarget, null);
  assert.deepEqual(events, [
    ['panel', ''],
    ['use-image', image.value]
  ]);
  const action = search('Suchen und ersetzen')[0];
  for (let i = 0; i < 8; i++) chooseCommand(ctx, action);
  assert.deepEqual(ctx.commandHistory, ['find/']);
  assert.equal(search('', 'all', ctx.commandHistory)[0], action);
  assert.ok(!JSON.stringify(s.data).includes('find/'));
  assert.equal(fixture().ctx.commandHistory, undefined);
});
test('empty designs have meaningful insert tools without stale targets or send actions', () => {
  const {ctx} = fixture();
  ctx.s = editorState({data: newDesign()});
  const find = commandSearch(commandIndex(ctx));
  assert.ok(find('Text hinzufügen').length);
  assert.ok(find('neue Ebene').length);
  assert.deepEqual(find('', 'font'), []);
  assert.deepEqual(find('', 'layer'), []);
  assert.ok(
    !find('', 'tool').some(
      r => r.select || ['remove', 'publish', 'remove-page', 'exit', 'cut', 'delete'].includes(r.action)
    )
  );
});

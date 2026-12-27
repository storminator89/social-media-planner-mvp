import test from 'node:test';
import assert from 'node:assert/strict';
import {createStudioAI} from '../../public/studio-ai.js';

function setup(request) {
  const elements = new Map(),
    modes = [];
  function byId(id) {
    if (!elements.has(id))
      elements.set(id, {
        hidden: false,
        value: '',
        defaultValue: '',
        children: [],
        classList: {toggle() {}},
        closest() {
          return this;
        },
        replaceChildren(...children) {
          this.children = children;
        },
        ownerDocument: {
          createElement() {
            return {style: {}, setAttribute() {}};
          }
        },
        append(button) {
          this.children.push(button);
        },
        dispatchEvent(event) {
          this.lastEvent = event.type;
        }
      });
    return elements.get(id);
  }
  const brand = {
    id: 'one',
    headers() {
      return {'X-Takt-Brand': this.id};
    }
  };
  const view = {busy: false};
  const api = createStudioAI({
    byId,
    getBrand: () => brand,
    busy: () => view.busy,
    updateTask: () => {},
    applyStatus: state => modes.push(state),
    maxMediaSize: 10,
    readHash: () => '',
    request
  });
  return {api, byId, brand, modes, view};
}

const scene = {heading: 'Titel', text: 'Szene', seconds: 10};
const story = {
  title: 'Kurzfilm',
  caption: 'Jetzt ansehen',
  scenes: [scene],
  tags: ['Film'],
  channelTexts: {x: 'Video'}
};
const payload = {kind: 'short', channels: ['x']};

test('a replaced status request cannot switch a working Studio back to manual mode', async t => {
  const first = Promise.withResolvers();
  const request = t.mock.fn(async () => ({enabled: true, imageEnabled: false}));
  request.mock.mockImplementationOnce(() => first.promise);
  const {api, modes, byId} = setup(request);
  const previous = api.probeAI();
  await api.probeAI();
  assert.ok(request.mock.calls[0].arguments[1].signal.aborted);
  first.reject(Error('offline'));
  await previous;
  assert.deepEqual(modes, [{aiEnabled: true, imageEnabled: false}]);
  assert.equal(byId('studio-service').textContent, 'KI bereit');
});

test('a palette belongs to the current brand and never discards a manually selected color', async t => {
  const old = Promise.withResolvers();
  const request = t.mock.fn(async (path, {headers}) => {
    assert.equal(path, 'knowledge/palette');
    return headers['X-Takt-Brand'] === 'one' ? old.promise : {colors: ['#556677', '#112233']};
  });
  const {api, byId, brand, view} = setup(request);
  const host = byId('studio-palette'),
    picker = byId('studio-color');
  picker.value = picker.defaultValue = '#000000';
  const first = api.brandColors('one');
  brand.id = 'two';
  await api.brandColors('two');
  old.resolve({colors: ['#abcdef']});
  await first;
  assert.ok(request.mock.calls[0].arguments[1].signal.aborted);
  assert.equal(picker.value, '#556677');
  assert.equal(picker.lastEvent, 'input');
  assert.equal(host.children.length, 2);
  assert.equal(host.children[1].title, 'Akzent #112233');
  view.busy = true;
  host.children[1].onclick();
  assert.equal(picker.value, '#556677');
  view.busy = false;
  host.children[1].onclick();
  assert.equal(picker.value, '#112233');
  await api.brandColors('');
  assert.equal(picker.value, picker.defaultValue);
  picker.value = '#abcdef';
  await api.brandColors('two');
  assert.equal(picker.value, '#abcdef');
  await api.brandColors('');
  assert.equal(host.hidden, true);
  assert.equal(picker.value, '#abcdef');
});

test('only a complete list of safe hex colors becomes a Studio palette', async () => {
  for (const colors of [null, [], ['#ffff00', 'url(invalid)'], ['#abc'], ['#fffffff'], [42]]) {
    const {api, byId} = setup(async () => ({colors}));
    await api.brandColors('one');
    assert.equal(byId('studio-palette').hidden, true);
    assert.deepEqual(byId('studio-palette').children, []);
  }
});

test('story, writing and image requests use separate model selections and the current brand', async t => {
  const png = new Blob(['image'], {type: 'image/png'});
  const request = t.mock.fn(async (path, {data}) =>
    path === 'image' ? png : {result: data.kind === 'short' ? story : {text: 'Text'}}
  );
  const {api, byId, brand} = setup(request);
  const {signal} = new AbortController();
  byId('story-model').value = 'movie';
  byId('scene-model').value = 'image';
  byId('writing-model').value = 'copy';
  assert.deepEqual(await api.generate(payload, signal), story);
  brand.id = 'two';
  assert.deepEqual(await api.generate({kind: 'caption'}, signal), {text: 'Text'});
  assert.equal(await api.generateImage('Motiv', signal), png);
  assert.deepEqual(
    request.mock.calls.map(({arguments: [path, {headers}]}) => [
      path,
      headers['X-Takt-AI-Model'],
      headers['X-Takt-Brand']
    ]),
    [
      ['generate', 'movie', 'one'],
      ['generate', 'copy', 'two'],
      ['image', 'image', 'two']
    ]
  );
  assert.deepEqual(request.mock.calls[2].arguments[1].data, {prompt: 'Motiv'});
  for (const {
    arguments: [, options]
  } of request.mock.calls)
    assert.equal(options.signal, signal);
});

test('incomplete storyboards, unselected channels, invalid media and blank suggestions cannot replace edits', async () => {
  const {signal} = new AbortController();
  for (const invalid of [
    {title: ' '},
    {caption: 'x'.repeat(2201)},
    {tags: ['   ']},
    {channelTexts: {facebook: 'Wrong channel'}},
    {channelTexts: {x: 'x'.repeat(281)}},
    {scenes: []},
    {scenes: [null]},
    {scenes: [{...scene, text: ''}]},
    {scenes: [{...scene, asset: 'not a File'}]},
    {scenes: [{...scene, seconds: 0.5}]},
    {scenes: Array(7).fill(scene)},
    {scenes: Array(9).fill({...scene, seconds: 1})}
  ]) {
    const {api} = setup(async () => ({result: {...story, ...invalid}}));
    await assert.rejects(api.generate(payload, signal), /KI-Vorschlag/);
  }
  for (const image of [
    new Blob([], {type: 'image/png'}),
    new Blob(['a'], {type: 'image/jpeg'}),
    new Blob(['a'.repeat(11)], {type: 'image/png'})
  ]) {
    const {api} = setup(async () => image);
    await assert.rejects(api.generateImage('Sonne', signal), /Format/);
  }
  const {api} = setup(async () => ({result: {text: '  '}}));
  await assert.rejects(api.generate({kind: 'caption'}, signal), /KI-Vorschlag/);
});

test('ignores a late result even when the generation transport disregards cancellation', async () => {
  for (const method of ['generate', 'generateImage']) {
    const controller = new AbortController();
    const {api} = setup(async () => {
      controller.abort();
      return method === 'generate' ? {result: story} : new Blob(['a'], {type: 'image/png'});
    });
    await assert.rejects(api[method](method === 'generate' ? payload : 'Motiv', controller.signal), {
      name: 'AbortError'
    });
  }
});

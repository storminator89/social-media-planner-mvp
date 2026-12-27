import test from 'node:test';
import assert from 'node:assert/strict';
import {createSceneMedia, acceptsSceneAsset, maxMediaSize} from '../../public/studio-preview.js';
import {createStudioExport} from '../../public/studio-export.js';
import {readStudioSource} from '../../public/studio-channels.js';

function objectUrls() {
  const allocations = [],
    revoked = [];
  return {
    createObjectURL(blob) {
      allocations.push(blob);
      return 'blob:test/' + allocations.length;
    },
    revokeObjectURL(url) {
      revoked.push(url);
    },
    allocations,
    revoked
  };
}

function mediaFixture() {
  const elements = [],
    urls = objectUrls();
  const document = {
    createElement(type) {
      const target = Object.assign(new EventTarget(), {
        tagName: type.toUpperCase(),
        currentTime: 0,
        duration: 3,
        paused: true,
        pause() {
          this.paused = true;
        },
        async play() {
          this.paused = false;
        },
        load() {},
        removeAttribute(name) {
          delete this[name];
        }
      });
      elements.push(target);
      return target;
    }
  };
  let paints = 0;
  const media = createSceneMedia({document, urls, repaint: () => paints++});
  return {elements, urls, media, paints: () => paints};
}

test('scene previews release the old URL and ignore late media events on scene change', () => {
  const {media, elements, paints, urls} = mediaFixture();
  const image = new File(['first'], 'literal.png', {type: 'image/png'});
  const next = new File(['next'], 'two.jpg', {type: 'image/jpeg'});
  assert.equal(media.at(undefined, 0, false), undefined);
  assert.equal(media.at(image, 0, false), undefined);
  assert.equal(media.at(image, 1, false), undefined);
  assert.equal(elements.length, 1);
  assert.equal(urls.allocations[0] instanceof File, false);
  assert.equal(urls.allocations[0].type, image.type);
  media.at(next, 0, false);
  elements[0].dispatchEvent(new Event('load'));
  assert.equal(paints(), 0);
  assert.equal(elements[0].src, undefined);
  elements[1].dispatchEvent(new Event('load'));
  assert.equal(media.at(next, 0, true), elements[1]);
  assert.equal(paints(), 1);
  media.clear();
  media.clear();
  assert.deepEqual(urls.revoked, ['blob:test/1', 'blob:test/2']);
});

test('motion previews seek within the clip and release playback and events on exit', () => {
  const {media, elements, paints, urls} = mediaFixture();
  const file = new File(['video'], 'motion.mp4', {type: 'video/mp4'});
  media.at(file, 0, false);
  const clip = elements[0];
  assert.ok(clip.playsInline && clip.muted);
  clip.dispatchEvent(new Event('loadeddata'));
  assert.equal(media.at(file, 1, true), clip);
  assert.equal(clip.paused, false);
  assert.equal(clip.currentTime, 1);
  media.at(file, 9, false);
  assert.equal(clip.currentTime, 2.96);
  assert.equal(clip.paused, true);
  clip.dispatchEvent(new Event('seeked'));
  assert.equal(paints(), 2);
  media.clear();
  clip.dispatchEvent(new Event('seeked'));
  assert.equal(paints(), 2);
  assert.deepEqual(urls.revoked, ['blob:test/1']);
});

test('empty, over-limit, unsupported and non-file assets never allocate a display URL', () => {
  const {media, urls} = mediaFixture();
  for (const file of [
    {type: 'image/jpeg', size: 10},
    new Blob([], {type: 'image/png'}),
    new Blob(['video'], {type: 'text/html'}),
    new Blob([new Uint8Array(maxMediaSize + 1)], {type: 'image/webp'})
  ]) {
    assert.equal(acceptsSceneAsset(file), false);
    assert.equal(media.at(file, 0, false), undefined);
  }
  assert.equal(urls.allocations.length, 0);
});

const story = {title: 'Fokus', scenes: [{heading: 'Szene', text: 'Titel', seconds: 2}]};
const result = {duration: 2, file: new File(['film'], 'story.webm', {type: 'video/webm'})};
function output(renderer) {
  const urls = objectUrls(),
    elements = new Map();
  function byId(id) {
    if (!elements.has(id))
      elements.set(id, {
        hidden: true,
        value: '',
        pause() {},
        load() {},
        ownerDocument: {hidden: true},
        getBoundingClientRect() {
          return {height: 0};
        },
        removeAttribute(name) {
          delete this[name];
        }
      });
    return elements.get(id);
  }
  return {byId, urls, movie: createStudioExport({byId, urls, renderer})};
}

test('preview, download and saved file share an export, preserving a manual description on rerender', async () => {
  const {byId, movie, urls} = output(async (_, options) => {
    options.onProgress(1);
    return result;
  });
  const options = {signal: new AbortController().signal};
  await movie.render(story, options);
  assert.equal(movie.current.file, result.file);
  assert.equal(byId('studio-video').src, byId('studio-download').href);
  assert.equal(byId('studio-download').download, result.file.name);
  assert.equal(byId('studio-progress').value, 100);
  assert.equal(byId('studio-alt').value, 'Fokus. Szene. Titel');
  byId('studio-alt').value = 'Mein Text';
  movie.clear();
  assert.equal(movie.current, null);
  assert.equal(byId('studio-video').src, undefined);
  assert.equal(byId('studio-download').href, undefined);
  assert.equal(byId('studio-save-options').hidden, true);
  await movie.render(story, options);
  assert.equal(byId('studio-alt').value, 'Mein Text');
  movie.clear();
  assert.deepEqual(urls.revoked, ['blob:test/1', 'blob:test/2']);
});

test('a late movie after cancellation never exposes a download or a save action', async () => {
  const controller = new AbortController();
  const {byId, movie, urls} = output(async (_, options) => {
    controller.abort();
    options.onProgress(1);
    return result;
  });
  await movie.render(story, {signal: controller.signal});
  assert.equal(movie.current, null);
  assert.equal(byId('studio-progress').value, 0);
  assert.equal(byId('studio-progress-box').hidden, true);
  assert.equal(byId('studio-save-options').hidden, true);
  assert.equal(byId('studio-render-note').textContent, 'Rendern abgebrochen.');
  assert.equal(urls.allocations.length, 0);
});

test('Studio imports channel choices only from active drafts and skips disabled destinations', async () => {
  const channels = [
    {id: 'x', enabled: true},
    {id: 'youtube', enabled: false}
  ];
  for (const status of ['draft', 'scheduled', 'idea', 'archived', 'published']) {
    const load = async () => ({
      channels,
      posts: [{id: 'item', title: 'Eins', text: 'Zwei', status, channels: ['youtube', 'x', 'third']}]
    });
    const result = await readStudioSource({search: '?draft=item', canImport: () => true, load});
    assert.equal(result.channels, channels);
    if (['draft', 'scheduled'].includes(status)) {
      assert.deepEqual(result.source, {title: 'Eins', caption: 'Zwei', prompt: 'Eins\n\nZwei', selected: ['x']});
    } else assert.equal(result.source, undefined);
  }
});

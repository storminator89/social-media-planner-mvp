import test from 'node:test';
import assert from 'node:assert/strict';
import {previewTextStats, previewGallery, renderComposerPreview} from '../../public/composer-preview.js';
import {renderPostCover} from '../../public/planner-cover.js';

const image = (id, alt = 'Ein Motiv') => ({id, alt, type: 'image/png', url: '/api/planner/media/' + id});

test('preview limits count code points and ignore channels with independent or explicitly empty copy', () => {
  const post = {channels: ['instagram', 'x', 'facebook'], text: '🌳', variantTexts: {x: ''}};
  assert.deepEqual(previewTextStats(post, 'base'), {count: 1, limit: 2200});
  assert.deepEqual(previewTextStats(post, 'x'), {count: 0, limit: 280});
  post.variantTexts.instagram = 'Kurz';
  assert.equal(previewTextStats(post, 'base').limit, 20000);
  post.variantTexts.facebook = 'Text';
  assert.equal(previewTextStats(post, 'base').limit, null);
});

test('per-channel selection is clamped after removal without filling an empty gallery from the shared image', () => {
  const post = {channelMediaItems: {instagram: [image('x'), image('y')], facebook: []}};
  const options = {post, selectedMedia: image('shared'), channelPreviewIndex: {instagram: 5, facebook: 7}};
  assert.equal(previewGallery({...options, channelId: 'instagram'}).media.id, 'y');
  assert.equal(previewGallery({...options, channelId: 'facebook'}).media, undefined);
  assert.equal(previewGallery({...options, channelId: 'missing'}).media, undefined);
  assert.equal(
    previewGallery({...options, channelId: 'instagram', channelPreviewIndex: {instagram: -1}}).media.id,
    'x'
  );
});

test('typing and editing descriptions keep the decoded image and controls, while selection and channel changes replace them', () => {
  const fields = new Map();
  let frames = 0;
  function query(id) {
    if (!fields.has(id))
      fields.set(id, {
        dataset: {},
        classList: {toggle() {}},
        value: 'facebook',
        get innerHTML() {
          return this.markup;
        },
        set innerHTML(value) {
          this.markup = value;
          this.firstElementChild = {};
          if (id === '#preview-cover') frames++;
        }
      });
    return fields.get(id);
  }
  const first = image('one'),
    second = image('two');
  const images = {items: [first, second], index: 0};
  const post = {channels: ['facebook'], variantTexts: {}, text: 'Entwurf', mediaItems: images.items};
  const mediaSource = item => item?.url;
  const options = {
    post,
    query,
    images,
    selectedMedia: first,
    activeTextTarget: 'base',
    mediaSource,
    cover: (value, extra, playable) => renderPostCover(value, {mediaSource, extra, playable})
  };
  const render = () => {
    renderComposerPreview(options);
    return query('#preview-cover').innerHTML;
  };
  assert.match(render(), /media\/one/);
  for (let i = 0; i < 20; i++) {
    post.text += ' 🌳';
    render();
  }
  assert.equal(frames, 1);
  assert.equal(query('#preview-text').textContent, post.text);
  const decodedImage = {};
  const frame = query('#preview-cover').firstElementChild;
  frame.querySelector = selector => (selector === 'img.cover-image' ? decodedImage : null);
  first.alt = 'Ein Motiv mit <Zeichen> & Text';
  render();
  assert.equal(decodedImage.alt, first.alt);
  assert.equal(frames, 1);
  first.alt = '';
  render();
  assert.equal(decodedImage.alt, '');
  assert.equal(frames, 1);
  // A removed child invalidates the cache and requires a fully escaped rebuild.
  frame.querySelector = () => null;
  first.alt = 'Ein "Zitat"';
  assert.match(render(), /Ein &quot;Zitat&quot;/);
  assert.equal(frames, 2);
  options.selectedMedia = second;
  images.index = 1;
  assert.match(render(), /media\/two/);
  assert.equal(frames, 3);
  post.channelMediaItems = {facebook: images.items};
  options.channelPreviewIndex = {facebook: 1};
  assert.match(render(), /previous-channel-media/);
  assert.equal(frames, 4);
  post.channelMediaItems.facebook = [second];
  assert.doesNotMatch(render(), /carousel-navigation/);
  assert.equal(frames, 5);
  query('#preview-cover').firstElementChild = null;
  render();
  assert.equal(frames, 6);
  post.channelMediaItems.facebook = [];
  assert.equal(render(), '');
});

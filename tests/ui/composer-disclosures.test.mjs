import {bindComposerTiming} from '../../public/composer-inputs.js';
import {dateKey, zonedNow} from '../../public/model.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const html = readFileSync('public/index.html', 'utf8'),
  app = readFileSync('public/app.js', 'utf8');
test('one collapsed options group keeps text tools together below the primary editor', () => {
  const block = html.match(/<details id="composer-actions"[\s\S]*?<\/details>/)[0];
  assert.doesNotMatch(block, /<details[^>]*\bopen\b/);
  for (const id of ['choose-post-template', 'choose-saved-text', 'visual-mode', 'channel-review-items'])
    assert.ok(block.includes(`id="${id}"`));
  assert.ok(!block.includes('id="post-text"'));
  assert.ok(html.indexOf('id="post-text"') < html.indexOf('id="composer-actions"'));
});
test('timezone is a visible labelled field with its existing change handler', () => {
  assert.match(
    html,
    /<div id="schedule-timezone"[^>]*><label for="post-zone">Zeitzone<\/label><select id="post-zone"><\/select><\/div>/
  );
  const events = [];
  const fields = Object.fromEntries(['#post-zone', '#post-date', '#post-time'].map(id => [id, new EventTarget()]));
  bindComposerTiming({
    query: id => fields[id],
    timeChanged: () => events.push('time'),
    preview: () => events.push('preview')
  });
  fields['#post-zone'].value = 'Pacific/Auckland';
  fields['#post-zone'].dispatchEvent(new Event('change'));
  assert.equal(fields['#post-date'].min, dateKey(zonedNow('Pacific/Auckland')));
  assert.deepEqual(events, ['time', 'preview']);
  assert.doesNotMatch(app, /const zoneField=/);
});
test('video tools keep loss warning and remove action outside disclosure', () => {
  const markup = videoCard({name: 'Video', type: 'video/mp4', alt: ''}).innerHTML;
  const block = markup.match(/<details class="ui-disclosure composer-video-tools">[\s\S]*?<\/details>/)[0];
  for (const text of [
    'Original herunterladen',
    'preserve-video-original',
    'trim-video-start',
    '(ohne Ton)',
    'trim-video-tail'
  ])
    assert.ok(block.includes(text));
  assert.ok(!block.includes('data-action="remove-media"'));
  assert.match(
    markup,
    /<div class="video-file-name">[^]*?data-action="remove-media" aria-label="Video entfernen"[^]*?<\/div>\s*<div class="media-alt">/
  );
});

import {renderMediaPanel} from '../../public/composer-media-view.js';
function videoCard(selected) {
  const fields = {'#media-editor': {}, '#media-strip': {}, '#media-total': {}};
  renderMediaPanel({
    query: id => fields[id],
    images: {selected, length: 1},
    mediaSource: () => '/video',
    preservedOriginalLink: () => ''
  });
  return fields['#media-editor'];
}
test('saved video descriptions wrap as text and the backup status stays outside the action rows', () => {
  const media = videoCard({type: 'video/mp4', name: 'Reel.mp4', id: 'saved', alt: 'Eine Idee\n<Beispiel>'});
  assert.match(media.innerHTML, /<p id="media-alt"[^>]*>Eine Idee\n&lt;Beispiel&gt;<\/p>/);
  assert.equal(media.innerHTML.match(/class="video-tool-actions"/g).length, 2);
  assert.match(
    media.innerHTML,
    /data-action="preserve-video-original"[^]*?<\/div>\s*<div id="preserve-original-status"/
  );
  assert.match(media.innerHTML, /trim-video-start/);
});
test('new WebM keeps an editable description and only offers the supported trim action', () => {
  const media = videoCard({name: 'Test.webm', type: 'video/webm', alt: 'Text'});
  assert.match(media.innerHTML, /<textarea id="media-alt"[^>]*maxlength="2000"[^>]*>Text<\/textarea>/);
  assert.doesNotMatch(media.innerHTML, /trim-video-start/);
  assert.match(media.innerHTML, /trim-video-tail/);
});

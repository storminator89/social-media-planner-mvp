import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import test from 'node:test';
import {
  FACEBOOK_GRAPH_API_VERSION, FACEBOOK_PHOTO_MAX_BYTES, FacebookPublishError, publishFacebookPagePost,
} from '../../modules/meta/facebook-publish.mjs';

const pageId = '104830012039816';
const postId = `${pageId}_133785208712415`;
const token = 'example_page_token';
const owner = 'owner-one';
const graph = `https://graph.facebook.com/${FACEBOOK_GRAPH_API_VERSION}/${pageId}`;
const env = {
  TAKT_FACEBOOK_ENABLED: 'true',
  TAKT_FACEBOOK_OWNER_ID: owner,
  TAKT_FACEBOOK_PAGE_ID: pageId,
  TAKT_FACEBOOK_PAGE_ACCESS_TOKEN: token,
};
const photo = {
  bytes: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9lHGoAAAAASUVORK5CYII=', 'base64'),
  mimeType: 'image/png',
  filename: 'Möwe.png',
  altText: 'Eine Möwe am Strand',
};

function reply(url, body, status = 200) {
  const response = Response.json(body, {status});
  Object.defineProperty(response, 'url', {value: url});
  return response;
}

function harness(respond = request => reply(request.url, {id: postId})) {
  const calls = [];
  const publish = overrides => publishFacebookPagePost({
    env, owner, text: 'Ein neuer Beitrag',
    transport: request => {
      calls.push(request);
      return respond(request);
    },
    ...overrides,
  });
  return {calls, publish};
}

function checkError(code, status, outcome = 'rejected') {
  return error => {
    assert.ok(error instanceof FacebookPublishError);
    assert.deepEqual({code: error.code, status: error.status, outcome: error.outcome}, {code, status, outcome});
    assert.equal(error.message, code);
    assert.equal(error.cause, undefined);
    assert.equal(error.stack.includes(token), false);
    return true;
  };
}

const isUnconfirmed = checkError('FACEBOOK_PUBLICATION_UNCONFIRMED', 502, 'unconfirmed');

test('one text post to the configured Page feed without a URL token or scheduling fields', async () => {
  const {calls, publish} = harness();
  const text = 'Ein Beitrag 💡\nMit & und =';
  assert.deepEqual(await publish({text}), {provider: 'facebook', externalPostId: postId});
  assert.equal(calls.length, 1);
  const [request] = calls;
  assert.equal(request.url, `${graph}/feed`);
  assert.equal(request.method, 'POST');
  assert.equal(request.redirect, 'manual');
  assert.equal(request.credentials, 'omit');
  assert.equal(request.referrerPolicy, 'no-referrer');
  assert.equal(request.headers.get('authorization'), `Bearer ${token}`);
  assert.equal(request.headers.get('accept'), 'application/json');
  assert.equal(request.headers.get('cache-control'), 'no-store');
  assert.equal(request.headers.get('cookie'), null);
  assert.deepEqual([...await request.formData()], [['message', text], ['published', 'true']]);
});

test('one direct photo upload publishes the original bytes, caption and alt text', async () => {
  const {calls, publish} = harness(request => reply(request.url, {id: '159228819744986', post_id: postId}));
  assert.deepEqual(await publish({image: photo}), {provider: 'facebook', externalPostId: postId});
  assert.equal(calls.length, 1);
  const [request] = calls;
  assert.equal(request.url, `${graph}/photos`);
  assert.equal(request.method, 'POST');
  assert.equal(request.headers.get('authorization'), `Bearer ${token}`);
  assert.match(request.headers.get('content-type'), /^multipart\/form-data; boundary=/);
  const body = await request.formData();
  assert.deepEqual([...body.keys()].sort(), ['alt_text_custom', 'caption', 'published', 'source']);
  assert.equal(body.get('caption'), 'Ein neuer Beitrag');
  assert.equal(body.get('alt_text_custom'), photo.altText);
  assert.equal(body.get('published'), 'true');
  const file = body.get('source');
  assert.equal(file.name, photo.filename);
  assert.equal(file.type, photo.mimeType);
  assert.deepEqual(Buffer.from(await file.arrayBuffer()), photo.bytes);
});

test('image-only publication omits empty optional photo fields', async () => {
  const {calls, publish} = harness(request => reply(request.url, {id: '159228819744986', post_id: postId}));
  await publish({text: '', image: {...photo, altText: ''}});
  assert.deepEqual([...(await calls[0].formData()).keys()].sort(), ['published', 'source']);
});

test('accepts a pinned alternate Graph API version without changing the Graph origin', async () => {
  const {calls, publish} = harness();
  await publish({env: {...env, TAKT_META_GRAPH_API_VERSION: 'v25.0'}});
  await publish({env: {...env, TAKT_META_GRAPH_API_VERSION: 'v25.0'}, apiVersion: 'v26.0'});
  assert.deepEqual(calls.map(request => request.url), [
    `https://graph.facebook.com/v25.0/${pageId}/feed`,
    `https://graph.facebook.com/v26.0/${pageId}/feed`,
  ]);
});

test('adds the optional app secret proof to text and photo bodies', async () => {
  const {calls, publish} = harness(request => reply(request.url, {id: postId, post_id: postId}));
  const appSecret = 'test-secret-configured-server-side';
  const proof = createHmac('sha256', appSecret).update(token).digest('hex');
  await publish({appSecret});
  await publish({appSecret, image: photo});
  for (const request of calls) {
    assert.equal(new URL(request.url).search, '');
    const form = await request.formData();
    assert.equal(form.get('appsecret_proof'), proof);
    assert.equal(form.has('access_token'), false);
    assert.equal(form.has('app_secret'), false);
  }
});

test('disabled, unrelated owner or invalid provider configuration cannot call Graph', async () => {
  const {calls, publish} = harness();
  for (const enabled of [undefined, 'false', true]) {
    await assert.rejects(publish({env: {...env, TAKT_FACEBOOK_ENABLED: enabled}}), checkError('FACEBOOK_PUBLISH_DISABLED', 503));
  }
  for (const suppliedOwner of [undefined, '', 'owner-two']) {
    await assert.rejects(publish({owner: suppliedOwner}), checkError('FACEBOOK_OWNER_FORBIDDEN', 403));
  }
  for (const changes of [
    {TAKT_FACEBOOK_PAGE_ID: '../me'},
    {TAKT_FACEBOOK_PAGE_ID: Number(pageId)},
    {TAKT_FACEBOOK_PAGE_ID: ''},
    {TAKT_FACEBOOK_PAGE_ACCESS_TOKEN: undefined},
    {TAKT_FACEBOOK_PAGE_ACCESS_TOKEN: 'wrong\n authorization'},
    {TAKT_META_GRAPH_API_VERSION: 'https://other.example'},
    {TAKT_META_GRAPH_API_VERSION: 'v99.0'},
  ]) {
    await assert.rejects(publish({env: {...env, ...changes}}), checkError('FACEBOOK_CONFIGURATION_INVALID', 503));
  }
  await assert.rejects(publish({appSecret: 'invalid'}), checkError('FACEBOOK_CONFIGURATION_INVALID', 503));
  assert.equal(calls.length, 0);
});

test('missing or malformed captions and photos are rejected before sending', async () => {
  const {calls, publish} = harness();
  for (const text of ['', ' \t ', undefined, 'a'.repeat(20_001), 'bad\u0000text', '\ud800']) {
    await assert.rejects(publish({text}), checkError('FACEBOOK_PUBLISH_INPUT_INVALID', 422));
  }
  await assert.rejects(publish({image: [photo, photo]}), checkError('FACEBOOK_PUBLISH_INPUT_INVALID', 422));
  for (const image of [
    {...photo, mimeType: 'image/webp'}, {...photo, filename: 'folder/image.png'},
    {...photo, mimeType: 'image/jpeg'}, {...photo, altText: 'a'.repeat(2001)},
    {...photo, bytes: new Uint8Array(FACEBOOK_PHOTO_MAX_BYTES + 1)},
    {...photo, bytes: new Uint8Array()}, {url: 'https://other.example/file.png'},
  ]) {
    await assert.rejects(publish({image}), checkError('FACEBOOK_INVALID_PHOTO', 422));
  }
  assert.equal(calls.length, 0);
});

test('a provider-confirmed rejection exposes a stable code and does not retry', async () => {
  for (const [status, code, error, reportedStatus] of [
    [400, 190, 'FACEBOOK_RECONNECT_REQUIRED', 409],
    [403, 200, 'FACEBOOK_RECONNECT_REQUIRED', 409],
    [400, 324, 'FACEBOOK_CONTENT_REJECTED', 422],
    [429, 80001, 'FACEBOOK_RATE_LIMITED', 429],
  ]) {
    const {calls, publish} = harness(request => reply(request.url, {error: {code, message: token}}, status));
    await assert.rejects(publish(), checkError(error, reportedStatus));
    assert.equal(calls.length, 1);
  }
});

test('an uncertain send, redirect, provider failure or malformed receipt does not retry', async () => {
  for (const respond of [
    () => { throw new Error(token); },
    request => reply(request.url, {id: postId}, 302),
    request => reply(request.url, {id: postId}, 202),
    () => reply('https://other.example/receipt', {id: postId}),
    request => reply(request.url, {id: postId}, 500),
    request => reply(request.url, {error: {code: 2, is_transient: true}}, 400),
    request => reply(request.url, {id: postId, error: {code: 190}}),
    request => reply(request.url, {id: '90338_123456'}),
    request => reply(request.url, {id: '201010101'}),
    request => reply(request.url, {id: Number.MAX_SAFE_INTEGER}),
    request => reply(request.url, {id: postId, pad: 'x'.repeat(65_536)}),
  ]) {
    const {calls, publish} = harness(respond);
    await assert.rejects(publish(), isUnconfirmed);
    assert.equal(calls.length, 1);
  }
});

test('the photo ID alone cannot confirm a published Page post', async () => {
  const {calls, publish} = harness(request => reply(request.url, {id: '159228819744986'}));
  await assert.rejects(publish({image: photo}), isUnconfirmed);
  assert.equal(calls.length, 1);
});

test('a transport that never responds is aborted without resending the post', async () => {
  const {calls, publish} = harness(() => new Promise(() => {}));
  await assert.rejects(publish({timeoutMs: 40}), isUnconfirmed);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].signal.aborted, true);
});

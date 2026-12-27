import test from 'node:test';
import assert from 'node:assert/strict';
import {runInNewContext} from 'node:vm';
import {createBundle} from '../../scripts/build/bundle.mjs';
import * as publication from '../../modules/meta/publication-http.mjs';
import * as media from '../../modules/meta/publication-media.mjs';
import * as reviews from '../../modules/meta/publication-review.mjs';
import * as jobs from '../../modules/meta/publication-execution.mjs';

test('named exports preserve the Meta API and a single implementation in the Worker', async () => {
  const source = await createBundle('modules/meta/publication-http.mjs', (entry, reference) => {
    const media = reference('modules/meta/publication-media.mjs');
    const reviews = reference('modules/meta/publication-review.mjs');
    const jobs = reference('modules/meta/publication-execution.mjs');
    return '({api:' + entry + ',media:' + media + ',reviews:' + reviews + ',jobs:' + jobs + '})';
  });
  const context = runInNewContext(source, {
    TextEncoder,
    TextDecoder,
    URL,
    URLSearchParams,
    Request,
    Response,
    Headers
  });
  assert.deepEqual(Object.keys(context.api).sort(), Object.keys(publication).sort());
  for (const [name, api, bundled] of [
    ['handleMetaMedia', media, context.media],
    ['validateCompose', media, context.media],
    ['readMetaPublicationReceipt', reviews, context.reviews],
    ['prepareMetaPublicationReview', reviews, context.reviews],
    ['scheduleMetaPublicationReview', reviews, context.reviews],
    ['runScheduledPublicationAttempt', jobs, context.jobs]
  ]) {
    assert.equal(typeof api[name], 'function');
    assert.equal(publication[name], api[name]);
    assert.equal(context.api[name], bundled[name]);
  }
  assert.equal(context.api.META_MEDIA_PREFIX, publication.META_MEDIA_PREFIX);
  assert.equal(await context.api.handleMetaPublication(new Request('https://example.test/unrelated'), {}), null);
});

test('the scheduled Worker executes jobs without importing the public Meta router or review UI API', async () => {
  await createBundle('worker/schedules.mjs', (_entry, reference) => {
    assert.ok(reference('modules/meta/publication-execution.mjs'));
    for (const name of ['publication-http', 'publication-review']) {
      assert.throws(() => reference('modules/meta/' + name + '.mjs'), /outside this entry graph/);
    }
    return '';
  });
});

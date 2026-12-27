// Run the shipped Studio code with local storage, a fake AI transport and
// the browser's real decoder/encoder. No social endpoints are permitted.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {inspectEditorial} from './ai/editorial-browser.mjs';
import {R2TestAdapter} from './data/support.mjs';
import {encryptedRecord} from '../modules/ai/openai-account.mjs';

const png = execFileSync(process.env.SOCIAL_QA_FFMPEG || 'ffmpeg', [
  '-hide_banner',
  '-loglevel',
  'error',
  '-f',
  'lavfi',
  '-i',
  'color=c=olive:s=1024x1536',
  '-frames:v',
  '1',
  '-threads',
  '1',
  '-f',
  'image2pipe',
  '-vcodec',
  'png',
  'pipe:1'
]);
const story = {
  title: 'Die erste Szene',
  caption: 'Ein Blick ins Atelier',
  channelTexts: {facebook: 'Die Farben des Ateliers'},
  tags: ['Atelier'],
  scenes: [
    {heading: 'Tageslicht', text: 'Farbe mischen', seconds: 2},
    {heading: 'Druck', text: 'Papier auswählen', seconds: 1}
  ]
};
let outcome;
const images = [];
await inspectEditorial({
  allow: (method, url) =>
    method === 'POST' && ['/api/ai/generate', '/api/ai/image', '/api/planner/media'].includes(url),
  confirm: text => text.startsWith('Storyboard,'),
  fixture: {
    resultFor: () => outcome,
    async mediaTransport(req) {
      assert.equal(new URL(req.url).pathname, '/v1/images/generations');
      images.push(await req.json());
      return Response.json({data: [{b64_json: png.toString('base64')}]});
    }
  },
  async test({app, page, capture, origin, width}) {
    images.length = 0;
    app.env.BUCKET = new R2TestAdapter();
    const settings = await encryptedRecord(app.env, 'alice');
    const {profile} = app;
    profile.selected.image = 'gpt-image-2.6-flare';
    profile.choices.image = [profile.selected.image];
    await settings.save(profile);
    await page.goto(origin + '/studio.html');
    const node = id => page.locator('#' + id);
    await node('studio-tab-text').click();
    await node('studio-text-source').fill('Neues aus dem Atelier');
    outcome = {text: 'Aus der Werkstatt'};
    await node('studio-text-generate').click();
    await page.waitForFunction(() => document.querySelector('#studio-text-result').value === 'Aus der Werkstatt');
    await node('studio-accept').click();
    assert.equal(await node('studio-caption').inputValue(), outcome.text);
    await page.locator('#studio-channels input[value=facebook]').check();
    await node('story-model').selectOption(profile.choices.text[1]);
    await node('studio-prompt').fill('Schritte beim Siebdruck');
    outcome = story;
    await node('studio-generate').click();
    const tiles = page.locator('#studio-scene-list button');
    await tiles.nth(1).waitFor();
    assert.equal(app.calls.length, 2);
    assert.deepEqual(
      app.calls.map(c => c.model),
      profile.choices.text
    );
    assert.equal(await node('studio-title').inputValue(), story.title);
    assert.equal(await node('studio-caption').inputValue(), story.caption);
    assert.equal(await page.locator('#studio-channel-texts textarea').inputValue(), story.channelTexts.facebook);
    if (!(await node('studio-assets').evaluate(el => el.open)))
      await page.locator('#studio-assets summary').first().click();
    await node('studio-image-generate').click();
    await page.waitForFunction(() => !document.querySelector('#studio-image-generate').disabled);
    assert.match(await node('studio-notice').textContent(), /Mediathek gespeichert/);
    assert.equal(images.length, 1);
    assert.equal(images[0].model, profile.selected.image);
    assert.equal(images[0].size, '1024x1536');
    assert.equal(app.env.BUCKET.data.size, 1);
    assert.equal((await app.load()).posts.length, 0);
    await tiles.nth(1).click();
    assert.equal(await node('studio-image-name').textContent(), '');
    await tiles.first().click();
    assert.equal(await node('studio-image-name').textContent(), 'KI-Szene-1.png');
    await capture('studio-story', '#studio-short');

    // Bad output must leave the edited draft and the scene's file intact.
    await node('studio-scene-heading').fill('Eigene Bearbeitung');
    outcome = {...story, scenes: []};
    await node('studio-generate').click();
    await page.waitForFunction(() => !document.querySelector('#studio-generate').disabled);
    assert.equal(app.calls.length, 3);
    assert.equal(await node('studio-scene-heading').inputValue(), 'Eigene Bearbeitung');
    assert.equal(await node('studio-image-name').textContent(), 'KI-Szene-1.png');
    assert.equal(await tiles.count(), 2);

    if (width === 1440) {
      await node('studio-render').click();
      await node('studio-save').waitFor({timeout: 22000});
      assert.equal((await app.load()).posts.length, 0);
      await node('studio-save').click();
      await node('studio-open-draft').waitFor();
      const saved = await app.load();
      assert.equal(saved.posts.length, 1);
      assert.equal(saved.posts[0].stage, 'draft');
      assert.equal(saved.posts[0].variants[0].mediaIds.length, 1);
      assert.equal(app.env.BUCKET.data.size, 2);
    }
    console.log(
      width +
        ' px · text, model choice, storyboard, saved scene, rejected replacement' +
        (width === 1440 ? ', encoder and draft' : '')
    );
  }
});

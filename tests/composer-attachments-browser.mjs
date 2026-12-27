// A real file picker, image decoder and autosave. All HTTP is routed to the
// local Worker fixture. No planner post, upload or publishing call is allowed.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {inspectEditorial} from './ai/editorial-browser.mjs';

const png = execFileSync(
  process.env.SOCIAL_QA_FFMPEG || 'ffmpeg',
  [
    '-hide_banner',
    '-loglevel',
    'error',
    '-f',
    'lavfi',
    '-i',
    'nullsrc=s=1800x1350,geq=lum=random(1)*255:cb=random(2)*255:cr=random(3)*255',
    '-frames:v',
    '1',
    '-threads',
    '1',
    '-f',
    'image2pipe',
    '-vcodec',
    'png',
    'pipe:1'
  ],
  {maxBuffer: 10 * 1024 * 1024}
);
assert.ok(png.length > 2 * 1024 * 1024 && png.length < 8 * 1024 * 1024);
const checkpoint = (method, path) => method === 'PUT' && path.startsWith('/api/planner/workspaces/');

await inspectEditorial({
  widths: [390, 1440],
  allow: checkpoint,
  async test({page, origin, app, width}) {
    const changes = [];
    page.on('request', req => {
      if (req.method() !== 'GET') changes.push(req);
    });
    await page.goto(origin + '/#drafts');
    await page.locator('body[data-planner-view=drafts]').waitFor();
    await page.locator('.create-post').first().click();
    await page.locator('#composer[open]').waitFor();
    await page
      .locator('#media-files')
      .setInputFiles([{name: 'grosses-bild.png', mimeType: 'image/png', buffer: png}]);
    const alt = 'Blaues Bild mit "Pixeln" & Kontrast <hell>';
    const caption = 'Ein Entwurf mit Bild';
    const preview = page.locator('#preview-cover img');
    await preview.waitFor({state: 'attached'});
    const original = await preview.elementHandle();
    assert.equal(await page.locator('#media-files').evaluate(input => input.files.length), 0);

    const receipt = page.waitForResponse(response => {
      const req = response.request();
      return checkpoint(req.method(), new URL(req.url()).pathname) && req.postDataJSON().payload?.text === caption;
    });
    await page.locator('#media-alt').fill(alt);
    await page.locator('#post-text').pressSequentially(caption);
    const response = await receipt;
    assert.ok(response.ok());
    assert.equal(await preview.evaluate((el, node) => el === node, original), true, 'editor keeps the image node');
    assert.equal(await preview.getAttribute('alt'), alt);
    assert.equal(await page.locator('#media-editor img.media-thumbnail').getAttribute('alt'), alt);
    assert.equal(await page.locator('#preview-text').textContent(), caption);
    for (const req of changes) {
      assert.ok(checkpoint(req.method(), new URL(req.url()).pathname));
      assert.doesNotMatch(req.postData(), /base64|dataUrl|data:image/);
    }
    const {payload} = response.request().postDataJSON();
    assert.deepEqual(payload.mediaItems, [
      {kind: 'local_omitted', type: 'image/png', name: 'grosses-bild.png', alt}
    ]);
    assert.equal(app.calls.length, 0);
    console.log(width + ' px · local PNG, description, typing and metadata-only autosave passed');
  }
});

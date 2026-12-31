import assert from 'node:assert/strict';

// Native scrollbars and fractional scaling previously caused the viewport to
// resize on every frame when a longer selection toolbar replaced a short one.
async function stableViewport({page, locate, click}) {
  const sheet = locate('.gd-paper');
  await page.setViewportSize({width: 1024, height: 767});
  await page.waitForFunction(() => document.querySelector('.gd-viewer.gd-fitted')?.clientWidth < 700);
  // Use DOMRect on both sides. Chromium's protocol boundingBox computes
  // the bottom edge separately and can differ by 1/65536 of a CSS pixel.
  const bounds = () =>
    sheet.evaluate(el => {
      const {x, y, width, height} = el.getBoundingClientRect();
      return {x, y, width, height};
    });
  const box = await bounds();
  for (const [y, button] of [
    [0.845, '[data-font-size]'],
    [0.4, '[data-gd="crop"]']
  ]) {
    await page.mouse.click(box.x + box.width * 0.5, box.y + box.height * y);
    await locate(button).waitFor();
    const positions = await sheet.evaluate(async el => {
      const positions = new Set();
      for (let i = 0; i < 12; i++) {
        await new Promise(requestAnimationFrame);
        const {x, y, width, height} = el.getBoundingClientRect();
        positions.add(JSON.stringify({x, y, width, height}));
      }
      return [...positions];
    });
    assert.deepEqual(positions, [JSON.stringify(box)]);
    if (y > 0.8) {
      await locate('.gd-viewer').focus();
      await page.keyboard.press('Shift+F10');
      await locate('.gd-context [data-act="edit"]').waitFor();
      assert.deepEqual(await bounds(), box);
      await locate('.gd-context [data-arg="order"]').click();
      await locate('.gd-context [data-act="back"]').waitFor();
      await page.keyboard.press('ArrowLeft');
      await locate('.gd-context [data-act="edit"]').waitFor();
      await page.keyboard.press('Escape');
      assert.deepEqual(await bounds(), box);
      assert.equal(await locate('.gd-viewer').evaluate(el => document.activeElement === el), true);
      await locate('[data-tool-scroll="right"]').click();
      await page.waitForFunction(() => document.querySelector('.gd-toolbar').scrollLeft > 10);
    }
  }
  await click('zoom', 'in');
  await locate('.gd-viewer:not(.gd-fitted)').waitFor();
  assert.ok((await bounds()).width > box.width);
  await click('fit');
  await locate('.gd-viewer.gd-fitted').waitFor();
  assert.deepEqual(await bounds(), box);
  await page.setViewportSize({width: 1440, height: 940});
}

// Continue in the same authenticated browser. All writes land in the
// isolated planner fixture, including the transparent copy in the library.
export async function directEditing({page, wait, locate, click, read, shot}) {
  await page.setViewportSize({width: 1440, height: 940});
  await click('back');
  await click('section', 'templates');
  await click('favorite-template', 'weekend');
  await click('category', 'Favoriten');
  assert.equal(await page.locator('.gd-cards .gd-card').count(), 1);
  await click('preview-series', 'weekend');
  await wait('.gd-series-modal canvas[data-ready]');
  await locate('[data-slide="2"]').click();
  await shot('karussell');
  await click('use-pages');
  await wait('[data-quick="brand"]');
  assert.equal(await page.locator('[data-gd="page"]').count(), 3);
  await click('page', '2');
  assert.equal(await locate('[data-quick="folio"]').inputValue(), '03  /  03');
  await stableViewport({page, locate, click});
  await page.keyboard.press('Control+f');
  await locate('[data-find]').fill('COSTA');
  await locate('[data-replace]').fill('TRAUMZIEL');
  assert.equal(await locate('[data-find-count]').innerText(), '3 Treffer');
  await click('apply-replace');
  await click('page', '0');
  assert.equal(await locate('[data-quick="brand"]').inputValue(), 'TRAUMZIEL  /  REISETAGEBUCH');
  await shot('inhalte');
  await click('quick-type', 'title');
  await page.keyboard.press('Control+Home');
  await page.keyboard.press('Shift+ArrowRight');
  await page.keyboard.press('Shift+ArrowRight');
  await click('panel', 'fonts');
  await locate('[data-font-query]').fill('Lobster');
  await click('font', 'lobster');
  await page.waitForFunction(() =>
    document.querySelector('.gd-inline span')?.style.fontFamily.includes('Lobster')
  );
  await click('panel', 'effects');
  await click('effect', 'gradient');
  await click('bend', '100');
  await wait('[data-save=saved]');
  const word = (await read()).entry.data.pages[0].layers.find(l => l.id === 'title');
  assert.equal(word.bend, 100);
  assert.equal(word.marks[0].style.font, 'lobster');
  assert.equal(word.marks[0].to, 2);
  await click('add-page');
  await click('panel', 'photos');
  await click('mockup');
  await wait('.gd-mockup[data-ready="true"]');
  await click('mock-custom');
  await wait('.gd-scenes');
  assert.equal(await locate('[data-scene-input]').getAttribute('accept'), 'image/png,image/webp,image/jpeg');
  await page.keyboard.press('Escape');
  await locate('.gd-scenes').waitFor({state: 'detached'});
  await click('mock-scene', 'cup');
  await wait('.gd-mockup[data-ready="true"]');
  const scale = locate('[data-mock-slider="scale"]');
  await scale.fill('52');
  await locate('[data-mock-preview]').press('Shift+ArrowLeft');
  assert.equal(await locate('[data-gd="mock-center"]').isDisabled(), false);
  await click('mock-undo');
  assert.equal(await locate('[data-gd="mock-center"]').isDisabled(), true);
  assert.equal(await scale.inputValue(), '52');
  await page.keyboard.press('Escape');
  await locate('.gd-mockup').waitFor({state: 'detached'});
  await click('collage');
  await wait('[data-grid-preview][width]');
  await click('layout', 'mix');
  await shot('collage');
  await click('layout', 'quad');
  await click('pick-image', 'art:gelato');
  await click('apply-grid');
  await wait('[data-gd="collage"][data-value=edit]');
  await click('panel', 'photo');
  await wait('[data-filter=original][data-ready]');
  await click('filter', 'noir');
  await click('photo-tab', 'frame');
  await click('frame', 'arch');
  await click('crop');
  await click('turn', '90');
  await click('auto-crop');
  await page.keyboard.press('Escape');
  await wait('[data-gd=crop]');
  await wait('[data-save=saved]');
  const current = async () => (await read()).entry.data.pages[1].layers[0];
  const photo = await current();
  assert.equal(photo.grid.layout, 'quad');
  assert.equal(photo.frame, 'arch');
  assert.equal(photo.filter, 'noir');
  assert.equal(photo.tilt ?? 0, 0);
  await click('crop');
  await click('flip-y');
  await click('finish-crop');
  await wait('[data-save=saved]');
  assert.equal((await current()).flipY, true);
  await click('undo');
  await click('photo-tab', 'filter');
  await click('filter', 'original');
  await wait('[data-save=saved]');
  await click('perspective');
  await wait('[data-projected]');
  await click('project-look', 'mug');
  await locate('[data-pin="0"]').press('Shift+ArrowRight');
  await click('project-apply');
  await wait('[data-save=saved]');
  const warped = await current();
  assert.equal(warped.projection.corners[0], 100);
  assert.equal(warped.projection.curve, 12);
  assert.equal(warped.frame, 'arch');
  await click('undo');
  await wait('[data-save=saved]');
  assert.equal((await current()).projection, undefined);
  const originalCount = (await read()).entry.data.pages.length;
  await click('recolor');
  await wait('[data-hue-preview]');
  await locate('[data-hue-field="from"]').fill('#dc2b53');
  await locate('[data-hue-field="to"]').fill('10a18f');
  await click('hue-view', 'mask');
  await click('hue-view', 'page');
  await click('hue-copy');
  await wait('[data-save=saved]');
  const variants = (await read()).entry.data.pages;
  assert.equal(variants.length, originalCount + 1);
  const swapped = variants[2].layers[0];
  assert.equal(variants[1].layers[0].recolor, undefined);
  assert.equal(swapped.recolor.spots[0].to, '#10a18f');
  assert.equal(swapped.source, 'art:gelato');
  assert.equal(swapped.frame, 'arch');
  await click('undo');
  await wait('[data-save=saved]');
  assert.equal((await read()).entry.data.pages.length, originalCount);
  await click('retouch');
  await wait('[data-rt-mask]');
  await click('retouch-mode', 'tint');
  await click('tint-swatch', '#2353ee');
  assert.equal(
    await locate('[data-gd=tint-swatch][aria-pressed=true]').evaluate(
      el => getComputedStyle(el).backgroundColor
    ),
    'rgb(35, 83, 238)'
  );
  await locate('[data-rt-mask]').click();
  await wait('[data-gd=retouch-apply]:enabled');
  await click('retouch-undo');
  assert.equal(await locate('[data-gd=retouch-apply]').isDisabled(), true);
  await click('retouch-redo');
  await page.keyboard.press('Control+z');
  await wait('[data-gd=retouch-redo]:enabled');
  await page.keyboard.press('Control+Shift+z');
  await wait('[data-gd=retouch-apply]:enabled');
  await click('retouch-compare');
  assert.ok(await locate('[aria-label="Originalfoto"]').isVisible());
  await click('retouch-compare');
  await click('retouch-apply');
  await locate('.gd-rt').waitFor({state: 'detached'});
  await wait('[data-save=saved]');
  assert.match((await current()).source, /^media:/);
  assert.equal((await current()).frame, 'arch');
  await click('undo');
  await wait('[data-save=saved]');
  assert.equal((await current()).source, 'art:gelato');
  await click('cutout');
  await wait('.gd-matte-paper canvas');
  await shot('freistellen');
  const transparent = () =>
    locate('.gd-matte-paper canvas').evaluate(c => c.getContext('2d').getImageData(1, 1, 1, 1).data[3]);
  assert.equal(await transparent(), 0);
  await click('tool', 'restore');
  await locate('.gd-matte-paper canvas').click({position: {x: 3, y: 3}});
  await page.waitForFunction(
    () =>
      document.querySelector('.gd-matte-paper canvas').getContext('2d').getImageData(1, 1, 1, 1).data[3] ===
      255
  );
  await click('undo-matte');
  await click('apply-cutout');
  await locate('.gd-matte').waitFor({state: 'detached'});
  await wait('[data-save=saved]');
  const saved = await current();
  assert.match(saved.source, /^media:/);
  assert.equal(saved.frame, 'arch');
  assert.equal(saved.flipY ?? false, false);
  await click('undo');
  await wait('[data-save=saved]');
  assert.equal((await current()).source, 'art:gelato');
  await click('photo-tab', 'effects');
  await click('photo-preset', 'shadow:soft');
  await click('photo-preset', 'duo:sour');
  await click('reverse-duo');
  await click('photo-preset', 'shade:south');
  await wait('[data-save=saved]');
  const effects = await current();
  assert.equal(effects.frame, 'arch');
  assert.equal(effects.shadowStyle, 'soft');
  assert.equal(effects.duoHigh, '#102851');
  assert.equal(effects.shadeAngle, 90);
  await click('undo');
  await wait('[data-save=saved]');
  assert.equal((await current()).shadeColor, undefined);
  await click('panel', 'text');
  await click('add-type', 'body');
  const inline = locate('.gd-inline');
  const initial = await inline.boundingBox();
  await page.keyboard.type('Erster');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Zweiter');
  assert.ok((await inline.boundingBox()).height > initial.height * 1.5);
  await page.keyboard.press('Control+z');
  await page.keyboard.press('Control+Shift+z');
  await page.keyboard.type('!');
  assert.equal(await inline.textContent(), 'Erster\nZweiter!');
  await page.keyboard.press('Control+Enter');
  await wait('[data-save=saved]');
  await click('panel', 'layers');
  const stack = async () => (await read()).entry.data.pages[1].layers;
  const before = await stack();
  await click('new-layer');
  await click('add-layer', 'blank');
  await click('rename-layer');
  const label = locate('dialog [name=label]');
  await label.fill('Eigenes Logo');
  await label.press('Enter');
  await click('order', 'down');
  await wait('[data-save=saved]');
  const blank = (await stack()).at(-2);
  assert.equal(blank.type, 'blank');
  assert.equal(blank.label, 'Eigenes Logo');
  await click('fill-layer', 'photo');
  await click('use-image', 'art:burger');
  await wait('.gd-layer-panel');
  await wait('[data-save=saved]');
  const after = await stack();
  assert.equal(after.at(-2).id, blank.id);
  assert.equal(after.at(-2).source, 'art:burger');
  assert.equal(after.at(-2).label, blank.label);
  assert.deepEqual(
    after.filter(l => l.id !== blank.id),
    before
  );
  await click('undo');
  await wait('[data-save=saved]');
  assert.deepEqual((await stack()).at(-2), blank);
  console.log('Carousel, rich text, collage, frame, crop, cutout, layers, favorites and undo passed.');
}

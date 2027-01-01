// TAKT_TEST_DESIGNER=1 node tests/domain-browser.mjs
// A browser test through the signed-in production Worker on local TLS only.
import assert from 'node:assert/strict';
import {readFileSync, mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {assertPanoramaEdges} from './panorama-browser.mjs';
import {directEditing} from './direct-browser.mjs';
import {inspectComposerOriginal} from '../../public/composer-original-profile.js';

export const testDesignAssets = {
  async fetch(request) {
    assert.equal(request.redirect, 'manual');
    const path = new URL(request.url).pathname;
    if (!/^\/(?:art|fonts)\/[a-z0-9-]+\.(?:webp|woff2?)$/.test(path))
      return new Response(null, {status: 404});
    return new Response(readFileSync(new URL('../../public/designer/assets' + path, import.meta.url)));
  }
};
export async function designerBrowser(context, origin, shots) {
  const page = await context.newPage();
  const during = new Set();
  page.on('response', response => {
    const url = new URL(response.url());
    if (url.pathname.startsWith('/designer/') || url.pathname.startsWith('/api/planner/designs')) {
      if (!response.ok()) during.add(response.status() + ' ' + url.pathname);
      if (url.origin !== origin) during.add('Third party ' + url.host);
    }
  });
  const locate = selector => page.locator(selector).first();
  const el = (key, val) => locate('[data-gd="' + key + '"]' + (val ? '[data-value="' + val + '"]' : ''));
  const click = (key, val) => el(key, val).click();
  const wait = selector => locate(selector).waitFor({state: 'visible'});
  const field = name => locate('[data-offer="' + name + '"]');
  const dialogGone = () => locate('#takt-designer').waitFor({state: 'detached'});
  async function shot(label) {
    await page.evaluate(async () => {
      await document.fonts.ready;
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    });
    if (!shots) return;
    mkdirSync(shots, {recursive: true});
    await page.screenshot({
      path: join(shots, 'designer-' + label + '.jpg'),
      quality: 92,
      animations: 'disabled'
    });
  }
  async function launch() {
    await page.goto(origin + '/#designer');
    await wait('#takt-designer .gd-card canvas[data-ready]');
    await page.waitForFunction(() =>
      [...document.querySelectorAll('.gd-card canvas')].slice(0, 6).every(c => c.dataset.ready)
    );
  }
  try {
    await page.goto(origin + '/#designer?motiv=sailday&format=instagram-story');
    await wait('[data-save=new]');
    assert.match(await el('format').getAttribute('aria-label'), /1080\s*×\s*1920/);
    await click('back');
    await wait('[data-gd="template"] canvas[data-ready]');
    await click('close');
    await dialogGone();
    await launch();
    await shot('vorlagen');
    await click('category', 'Fotografie');
    await wait('.gd-card[data-value="foto-wochenkorb"] canvas[data-ready]');
    await click('preview-series', 'foto-wochenkorb');
    assert.equal(await page.locator('.gd-slide').count(), 4);
    await locate('.gd-series-modal [data-gd=dismiss]').click();
    await click('try-photo');
    await locate('[data-art-choice="art:kaffeezeit"]').click();
    await wait('.gd-card[data-value="foto-bauatelier"] canvas[data-ready]');
    assert.equal(await page.locator('.gd-card[data-gd=template]').count(), 9);
    assert.equal(await el('template', 'foto-wochenkorb').count(), 0);
    await click('try-writing');
    await locate('[data-trial-text=title]').fill('Kaffee für zwei');
    await click('try-anchor');
    await locate('.gd-focus-photo').press('Shift+ArrowUp');
    await click('set-anchor');
    await wait('[data-gd=try-anchor][data-active=true]');
    assert.equal(await locate('[data-trial-text=title]').inputValue(), 'Kaffee für zwei');
    await click('undo-photo');
    await click('topic-view', 'art');
    assert.equal(await page.locator('[data-gd=topic-art]').count(), 12);
    await click('category', 'Illustrationen');
    await wait('.gd-card[data-value="motiv-catvinyl"] canvas[data-ready]');
    await locate('.gd-topic-bar [data-illustration-topic]').selectOption('travel');
    await wait('.gd-card[data-value="motiv-sailday"] canvas[data-ready]');
    await click('topic-view', 'art');
    await wait('[data-gd="open-drawing"][data-value="sailday"] canvas[data-ready]');
    assert.equal(await page.locator('[data-gd="open-drawing"]').count(), 9);
    await shot('vektormotive');
    await click('open-drawing', 'sailday');
    await wait('.gd-ink-grid [data-gd=apply-inks] canvas[data-ready]');
    await wait('[data-save=new]');
    await click('back');
    await wait('[data-gd="open-drawing"][data-value="sailday"] canvas[data-ready]');
    await click('topic-view', 'clips');
    await wait('.gd-card[data-value="motiv-sailday"] canvas[data-ready]');
    assert.equal(await page.locator('[data-gd=clip-preview]').count(), 9);
    await click('clip-preview', 'motiv-sailday');
    await wait('[data-gd=clip-preview][aria-pressed=true]');
    await click('template', 'motiv-sailday');
    await wait('[data-save=new]');
    await click('animate');
    await wait('[data-movie][data-ready]');
    await wait('[data-gd=motion-look][data-value=illustration][aria-pressed=true]');
    await shot('motivanimation');
    await locate('.gd-motion [data-gd=dismiss]').click();
    await click('back');
    await wait('[data-gd=topic-view][data-value=clips][aria-pressed=true]');
    await click('topic-view', 'design');
    await click('template', 'motiv-sailday');
    await wait('[data-save=new]');
    await click('switch-subject');
    await wait('.gd-subject-switch[data-ready]');
    assert.equal(await page.locator('.gd-subject-switch .gd-switch-choice').count(), 200);
    await locate('.gd-subject-switch [name=layout-type]').selectOption('Musik & Nachtleben');
    await locate('.gd-switch-filter input').fill('Katze');
    await click('switch-to', 'subject-catvinyl');
    await wait('.gd-subject-switch[data-ready] canvas[aria-label^="Katze mit Schallplatte"]');
    await shot('motivwechsel');
    await click('switch-photo');
    await wait('.gd-series-picker');
    await locate('.gd-series-picker [type=search]').fill('Gipfelnacht');
    await locate('.gd-series-picker [data-art-choice="art:campvista"]').click();
    await wait('.gd-subject-switch[data-ready] canvas[aria-label^="Foto"]');
    await locate('[name=switch-frame]').selectOption('postage');
    await wait('.gd-subject-switch[data-ready] canvas[aria-label^="Foto"]');
    assert.equal(await locate('[name=switch-frame]').inputValue(), 'postage');
    await click('switch-view', 'before');
    await wait('.gd-subject-switch[data-ready] canvas[aria-label^="Original"]');
    assert.ok(await el('switch-use').isDisabled());
    await locate('.gd-subject-switch [data-gd=dismiss]').click();
    await locate('.gd-subject-switch').waitFor({state: 'detached'});
    assert.equal(await locate('[data-quick="title"]').inputValue(), 'Wind voraus');
    await click('series');
    await click('batch-sample');
    await wait('[data-series-theme=travel] canvas[data-ready]');
    assert.equal(await page.locator('[data-series-theme]').count(), 24);
    const themeSize = page.viewportSize();
    await page.setViewportSize({width: 320, height: 569});
    const tiles = page.locator('[data-series-theme]');
    assert.ok(
      await tiles.evaluateAll(nodes =>
        nodes.every(
          tile => tile.scrollHeight <= tile.clientHeight + 1 && tile.scrollWidth <= tile.clientWidth + 1
        )
      )
    );
    await page.setViewportSize(themeSize);
    await locate('[data-series-theme=travel]').click();
    await wait('[data-gd=batch-create]:enabled');
    assert.equal(await page.locator('.gd-batch-thumbs canvas').count(), 9);
    await click('batch-back');
    await locate('[data-batch-paste]').fill(
      'Titel;Motiv\nAn Bord;Segelboot\nIm Laden;Avocado\nMusik;Katze mit Schallplatte'
    );
    await click('batch-read');
    await wait('[data-gd=batch-create]:enabled');
    assert.equal(await page.locator('.gd-batch-thumbs canvas').count(), 3);
    await click('batch-view', '1');
    const chosenArt = locate('[data-bind-id="@picture"] small');
    assert.equal(await chosenArt.innerText(), 'Avocado');
    await click('batch-image', '@picture');
    await click('set-art-mode', 'drawing');
    const searchArt = locate('.gd-series-picker [type=search]');
    const beforeSearch = await searchArt.boundingBox();
    await searchArt.fill('Orangenkiste');
    await wait('[data-art-choice="subject-citrusbox"] canvas[data-ready]');
    assert.deepEqual(await searchArt.boundingBox(), beforeSearch);
    await locate('[data-art-choice="subject-citrusbox"]').click();
    await wait('[data-gd=batch-create]:enabled');
    assert.equal(await chosenArt.innerText(), 'Orangenkiste');
    await click('batch-view', '2');
    assert.equal(await chosenArt.innerText(), 'Katze mit Schallplatte');
    await locate('.gd-batch [data-gd=dismiss]').click();
    await locate('.gd-batch').waitFor({state: 'detached'});
    await wait('[data-save=new]');
    assert.equal(await locate('[data-quick="title"]').inputValue(), 'Wind voraus');
    await click('print-inks');
    await wait('.gd-ink-grid canvas[data-ready]');
    assert.equal(await page.locator('.gd-ink-tile').count(), 17);
    const swatches = () =>
      page.locator('.gd-ink-editor [data-piece-color]').evaluateAll(list => list.map(el => el.value));
    const originalInks = await swatches();
    await locate('[data-gd=apply-inks][data-value=port].gd-ink-tile').hover();
    await page.mouse.move(0, 0);
    assert.deepEqual(await swatches(), originalInks);
    assert.equal(await locate('.gd-float').isVisible(), false);
    await wait('[data-save=new]');
    await shot('motivfarben');
    await click('panel', 'quick');
    await click('back');
    await click('section', 'templates');
    await click('category', 'Themen');
    await wait('.gd-topic-tile img');
    await click('topic', 'food');
    await wait('.gd-card[data-value="thema-ramen"] canvas[data-ready]');
    await click('topic-view', 'art');
    await wait('.gd-card[data-value="ramenrush"] canvas[data-ready]');
    await click('topic-view', 'design');
    await click('category', 'Freistil');
    await wait('.gd-card[data-value="freistil-sprung"] canvas[data-ready]');
    await click('template', 'freistil-wau');
    await wait('[data-save=new]');
    await click('panel', 'shapes');
    await click('browse-elements', 'Freistil');
    await wait('[data-gd=use-element][data-value=free-vacation] canvas[data-ready]');
    await shot('freistil');
    await click('back');
    await click('section', 'templates');
    await click('category', 'Edition');
    await wait('.gd-card[data-value="edition-peach"] canvas[data-ready]');
    await wait('.gd-card[data-value="edition-bloom"] canvas[data-ready]');
    await shot('edition');
    await click('preview-series', 'edition-week');
    await page.waitForFunction(() => document.querySelectorAll('.gd-slide canvas[data-ready]').length === 4);
    await shot('edition-wochenpost');
    await locate('.gd-series-modal .gd-pop-foot [data-gd=dismiss]').click();
    await locate('.gd-series-modal').waitFor({state: 'detached'});
    await click('template', 'edition-peach');
    await wait('[data-save=new]');
    assert.equal(await field('price').inputValue(), '2,49 €');
    assert.equal(await field('old').inputValue(), '3,49 €');
    await click('back');
    await click('section', 'templates');
    await click('category', 'Alle');
    await click('brief');
    const proof = async () => wait('.gd-brief-dialog[data-ready=true]');
    await proof();
    await click('brief-example', '0');
    await proof();
    assert.equal(await page.locator('.gd-brief-grid canvas[data-ready]').count(), 6);
    await shot('aus-text');
    await click('brief-example', '2');
    await proof();
    assert.equal(await page.locator('.gd-brief-pages button').count(), 4);
    await locate('[name=brief-copy]').fill('Kaffee & Kuchen\nAb 15 Uhr\n---\nSommerfest\nAb 18 Uhr');
    await proof();
    assert.equal(await page.locator('.gd-brief-pages button').count(), 2);
    await click('brief-at', '0');
    await proof();
    await page.setViewportSize({width: 320, height: 570});
    await click('brief-layout', 'focus');
    await proof();
    assert.equal(
      await page
        .locator('.gd-brief-dialog,.gd-brief-body,.gd-brief-proofs,.gd-brief-format,.gd-brief-grid')
        .evaluateAll(nodes => nodes.some(node => node.scrollWidth > node.clientWidth + 1)),
      false
    );
    await click('brief-preview');
    await wait('.gd-brief-proof[open]');
    await page.keyboard.press('ArrowRight');
    assert.equal(await locate('.gd-brief-proof .gd-brief-pager b').textContent(), '2 / 2');
    await page.keyboard.press('Escape');
    await locate('.gd-brief-proof').waitFor({state: 'detached'});
    await page.keyboard.press('Escape');
    await wait('.gd-brief-dialog .gd-confirm');
    await page.keyboard.press('Escape');
    await locate('.gd-brief-dialog .gd-confirm').waitFor({state: 'detached'});
    assert.match(await locate('[name=brief-copy]').inputValue(), /Sommerfest/);
    await page.keyboard.press('Escape');
    await click('confirm');
    await locate('.gd-brief-dialog').waitFor({state: 'detached'});
    await page.setViewportSize({width: 1440, height: 940});
    const loaded = await page.evaluate(async () => {
      const {designFonts} = await import('/workflows/design-model.mjs');
      const {loadDesignFonts} = await import('/designer/render.js');
      await loadDesignFonts(Object.keys(designFonts));
      return Object.keys(designFonts).length;
    });
    assert.ok(loaded >= 62);
    await click('category', 'Saison');
    await page.waitForFunction(() =>
      [...document.querySelectorAll('.gd-cards canvas')].slice(0, 4).every(c => c.dataset.ready)
    );
    await shot('saison');
    const originalSize = page.viewportSize();
    await click('season', 'blackfriday');
    await page.waitForFunction(() =>
      [...document.querySelectorAll('.gd-card canvas')].slice(0, 5).every(c => c.dataset.ready)
    );
    assert.equal(await page.locator('.gd-cards .gd-card').count(), 5);
    await shot('aktionstage');
    await page.setViewportSize({width: 390, height: 844});
    const seasonSelect = locate('.gd-season-picker select');
    assert.equal(await seasonSelect.inputValue(), 'blackfriday');
    await seasonSelect.selectOption('school');
    await wait('.gd-card[data-value="school-offer"] canvas[data-ready]');
    assert.equal(await page.locator('.gd-cards .gd-card').count(), 5);
    assert.ok(await locate('.gd-home-scroll').evaluate(el => el.scrollWidth <= el.clientWidth + 1));
    await shot('themen-mobil');
    await page.setViewportSize(originalSize);
    assert.equal(await el('season', 'school').getAttribute('aria-pressed'), 'true');
    await click('template', 'school-offer');
    await click('series');
    await locate('[data-batch-file]').setInputFiles(
      new URL('../../docs/vorlagen/Takt-Aktionspreise.xlsx', import.meta.url).pathname
    );
    await click('load-sheet', '5');
    await wait('[data-gd=batch-create]:enabled');
    assert.equal(await page.locator('.gd-batch-thumbs canvas').count(), 4);
    await click('batch-view', '1');
    assert.equal(await locate('[data-bind-id=item0-name] small').innerText(), 'Buntstifte');
    await shot('serie');
    await click('batch-tab', 'rows');
    await click('batch-edit', '1');
    await locate('[data-cell-number="1"]').fill('2,59');
    await wait('[data-gd=batch-create]:enabled');
    await click('batch-create');
    await wait('.gd-page[data-value="3"]');
    await click('page', '1');
    assert.equal(await field('price').inputValue(), '2,59 €');
    await click('export');
    await click('pdf-export');
    await wait('.gd-paper-dialog canvas[data-ready]');
    await click('paper-tab', 'print');
    await locate('.gd-paper-dialog [name=count]').selectOption('4');
    await locate('.gd-paper-dialog [name=marks]').check();
    await wait('.gd-paper-dialog canvas[data-ready]');
    assert.match(await locate('[data-paper-details]').innerText(), /94 × 117,5 mm/);
    const [sheet] = await Promise.all([page.waitForEvent('download', {timeout: 60000}), click('paper-save')]);
    assert.match(sheet.suggestedFilename(), /\.pdf$/);
    const paperBytes = readFileSync(await sheet.path());
    assert.equal(paperBytes.subarray(0, 8).toString(), '%PDF-1.4');
    assert.ok(paperBytes.includes(Buffer.from('/Type /Pages /Count 1 ')));
    await locate('.gd-paper-dialog .gd-pop-foot [data-gd=dismiss]').click();
    await locate('.gd-paper-dialog').waitFor({state: 'detached'});
    await locate('.gd-output [name=scope]').selectOption('one');
    await click('save-master');
    await wait('.gd-master .gd-batch-frame canvas[data-ready]');
    await locate('[data-master-name]').fill('Mein Schulstart');
    await locate('[data-enable="0"]').check();
    await locate('[data-field-name="0"]').fill('Filiale');
    await click('master-apply');
    await locate('.gd-master').waitFor({state: 'detached'});
    await click('back');
    await click('section', 'templates');
    await click('category', 'Eigene');
    await wait('.gd-master-card canvas[data-ready]');
    await click('use-master');
    await wait('.gd-master .gd-batch-frame canvas[data-ready]');
    assert.equal(await locate('.gd-master-text > span').innerText(), 'Filiale');
    await locate('[data-master-value="0"]').fill('Laden am See');
    await click('master-apply');
    await wait('[data-save=saved]');
    assert.equal(await locate('[data-filename]').inputValue(), 'Mein Schulstart');
    assert.equal(await field('price').inputValue(), '2,59 €');
    await click('panel', 'guides');
    await click('guide-pattern', '3');
    await wait('.gd-rulers [data-guide-mark=x333333]');
    await wait('[data-save=saved]');
    await click('undo');
    await locate('.gd-rulers [data-guide-mark=x333333]').waitFor({state: 'detached'});
    await wait('[data-save=saved]');
    await click('animate');
    await wait('[data-movie][data-ready]');
    await click('motion-theme', 'school');
    assert.equal(await locate('[data-overlay]').inputValue(), 'notes');
    await locate('[data-theme-select]').selectOption('valentine');
    assert.equal(await locate('[data-overlay]').inputValue(), 'hearts');
    await click('motion-look', 'burst');
    assert.equal(await locate('[data-overlay]').inputValue(), 'none');
    await locate('[data-frames]').focus();
    await page.keyboard.press('Home');
    await click('motion-tab', 'layer');
    const chosenMotionTarget = await locate('[data-target]').inputValue();
    await click('motion-timing');
    await wait('.gd-tracks [data-scale] span');
    await click('time-arrange');
    await wait('.gd-tracks .gd-track-line.is-current');
    await click('time-keys');
    await wait('[data-key-image]');
    await locate('[data-key-presets]').selectOption('pulse');
    await click('key-loop');
    await click('key-use');
    await wait('.gd-track-line.is-current .gd-track-diamonds i');
    await click('time-undo');
    assert.equal(await page.locator('.gd-track-line.is-current .gd-track-diamonds i').count(), 0);
    const activeHandle = locate('.gd-tracks .is-current [data-grip=start]');
    const clipStart = Number(await locate('[data-time-key=start]').inputValue());
    await activeHandle.press('ArrowRight');
    assert.ok(Number(await locate('[data-time-key=start]').inputValue()) > clipStart);
    await click('time-undo');
    assert.equal(Number(await locate('[data-time-key=start]').inputValue()), clipStart);
    await click('time-undo');
    await click('motion-timing');
    await locate('[data-target]').selectOption(chosenMotionTarget);
    await click('motion-path');
    await wait('[data-travel-board]');
    await click('travel-recipe', 'arc');
    await click('travel-clear');
    assert.equal(await el('travel-use').isEnabled(), false);
    await click('travel-undo');
    await locate('.gd-travel-position summary').click();
    assert.equal(await locate('[data-node]').locator('option').count(), 3);
    await locate('[data-node]').selectOption('1');
    await locate('[data-point=x]').fill('60.1');
    await locate('[data-point=x]').press('Tab');
    await click('travel-use');
    await locate('.gd-travel').waitFor({state: 'detached'});
    await click('motion-tab', 'page');
    await click('motion-to-video');
    if (await el('motion-download').isEnabled()) {
      const [clip] = await Promise.all([
        page.waitForEvent('download', {timeout: 90000}),
        click('motion-download')
      ]);
      const extension = clip.suggestedFilename().split('.').pop();
      assert.ok(['mp4', 'webm'].includes(extension));
      const info = inspectComposerOriginal(readFileSync(await clip.path()), 'video/' + extension);
      assert.ok(info.width > 0 && info.height > 0);
    }
    await click('motion-tab', 'page');
    await click('motion-apply');
    await wait('[data-save=saved]');
    await click('animate');
    await wait('[data-movie][data-ready]');
    assert.equal(await locate('[data-frames]').inputValue(), '25');
    assert.equal(await el('motion-look', 'burst').getAttribute('aria-pressed'), 'true');
    await click('motion-tab', 'layer');
    await locate('[data-target]').selectOption(chosenMotionTarget);
    assert.equal(await el('motion-path').innerText(), 'Pfad bearbeiten');
    await click('motion-path');
    await locate('.gd-travel-position summary').click();
    await locate('[data-node]').selectOption('1');
    assert.equal(await locate('[data-point=x]').inputValue(), '60.1');
    await locate('.gd-travel [data-gd=dismiss]').click();
    await locate('.gd-travel').waitFor({state: 'detached'});
    await locate('.gd-motion [data-gd=dismiss]').click();
    await locate('.gd-motion').waitFor({state: 'detached'});
    await click('undo');
    await wait('[data-save=saved]');
    await click('panel', 'layers');
    await click('layer', 'item0-price');
    await page.keyboard.press('Control+k');
    await wait('[data-command-input]');
    await locate('[data-command-input]').fill('Textpfad');
    await locate('[data-command-input]').press('Enter');
    await locate('.gd-commands').waitFor({state: 'detached'});
    await wait('[data-letters][data-ready]');
    await click('letter-preset', 'swell');
    await click('letter-clear');
    assert.equal(await el('letter-use').isEnabled(), false);
    await click('letter-undo');
    await locate('[data-letter-value]').fill('1,95 €');
    await click('letter-view', 'page');
    await wait('[data-letters][data-mode=page]');
    await click('letter-use');
    await locate('.gd-letters').waitFor({state: 'detached'});
    await wait('[data-save=saved]');
    await click('text-path');
    await wait('[data-letters][data-ready]');
    assert.equal(await el('letter-preset', 'swell').getAttribute('aria-pressed'), 'true');
    assert.equal(await locate('[data-letter-value]').inputValue(), '1,95 €');
    await locate('.gd-letters [data-gd=dismiss]').click();
    await locate('.gd-letters').waitFor({state: 'detached'});
    await click('undo');
    await wait('[data-save=saved]');
    await click('back');
    await click('section', 'templates');
    await click('category', 'Saison');
    await click('season', 'carnival');
    assert.equal(await page.locator('.gd-cards .gd-card').count(), 5);
    await click('template', 'offers-carnival-4');
    const originalDeal = await field('price').inputValue();
    await click('versions');
    await wait('.gd-versions[data-ready=true]');
    await click('ver-keep');
    await locate('.gd-ver-name input').fill('Freigabe Karneval');
    await locate('.gd-ver-name [type=submit]').click();
    await page.locator('.gd-ver-item').filter({hasText: 'Freigabe Karneval'}).waitFor({state: 'visible'});
    await locate('.gd-versions [data-gd=dismiss]').click();
    await locate('.gd-versions').waitFor({state: 'detached'});
    await click('switch-layout');
    await wait('.gd-layout-switch[data-ready]');
    await click('switch-to', 'catalog-summer');
    await wait('.gd-layout-switch[data-ready]');
    await wait('.gd-switch-choice[aria-pressed=true] canvas[data-ready]');
    await click('switch-view', 'before');
    await wait('.gd-layout-switch[data-ready]');
    assert.equal(await el('switch-use').isDisabled(), true);
    await click('switch-view', 'after');
    await wait('.gd-layout-switch[data-ready]');
    await shot('layoutwechsel');
    await click('switch-use');
    await wait('[data-save=saved]');
    assert.equal(await field('price').inputValue(), originalDeal);
    await click('versions');
    await wait('.gd-versions[data-ready=true]');
    await page.locator('.gd-ver-item').filter({hasText: 'Freigabe Karneval'}).click();
    await wait('.gd-versions[data-ready=true]');
    await click('ver-show', 'both');
    await wait('.gd-versions[data-ready=true]');
    assert.equal(await page.locator('.gd-ver-stage canvas:visible').count(), 2);
    assert.equal(await el('ver-restore').isEnabled(), true);
    await shot('verlauf');
    await locate('.gd-versions [data-gd=dismiss]').click();
    await locate('.gd-versions').waitFor({state: 'detached'});
    await click('undo');
    await wait('[data-save=saved]');
    await field('price').fill('1,70');
    await field('price').press('Tab');
    await click('product-slides');
    await wait('.gd-slide canvas[data-ready]');
    assert.equal(await page.locator('.gd-slide').count(), 4);
    await locate('[data-slide="1"]').click();
    await locate('[data-slide="3"]').click();
    await click('use-pages');
    await wait('.gd-page[data-value="1"]');
    await wait('[data-save=saved]');
    assert.equal(await page.locator('.gd-page').count(), 2);
    assert.equal(await field('price').inputValue(), '1,70 €');
    await click('post-preview');
    await wait('.gd-post-track figure:first-child canvas[data-ready]');
    await page.keyboard.press('End');
    await wait('.gd-post-track figure:last-child canvas[data-ready]');
    assert.equal(await locate('.gd-post-nav span').textContent(), '2 / 2');
    await click('see-channel', 'instagram');
    await locate('[data-preview-format]').selectOption('instagram-story');
    await click('margin-post');
    await wait('.gd-post-limit');
    const protectedHeight = await locate('.gd-post-limit').evaluate(
      el => el.offsetHeight / el.parentElement.offsetHeight
    );
    assert.ok(Math.abs(protectedHeight - 0.66) < 0.02);
    await page.keyboard.press('Escape');
    await locate('.gd-post-preview').waitFor({state: 'detached'});
    assert.equal(await field('price').inputValue(), '1,70 €');
    await click('page-grid');
    await wait('[data-slot="1"] canvas[data-ready]');
    await locate('[data-slot="0"] [data-main]').click();
    await locate('[data-slot="1"] [data-pick]').click();
    await click('sort-copy');
    assert.equal(await page.locator('.gd-sorter-slot').count(), 4);
    await click('sort-use');
    await wait('[data-save=saved]');
    assert.equal(await page.locator('.gd-page').count(), 4);
    await click('undo');
    await wait('[data-save=saved]');
    assert.equal(await page.locator('.gd-page').count(), 2);
    await click('panel', 'styles');
    await wait('[data-value=port] canvas[data-ready]');
    await locate('[data-style-all]').check();
    await click('use-style', 'port');
    await wait('[data-save=saved]');
    await wait('[data-value=port][aria-pressed=true] canvas[data-ready]');
    await shot('stilserie');
    await click('page', '1');
    assert.equal(await locate('[data-style-all]').isChecked(), true);
    await click('undo');
    await wait('[data-save=saved]');
    await click('panel', 'offers');
    assert.equal(await field('price').inputValue(), '1,70 €');
    await click('panel', 'layers');
    await click('layer', 'item0-price');
    const originalLayers = await page.locator('[data-layer-id]').count();
    await page.keyboard.press('Control+c');
    await page.keyboard.press('Control+v');
    await wait('[data-save=saved]');
    assert.equal(await page.locator('[data-layer-id]').count(), originalLayers + 1);
    await click('undo');
    await wait('[data-save=saved]');
    assert.equal(await page.locator('[data-layer-id]').count(), originalLayers);
    await click('pass-layers');
    await wait('.gd-pass [data-pass] canvas[data-ready]');
    assert.equal(await page.locator('[data-gd=pass-mode][data-value=content]').count(), 0);
    await click('pass-mode', 'copy');
    await click('pass-anchor', '1:1');
    await click('pass-detail');
    await wait('.gd-pass-detail [data-pass] canvas[data-ready]');
    await click('pass-apply');
    await locate('.gd-pass').waitFor({state: 'detached'});
    await wait('[data-save=saved]');
    await click('undo');
    await wait('[data-save=saved]');
    await click('back');
    await click('section', 'templates');
    await click('season', 'carnival');
    const search = locate('.gd-gallery-tools input[type="search"]');
    await search.fill('Fasching Duell');
    assert.equal(await page.locator('.gd-cards .gd-card').count(), 1);
    await click('portrait-story', 'carnival-story');
    await wait('.gd-viewer.gd-fitted');
    await locate('.gd-viewer').focus();
    await page.keyboard.press('Control+Shift+v');
    await wait('.gd-clipboard canvas[data-ready]');
    assert.match(await locate('.gd-clip-item strong').textContent(), /1,70/);
    await locate('.gd-clipboard [data-gd=dismiss]').click();
    assert.match(await locate('.gd-bar .gd-format').getAttribute('aria-label'), /Story.*1080 × 1920/);
    await click('panel', 'templates');
    const filter = locate('[data-template-filter]');
    assert.equal(await filter.inputValue(), 'season:carnival');
    await filter.selectOption('season:christmas');
    await wait('.gd-inserts [data-value="christmas-event"]');
    assert.equal(await page.locator('.gd-inserts .gd-card').count(), 5);
    await click('back');
    await click('section', 'templates');
    await click('category', 'Alle');
    await click('format');
    await locate('[data-format="instagram-feed"]').click();
    await assertPanoramaEdges(page);
    await search.fill('Beeren vom Hof');
    await click('template', 'pano-berries');
    await field('price').fill('2,49');
    await field('price').press('Tab');
    await wait('[data-save=saved]');
    assert.equal(await field('base').inputValue(), '4,98 €/kg');
    await click('panorama', 'item0-photo');
    await wait('.gd-pano-rail canvas[data-ready]');
    assert.equal(await page.locator('.gd-pano-rail canvas').count(), 3);
    await click('pano-view', 'swipe');
    await click('pano-next');
    await page.waitForFunction(() => document.querySelector('[data-which]').textContent === '2 / 3');
    await click('pano-view', 'edit');
    await locate('.gd-pano-zoom input').fill('135');
    await click('pano-use');
    await locate('dialog.gd-pano').waitFor({state: 'detached'});
    await wait('[data-save=saved]');
    await click('undo');
    await wait('[data-save=saved]');
    await click('back');
    await click('section', 'templates');
    await click('category', 'Alle');
    await search.fill('Unser Wachstum');
    await click('template', 'chart-growth');
    await click('edit-chart', 'growth');
    const chartCell = locate('[data-row-cell="5"][data-col-cell="1"]');
    await chartCell.fill('keine Zahl');
    assert.equal(await el('use-chart').isDisabled(), true);
    assert.equal(await chartCell.getAttribute('aria-invalid'), 'true');
    await chartCell.fill('1400');
    assert.equal(await locate('[data-row-number]').innerText(), 'Zeile 5');
    await click('chart-type', 'columns');
    await click('chart-tab', 'look');
    await locate('[data-chart-palette="Neon"]').click();
    await click('use-chart');
    await wait('[data-save=saved]');
    await click('edit-chart', 'growth');
    assert.equal(await chartCell.inputValue(), '1400');
    assert.equal(await el('chart-type', 'columns').getAttribute('aria-pressed'), 'true');
    await locate('.gd-chart-modal [data-gd=dismiss]').first().click();
    await click('back');
    await click('section', 'templates');
    await search.fill('QR-Code');
    await click('template', 'qr-market');
    await click('edit-qr', 'link');
    const destination = locate('[data-qr-link]'),
      confirmQr = locate('.gd-qr-modal [type=submit]');
    assert.equal(await confirmQr.isDisabled(), true);
    await destination.fill('http://example.org/');
    assert.equal(await confirmQr.isDisabled(), true);
    await destination.fill('example.org/wochenkarte');
    await click('qr-pattern', 'dots');
    await confirmQr.click();
    await wait('[data-save=saved]');
    await click('edit-qr', 'link');
    assert.equal(await destination.inputValue(), 'https://example.org/wochenkarte');
    assert.equal(await el('qr-pattern', 'dots').getAttribute('aria-pressed'), 'true');
    await locate('.gd-qr-modal [data-gd=dismiss]').first().click();
    await click('back');
    await click('section', 'templates');
    await search.fill('');
    await click('template', 'mask-coast');
    await click('quick-photo', 'title');
    await wait('[data-ink-photo][data-ready]');
    await click('pick-fill', 'art:cosmos');
    await wait('[data-gd=pick-fill][data-value="art:cosmos"][aria-pressed=true]');
    await locate('[data-fill-scale]').press('ArrowRight');
    await click('flip-fill');
    await click('fill-view', 'page');
    await wait('[data-gd=flip-fill][aria-pressed=true]');
    await click('apply-fill');
    await wait('[data-save=saved]');
    await click('panel', 'opacity');
    await click('blend', 'multiply');
    await wait('[data-save=saved]');
    await click('adjust-fill');
    await wait('[data-ink-photo][data-ready]');
    assert.equal(await locate('[data-fill-scale]').inputValue(), '101');
    assert.equal(await el('flip-fill').getAttribute('aria-pressed'), 'true');
    await locate('.gd-fill-modal [data-gd=dismiss]').first().click();
    await click('back');
    await click('section', 'templates');
    await click('category', 'Alle');
    await click('template', 'offers-ernte-4');
    await click('colors', 'background');
    await click('open-gradient');
    await click('grad-new');
    await wait('[data-grad-point="0"]');
    await click('grad-kind', 'radial');
    await click('grad-add');
    await wait('[data-save=saved]');
    assert.equal(await page.locator('.gd-grad-stop').count(), 3);
    await click('undo');
    await click('undo');
    await click('undo');
    await wait('[data-gd=grad-new]');
    await wait('[data-save=saved]');
    await click('panel', 'shapes');
    const read = () =>
      page.evaluate(async () => {
        const index = await (await fetch('/api/planner/designs')).json();
        const entry = await (
          await fetch('/api/planner/designs/' + index.designs[0].id, {
            headers: {'X-Planner-Design-Scope': index.scope}
          })
        ).json();
        return {entry, market: index.market.profile, links: index.outputs};
      });
    await click('new-pen');
    await wait('.gd-pen-view canvas');
    await click('pen-seed', 'heart');
    await click('pen-apply');
    await wait('[data-save=saved]');
    const path = (await read()).entry.data.pages.flatMap(p => p.layers).find(l => l.shape === 'vector');
    assert.ok(path?.vector.paths[0].closed);
    await click('undo');
    await wait('[data-save=saved]');
    assert.ok(!(await read()).entry.data.pages.some(p => p.layers.some(l => l.shape === 'vector')));
    if (!(await locate('[data-element-query]').isVisible())) await click('panel', 'shapes');
    await click('new-vector');
    await wait('.gd-vector .gd-vector-palette input');
    const vectorFile = locate('[data-vector-file]');
    const openSymbol = svg =>
      vectorFile.setInputFiles({name: 'Symbol.svg', mimeType: 'image/svg+xml', buffer: Buffer.from(svg)});
    await openSymbol('<svg><text>Bitte in Pfade umwandeln</text></svg>');
    await wait('.gd-vector [role=alert]');
    assert.equal(await el('vector-place').isDisabled(), true);
    const logoPng = await page.evaluate(() => {
      const stamp = document.createElement('canvas');
      stamp.width = 100;
      stamp.height = 80;
      const g = stamp.getContext('2d');
      g.fillStyle = 'white';
      g.fillRect(0, 0, 100, 80);
      g.fillStyle = '#cc2233';
      g.fillRect(10, 10, 80, 60);
      g.fillStyle = '#118855';
      g.fillRect(12, 30, 30, 25);
      return stamp.toDataURL('image/png').split(',')[1];
    });
    await vectorFile.setInputFiles({
      name: 'Logo.png',
      mimeType: 'image/png',
      buffer: Buffer.from(logoPng, 'base64')
    });
    await wait('.gd-trace:not([aria-busy]) [data-trace-ink="0"]');
    assert.ok(await locate('[data-trace-check="remove"]').isChecked());
    await click('trace-mode', 'ink');
    await wait('.gd-trace:not([aria-busy]) [data-trace-key="threshold"]');
    await click('trace-apply');
    await wait('.gd-vector [data-svg-color="#211e36"]');
    await openSymbol(
      '<svg xmlns="http://www.w3.org/2000/svg"><g transform="translate(2 5)"><path opacity="0" fill="#ffff00" /><path fill="#186f47" d="M5 10H40V60H5Z"/><circle fill="#ffd690" cx="20" cy="24" r="8"/></g></svg>'
    );
    await wait('[data-svg-color="#186f47"]');
    assert.equal(await page.locator('.gd-vector [data-svg-color="#ffff00"]').count(), 0);
    await click('vector-anchor', '2');
    await click('vector-place');
    await wait('[data-save=saved]');
    const shapes = (await read()).entry.data.pages.flatMap(p => p.layers).filter(l => l.shape === 'vector');
    assert.equal(shapes.length, 2);
    assert.ok(shapes[0].group && shapes[0].group === shapes[1].group);
    assert.ok(shapes.every(l => l.vector.paths.length === 1));
    await click('combine-shapes');
    await wait('.gd-mix-scene canvas');
    await click('mix-mode', 'intersect');
    // The sample circle sits fully inside the rectangle. Subtraction leaves a hole.
    assert.equal(await el('mix-use').isDisabled(), false);
    await click('mix-mode', 'minus');
    await click('mix-use');
    await wait('[data-save=saved]');
    const combined = (await read()).entry.data.pages.flatMap(p => p.layers).filter(l => l.shape === 'vector');
    assert.equal(combined.length, 1);
    assert.equal(combined[0].vector.paths.length, 2);
    await click('undo');
    await wait('[data-save=saved]');
    assert.deepEqual(
      (await read()).entry.data.pages.flatMap(p => p.layers).filter(l => l.shape === 'vector'),
      shapes
    );
    await click('undo');
    await wait('[data-save=saved]');
    assert.ok(!(await read()).entry.data.pages.some(p => p.layers.some(l => l.shape === 'vector')));
    if (!(await locate('[data-element-query]').isVisible())) await click('panel', 'shapes');
    await locate('[data-element-query]').fill('Streichpreis');
    await click('use-element', 'sale-duo');
    await wait('.gd-piece-edit');
    const parts = page.locator('[data-piece-text]');
    await parts.nth(1).fill('4,59 €');
    await parts.nth(2).fill('2,59 €');
    const yellow = locate('[data-piece-color="#ffda47"]');
    await yellow.evaluate(input => {
      input.value = '#e5f58a';
      input.dispatchEvent(new Event('input', {bubbles: true}));
      input.dispatchEvent(new Event('change', {bubbles: true}));
    });
    await wait('[data-piece-color="#e5f58a"]');
    assert.equal(await parts.nth(2).inputValue(), '2,59 €');
    await click('save-element');
    await locate('.gd-element-name input').fill('Hausangebot');
    await locate('.gd-element-name [type=submit]').click();
    await wait('[title="Hausangebot"] canvas[data-ready]');
    await click('manage-element');
    await click('delete-element');
    await click('confirm');
    await wait('.gd-shelf .gd-empty');
    await click('undo');
    await click('undo');
    await click('undo');
    await click('undo');
    await wait('[data-save=saved]');
    await click('browse-elements', '');
    await click('start-draw');
    await click('choose-tip', 'arrow');
    const paper = await locate('.gd-paper canvas').boundingBox();
    const point = (x, y) => page.mouse.move(paper.x + paper.width * x, paper.y + paper.height * y);
    await point(0.08, 0.33);
    await page.mouse.down();
    await point(0.15, 0.43);
    await point(0.28, 0.39);
    await page.mouse.up();
    await wait('[data-save=saved]');
    await page.keyboard.press('d');
    await click('panel', 'layers');
    await wait('[data-gd="layer"][title="Pfeil · Zeichnung"]');
    await click('undo');
    await wait('[data-save=saved]');
    assert.equal(await page.locator('[data-gd="layer"][title="Pfeil · Zeichnung"]').count(), 0);
    await click('panel', 'offers');
    await field('price').fill('1,25');
    await field('old').fill('2');
    await field('old').press('Tab');
    assert.equal(await field('base').inputValue(), '2,50 €/kg');
    assert.equal(await field('old').inputValue(), '2,00 €');
    await click('brand-card');
    await locate('[data-store=brand]').fill('Markt am Park');
    await locate('[data-store=address]').fill('In der Altstadt · Mo – Sa');
    await click('remember-market');
    await wait('.gd-retail [data-gd=forget-market]');
    await click('brands');
    await wait('.gd-kit-hub [data-gd="kit-duplicate"]');
    await click('kit-duplicate');
    await wait('.gd-kit-editor [data-kit-field=brand]');
    await locate('[data-kit-field=brand]').fill('Markt am Fluss');
    await click('kit-store');
    await wait('.gd-kit-hub [data-gd="kit-apply"]:enabled');
    assert.equal(await locate('.gd-kit-heading h3').textContent(), 'Markt am Fluss');
    await click('kit-apply');
    await wait('[data-save=saved]');
    const switchedMarket = await read();
    assert.equal(switchedMarket.market.brand, 'Markt am Park');
    assert.equal(
      switchedMarket.entry.data.pages[0].layers.find(l => l.id === 'brand').text,
      'Markt am Fluss'
    );
    await click('undo');
    await wait('[data-save=saved]');
    assert.equal((await read()).entry.data.pages[0].layers.find(l => l.id === 'brand').text, 'Markt am Park');
    await click('brand-card');
    await wait('[data-save=saved]');
    await shot('wochenangebote');
    const canvas = locate('.gd-paper canvas'),
      pos = await canvas.boundingBox();
    await page.mouse.dblclick(pos.x + pos.width * 0.4, pos.y + pos.height * 0.15);
    const inline = locate('.gd-inline');
    await inline.waitFor();
    assert.ok(await inline.evaluate(e => e.scrollHeight <= e.clientHeight + 1));
    await page.keyboard.press('Control+a');
    await page.keyboard.type('Unsere Angebote');
    await page.keyboard.press('Control+Home');
    await page.keyboard.press('Control+Shift+ArrowRight');
    await page.keyboard.press('Control+u');
    await page.keyboard.press('Control+Enter');
    // Keep generation under explicit control. This local provider fixture
    // never contacts a real model, but uses the normal application dialogs.
    let generated = 0;
    await page.route('**/api/ai/**', async route => {
      const request = route.request(),
        path = new URL(request.url()).pathname;
      if (path === '/api/ai/openai') return route.fulfill({json: {connected: false}});
      if (path === '/api/ai/status') return route.fulfill({json: {enabled: true, imageEnabled: true}});
      if (path === '/api/ai/generate') {
        generated++;
        const {prompt, source} = request.postDataJSON();
        assert.match(prompt, /Social-Media-Grafik/);
        assert.equal(source, 'Unsere Angebote');
        return route.fulfill({json: {result: {text: 'Frisch im Angebot'}}});
      }
      return route.fallback();
    });
    const ai = cmd => locate('.ai-desk[open] [data-cmd="' + cmd + '"]');
    await click('panel', 'text');
    await click('assist', 'text');
    await ai('generate').waitFor();
    assert.equal(generated, 0);
    await ai('generate').click();
    await ai('insert').click();
    assert.equal(generated, 1);
    assert.equal(await locate('[data-edit-text]').inputValue(), 'Frisch im Angebot');
    await click('undo');
    await wait('[data-save=saved]');
    await click('panel', 'fonts');
    await locate('[data-font-query]').fill('lobster');
    await el('font', 'lobster').hover();
    await click('font', 'lobster');
    await wait('[data-gd="font"][data-value=lobster][aria-pressed=true]');
    await wait('[data-save=saved]');
    const first = await read();
    const title = first.entry.data.pages[0].layers.find(l => l.id === 'title');
    assert.equal(first.market.brand, 'Markt am Park');
    assert.equal(title.text, 'Unsere Angebote');
    assert.equal(title.font, 'lobster');
    assert.equal(title.marks[0]?.from, 0);
    assert.ok([6, 7].includes(title.marks[0]?.to));
    assert.equal(title.marks[0]?.style.underline, true);
    await locate('[data-font-query]').fill('');
    await page.mouse.move(0, 0);
    await shot('schriften');
    await locate('[data-font-query]').fill('Source Sans 3');
    await click('font', 'sourcesans3');
    await click('panel', 'spacing');
    const strength = locate('[data-range=weight]');
    await strength.press('End');
    await strength.press('ArrowLeft');
    await wait('[data-save=saved]');
    const heavy = (await read()).entry.data.pages[0].layers.find(l => l.id === 'title');
    assert.equal(heavy.font, 'sourcesans3');
    assert.equal(heavy.weight, 890);
    await shot('schriftstaerke');
    await click('export');
    await click('plan');
    await dialogGone();
    const thumb = locate('#media-editor [data-designer-replace]');
    await thumb.waitFor();
    const mediaId = () => thumb.getAttribute('data-design-image');
    const before = await mediaId();
    const body = locate('#post-text');
    assert.match(await body.inputValue(), /1,25 €/);
    await thumb.click(); // Reopen the linked editable version in the same slot
    await field('price').fill('1,59');
    await field('price').press('Tab');
    await click('post-preview');
    await wait('.gd-post-track canvas[data-ready]');
    await click('post-text');
    assert.match(await locate('.gd-post-long').textContent(), /1,59 €/);
    await locate('.gd-post-preview dialog [data-gd=dismiss]').click();
    await locate('.gd-post-preview > .gd-pop-title [data-gd=dismiss]').click();
    await click('export');
    await wait('[name=with-caption]:checked'); // matches the suggested caption in preview
    await click('plan');
    await dialogGone();
    assert.notEqual(await mediaId(), before);
    assert.deepEqual(await locate('#media-total').innerText(), '1 / 10 Bilder');
    assert.match(await body.inputValue(), /1,59 €/);
    const custom = 'Ein eigener Beitrag mit vielen Details.';
    await body.fill(custom);
    // Let the previously long caption finish shrinking before the next
    // pointer interaction with the media row directly below it.
    await page.evaluate(
      () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))
    );
    await locate('#design-post-image').click();
    await click('template', 'pick');
    await wait('[data-store-name]');
    assert.equal(await locate('[data-store-name]').innerText(), 'Markt am Park');
    await shot('preis');
    await click('post-preview');
    await click('post-text');
    assert.equal(await locate('.gd-post-long').textContent(), custom);
    await locate('.gd-post-preview dialog [data-gd=dismiss]').click();
    await locate('.gd-post-preview > .gd-pop-title [data-gd=dismiss]').click();
    await click('offer-import');
    await click('sample');
    await click('read-csv');
    await locate('.gd-catalog [name=style]').selectOption('ernte');
    await locate('.gd-catalog [name=capacity]').selectOption('2');
    await shot('tabelle');
    await click('apply-products');
    await click('export');
    await click('formats');
    await wait('.gd-set-grid canvas[data-ready]');
    await page.waitForFunction(() =>
      [...document.querySelectorAll('.gd-set-grid canvas')].every(c => c.dataset.ready)
    );
    await click('set-edit', '1');
    await wait('.gd-variant[data-ready="true"]');
    await click('fit-mode', 'safe');
    assert.equal(await locate('[data-gd="fit-margin"]').getAttribute('aria-pressed'), 'true');
    await click('fit-apply');
    await locate('.gd-variant').waitFor({state: 'detached'});
    await wait('.gd-set-edited');
    await page.waitForFunction(() =>
      [...document.querySelectorAll('.gd-set-grid canvas')].every(c => c.dataset.ready)
    );
    await shot('formate');
    const [download] = await Promise.all([page.waitForEvent('download', {timeout: 60000}), click('set-zip')]);
    const zip = readFileSync(await download.path());
    assert.equal(zip.readUInt32LE(0), 0x04034b50);
    assert.equal(zip.readUInt16LE(zip.length - 12), 6);
    await click('export');
    await click('plan');
    await dialogGone();
    assert.equal(await body.inputValue(), custom);
    assert.equal(await locate('#media-total').innerText(), '3 / 10 Bilder');
    const saved = await read();
    assert.equal(saved.links.length, 4);
    assert.equal(saved.entry.data.pages.length, 2);
    assert.equal(saved.entry.data.pages[0].layers.find(l => l.id === 'item1-photo').source, 'art:berries');
    await page.setViewportSize({width: 390, height: 844});
    await locate('#design-post-image').click();
    await click('template', 'pick');
    await click('panel', 'text');
    await click('add-type', 'title');
    await page.keyboard.type('Frische');
    await click('panel', 'fonts');
    await click('font', 'lobster');
    await wait('[data-save=saved]');
    await click('export');
    await wait('.gd-output canvas[data-ready]');
    await shot('mobil');
    const overflow = await page.evaluate(() =>
      [...document.querySelectorAll('.gd-output,.gd-editor-bar,.gd-rail,.gd-design-area')]
        .filter(e => e.scrollWidth > e.clientWidth + 1)
        .map(e => e.className)
    );
    assert.deepEqual(overflow, []);
    await page.keyboard.press('Escape');
    await page.setViewportSize({width: 1440, height: 940});
    const png = await page.evaluate(() => {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 420;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#7555ff';
      ctx.fillRect(0, 0, 420, 420);
      return canvas.toDataURL().split(',')[1];
    });
    await page.route('**/api/ai/image', route =>
      route.fulfill({contentType: 'image/png', body: Buffer.from(png, 'base64')})
    );
    await click('panel', 'photos');
    await click('assist', 'image');
    await locate('.ai-desk[open] [name=motif]').fill('Eine violette Fläche');
    await ai('generate').click();
    await wait('.ai-desk[open] .aid-gallery span:has-text("In Mediathek gespeichert")');
    assert.ok(!(await locate('.ai-desk[open] [name=caption]').isVisible()));
    await locate('.ai-desk[open] [name=alt]').fill('Violette Fläche');
    await ai('use').click();
    await locate('.ai-desk[open]').waitFor({state: 'detached'});
    await wait('[data-save=saved]');
    const illustrated = (await read()).entry.data.pages[0];
    assert.ok(illustrated.layers.some(item => item.type === 'photo' && item.source.startsWith('media:')));
    assert.equal(await body.inputValue(), custom);
    await directEditing({page, wait, locate, click, read, shot});
    await page.goto('about:blank');
    await launch();
    await click('template', 'offers-ernte-4');
    await wait('[data-save=new]');
    await click('export');
    await click('formats');
    await click('set-plan');
    await wait('.gd-post-list canvas[data-ready]');
    await locate('.gd-post-add select').selectOption('linkedin');
    await locate('[data-route-size=linkedin]').selectOption('linkedin-landscape');
    const order = async () =>
      page.locator('.gd-post-list [data-route]').evaluateAll(nodes => nodes.map(el => el.dataset.route));
    assert.deepEqual(await order(), ['instagram', 'facebook', 'linkedin']);
    await locate('[name=post-caption]').fill(custom);
    await click('route-back');
    await locate('.gd-variant-post').waitFor({state: 'detached'});
    await click('set-plan');
    assert.equal(await locate('[name=post-caption]').inputValue(), custom);
    assert.deepEqual(await order(), ['instagram', 'facebook', 'linkedin']);
    await page.waitForFunction(() =>
      [...document.querySelectorAll('.gd-post-list canvas')].every(c => c.dataset.ready)
    );
    await shot('kanalbilder');
    await click('route-open');
    await dialogGone();
    assert.equal(await body.inputValue(), custom);
    const media = new Set();
    for (const [id, width, height] of [
      ['instagram', 1080, 1350],
      ['facebook', 1080, 1080],
      ['linkedin', 1200, 627]
    ]) {
      await locate('#text-tab-' + id).click();
      await page.waitForFunction(
        ([w, h]) => {
          const img = document.querySelector('#preview-cover img');
          return img?.complete && img.naturalWidth === w && img.naturalHeight === h;
        },
        [width, height]
      );
      media.add(await locate('#preview-cover img').getAttribute('src'));
    }
    assert.equal(media.size, 3);
    await locate('#text-tab-base').click();
    await locate('#remove-channel-images').click();
    assert.equal(await body.inputValue(), custom);
    assert.equal(await page.locator('#composer-channels input:checked:enabled').count(), 3);
    assert.deepEqual([...during], []);
    console.log(
      loaded +
        ' fonts, weekly deals, editable layers, mobile export, multi-format ZIP and post integration passed.'
    );
  } catch (error) {
    await shot('failed').catch(() => {});
    throw error;
  } finally {
    await page.close();
  }
}

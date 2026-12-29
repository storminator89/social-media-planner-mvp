import test from 'node:test';
import assert from 'node:assert/strict';
import {designFormats} from '../../modules/workflows/design-formats.mjs';
import {paperPlan, cropLines, perSheet, papers} from '../../public/designer/paper-layout.js';
import {catalogPdf} from '../../public/designer/paper-pdf.js';
import {newDesign, templateById} from '../../public/designer/templates.js';
import {paperPage, paperDocument} from '../../public/designer/paper-render.js';

const portrait = {width: 1080, height: 1350};
const wide = {width: 1920, height: 1080};
const sample = [3, 1, 7, 9, 0];
const eps = 0.00001;
const eq = (a, b) => assert.ok(Math.abs(a - b) < eps, a + ' vs ' + b);
const boxIn = (a, b) =>
  a.x >= b.x - eps && a.y >= b.y - eps && a.x + a.w <= b.x + b.w + eps && a.y + a.h <= b.y + b.h + eps;
test('digital sheets keep the complete image and selected order without print options', () => {
  const plan = paperPlan(portrait, sample, {repeat: true, marks: true, count: 4, mode: 'fill'});
  assert.deepEqual(
    plan.sheets.flat().map(s => s.index),
    sample
  );
  assert.equal(plan.sheets.length, 5);
  assert.equal(plan.dpi, 96);
  eq(plan.h, (1350 * 25.4) / 96);
  eq(plan.pixelScale, 1);
  assert.equal(plan.crop, 0);
  assert.equal(cropLines(plan, plan.sheets[0]).length, 0);
  assert.equal(paperPlan({width: 4096, height: 1080}, sample, {quality: 'compact'}).pixelScale, 1920 / 4096);
});
test('contact sheets preserve proportions, fit their media and bound render size for every design format', () => {
  for (const size of designFormats)
    for (const paper of Object.keys(papers).slice(1))
      for (const count of perSheet)
        for (const mode of ['fit', 'fill']) {
          const p = paperPlan(size, sample, {paper, count, marks: true, mode});
          assert.deepEqual(
            p.sheets.flat().map(s => s.index),
            sample
          );
          assert.equal(p.sheets.length, Math.ceil(5 / count));
          assert.ok(p.dpi > 0);
          assert.ok(p.pixelScale ** 2 * size.width * size.height <= 12000001);
          for (const {image, clip} of p.slots) {
            eq(image.w / image.h, size.width / size.height);
            assert.ok(boxIn(clip, p.trim) && boxIn(clip, image));
            if (mode === 'fit') assert.deepEqual(image, clip);
          }
          for (const [x, y, a, b] of cropLines(p, p.sheets[0]))
            assert.ok(Math.min(x, y, a, b) >= 0 && Math.max(x, a) <= p.w && Math.max(y, b) <= p.h);
        }
});
test('paper rotation, physical spacing and optional crop marks', () => {
  const sheet = paperPlan(portrait, sample, {paper: 'a4', count: 4, marks: true});
  assert.equal(sheet.dpi, 300);
  assert.equal(paperPlan(portrait, sample, {paper: 'a4', count: 4}).slots[0].image.w, 95);
  assert.equal(sheet.sheets[0][0].image.w, 94);
  assert.equal(sheet.sheets[0][1].image.x, 108);
  assert.equal(sheet.sheets[1].length, 1);
  assert.equal(cropLines(sheet, sheet.sheets[1]).length, 8);
  assert.equal(paperPlan(wide, [0], {paper: 'a5'}).w, 210);
  assert.equal(paperPlan(wide, [0], {paper: 'a5', orientation: 'portrait'}).w, 148);
  const bleed = paperPlan(portrait, [0], {paper: 'a4', mode: 'bleed'});
  assert.deepEqual(bleed.trim, {x: 8, y: 8, w: 210, h: 297});
  assert.deepEqual(bleed.bleed, {x: 5, y: 5, w: 216, h: 303});
  assert.equal(bleed.w, 226);
  assert.equal(bleed.crop, 0);
  assert.ok(paperPlan(portrait, [0], {paper: 'a4', mode: 'fill'}).crop > 0);
  assert.deepEqual(bleed.slots[0].clip, bleed.bleed);
  assert.ok(boxIn(bleed.bleed, bleed.slots[0].image));
});
test('full bleed fits the price labels to the trim and preserves the source', () => {
  const data = newDesign(templateById('blackfriday-offer'));
  const prior = structuredClone(data);
  const plan = paperPlan(data.size, [0], {paper: 'a5', mode: 'bleed'});
  const page = paperPage(data, plan, 0);
  assert.deepEqual(data, prior);
  assert.equal(page.layers.length, data.pages[0].layers.length);
  const prices = page.layers.filter(l => l.type === 'text' && l.text.includes('€'));
  assert.ok(prices.length > 0);
  assert.ok(prices.every(l => l.x >= 18 && l.x + l.w <= plan.size.width - 18));
});
test('repeat vouchers per source with no changes to the chosen pages', () => {
  const p = paperPlan(portrait, sample, {paper: 'a4', repeat: true, count: 6});
  assert.equal(p.sheets.length, 5);
  for (const [i, sheet] of p.sheets.entries())
    assert.deepEqual(
      sheet.map(s => s.index),
      Array(6).fill(sample[i])
    );
  assert.throws(() => paperPlan(portrait, []));
  assert.throws(() => paperPlan(portrait, [-1]));
  assert.throws(() => paperPlan(portrait, sample, {paper: 'unknown'}));
  assert.throws(() => paperPlan(portrait, sample, {paper: 'a4', count: 7}));
});
test('PDF uses byte offsets, bounded JPEG streams and one image per source even for duplicates', async () => {
  const p = paperPlan(wide, [4, 2], {paper: 'a4', repeat: true, count: 6});
  const bytes = new Uint8Array([0xff, 216, 10, 0, 254, 36, 255, 217]);
  const blob = new Blob([bytes], {type: 'image/jpeg'});
  const asset = {blob, ...wide};
  const pdf = catalogPdf(
    '🎨 Frühling) /OpenAction (',
    p,
    new Map([
      [4, asset],
      [2, asset]
    ])
  );
  assert.equal(pdf.type, 'application/pdf');
  const data = Buffer.from(await pdf.arrayBuffer()).toString('latin1');
  assert.ok(data.startsWith('%PDF-1.4'));
  assert.ok(data.includes('/Title <feff'));
  assert.ok(!data.includes('/OpenAction'));
  assert.equal(data.split('/Subtype /Image').length - 1, 2);
  assert.equal(data.split('/Type /Page ').length - 1, 2);
  assert.equal(data.split('/I4 Do').length - 1, 6);
  assert.equal(data.split('/I5 Do').length - 1, 6);
  const start = Number(data.split('startxref\n')[1].split('\n')[0]);
  const rows = data.slice(start).split('\n');
  assert.equal(rows[0], 'xref');
  const count = Number(rows[1].slice(2));
  assert.equal(count, 10);
  for (let i = 1; i < count; i++) {
    const n = Number(rows[2 + i].slice(0, 10));
    assert.ok(data.startsWith(i + ' 0 obj\n', n));
  }
  for (const match of data.matchAll(/\/Length (\d+) >>\nstream\n/g)) {
    assert.ok(data.startsWith('\nendstream', match.index + match[0].length + Number(match[1])));
  }
  assert.throws(() => catalogPdf('Takt', p, new Map([[4, asset]])));
});
test('QR placeholders on later sheets prevent a partial PDF, and aborted work never creates an image', async () => {
  const p = paperPlan(portrait, [0, 1]);
  const data = {size: portrait, pages: [{layers: []}, {layers: [{type: 'qr', opacity: 1}]}]};
  const abort = new AbortController();
  await assert.rejects(
    paperDocument(p, data, {}, () => {}, abort.signal),
    /Seite 2/
  );
  data.pages[1].layers[0].hidden = true;
  abort.abort();
  await assert.rejects(
    paperDocument(p, data, {}, () => {}, abort.signal),
    {name: 'AbortError'}
  );
});

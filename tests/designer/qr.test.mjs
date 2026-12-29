import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {qrLink, qrLinkLimit, qrContrast, inspectDesign} from '../../modules/workflows/design-model.mjs';
import {designFormats} from '../../modules/workflows/design-formats.mjs';
import {qrMatrix} from '../../public/designer/qr-matrix.js';
import {checkCodes} from '../../public/designer/qr-paint.js';
import {codeTemplates} from '../../public/designer/templates-qr.js';
import {templateById, newDesign, resizeDesign} from '../../public/designer/templates.js';
import {seriesFields, guessBindings} from '../../public/designer/series-fields.js';
import {seriesRenderer} from '../../public/designer/series-merge.js';
import {asMaster, masterCopy, templateFields} from '../../public/designer/masters.js';
import {editorState} from '../../public/designer/state.js';
import {applyStyle, layerStyle} from '../../public/designer/styling.js';
import {renderBatch} from '../../public/designer/format-set.js';
import {exportImage} from '../../public/designer/render.js';
const href = 'https://example.org/';
const doc = () => newDesign(templateById('qr-market'));
const qr = page => page.layers.find(l => l.type === 'qr');

test('QR byte mode matches independent level M reference matrices with no quiet border', () => {
  // Python qrcode, MODE_8BIT_BYTE with explicit mask pattern, no optimization.
  // Fingerprints cover all modules, not just the data area.
  for (const [text, side, index, sum] of [
    ['https://a.de/', 21, 2, '467a58bcd5d518cd4bc7ec164e1077fe5676722a02c3a28636bf8199b0dd526a'],
    ['https://forgeideas.de/', 25, 2, 'd0cc354e1898149583291d6f1bbe4e8835369fcea44633f3c0a40ae1dc34e7ba'],
    [href + 'a'.repeat(260), 65, 1, '19725cb40ca831451b0d9d2113eb6918b57609900d4c39e186c50aabfb99260c']
  ]) {
    const {size, mask, bits, fixed} = qrMatrix(text);
    assert.equal(size, side);
    assert.equal(mask, index);
    assert.equal(bits.length, size * size);
    assert.equal(fixed.length, bits.length);
    assert.equal(createHash('sha256').update(bits).digest('hex'), sum);
  }
});
test('all twelve QR versions use their complete byte capacity without truncation', () => {
  const capacities = [14, 26, 42, 62, 84, 106, 122, 152, 180, 213, 251, 287];
  for (const [i, n] of capacities.entries()) {
    assert.equal(qrMatrix('x'.repeat(n)).size, 21 + i * 4);
    if (i) assert.equal(qrMatrix('x'.repeat(capacities[i - 1] + 1)).size, 21 + i * 4);
  }
  assert.equal(capacities.at(-1), qrLinkLimit);
  for (const bad of ['', 'ü', '\r', 'a'.repeat(qrLinkLimit + 1)]) assert.throws(() => qrMatrix(bad));
});
test('QR links preserve campaign parameters and reject unsafe, ambiguous and overlong targets', () => {
  assert.equal(
    qrLink('  Example.org/Frühling?kw=12&ort=Köln#Abholung '),
    href + 'Fr%C3%BChling?kw=12&ort=K%C3%B6ln#Abholung'
  );
  assert.equal(qrLink('https://Bücher.example/'), 'https://xn--bcher-kva.example/');
  assert.equal(qrLink(href.padEnd(qrLinkLimit, 'b')).length, qrLinkLimit);
  for (const bad of [
    null,
    '',
    '//example.org',
    'https:///example.org',
    'http://example.org',
    'javascript:void(0)',
    'https://user:pass@example.org',
    'https://localhost',
    'https://router.local/',
    '127.0.0.1',
    '[::1]',
    'https://example.org/\nx',
    href + 'a'.repeat(qrLinkLimit),
    href + 'ü'.repeat(90),
    href + '\\x'
  ])
    assert.throws(() => qrLink(bad));
});
test('QR layers accept strong contrast only, keep their target when copying a style and undo as one change', () => {
  const data = doc(),
    s = editorState({data: structuredClone(data)}, 0);
  assert.equal(qrContrast('#000000', '#ffffff'), 21);
  const next = qr(data.pages[0]);
  next.link = href;
  for (const invalid of [
    {link: 'example.org'},
    {link: href + 'ü'},
    {pattern: 'hidden'},
    {qrInk: '#ffffff'},
    {qrPaper: '#101010'},
    {qrInk: '#aaaaaa', qrPaper: '#bbbbbb'}
  ]) {
    const bad = structuredClone(data);
    Object.assign(qr(bad.pages[0]), invalid);
    assert.throws(() => inspectDesign(bad));
  }
  const other = qr(newDesign(templateById('qr-gift')).pages[0]);
  other.link = href + 'gift';
  s.change(d => {
    const target = qr(d.pages[0]);
    target.link = href;
    applyStyle(target, layerStyle(other));
  });
  inspectDesign(s.data);
  assert.equal(qr(s.data.pages[0]).link, href);
  assert.equal(qr(s.data.pages[0]).pattern, 'dots');
  s.travel('undo');
  assert.equal(qr(s.data.pages[0]).link, '');
  s.travel('redo');
  const resized = resizeDesign(
    s.data,
    designFormats.find(s => s.id === 'instagram-story')
  );
  assert.equal(qr(resized.pages[0]).link, href);
  inspectDesign(resized);
});
test('six QR templates reserve an editable code in every built-in format', () => {
  assert.equal(codeTemplates.length, 6);
  for (const template of codeTemplates)
    for (const size of designFormats) {
      const data = newDesign(template, size);
      const item = qr(data.pages[0]);
      assert.equal(item.link, '');
      assert.equal(item.w, item.h);
      assert.ok(
        item.x >= 0 && item.y >= 0 && item.w + item.x <= size.width + 1 && item.h + item.y <= size.height + 1
      );
      item.link = href;
      inspectDesign(data);
    }
});
test('an unfinished QR prevents export before any work and identifies the page in the format set', async () => {
  const data = doc(),
    page = data.pages[0];
  data.pages.push(structuredClone(page));
  qr(page).link = href;
  await assert.rejects(exportImage(data.pages[1], data.size, null), /QR-Link/);
  await assert.rejects(
    renderBatch(data, null, [0, 1], 'image/png', [data.size], () => {}),
    /QR-Link auf Seite 2/
  );
  qr(data.pages[1]).hidden = true;
  checkCodes(data.pages[1]);
  Object.assign(qr(data.pages[1]), {hidden: false, opacity: 0});
  checkCodes(data.pages[1]);
});
test('link fields in spreadsheets and private templates are independent and editable', () => {
  const data = doc(),
    page = data.pages[0];
  page.layers.push({...qr(page), id: 'offer', y: qr(page).y + 1});
  const fields = seriesFields(page),
    headers = ['URL', 'Link 2'],
    table = {
      headers,
      rows: [
        ['example.org/1', 'example.org/2'],
        ['invalid', 'example.org']
      ]
    };
  const links = guessBindings(fields, headers);
  assert.equal(links.get('offer'), '1');
  assert.equal(guessBindings(fields, ['URL']).get('offer'), '');
  const render = seriesRenderer({page, fields, table, links});
  assert.deepEqual(
    render(0)
      .layers.filter(l => l.type === 'qr')
      .map(l => l.link),
    [href + '1', href + '2']
  );
  assert.throws(() => render(1), /HTTPS/);
  const field = templateFields(data).find(f => f.link);
  const master = asMaster(data, 'Prospekt', [{...field, selected: true}]);
  const copy = masterCopy(master, {values: new Map([[0, 'example.org/prospekt']])});
  inspectDesign(copy);
  assert.equal(qr(copy.pages[0]).link, href + 'prospekt');
  assert.equal(qr(master.pages[0]).link, '');
  assert.equal(qr(page).link, '');
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {designFormats} from '../../modules/workflows/design-formats.mjs';
import {inspectDesign} from '../../modules/workflows/design-model.mjs';
import {resizeDesign, updatePageNumbers} from '../../public/designer/templates.js';
import {
  briefLimit,
  briefExamples,
  splitBrief,
  preferSeries,
  pageBreak
} from '../../public/designer/brief-text.js';
import {briefDesign, briefFrame, briefPage} from '../../public/designer/brief-layout.js';
import {briefPresets} from '../../public/designer/brief-presets.js';

const plain = value => value.replace(/\s+/gu, ' ').trim();
const original = slides => plain(slides.flatMap(s => [s.title, s.body]).join(' '));
const kit = {
  brand: 'Wald & Wiese',
  logo: 'media:company',
  colors: ['#070707', '#10face', '#aabbcc'],
  fonts: {title: 'poster', name: 'inter'},
  matte: 'light'
};
const size = designFormats[0],
  format = id => designFormats.find(s => s.id === id);
const slides = splitBrief(briefExamples[2].text, true);
const design = opts => briefDesign({layout: 'journal', size, slides, ...opts});
test('paragraphs and explicit slide boundaries preserve words, prices, links and surrogate pairs', () => {
  for (const item of briefExamples)
    for (const mode of [true, false]) assert.equal(original(splitBrief(item.text, mode)), plain(item.text));
  assert.equal(slides.length, 4);
  assert.equal(preferSeries(briefExamples[2].text), true);
  assert.equal(preferSeries(briefExamples[1].text), false);
  const first = '🥬 Aktion\nJetzt für 3,99 €',
    last = '🌻 Abholung bis 12.30 Uhr\nhttps://example.org/aktion?ab=heute';
  const result = splitBrief(first + '\r\n---\r\n' + last, true);
  assert.equal(result.length, 2);
  assert.equal(original(result), plain(first + ' ' + last));
  assert.ok(result[0].body.includes('3,99 €'));
  assert.equal(result[1].body, 'https://example.org/aktion?ab=heute');
  assert.throws(() => splitBrief('   '));
  assert.throws(() => splitBrief(Array(11).fill('Titel').join('\n---\n'), true), /zehn/);
  assert.throws(() => splitBrief('a'.repeat(briefLimit + 1)), /Zu viel/);
  assert.throws(() => splitBrief('Wort '.repeat(350)), /Karussell/);
  for (const word of [
    'Warteschlange ',
    '🥦 Gemüse zu 5,00 €! ',
    'Stück. \n\n',
    'one\ntwo\n',
    'Mein Preis 1,99 € ',
    '🙂 '.repeat(18) + '\n\n'
  ]) {
    const copy = word.repeat(Math.floor(briefLimit / word.length));
    const parts = splitBrief(copy, true);
    assert.ok(parts.length > 1 && parts.length <= 10);
    assert.equal(original(parts), plain(copy));
  }
});
test('slide cuts protect dates, names and the other slides', () => {
  const name = 'Workshop mit Dr. Sommer am 12. Dezember';
  assert.equal(splitBrief(name)[0].title, name);
  const copy = 'Sommerfest\nHeute mal raus\n\nAm Morgen\nAb 7 Uhr\n\nAm Abend\nAb 18 Uhr';
  const x = pageBreak(copy, copy.indexOf('Ab 7 Uhr'), true);
  assert.equal(x.page, 2);
  assert.ok(x.value.slice(x.at).startsWith('Ab 7 Uhr'));
  const pages = splitBrief(x.value, true);
  assert.equal(pages.length, 4);
  assert.equal(original(pages), plain(copy));
  assert.equal(original(splitBrief(x.value, false)), plain(copy));
  assert.equal(pageBreak('🍉 Kilo\n3,99 €', 3, false).value, '🍉\n---\nKilo\n3,99 €');
  assert.throws(() => pageBreak(copy, 4, true));
  assert.throws(() => pageBreak(copy, 0, true));
  assert.throws(() => pageBreak(Array(10).fill('Hallo Welt').join('\n---\n'), 6, true), /zehn/);
});
test('each layout renders deterministically as editable private layers with and without a logo in every format', () => {
  for (const preset of briefPresets)
    for (const size of designFormats)
      for (const custom of [true, false]) {
        const payload = {
          layout: preset.id,
          size,
          slides: slides.slice(0, 2),
          images: ['art:beach', null],
          kit: custom ? kit : null
        };
        const doc = design(payload);
        inspectDesign(doc);
        assert.deepEqual(doc, design(payload));
        for (const [i, page] of doc.pages.entries()) {
          const layer = id => page.layers.find(l => l.id === id);
          assert.ok(briefFrame(page, size));
          assert.equal(layer('title').text, slides[i].title);
          assert.equal(layer('body').text, slides[i].body);
          assert.equal(layer('hero')?.source, i === 0 ? 'art:beach' : undefined);
          assert.equal(layer('brand-logo')?.source, custom ? kit.logo : undefined);
          assert.equal(layer('brand')?.text, custom ? kit.brand : undefined);
          if (custom) assert.equal(layer('title').font, kit.fonts.title);
          for (const text of page.layers.filter(l => l.type === 'text')) {
            assert.ok(
              text.x >= 0 && text.x + text.w <= size.width + 0.1,
              preset.id + ' ' + size.id + ' ' + text.id
            );
            assert.ok(
              text.y >= 0 && text.y + text.h <= size.height + 0.1,
              preset.id + ' ' + size.id + ' ' + text.id
            );
          }
        }
      }
});
test('manual edits, brand assets, removed layers, crops and page numbering survive a format change', () => {
  for (const {id: layout} of briefPresets) {
    const doc = design({layout, kit, images: ['media:image1', 'art:beach']});
    const page = doc.pages[0];
    page.layers = page.layers.filter(l => l.id !== 'body');
    page.layers.find(l => l.id === 'title').text = 'Gerade eingetroffen';
    page.layers.find(l => l.id === 'hero').panX = 0.8;
    const wide = resizeDesign(doc, format('linkedin-landscape'));
    assert.equal(doc.size.id, 'instagram-feed');
    assert.equal(wide.size.id, 'linkedin-landscape');
    const find = id => wide.pages[0].layers.find(l => l.id === id);
    assert.equal(find('title').text, 'Gerade eingetroffen');
    assert.equal(find('hero').panX, 0.8);
    assert.equal(find('hero').source, 'media:image1');
    assert.equal(find('body'), undefined);
    const p = wide.pages.shift();
    wide.pages.push(p);
    updatePageNumbers(wide.pages);
    assert.equal(find('folio').text, '01  /  04');
    inspectDesign(wide);
  }
});
test('no templates, codes or URLs from untrusted input are interpreted', () => {
  const text = '<img src=x onerror=alert(1)>\n{{interpolate}}';
  const doc = design({slides: splitBrief(text)});
  assert.equal(doc.pages[0].layers.find(l => l.id === 'title').text, text.split('\n')[0]);
  assert.ok(doc.pages[0].layers.every(l => l.type !== 'photo'));
  assert.throws(() => design({images: ['https://example.com/asset']}));
  assert.throws(() => design({layout: 'bad'}));
  assert.equal(briefFrame({template: 'brief-unknown'}, size), undefined);
  assert.ok(briefPage(size, {layout: 'split', slide: {title: 'Auf die Plätze'}}));
});

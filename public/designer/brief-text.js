import {designLimits} from '../workflows/design-model.mjs';

export const briefExamples = [
  {label: 'Event', text: 'Kaffee & Keramik\nSamstag, 10–16 Uhr\nOffenes Atelier am Park', photo: 'clay'},
  {
    label: 'Angebot',
    text: 'Frisch vom Hof\nÄpfel aus der Region\nDiese Woche 1,99 € pro Kilo',
    photo: 'apples'
  },
  {
    label: 'Karussell',
    text: 'Ein Tag am Meer\nDrei kleine Auszeiten\n\nErst mal ans Wasser.\nDie Schuhe bleiben im Sand.\n\nDurch die Altstadt.\nHinter der Kirche wartet die schönste Gasse.\n\nDen Abend genießen.\nZu zweit am Hafen, mit Blick auf die Boote.',
    photo: 'beach',
    images: ['beach', 'coast', 'alley', 'spritz']
  },
  {label: 'Zitat', text: '„Manchmal reicht ein freier Nachmittag.“', photo: ''}
];
export const briefLimit = 4200;
const clean = text =>
  text
    .toWellFormed()
    .replace(/\r\n?/g, '\n')
    .replace(/[\x00-\x09\x0b-\x1f\x7f]/g, ' ')
    .replace(/ *\n */g, '\n')
    .trim();
const paragraphs = text => text.split(/\n{2,}/).filter(Boolean);
const manual = '---';
const boundary = /^---$/m;
const blocksOf = text =>
  text
    .split(boundary)
    .map(s => s.trim())
    .filter(Boolean);
const sentenceEnd = /[.!?…][»“"’)]?(?=\s+|$)/gu;

// Split at a line, sentence or word boundary. Prices, links, hashtags and
// emoji stay intact. The caller can never lose the end of a long paragraph.
function cut(text, n, head = false) {
  const firstLine = text.indexOf('\n');
  if (head && firstLine > 0 && firstLine <= n) return firstLine;
  if (n >= text.length && !head) return text.length;
  const punctuation = Array.from(text.matchAll(sentenceEnd), m => m.index + m[0].length).filter(i => {
    if (i > n) return false;
    const before = text.slice(0, i);
    if (
      /(?:^|\s)(?:z|b|u|a|o|d|nr|ca|abzgl|zzgl|inkl|dr|prof|str|bzw|ggf|mo|di|mi|do|fr|sa|so)\.$/iu.test(
        before
      )
    )
      return false;
    return !(
      /\d\.$/u.test(before) &&
      /^\s+(?:\d|jan|feb|mär|apr|mai|jun|jul|aug|sep|okt|nov|dez)/iu.test(text.slice(i))
    );
  });
  if (head && punctuation.length) return punctuation[0];
  if (text.length <= n) return text.length;
  const spaces = Array.from(text.matchAll(/\s+/gu), m => m.index);
  const lines = Array.from(text.matchAll(/\n+/gu), m => m.index);
  const minimum = head ? 0 : n * 0.42;
  const index =
    lines.filter(i => i >= minimum && i <= n).at(-1) ??
    punctuation.filter(i => i >= minimum).at(-1) ??
    spaces.filter(i => i <= n).at(-1) ??
    spaces[0] ??
    text.length;
  const price = /\d[.,]?\d*$/.test(text.slice(0, index)) && /^\s+[€$£%]/u.test(text.slice(index));
  return price ? (spaces.find(i => i > index) ?? text.length) : index;
}
function parts(text, n) {
  const result = [];
  while (text) {
    const end = cut(text, n);
    result.push(text.slice(0, end));
    text = text.slice(end).trimStart();
  }
  return result;
}
function distribute(text) {
  const blocks = paragraphs(text);
  const n = Math.max(210, Math.ceil(text.length / 7.5));
  let pages = blocks.flatMap(block => parts(block, n));
  if (pages.length === 1) {
    const line = text.indexOf('\n');
    const end = line > 0 ? line : cut(text, Math.max(32, Math.ceil(text.length * 0.6)), true);
    if (end < text.length) pages = [text.slice(0, end), text.slice(end).trim()];
  }
  while (pages.length > designLimits.pages) {
    const pairs = pages.slice(1).map((next, i) => next.length + pages[i].length);
    const i = pairs.indexOf(Math.min(...pairs));
    pages.splice(i, 2, pages[i] + '\n\n' + pages[i + 1]);
  }
  return pages;
}
export function splitBrief(value, series = false) {
  if (typeof value !== 'string') throw Error('Bitte Text einfügen.');
  const text = clean(value);
  if (!text) throw Error('Bitte Text einfügen.');
  if (text.length > briefLimit)
    throw Error('Zu viel Text. Bitte auf ' + briefLimit.toLocaleString('de-DE') + ' Zeichen kürzen.');
  const groups = blocksOf(text);
  const lines = series ? (groups.length > 1 ? groups : distribute(groups[0] || '')) : [groups.join('\n\n')];
  if (lines.length > designLimits.pages) throw Error('Bis zu zehn Seiten. Bitte weniger Trennlinien setzen.');
  if (!lines.length || !lines[0]) throw Error('Bitte Text einfügen.');
  return lines.map((copy, i) => {
    const at = cut(copy, 78, true);
    const title = copy.slice(0, at).trim();
    const body = copy.slice(at).trim();
    if (Math.max(title.length, body.length) > designLimits.text)
      throw Error(
        series
          ? 'Zu viel Text auf Seite ' + (i + 1) + '. Mit einer eigenen Zeile „' + manual + '“ teilen.'
          : 'Bitte „Karussell“ wählen oder den Text kürzen.'
      );
    return {title, body};
  });
}
// Make automatic cuts explicit before introducing a new one. The parts
// preserve the original words, including nonbreaking spaces in prices.
export function pageBreak(value, offset, many) {
  const text = clean(value),
    before = clean(value.slice(0, offset));
  const groups = blocksOf(text);
  const pages = many && groups.length === 1 ? distribute(groups[0]) : groups;
  if (pages.length >= designLimits.pages) throw Error('Alle zehn Seiten sind belegt.');
  const visibleLength = s => s.replace(/\s+/gu, '').length;
  let place = visibleLength(blocksOf(before).join(''));
  let index = 0;
  while (index < pages.length && place > visibleLength(pages[index])) place -= visibleLength(pages[index++]);
  const part = pages[index];
  if (!part || place === 0 || place === visibleLength(part))
    throw Error('Setze den Cursor zwischen zwei Wörter auf derselben Seite.');
  let k = 0,
    gap = 0;
  for (const word of part.matchAll(/\S+/gu)) {
    k += word[0].length;
    if (k >= place) {
      gap = word.index + word[0].length;
      break;
    }
  }
  if (!gap || gap === part.length) throw Error('Setze den Cursor vor das letzte Wort.');
  const cutAt = visibleLength(part.slice(0, gap));
  if (cutAt !== place) throw Error('Setze den Cursor zwischen zwei Wörter.');
  const join = '\n---\n';
  pages.splice(index, 1, part.slice(0, gap), part.slice(gap).trim());
  const next = pages.join(join);
  if (next.length > briefLimit) throw Error('Zu viel Text. Bitte für die Trennung etwas kürzen.');
  return {value: next, at: pages.slice(0, index + 1).join(join).length + join.length, page: index + 1};
}
export function preferSeries(text) {
  return text.trim().length > 280 || /^---$/m.test(text) || paragraphs(text.trim()).length > 2;
}

import {designLimits} from '../workflows/design-model.mjs';
import {partial, textRuns, formatRange} from './text.js';

const marker = /^(• |✓ |[0-9]{1,4}\. )/u;
const symbols = {bullet: '• ', check: '✓ '};
const listPrefix = (kind, n) => (kind === 'number' ? n + '. ' : symbols[kind] || '');

// Each edit is expressed in the original UTF-16 coordinates. Let a replacement
// inherit the first character's style, without losing other words' marks.
export function rewrite(item, edits) {
  if (!edits.length) return;
  const marks = [];
  let text = '',
    offset = 0;
  function append(value, style) {
    if (!value) return;
    const from = text.length;
    text += value;
    if (text.length > designLimits.text)
      throw Error('Der neue Text wäre länger als ' + designLimits.text + ' Zeichen.');
    if (!style || !Object.keys(style).length) return;
    const prev = marks.at(-1);
    if (prev?.to === from && JSON.stringify(prev.style) === JSON.stringify(style)) prev.to = text.length;
    else marks.push({from, to: text.length, style: {...style}});
  }
  function keep(to) {
    for (const run of textRuns(item, offset, to)) append(run.text, run.style);
  }
  for (const {from, to, value} of edits) {
    keep(from);
    append(value, item.marks.find(m => m.from <= from && m.to > from)?.style);
    offset = to;
  }
  keep(item.text.length);
  if (marks.length > 100) throw Error('Zu viele Formatwechsel in diesem Textfeld.');
  Object.assign(item, {text, marks});
}

export function changeCase(item, range) {
  const {from, to} = partial(item, range) ? range : {from: 0, to: item.text.length};
  const text = item.text.slice(from, to);
  const lower = text === text.toLocaleUpperCase('de-DE');
  const convert = str => (lower ? str.toLocaleLowerCase('de-DE') : str.toLocaleUpperCase('de-DE'));
  const edits = textRuns(item, from, to).map(run => ({...run, value: convert(run.text)}));
  rewrite(item, edits);
  return {from, to: from + edits.reduce((n, edit) => n + edit.value.length, 0)};
}
export function clearStyles(item, range) {
  if (!partial(item, range)) {
    item.marks = [];
    item.bold = item.italic = item.underline = item.strike = false;
    item.effect = 'none';
    delete item.gradient;
    delete item.photoFill;
    for (const k of ['weight', 'strength', 'bend', 'letterPath']) delete item[k];
  } else {
    for (const k of [
      'font',
      'scale',
      'color',
      'bold',
      'italic',
      'underline',
      'strike',
      'highlight',
      'script'
    ])
      formatRange(item, k, null, range.from, range.to);
  }
}
function linesOf(text, range) {
  const a = range ? text.lastIndexOf('\n', range.from - 1) + 1 : 0;
  const last = range && range.to > range.from && text[range.to - 1] === '\n' ? range.to - 1 : range?.to;
  const b = range ? text.indexOf('\n', last) : -1;
  let from = range?.from === 0 ? 0 : a;
  return text
    .slice(from, b < 0 ? undefined : b)
    .split('\n')
    .map(line => {
      const prefix = line.match(marker)?.[0] || '';
      const info = {line, prefix, from, to: from + prefix.length};
      from += line.length + 1;
      return info;
    });
}
export function toggleList(item, range, kind) {
  const lines = linesOf(item.text, range);
  const remove = lines.every(({prefix}) =>
    kind === 'number' ? /^\d/.test(prefix) : prefix === symbols[kind]
  );
  let number = 0;
  const edits = lines.map(l => ({...l, value: remove ? '' : listPrefix(kind, ++number)}));
  rewrite(item, edits);
  const first = lines[0].from;
  const last = lines.at(-1);
  const end = last.from + last.line.length + edits.reduce((n, e) => n + e.value.length - e.prefix.length, 0);
  return {from: lines.length === 1 && !last.line.slice(last.prefix.length) ? end : first, to: end};
}
export function continueList(item, range) {
  if (!range || range.from !== range.to) return;
  const [line] = linesOf(item.text, range);
  if (!line.prefix || range.from < line.to) return;
  if (line.line === line.prefix) return {from: line.from, to: line.to, value: ''};
  const number = parseInt(line.prefix, 10);
  return {...range, value: '\n' + (number ? number + 1 + '. ' : line.prefix)};
}
export function textMatches(doc, needle, activePage) {
  if (!needle) return [];
  const matches = [];
  for (const [index, page] of doc.pages.entries()) {
    if (activePage != null && activePage !== index) continue;
    for (const item of page.layers) {
      // Numeric offer fields must go through the price editor so derived
      // reductions, units and reference prices never get out of sync.
      if (item.type !== 'text' || item.hidden || item.locked || /^(?:item\d-(?!name$)|number$)/.test(item.id))
        continue;
      const offsets = [];
      let start = 0;
      while ((start = item.text.indexOf(needle, start)) !== -1) {
        offsets.push({from: start, to: start + needle.length});
        start += needle.length;
      }
      if (offsets.length) matches.push({index, item, offsets});
    }
  }
  return matches;
}

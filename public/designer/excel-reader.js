import {sheetParts} from './archive.js';
import {sheetText, sheetLimit} from './sheet-table.js';

const invalid = () => {
  throw Error('Das Excel-Format wird hier nicht unterstützt. Bitte die Zellen kopieren und einfügen.');
};
const elements = (node, name) => [...(node?.getElementsByTagNameNS('*', name) || [])];
const child = (node, name) => [...(node?.children || [])].find(el => el.localName === name);
function parse(text, root) {
  if (!text) return null;
  // Only plain XML tables. No DTDs or entity declarations. Never attach
  // workbook nodes, URLs, embedded objects or styles to the document.
  if (text.includes('<!') || text.includes('\0')) invalid();
  const xml = new DOMParser().parseFromString(text, 'application/xml');
  if (xml.documentElement.localName !== root || elements(xml, 'parsererror').length) invalid();
  return xml.documentElement;
}

function category(id, pattern = '') {
  if (id >= 14 && id <= 17) return 'date';
  if ((id >= 18 && id <= 21) || (id >= 45 && id <= 47)) return 'time';
  if (id === 22) return 'both';
  if (id === 9 || id === 10) return 'percent';
  const clean = pattern
    .slice(0, 200)
    .replace(/"[^"]*"|\\.|\[[^\]]*\]/g, '')
    .toLowerCase();
  const date = /[yd]/.test(clean),
    time = /[hs]/.test(clean);
  if (date && time) return 'both';
  if (date) return 'date';
  if (time) return 'time';
  if (clean.includes('%')) return 'percent';
  if (/^0{2,24}$/.test(clean)) return clean;
  return 'number';
}
function formats(styles) {
  if (!styles) return [];
  const custom = new Map(
    elements(child(styles, 'numFmts'), 'numFmt').map(el => [
      Number(el.getAttribute('numFmtId')),
      el.getAttribute('formatCode') || ''
    ])
  );
  return elements(child(styles, 'cellXfs'), 'xf').map(el => {
    const id = Number(el.getAttribute('numFmtId'));
    return category(id, custom.get(id));
  });
}
export function displayNumber(raw, kind, epoch1904 = false) {
  if (!raw) return '';
  const n = Number(raw);
  if (!Number.isFinite(n)) invalid();
  if (kind === 'percent')
    return (
      Number((n * 100).toFixed(6))
        .toString()
        .replace('.', ',') + ' %'
    );
  if (kind?.startsWith('00') && Number.isInteger(n) && n >= 0) return raw.padStart(kind.length, '0');
  if (kind === 'date' || kind === 'both' || kind === 'time') {
    if (n < 0 || n > 2958465) invalid();
    const base = epoch1904 ? Date.UTC(1904, 0, 1) : Date.UTC(1899, 11, n < 60 ? 31 : 30);
    const moment = new Date(base + Math.round(n * 86400) * 1000);
    const two = x => String(x).padStart(2, '0');
    const date = [two(moment.getUTCDate()), two(moment.getUTCMonth() + 1), moment.getUTCFullYear()].join('.');
    const time = two(moment.getUTCHours()) + ':' + two(moment.getUTCMinutes());
    if (kind === 'both') return date + ' ' + time;
    return kind === 'time' ? time : date;
  }
  // Excel can serialize 69,90 as 69.90000000000001. Only remove
  // floating-point noise next to a cent, never round an actual third digit.
  const cents = Math.round(n * 100);
  if (Number.isSafeInteger(cents) && Math.abs(n - cents / 100) <= Math.abs(n) * Number.EPSILON * 2)
    return String(cents / 100).replace('.', ',');
  return raw.replace('.', ',');
}
function textRuns(el) {
  if (!el) return '';
  return [...el.children]
    .map(c =>
      c.localName === 't' ? c.textContent : c.localName === 'r' ? child(c, 't')?.textContent || '' : ''
    )
    .join('');
}
function cellText(cell, strings, styles, epoch) {
  if (child(cell, 'f'))
    throw Error(
      'Formel in ' + cell.getAttribute('r') + '. Bitte kopiere die Werte und füge sie als Text ein.'
    );
  const type = cell.getAttribute('t') || 'n';
  const raw = child(cell, 'v')?.textContent?.trim() || '';
  if (type === 'inlineStr') return textRuns(child(cell, 'is'));
  if (type === 's') {
    const i = Number(raw);
    if (!raw || !Number.isInteger(i) || i < 0 || i >= strings.length) invalid();
    return strings[i];
  }
  if (type === 'b') return raw === '1' ? 'Ja' : 'Nein';
  if (type === 'str' || type === 'd') return raw;
  if (type === 'n') return displayNumber(raw, styles[Number(cell.getAttribute('s'))], epoch);
  if (type === 'e') throw Error('Bitte die fehlerhafte Zelle ' + cell.getAttribute('r') + ' prüfen.');
  invalid();
}
function sheetRows(xml, strings, styles, epoch) {
  if (!xml) invalid();
  const rows = [];
  let chars = 0,
    max = 0;
  const columns = new Set(),
    hidden = new Set();
  for (const col of elements(child(xml, 'cols'), 'col')) {
    if (!['1', 'true'].includes(col.getAttribute('hidden'))) continue;
    const min = Number(col.getAttribute('min')),
      max = Number(col.getAttribute('max'));
    if (!Number.isInteger(min) || min < 1 || !Number.isInteger(max) || max < min) invalid();
    for (let k = min; k <= Math.min(max, 80); k++) hidden.add(k);
  }
  for (const row of elements(child(xml, 'sheetData'), 'row')) {
    if (['1', 'true'].includes(row.getAttribute('hidden'))) continue;
    const cells = new Map();
    for (const cell of elements(row, 'c')) {
      const addr = /^([A-Z]{1,3})[1-9]\d{0,6}$/.exec(cell.getAttribute('r') || '');
      if (!addr) invalid();
      const pos = [...addr[1]].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0);
      if (hidden.has(pos)) continue;
      const content = cellText(cell, strings, styles, epoch).trim();
      if (!content) continue;
      chars += content.length;
      if (chars > sheetLimit || pos > 80 || rows.length > 100)
        throw Error('Bitte höchstens 80 Spalten, 100 Datenzeilen und 64.000 Zeichen auswählen.');
      if (cells.has(pos)) invalid();
      cells.set(pos, content);
      columns.add(pos);
      max = Math.max(pos, max);
    }
    if (cells.size) rows.push(cells);
  }
  if (!rows.length) throw Error('Das Tabellenblatt ist leer.');
  const keys = Array.from({length: max}, (_, i) => i + 1).filter(i => columns.has(i));
  return rows.map(row => keys.map(col => row.get(col) || ''));
}
export async function excelWorkbook(file) {
  const part = await sheetParts(file);
  const book = parse(await part('xl/workbook.xml'), 'workbook');
  const relations = parse(await part('xl/_rels/workbook.xml.rels'), 'Relationships');
  if (!book || !relations) invalid();
  const epoch = ['1', 'true'].includes(child(book, 'workbookPr')?.getAttribute('date1904'));
  const paths = new Map();
  for (const edge of elements(relations, 'Relationship')) {
    if (edge.getAttribute('TargetMode') === 'External') continue;
    const path = (edge.getAttribute('Target') || '').replace(/^\/xl\//, '');
    if (/^worksheets\/[a-zA-Z0-9_-]+\.xml$/.test(path)) paths.set(edge.getAttribute('Id'), 'xl/' + path);
  }
  const sheets = [];
  for (const node of elements(child(book, 'sheets'), 'sheet')) {
    if ((node.getAttribute('state') || 'visible') !== 'visible') continue;
    const id = [...node.attributes].find(a => a.localName === 'id')?.value;
    const path = paths.get(id),
      name = node.getAttribute('name');
    if (path && name) sheets.push({name, path});
  }
  if (!sheets.length) invalid();
  const strings = elements(parse(await part('xl/sharedStrings.xml', true), 'sst'), 'si').map(textRuns);
  const styles = formats(parse(await part('xl/styles.xml', true), 'styleSheet'));
  return {
    names: sheets.map(sheet => sheet.name),
    async read(index) {
      if (!sheets[index]) invalid();
      const xml = parse(await part(sheets[index].path), 'worksheet');
      return sheetText(sheetRows(xml, strings, styles, epoch));
    }
  };
}

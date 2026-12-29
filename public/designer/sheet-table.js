// Plain text only. Clipboard TSV, German semicolon-separated lists and CSV
// share one parser. Never interpret table content as HTML or expressions.
export const sheetLimit = 64000;
export const fileTypes =
  '.xlsx,.csv,.tsv,.txt,text/csv,text/tab-separated-values,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
export const sheetKey = name => name.normalize('NFC').trim().replace(/\s+/gu, ' ').toLocaleLowerCase('de-DE');
export function sheetText(rows) {
  const cell = value => (/["\r\n;\t]/.test(value) ? '"' + value.replaceAll('"', '""') + '"' : value);
  const text = rows.map(row => row.map(cell).join('\t')).join('\n');
  if (text.length > sheetLimit) throw Error('Bitte maximal 64.000 Zeichen je Tabellenblatt verwenden.');
  return text;
}
function delimiter(source) {
  let quoted = false,
    comma = false,
    semicolon = false;
  for (let i = 0; i < source.length; i++) {
    const c = source[i];
    if (c === '"') quoted = !quoted;
    if (quoted) continue;
    if (c === '\t') return '\t';
    if (c === ';') semicolon = true;
    if (c === ',') comma = true;
    if (c === '\r' || c === '\n') break;
  }
  return semicolon ? ';' : comma ? ',' : '\t';
}
export function readTable(source) {
  const text = source.replace(/^\uFEFF/, '').replace(/^(?:[ \t]*\r?\n)+/, '');
  if (!text.trim() || text.length > sheetLimit)
    throw Error('Bitte eine Tabelle mit maximal 64.000 Zeichen einfügen.');
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(text))
    throw Error('Die Tabelle enthält ungültige Steuerzeichen.');
  const sep = delimiter(text);
  const rows = [];
  let row = [],
    cell = '',
    quoted = false,
    closed = false;
  function field() {
    if (row.length >= 80) throw Error('Bitte höchstens 80 Spalten verwenden.');
    row.push(cell.trim());
    cell = '';
    closed = false;
  }
  function record() {
    field();
    if (row.some(Boolean)) rows.push(row);
    if (rows.length > 101) throw Error('Bitte höchstens 100 Datenzeilen einfügen.');
    row = [];
  }
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          quoted = false;
          closed = true;
        }
      } else cell += c;
    } else if (c === sep) field();
    else if (c === '\n' || c === '\r') {
      record();
      if (c === '\r' && text[i + 1] === '\n') i++;
    } else if (closed) {
      if (c !== ' ') throw Error('Nach einem Anführungszeichen fehlt ein Trennzeichen.');
    } else if (c === '"' && !cell.trim()) {
      quoted = true;
      cell = '';
    } else cell += c;
  }
  if (quoted) throw Error('Eine Zelle hat ein offenes Anführungszeichen.');
  record();
  return rows;
}
export function tableWithHeader(text) {
  const [headers, ...rows] = readTable(text);
  if (!headers || !rows.length) throw Error('Bitte Spaltennamen und mindestens eine Datenzeile einfügen.');
  if (headers.some(name => !name || name.length > 80))
    throw Error('Jede Spalte braucht einen Namen mit höchstens 80 Zeichen.');
  if (new Set(headers.map(sheetKey)).size !== headers.length)
    throw Error('Bitte jeden Spaltennamen nur einmal verwenden.');
  return {
    headers,
    rows: rows.map((row, i) => {
      if (row.length > headers.length) throw Error('Zeile ' + (i + 2) + ' enthält zu viele Werte.');
      return headers.map((_, j) => row[j] || '');
    })
  };
}
export function columnName(index) {
  let name = '';
  for (let i = index + 1; i > 0; i = Math.floor((i - 1) / 26))
    name = String.fromCharCode(65 + ((i - 1) % 26)) + name;
  return name;
}

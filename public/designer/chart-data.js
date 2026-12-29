import {chartKeys, chartLimits, chartIssue, chartNumber, chartAmount} from '../workflows/design-model.mjs';
import {readTable} from './sheet-table.js';

export const chartPalettes = {
  Indigo: ['#5744d4', '#ff8766', '#19ad99', '#fcba4c', '#bb6dbd', '#608aec'],
  Salbei: ['#0b5b44', '#b1d452', '#f8b045', '#4eb19b', '#c37c4a', '#395440'],
  Ozean: ['#123995', '#22b8d5', '#ff8d52', '#82bcf5', '#7f6fe0', '#007783'],
  Abendrot: ['#b11944', '#fa7c5d', '#ecbf56', '#d685ab', '#9a5dc8', '#732c52'],
  Neon: ['#e4ff56', '#ada2ff', '#ff895f', '#48e7c2', '#fd8ad7', '#65c5ff'],
  Natur: ['#542e1b', '#d98035', '#b99269', '#969548', '#8c423e', '#f6c966']
};
export function chartDefaults() {
  return {
    chart: 'bars',
    cells: [
      ['Tag', 'Bestellungen'],
      ['Mo', '28'],
      ['Di', '45'],
      ['Mi', '35'],
      ['Do', '56'],
      ['Fr', '72']
    ],
    font: 'sans',
    swatches: [...chartPalettes.Indigo],
    ink: '#1c1938',
    paper: '#ffffff',
    legend: true,
    numbers: true,
    tableStyle: 'band',
    emphasis: 0,
    labelScale: 1
  };
}
export function chartValues(layer) {
  return structuredClone(Object.fromEntries(chartKeys.map(key => [key, layer[key]])));
}
export function chartRows(text) {
  const rows = readTable(text);
  if (!rows.length) throw Error('Bitte eine Tabelle mit Kopfzeile einfügen.');
  const count = Math.max(...rows.map(r => r.length));
  const cells = rows.map(row =>
    Array.from({length: count}, (_, i) => (row[i] || '').replace(/[\r\n\t]+/g, ' '))
  );
  const issue = chartIssue({chart: 'table', cells});
  if (issue) throw Error(issue);
  return cells;
}
// Spreadsheet paste can target an individual cell or replace the entire grid.
// Do not truncate excess rows, columns or long labels without warning.
export function pasteCells(current, row, column, text) {
  const block = readTable(text);
  if (!block.length) throw Error('Bitte Daten einfügen.');
  const m = Math.max(current.length, row + block.length);
  const n = Math.max(current[0].length, column + Math.max(...block.map(r => r.length)));
  if (m > chartLimits.rows || n > chartLimits.columns) throw Error('Die Auswahl passt nicht in die Tabelle.');
  const cells = Array.from({length: m}, (_, i) =>
    Array.from({length: n}, (_, j) => block[i - row]?.[j - column] ?? current[i]?.[j] ?? '')
  );
  const issue = chartIssue({chart: 'table', cells});
  if (issue) throw Error(issue);
  return cells;
}
export function editRows(layer, key, index = 0) {
  const {cells} = layer,
    n = cells[0].length;
  const error = () => {
    throw Error('Diese Änderung ist nicht möglich.');
  };
  if (key === 'row') {
    if (cells.length >= chartLimits.rows) error();
    cells.push(Array.from({length: n}, (_, j) => (j && layer.chart !== 'table' ? '0' : '')));
    return;
  }
  if (key === 'column') {
    if (n >= chartLimits.columns) error();
    cells.forEach((row, i) => row.push(i === 0 ? 'Serie ' + n : layer.chart === 'table' ? '' : '0'));
    return;
  }
  if (key === 'remove-col') {
    if (n <= 2 || index < 1 || index >= n) error();
    cells.forEach(row => row.splice(index, 1));
    return;
  }
  if (index <= 0 || index >= cells.length) error();
  const focus = cells[layer.emphasis];
  if (key === 'remove') {
    if (cells.length <= 2) error();
    cells.splice(index, 1);
  } else if (key === 'emphasis') {
    layer.emphasis = layer.emphasis === index ? 0 : index;
    return;
  } else if (key === 'duplicate') {
    if (cells.length >= chartLimits.rows) error();
    cells.splice(index + 1, 0, [...cells[index]]);
  } else {
    const pos = index + (key === 'up' ? -1 : key === 'down' ? 1 : 0);
    if (pos <= 0 || pos >= cells.length || index === pos) error();
    [cells[index], cells[pos]] = [cells[pos], cells[index]];
  }
  layer.emphasis = Math.max(0, cells.indexOf(focus));
}
export function sortCells(item, column, asc) {
  const [first, ...rows] = item.cells,
    active = item.cells[item.emphasis];
  rows.sort((a, b) => {
    const av = chartNumber(a[column]),
      bv = chartNumber(b[column]);
    return (
      (asc ? 1 : -1) *
      (av !== null && bv !== null ? av - bv : a[column].localeCompare(b[column], 'de', {numeric: true}))
    );
  });
  item.cells = [first, ...rows];
  item.emphasis = item.cells.indexOf(active);
}
export function totalLabel(body, value) {
  const units = new Set(body.map(row => chartAmount(row[1])?.unit).filter(Boolean));
  const digits = body.map(row => /([.,])(\d+)(?!.*[.,])/.exec(row[1])?.[2].length || 0);
  const number = value.toLocaleString('de-DE', {maximumFractionDigits: Math.min(12, Math.max(0, ...digits))});
  return number + (units.size === 1 ? ' ' + [...units][0] : '');
}
export function dataSeries(item) {
  const [header, ...body] = item.cells;
  const values = body.map(row => row.slice(1).map(chartNumber));
  const flat = values.flat(),
    min = Math.min(0, ...flat),
    max = Math.max(0, ...flat);
  return {
    header,
    body,
    values,
    min,
    max,
    span: max - min || 1,
    total: values.reduce((sum, row) => sum + row[0], 0)
  };
}

import {chartTypes, chartLimits, tableStyles, designFonts} from '../workflows/design-model.mjs';
import {chartPalettes} from './chart-data.js';
import {fileTypes, columnName} from './sheet-table.js';
import {btn, esc, icon, small, tabs} from './ui.js';
const choices = {
  table: 'table',
  bars: 'chartbars',
  columns: 'chart',
  ring: 'chartring',
  line: 'chartline',
  area: 'chartarea',
  pie: 'chartpie',
  stack: 'chartstack'
};
const toggle = (field, label, value) =>
  `<label class="gd-check"><input type="checkbox" data-chart-field="${field}" ${value ? 'checked' : ''}>${label}</label>`;
const palette = title =>
  `<button type="button" data-chart-palette="${title}" title="${title}" aria-label="${title}"><canvas aria-hidden="true" width="216" height="48"></canvas></button>`;
const select = (key, label, options, option) =>
  `<label>${label}<select data-chart-field="${key}">${Object.entries(options)
    .map(([k, name]) => `<option value="${esc(k)}" ${k === option ? 'selected' : ''}>${esc(name)}</option>`)
    .join('')}</select></label>`;
function inkInput(id, label, value) {
  return `<label title="${label}"><input type="color" data-chart-color="${id}" aria-label="${label}" value="${value}"></label>`;
}
export function chartLook(item) {
  const table = item.chart === 'table',
    plain = item.paper === 'transparent';
  return `<div class="gd-chart-look">
   <div class="gd-graph-setting">${select('font', 'Schrift', designFonts, item.font)}
   <label>Größe <span data-chart-pct>${Math.round(item.labelScale * 100)} %</span>
   <input type="range" min="65" max="150" value="${Math.round(item.labelScale * 100)}" data-chart-scale aria-label="Schriftgröße in Prozent"></label></div>
   <div class="gd-chart-options">${toggle('legend', table ? 'Kopfzeile' : 'Legende', item.legend)}
    ${table ? select('tableStyle', 'Stil', tableStyles, item.tableStyle) : toggle('numbers', 'Werte', item.numbers)}
   </div>
   <div class="gd-chart-ink">
    <span>Text ${inkInput('ink', 'Textfarbe', item.ink)}</span>
    <span>Fläche ${inkInput('paper', 'Hintergrundfarbe', plain ? '#ffffff' : item.paper)}</span>
    ${toggle('plain', 'Transparent', plain)}
   </div>
   <div class="gd-chart-colors">${item.swatches.map((value, i) => inkInput(i, 'Farbe ' + (i + 1), value)).join('')}</div>
   <div class="gd-chart-pairs" role="group" aria-label="Farbpaletten">${Object.entries(chartPalettes)
     .map(([name]) => palette(name))
     .join('')}</div>
  </div>`;
}
export function chartGrid({cells, emphasis}, selected) {
  const rows = cells.length,
    n = cells[0].length;
  const tools = `<div class="gd-chart-inline">
  ${small('chart-choose', 'upload', 'Excel oder CSV öffnen')}
  <input type="file" accept="${fileTypes}" data-chart-file hidden>
  ${btn('chart-import', 'copy', 'Einfügen', 'gd-plain', '', 'title="Tabelle aus der Zwischenablage" aria-label="Tabelle aus der Zwischenablage einfügen"')}
  ${small('chart-file', 'download', 'Als Excel-Datei herunterladen')}
  <span></span>
  ${btn('chart-row', 'plus', 'Zeile', 'gd-soft', 'row', rows >= chartLimits.rows ? 'disabled' : '')}
  ${btn('chart-row', 'plus', 'Spalte', 'gd-soft', 'column', n >= chartLimits.columns ? 'disabled' : '')}
 </div>`;
  const headers = cells[0]
    .map(
      (_, i) =>
        `<th scope="col">${btn('chart-sort', 'sort', columnName(i), 'gd-plain', String(i), 'title="Spalte ' + columnName(i) + ' sortieren" aria-label="Nach Spalte ' + columnName(i) + ' sortieren"')}${i && n > 2 ? small('chart-column', 'x', 'Spalte ' + columnName(i) + ' löschen', String(i)) : ''}</th>`
    )
    .join('');
  const body = cells
    .map(
      (row, i) =>
        `<tr data-row="${i}" data-active="${i === selected}" data-accent="${!!i && i === emphasis}"><th scope="row">${i ? btn('chart-focus', '', String(i), 'gd-plain', String(i), 'aria-label="Zeile ' + i + ' wählen"') : icon('table')}</th>${row.map((v, j) => `<td><input data-row-cell="${i}" data-col-cell="${j}" aria-label="${columnName(j) + (i + 1)}" value="${esc(v)}" placeholder="${i ? '…' : 'Titel'}" maxlength="${chartLimits.length}" autocomplete="off"></td>`).join('')}</tr>`
    )
    .join('');
  return `${tools}<div class="gd-chart-sheet"><table aria-label="Daten bearbeiten"><thead><tr><th></th>${headers}</tr></thead><tbody>${body}</tbody></table></div>
 <div class="gd-chart-inline gd-chart-row">
  <small data-row-number>Zeile ${selected}</small>
  ${small('chart-row', 'chevron-up', 'Zeile nach oben', 'up')}
  ${small('chart-row', 'chevron-down', 'Zeile nach unten', 'down')}
  ${small('chart-row', 'copy', 'Zeile duplizieren', 'duplicate')}
  ${small('chart-row', 'trash', 'Zeile löschen', 'remove')}
  <span></span>
  ${btn('chart-row', 'tag', 'Markieren', 'gd-soft', 'emphasis', 'aria-pressed="' + (selected === emphasis) + '"')}
 </div>`;
}
export function chartDialogBody(item, editing) {
  return `<div class="gd-chart-body">
  <div class="gd-chart-types" role="group" aria-label="Darstellung">
  ${tabs(
    Object.entries(chartTypes).map(([key, name]) => [key, name, choices[key]]),
    item.chart,
    'chart-type'
  )}
  </div>
  <div class="gd-chart-view">
   <div class="gd-chart-preview"><canvas width="720" height="720" aria-label="Vorschau"></canvas></div>
   <div class="gd-mode-row">${tabs(
     [
       ['focus', 'Detail'],
       ['page', 'Im Design']
     ],
     editing ? 'page' : 'focus',
     'chart-view'
   )}</div>
  </div>
  <div class="gd-chart-edit">
   <div class="gd-chart-top"><div class="gd-mode-row">${tabs(
     [
       ['data', 'Daten', 'table'],
       ['look', 'Design', 'palette']
     ],
     'data',
     'chart-tab'
   )}</div>
    ${small('chart-undo', 'undo', 'Letzte Änderung zurück', '', 'disabled')}${small('chart-redo', 'redo', 'Wiederholen', '', 'disabled')}
   </div>
   <div data-chart-editor></div>
  </div>
 </div>
 <footer class="gd-pop-foot">
  <small data-chart-status role="status"></small>
  ${btn('dismiss', '', 'Abbrechen')}
  ${btn('use-chart', editing ? 'check' : 'plus', editing ? 'Übernehmen' : 'Hinzufügen', 'gd-primary')}
 </footer>`;
}

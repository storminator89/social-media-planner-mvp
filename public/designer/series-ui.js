import {btn, esc, icon, small} from './ui.js';
import {fileTypes, sheetLimit} from './sheet-table.js';
import {altField} from './series-fields.js';
import {designLimits} from '../workflows/design-model.mjs';

export const seriesIntro = `<div class="gd-pop-body gd-batch-body">
 <div class="gd-batch-input">
  <section class="gd-batch-start">
    <button class="gd-btn gd-batch-drop" type="button" data-gd="batch-file">${icon('upload')}<b>Excel oder CSV öffnen</b><small>Datei hier ablegen</small></button>
    <input type="file" accept="${fileTypes}" data-batch-file hidden>
    <label>Tabelle einfügen<textarea data-batch-paste rows="5" spellcheck="false" maxlength="${sheetLimit}" placeholder="Erste Zeile mit Spaltennamen"></textarea></label>
    <div class="gd-batch-links">
     ${btn('batch-template', 'download', 'Excel-Vorlage', 'gd-soft')}
     ${btn('batch-sample', 'table', 'Beispiel', 'gd-plain')}
    </div>
  </section>
  <section class="gd-batch-mapping" hidden>
    <div class="gd-mode-row">
     ${btn('batch-tab', '', 'Felder', 'gd-tab', 'columns', 'aria-pressed="true"')}
     ${btn('batch-tab', '', 'Zeilen', 'gd-tab', 'rows')}
    </div>
    <div class="gd-bindings"></div>
    <div class="gd-batch-rows" hidden></div>
  </section>
 </div>
 <section class="gd-batch-preview">
   <div class="gd-batch-frame"><div><canvas aria-label="Vorschau der Seite"></canvas><i hidden></i></div></div>
   <div class="gd-batch-choose" hidden>
    ${small('batch-prev', 'chevron-left', 'Vorige Zeile')}
    <div class="gd-batch-thumbs"></div>
    ${small('batch-next', 'chevron-right', 'Nächste Zeile')}
   </div>
 </section>
</div>
<footer class="gd-pop-foot gd-batch-foot">
 ${btn('batch-back', 'chevron-left', 'Tabelle', 'gd-plain', '', 'hidden')}
 <small role="status"></small>
 ${btn('batch-read', 'chevron-right', 'Vorschau', 'gd-primary')}
 ${btn('batch-create', 'layers', 'Serie erstellen', 'gd-primary', '', 'hidden')}
</footer>`;

const option = (value, label, current) =>
  `<option value="${esc(value)}" ${current === value ? 'selected' : ''}>${esc(label)}</option>`;
export function renderLinks(fields, headers, links) {
  return fields
    .map(field => {
      const active = links.get(field.id);
      const name = field.subject ? 'Motiv' : 'Foto';
      return `<div class="gd-bind" data-bound="${!!active}" data-bind-id="${field.id}">
   <span class="gd-batch-symbol">${icon(field.photo ? 'image' : field.link ? 'qr' : field.id === altField ? 'label' : 'type')}</span>
   ${field.photo ? `<button type="button" class="gd-bind-image" data-gd="batch-image" data-value="${field.id}" title="${name} für diese Zeile ändern" aria-label="${esc(field.label)} für diese Zeile ändern"><span><b>${esc(field.label)}</b><small></small></span>${icon('image-plus')}</button>` : `<span><b>${esc(field.label)}</b><small></small></span>`}
   <span class="gd-bind-choice"><select data-bind="${field.id}" aria-label="Spalte für ${esc(field.label)}">
    ${option('', field.id === altField ? 'Automatisch' : 'Wie Vorlage', active)}
    ${field.tokens.length ? option('tokens', 'Platzhalter', active) : ''}
    ${headers.map((header, i) => option(String(i), header, active)).join('')}
   </select>${icon('chevron-down')}</span></div>`;
    })
    .join('');
}
export function renderRows(table, selected, focus, editing, errors) {
  const count = table.rows.length;
  const all = selected.size === Math.min(count, designLimits.pages);
  const title = count <= designLimits.pages ? 'Alle auswählen' : 'Erste zehn';
  const head = `<div class="gd-batch-list-head"><small>${selected.size} von ${count}</small>${btn('batch-toggle', '', all ? 'Auswahl aufheben' : title, 'gd-plain')}</div>`;
  return (
    head +
    table.rows
      .map((row, i) => {
        const label = row.find(Boolean) || 'Ohne Inhalt';
        const edit = editing === i;
        const error = errors.get(i);
        return `<div class="gd-batch-row" data-view="${i}" data-error="${!!error}" aria-current="${i === focus}">
    <label class="gd-check"><input type="checkbox" data-batch-row="${i}" aria-label="Zeile ${i + 1} übernehmen" ${selected.has(i) ? 'checked' : ''}></label>
    <button type="button" data-gd="batch-row-view" data-value="${i}"><small>${i + 1}</small><b>${esc(label)}</b>${error ? icon('alert') : ''}</button>
    ${small('batch-edit', edit ? 'chevron-up' : 'edit', 'Zeile ' + (i + 1) + ' bearbeiten', String(i), 'aria-expanded="' + edit + '"')}
    ${edit ? `<div class="gd-batch-cells">${table.headers.map((name, j) => `<label>${esc(name)}<textarea data-cell-number="${j}" rows="${Math.min(4, 1 + Math.floor(row[j].length / 32))}" maxlength="${designLimits.text}">${esc(row[j])}</textarea></label>`).join('')}</div>` : ''}
   </div>`;
      })
      .join('')
  );
}
export function photoRepair(error) {
  return `<div class="gd-batch-repair">
  <strong>${esc(error.message)}</strong>
  ${btn('batch-image', 'image-plus', error.subject ? 'Motiv wählen' : 'Foto auswählen', 'gd-primary', error.photo)}
 </div>`;
}

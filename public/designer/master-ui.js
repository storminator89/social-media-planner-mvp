import {btn, esc, icon, small} from './ui.js';
import {designLimits} from '../workflows/design-model.mjs';

export const masterPanel = (name, templates, editing, insert, pages) => `
<div class="gd-pop-body gd-batch-body">
<section class="gd-batch-input gd-master-setup">
  ${
    editing && templates?.length
      ? `<label>Speichern als<select data-overwrite>
   <option value="">Neue Vorlage</option>
   <optgroup label="Vorlage ersetzen">${templates.map(t => `<option value="${esc(t.id)}">${esc(t.name)}</option>`).join('')}</optgroup></select></label>`
      : ''
  }
  ${!insert ? `<label>${editing ? 'Vorlagenname' : 'Designname'}<input type="text" data-master-name maxlength="90" value="${esc(name)}"></label>` : ''}
  <div data-master-format></div>
  ${!editing && pages.length > 1 ? `<div class="gd-master-picks"><b>Seiten</b><div role="group" aria-label="Seiten auswählen">${pages.map((_, i) => btn('pick-page', '', String(i + 1), 'gd-tab', i, `aria-label="Seite ${i + 1} übernehmen"`)).join('')}</div></div>` : ''}
  <section class="gd-master-fields"></section>
</section>
<section class="gd-batch-preview">
 <div class="gd-batch-frame"><div><canvas aria-label="Vorschau der Vorlage"></canvas><i hidden></i></div></div>
 <div class="gd-batch-choose" ${pages.length === 1 ? 'hidden' : ''}>
 ${small('master-prev', 'chevron-left', 'Vorherige Seite')}<div class="gd-batch-thumbs"></div>${small('master-next', 'chevron-right', 'Nächste Seite')}
 </div>
</section>
</div>
<footer class="gd-pop-foot gd-batch-foot">
 <small role="status" aria-live="polite"></small>
 ${btn('dismiss', '', 'Abbrechen', 'gd-plain')}
 ${btn('master-apply', editing ? 'design' : insert ? 'layers' : 'copy', editing ? 'Speichern' : insert ? 'Einfügen' : 'Design erstellen', 'gd-primary')}
</footer>`;
const targetCount = f =>
  f.targets.length > 1
    ? `<small title="Seiten mit gemeinsamem Feld">${icon('layers')} <span>${f.targets.length}</span></small>`
    : f.multiplePages
      ? `<small>Seite ${f.targets[0][0] + 1}</small>`
      : '';
export const fieldToggle = (field, index, images) => `
<div class="gd-master-choice" data-row="${index}">
  <label>
    <input type="checkbox" data-enable="${index}" ${field.selected ? 'checked' : ''}>
    ${icon(field.photo ? 'image' : field.link ? 'qr' : 'text')}
    <span>${esc((field.photo ? images.name(field.source) : field.value) || field.label)}</span>
    ${targetCount(field)}
  </label>
  <input type="text" data-field-name="${index}" aria-label="Feldname ${index + 1}" maxlength="${designLimits.layerName}" value="${esc(field.label)}" ${field.selected ? '' : 'hidden'}>
</div>`;

export function fieldInput(field, index) {
  const name = `<span>${esc(field.label)} ${targetCount(field)}</span>`;
  if (field.photo)
    return `<button type="button" class="gd-master-photo" data-photo-field="${index}" data-row="${index}">
    <canvas aria-hidden="true"></canvas>${name}${icon('image-plus')}
  </button>`;
  const attrs = `data-master-value="${index}" maxlength="${field.role ? 100 : designLimits.text}"`;
  const large = !field.link && !field.role && (field.value.length > 42 || field.value.includes('\n'));
  const decimal = ['price', 'old', 'reference'].includes(field.role);
  return `<label class="gd-master-text" data-row="${index}">${name}
  ${large ? `<textarea rows="3" ${attrs}>${esc(field.value)}</textarea>` : `<input type="text" ${attrs} ${decimal ? 'inputmode="decimal"' : ''} value="${esc(field.value)}">`}
  </label>`;
}

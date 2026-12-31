import {designFonts} from '../workflows/design-model.mjs';
import {btn, esc, small, tabs} from './ui.js';
import {fontRoles, fontDefaults, previewLogo} from './brand-board.js';

const markup = (key, text, on = false) =>
  `<label class="gd-check"><input type="checkbox" data-kit-pref="${key}" ${on ? 'checked' : ''}> ${text}</label>`;
const pair = (label, key, value) =>
  `<label>${label}<input type="text" autocomplete="off" data-kit-field="${key}" maxlength="140" value="${esc(value)}"></label>`;
const fontMenu = (role, name, id) => `<label>${name}<select data-kit-font="${role}">
 ${Object.entries(designFonts)
   .sort((a, b) => a[1].localeCompare(b[1], 'de'))
   .map(([key, title]) => `<option value="${key}" ${key === id ? 'selected' : ''}>${esc(title)}</option>`)
   .join('')}</select></label>`;
export function brandFields(kit, active, canPick) {
  return `<div class="gd-kit-grid">
 <div class="gd-kit-study"><div class="gd-kit-board"></div></div>
 <div class="gd-kit-fields">
 <div class="gd-mode-row" role="group" aria-label="Marke bearbeiten">${tabs(
   [
     ['data', 'Profil'],
     ['colors', 'Farben'],
     ['fonts', 'Schriften']
   ],
   'data',
   'kit-tab'
 )}</div>
 <div class="gd-kit-form">
 <section data-kit-section="data">
  ${pair('Markenname', 'brand', kit.brand)}
  ${pair('Adresse oder Hinweis', 'address', kit.address)}
  <div class="gd-kit-logo-group">
    <strong>Logos</strong>
    <div class="gd-kit-logos"></div>
    <div class="gd-kit-files">
      <input type="file" data-kit-upload hidden accept="image/png,image/webp,image/jpeg,image/svg+xml,.svg">
      ${btn('kit-add-file', 'upload', 'Hochladen', 'gd-soft')}
      ${canPick ? btn('kit-add-media', 'image', 'Mediathek', 'gd-soft') : ''}
    </div>
    <div class="gd-kit-matte" hidden>
      <label>Logo-Hintergrund<select data-kit-matte>
      <option value="">Ohne</option><option value="light">Hell</option><option value="dark">Dunkel</option></select></label>
    </div>
    <small data-kit-hint></small>
  </div>
 </section>
 <section data-kit-section="colors" hidden>
  <div class="gd-kit-colors"></div>
  <div class="gd-kit-edit-color">
   <input type="color" data-kit-color aria-label="Farbe wählen">
   <input type="text" data-kit-code maxlength="7" spellcheck="false" aria-label="Farbcode">
   ${small('kit-swap', 'chevron-left', 'Nach links', '-1')}${small('kit-swap', 'chevron-right', 'Nach rechts', '1')}
   ${small('kit-remove-color', 'trash', 'Farbe entfernen')}
  </div>
  <div class="gd-kit-roles"></div>
  ${btn('kit-extract', 'picker', 'Farben aus Logo', 'gd-soft')}
 </section>
 <section data-kit-section="fonts" hidden>
  ${markup('font', 'Markenschriften', !!kit.fonts)}
  ${Object.entries(fontRoles)
    .map(([role, label]) => fontMenu(role, label, kit.fonts?.[role] || fontDefaults[role]))
    .join('')}
 </section>
 </div>
 ${markup('active', 'Standard für neue Angebote', active)}
 </div></div>
 <footer class="gd-pop-foot">
  <small role="alert"></small>
  ${btn('dismiss', '', 'Abbrechen', 'gd-plain')}
  ${btn('kit-store', 'check', 'Speichern', 'gd-primary')}
 </footer>`;
}
export function logoSlots(dlg, kit, logos) {
  const list = [kit.logo, ...kit.variants].filter(Boolean);
  const host = dlg.querySelector('.gd-kit-logos');
  host.hidden = !list.length;
  host.innerHTML = list
    .map(
      (key, i) => `<div class="gd-kit-asset">
  <button type="button" class="gd-kit-logo" data-gd="kit-primary" data-value="${esc(key)}"
    aria-label="${i + 1}. Logo als Hauptlogo verwenden" aria-pressed="${key === kit.logo}" title="${key === kit.logo ? 'Hauptlogo' : 'Als Hauptlogo verwenden'}">
    <canvas aria-hidden="true"></canvas>
    <span>${key === kit.logo ? 'Hauptlogo' : 'Variante ' + (kit.logo ? i : i + 1)}</span>
  </button>
  ${small('kit-remove-logo', 'x', 'Logo entfernen', key)}
 </div>`
    )
    .join('');
  host.querySelectorAll('canvas').forEach((el, i) => previewLogo(el, logos, list[i]));
  dlg.querySelector('.gd-kit-files').hidden = list.length >= 3;
  const matte = dlg.querySelector('.gd-kit-matte');
  matte.hidden = !kit.logo;
  matte.querySelector('select').value = kit.matte || '';
  dlg.querySelector('[data-gd="kit-extract"]').disabled = !kit.logo;
  const tip = dlg.querySelector('[data-kit-hint]');
  tip.textContent = logos.status();
  tip.hidden = !tip.textContent;
}
export function colorSlots(dlg, kit, index, update = true) {
  const box = dlg.querySelector('.gd-kit-colors');
  const colors = kit.colors;
  const editing = dlg.querySelector('.gd-kit-edit-color');
  if (update) {
    box.innerHTML =
      colors
        .map(
          (hex, i) =>
            `<button type="button" data-gd="kit-swatch" data-value="${i}" aria-label="Farbe ${i + 1}" aria-pressed="${index === i}"></button>`
        )
        .join('') + (colors.length < 8 ? small('kit-add-color', 'plus', 'Farbe hinzufügen') : '');
  }
  const pick = editing.querySelector('[data-kit-color]'),
    hex = editing.querySelector('[data-kit-code]');
  const roles = dlg.querySelector('.gd-kit-roles');
  editing.hidden = !colors.length;
  roles.textContent = !colors.length
    ? 'Keine Markenfarben'
    : index === 0
      ? 'Hintergrund'
      : index === 1
        ? 'Preisschild und Akzente'
        : 'Zusatzfarbe ' + (index - 1);
  if (!colors.length) return;
  box.querySelectorAll('[data-gd="kit-swatch"]').forEach((el, i) => {
    el.style.backgroundColor = colors[i];
    el.title = colors[i].toUpperCase();
  });
  if (document.activeElement !== pick) pick.value = colors[index];
  if (document.activeElement !== hex) hex.value = colors[index].toUpperCase();
  editing.querySelector('[data-value="-1"]').disabled = index === 0;
  editing.querySelector('[data-value="1"]').disabled = index === colors.length - 1;
}

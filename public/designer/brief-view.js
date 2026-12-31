import {btn, esc, icon, small} from './ui.js';
import {briefExamples} from './brief-text.js';
import {briefPresets} from './brief-presets.js';
import {pictureUrl} from './render.js';
import {designArtwork} from '../workflows/design-model.mjs';

export const suggestions = [
  'clay',
  'coffee',
  'alley',
  'beach',
  'coast',
  'berryfarm',
  'pastries',
  'apples',
  'gelato',
  'sprint',
  'speaker',
  'foliage'
];
const photos = () =>
  suggestions
    .map(
      key =>
        `<button type="button" class="gd-brief-pick" data-gd="brief-photo" data-value="${key}" title="${esc(designArtwork[key])}" aria-label="${esc(designArtwork[key])}"><img src="${pictureUrl('art:' + key)}" alt="" loading="lazy"></button>`
    )
    .join('');
export function briefView(kits, initial, assist) {
  return `<div class="gd-brief-body">
 <div class="gd-brief-controls">
   <div class="gd-mode-row">
    ${btn('brief-mode', 'image', 'Einzelbild', 'gd-tab', 'one')}
    ${btn('brief-mode', 'layers', 'Karussell', 'gd-tab', 'many')}
   </div>
   <div class="gd-brief-text">
   <textarea rows="7" name="brief-copy" aria-label="Text für das Design" placeholder="Überschrift zuerst, dann dein Text …" maxlength="20000">${esc(initial)}</textarea>
   <div class="gd-brief-tools">
    <small data-brief-count></small>
    ${small('brief-break', 'scissors', 'Seite am Cursor teilen (Strg + Eingabe)', '', 'aria-keyshortcuts="Control+Enter Meta+Enter"')}
    ${assist ? btn('brief-ai', 'sparkles', 'KI-Text', 'gd-textual', 'text') : ''}
   </div></div>
   <div class="gd-brief-chips" aria-label="Beispieltexte">${briefExamples.map((ex, i) => btn('brief-example', '', ex.label, 'gd-soft', String(i))).join('')}</div>
   <div class="gd-brief-photos">
     <div class="gd-brief-line"><b data-label>Foto</b>${btn('brief-repeat', 'copy', 'Auf alle Seiten', 'gd-textual')}</div>
     <div class="gd-brief-samples">
       ${small('brief-clear', 'x', 'Ohne Foto')}${photos()}
     </div>
     <div class="gd-brief-tools">
       ${btn('brief-add', 'upload', 'Hochladen', 'gd-outline')}
       ${btn('brief-library', 'image', 'Mediathek', 'gd-outline')}
       ${assist ? small('brief-ai', 'sparkles', 'KI-Bild erstellen', 'image') : ''}
       <input type="file" accept="image/png,image/jpeg,image/webp" multiple hidden>
     </div>
   </div>
   <div class="gd-brief-line gd-brief-style">
     ${kits.length ? `<label>Marke<select name="brief-brand"><option value="">Ohne Marke</option>${kits.map(k => `<option value="${esc(k.id)}">${esc(k.brand)}</option>`).join('')}</select></label>` : ''}
     <label>Farben<select name="brief-palette"><option value="style">Je Layout</option><option value="photo">Aus Foto</option>${kits.length ? '<option value="brand">Markenfarben</option>' : ''}</select></label>
   </div>
 </div>
 <div class="gd-brief-proofs">
   <div class="gd-brief-line gd-brief-format">${btn('brief-format', 'size', 'Format', 'gd-outline')}
   <div class="gd-brief-pager">${small('brief-prev', 'chevron-left', 'Vorige Seite')}<b data-brief-at></b>${small('brief-next', 'chevron-right', 'Nächste Seite')}</div></div>
   <div class="gd-brief-grid">${briefPresets
     .map(
       ({id, name}) => `
    <button type="button" data-gd="brief-layout" data-value="${id}">
     <span><canvas aria-hidden="true"></canvas><i>${icon('check')}</i></span>
     <b>${esc(name)}</b>
    </button>`
     )
     .join('')}</div>
   <div class="gd-brief-pages" aria-label="Seite wählen"></div>
 </div>
 </div>
 <footer class="gd-pop-foot gd-brief-foot">
  <small role="status" aria-live="polite"></small>
  ${btn('brief-preview', 'eye', 'Vorschau', 'gd-outline')}
  ${btn('brief-use', 'edit', 'Bearbeiten', 'gd-primary')}
 </footer>`;
}

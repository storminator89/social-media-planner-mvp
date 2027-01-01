import {switchEntry} from './switch-view.js';
import {imageSource} from './photo-fill.js';
import {btn, esc, icon, popup, small} from './ui.js';
import {rewrite, textMatches} from './text-tools.js';
import {designLimits, designArtwork} from '../workflows/design-model.mjs';

export const findButton = () => btn('find', 'search', 'Suchen und ersetzen', 'gd-outline');

// An optional date or price can be blank after trying a different picture.
// Keep hints in the editor only, including after clearing a populated field.
const photoFields = new Map([
  ['title', 'Überschrift'],
  ['sub', 'Zusatz'],
  ['brand', 'Absender'],
  ['time', 'Termin'],
  ['price', 'Preis'],
  ['kicker', 'Rubrik oder Anbieter'],
  ['label-1', 'Erster Anbieter'],
  ['label-2', 'Zweiter Anbieter']
]);

// Use the real layer IDs, including on duplicated pages. Never put user text
// into an attribute without escaping it or interpret it as rich clipboard HTML.
export function quickPanel(s) {
  const available = s.layers.filter(l => !l.locked && !l.hidden);
  const fields = available.filter(l => l.type === 'text').sort((a, b) => a.y - b.y || a.x - b.x);
  const photos = available.filter(l => l.id !== 'print-scene' && imageSource(l));
  const charts = available.filter(l => l.type === 'chart');
  const codes = available.filter(l => l.type === 'qr');
  return `<div class="gd-panel-stack gd-quick-edit">
    ${switchEntry(s.page)}
    ${charts.map(l => btn('edit-chart', l.chart === 'table' ? 'table' : 'chart', (l.chart === 'table' ? 'Tabelle' : 'Diagramm') + ' bearbeiten', 'gd-soft', l.id)).join('')}
    ${codes.map(l => btn('edit-qr', 'qr', l.link ? 'QR · ' + new URL(l.link).host : 'QR-Link hinterlegen', 'gd-soft', l.id)).join('')}
    ${
      photos.length
        ? `<section><h3>Fotos</h3><div class="gd-quick-pics">${photos
            .map(
              (item, i) =>
                `<button type="button" class="gd-pic" data-gd="quick-photo" data-value="${item.id}" aria-label="${item.id.startsWith('ai-logo') ? 'Firmenlogo ersetzen' : `Foto ${i + 1} ersetzen`}" title="${esc(designArtwork[imageSource(item).slice(4)] || 'Foto ersetzen')}">
       <canvas data-layer-preview="${esc(item.id)}" data-art="${esc(imageSource(item))}" aria-hidden="true"></canvas><span>${icon('image-plus')}</span></button>`
            )
            .join('')}</div>${photos
            .filter(l => l.panorama)
            .map(l => btn('panorama', 'panorama', 'Panorama bearbeiten', 'gd-soft', l.id))
            .join('')}</section>`
        : ''
    }
    ${
      fields.length
        ? `<section><h3>Texte</h3><div class="gd-quick-fields">${fields
            .map((item, i) => {
              const role = /^(foto|ki)-/.test(s.page.template) && photoFields.get(item.id);
              const label = role || 'Text ' + (i + 1);
              return `<div data-quick-row="${item.id}" class="gd-quick-line" data-active="${s.ids.includes(item.id)}">
        <textarea rows="${Math.max(1, Math.min(4, item.text.split('\n').length))}" data-quick="${item.id}"
           spellcheck="true" maxlength="${designLimits.text}" aria-label="${label}"
           placeholder="${label}">${esc(item.text)}</textarea>
        ${small('quick-type', 'type', label + ' im Motiv formatieren', item.id)}
      </div>`;
            })
            .join('')}</div></section>`
        : ''
    }
    ${!photos.length && !fields.length && !codes.length && !charts.length ? '<small>Keine bearbeitbaren Inhalte auf dieser Seite.</small>' : ''}
    ${photos.length || fields.length || codes.length ? btn('series', 'table', 'Serie aus Tabelle', 'gd-soft') : ''}
    ${findButton()}
  </div>`;
}

export function quickHighlight(root, id) {
  for (const row of root.querySelectorAll('[data-quick-row]'))
    row.dataset.active = String(row.dataset.quickRow === id);
}

export function findAndReplace({root, s, notify}) {
  const modal = popup(
    root,
    'Suchen und ersetzen',
    `<div class="gd-pop-body gd-find">
   <label>Suchen<input type="text" maxlength="180" data-find autocomplete="off"></label>
   <label>Ersetzen durch<input type="text" maxlength="180" data-replace autocomplete="off"></label>
   ${s.data.pages.length > 1 ? '<label class="gd-check"><input type="checkbox" checked data-find-pages>Alle Seiten</label>' : ''}
   <div data-find-results></div>
   <div class="gd-row"><small role="status" data-find-count></small>${btn('apply-replace', 'check', 'Alle ersetzen', 'gd-primary')}</div>
  </div>`,
    'gd-find-popup'
  );
  const q = key => modal.querySelector(key);
  const needle = q('[data-find]'),
    replacement = q('[data-replace]'),
    all = q('[data-find-pages]');
  const button = q('[data-gd="apply-replace"]');
  function review() {
    const matches = textMatches(s.data, needle.value, all?.checked ? null : s.index);
    const count = matches.reduce((n, row) => n + row.offsets.length, 0);
    button.disabled = !count || replacement.value === needle.value;
    q('[data-find-count]').textContent = needle.value ? count + ' Treffer' : '';
    const results = q('[data-find-results]');
    results.hidden = !matches.length;
    results.replaceChildren(
      ...matches.slice(0, 40).map(({index, item, offsets}) => {
        const row = document.createElement('p');
        const number = document.createElement('small');
        number.textContent = 'Seite ' + (index + 1);
        const {from, to} = offsets[0];
        const mark = document.createElement('mark');
        mark.textContent = replacement.value || needle.value;
        if (!replacement.value) mark.className = 'gd-strike';
        row.append(number, item.text.slice(Math.max(0, from - 32), from), mark, item.text.slice(to, to + 40));
        return row;
      })
    );
    return matches;
  }
  modal.addEventListener('input', review);
  button.onclick = () => {
    const matches = review();
    if (button.disabled) return;
    try {
      s.change(
        () => {
          for (const {item, offsets} of matches)
            rewrite(
              item,
              offsets.map(o => ({...o, value: replacement.value}))
            );
        },
        {event: 'format'}
      );
      modal.close();
    } catch (error) {
      notify(error.message, true);
    }
  };
  review();
  needle.focus();
}

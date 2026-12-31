import {btn, esc, icon, popup, small} from './ui.js';

const stamp = date =>
  new Date(date).toLocaleString('de-DE', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit'
  });
const pageCount = n => n + (n === 1 ? ' Seite' : ' Seiten');

export function versionsView() {
  const image = label =>
    `<figure><canvas role="img" aria-label="${esc(label)}"></canvas><span hidden>Seite fehlt</span><figcaption></figcaption></figure>`;
  return `<div class="gd-ver-body">
    <div class="gd-ver-aside">
      <div class="gd-ver-list" role="group" aria-label="Gespeicherte Versionen"></div>
      <p class="gd-ver-empty" hidden>Ältere Stände erscheinen hier, sobald du weiterarbeitest.</p>
    </div>
    <div class="gd-ver-detail">
      <div class="gd-ver-tools">
        <div class="gd-mode-row">
          ${btn('ver-show', '', 'Version', 'gd-tab', 'one')}
          ${btn('ver-show', '', 'Vergleich', 'gd-tab', 'both')}
        </div>
        <div class="gd-ver-pages">
          ${small('ver-prev', 'chevron-left', 'Vorige Seite')}<b></b>${small('ver-next', 'chevron-right', 'Nächste Seite')}
        </div>
      </div>
      <div class="gd-ver-stage">${image('Version')}${image('Aktuell')}</div>
      <div class="gd-ver-actions">
        ${btn('ver-changes', 'list', 'Änderungen', 'gd-textual')}
        ${btn('ver-name', 'bookmark', 'Benennen', 'gd-textual')}
        ${small('ver-remove', 'trash', 'Version löschen')}
        ${btn('ver-unpin', 'bookmark', 'Markierung entfernen', 'gd-textual')}
      </div>
      <p class="gd-ver-error" hidden role="alert"></p>
    </div>
  </div>
  <footer class="gd-pop-foot gd-ver-foot">
    <span role="status" aria-live="polite"></span>
    ${btn('ver-copy', 'copy', 'Kopie öffnen', 'gd-outline')}
    ${btn('ver-restore', 'undo', 'Wiederherstellen', 'gd-primary')}
    ${btn('dismiss', '', 'Fertig', 'gd-primary', 'done')}
  </footer>`;
}
export function versionButton(record, active) {
  const time = record.updatedAt ? stamp(record.updatedAt) : 'Noch nicht gespeichert';
  const label = record.current ? 'Aktuell' : record.label || time;
  const detail =
    record.current && record.label
      ? record.label
      : record.label || record.current
        ? time
        : pageCount(record.count);
  const mark = record.label ? 'bookmark' : record.current ? 'edit' : record.exported ? 'image' : 'clock';
  return `<button type="button" class="gd-ver-item" data-gd="ver-select" data-value="${esc(record.key)}" aria-pressed="${active}" title="${esc(label + ' · ' + detail)}">
    <i>${icon(mark)}</i>
    <span><b>${esc(label)}</b><small>${esc(detail)}${record.exported ? ' · Export' : ''}</small></span>
  </button>`;
}

export function nameVersion(parent, record) {
  return new Promise(resolve => {
    const dlg = popup(
      parent,
      record.label ? 'Version umbenennen' : 'Version benennen',
      `<form><div class="gd-pop-body">
       <label class="gd-field">Name der Version<input type="text" name="label" required maxlength="60" placeholder="z. B. Freigabe Filiale Nord" autocomplete="off" value="${esc(record.label || '')}"></label>
      </div>
      <footer class="gd-pop-foot">${btn('dismiss', '', 'Abbrechen')}<button class="gd-btn gd-primary" type="submit">${icon('bookmark')} Speichern</button></footer></form>`,
      'gd-confirm gd-ver-name'
    );
    const field = dlg.querySelector('input'),
      submit = dlg.querySelector('[type=submit]');
    field.oninput = () => {
      submit.disabled = !field.value.trim() || field.value.trim() === record.label;
    };
    field.oninput();
    dlg.querySelector('form').onsubmit = e => {
      e.preventDefault();
      if (!submit.disabled) dlg.close('yes');
    };
    dlg.onclose = () => resolve(dlg.returnValue === 'yes' ? field.value.trim() : null);
    field.focus();
    field.select();
  });
}

export function changesView(parent, diff, go) {
  const lines = items =>
    items
      .map(
        ({title, from, to}) =>
          `<li><b>${esc(title)}</b>${from || to ? `<span><span>${esc(from || '–')}</span>${icon('arrow-right')}<span>${esc(to || '–')}</span></span>` : ''}</li>`
      )
      .join('');
  const doc = diff.common.length ? `<ul>${lines(diff.common)}</ul>` : '';
  const pages = diff.pages
    .map((items, i) =>
      items.length
        ? `<section>${btn('ver-go', 'pages', 'Seite ' + (i + 1), 'gd-textual', String(i))}<ul>${lines(items)}</ul></section>`
        : ''
    )
    .join('');
  const dlg = popup(
    parent,
    'Änderungen',
    `<div class="gd-pop-body"><div class="gd-ver-labels"><b>Version</b>${icon('arrow-right')}<b>Aktuell</b></div>${doc}${pages}</div>`,
    'gd-ver-changes'
  );
  dlg.addEventListener('click', e => {
    const b = e.target.closest('[data-gd=ver-go]');
    if (b) {
      dlg.close();
      go(Number(b.dataset.value));
    }
  });
}

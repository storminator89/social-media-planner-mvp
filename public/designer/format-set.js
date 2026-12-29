import {designFormats, formatFor} from '../workflows/design-formats.mjs';
import {adaptPage} from './templates.js';
import {btn, esc, formatTitle, network, pixels, popup, small} from './ui.js';
import {pickFormat} from './formats.js';
import {thumbnails} from './thumbnails.js';
import {downloadFile, pictureArchive, exportName} from './output.js';
import {checkCodes} from './qr-paint.js';
import {exportImage} from './render.js';

const key = f => f.id + '-' + f.width + 'x' + f.height;
const popular = [
  'instagram-feed',
  'instagram-story',
  'facebook-square',
  'linkedin-landscape',
  'pinterest-pin',
  'youtube-standard'
];
export function suggestedFormats(size) {
  const formats = [formatFor(size), ...popular.map(id => designFormats.find(v => v.id === id))];
  return formats.filter((s, i) => formats.findIndex(f => f.id === s.id) === i);
}
export function formatPage(data, index, size) {
  return key(data.size) === key(size) ? data.pages[index] : adaptPage(data.pages[index], data.size, size);
}
export function batchName(doc, size, index, type) {
  const number = doc.pages.length > 1 ? '-' + String(index + 1).padStart(2, '0') : '';
  return exportName(doc.name) + '-' + key(size) + number + (type === 'image/png' ? '.png' : '.jpg');
}
export async function renderBatch(data, pictures, indices, type, sizes, progress) {
  if (!sizes.length || sizes.length > 8 || !indices.length) throw Error('Bitte bis zu acht Formate wählen.');
  for (const index of indices) checkCodes(data.pages[index], index);
  const files = [];
  let bytes = 0;
  // Render serially. Several complete carousels in 4K should not occupy
  // a GPU context each or get decoded in parallel on a phone.
  for (const size of sizes) {
    for (const index of indices) {
      const page = formatPage(data, index, size);
      progress('Bild ' + (files.length + 1) + ' von ' + sizes.length * indices.length);
      const blob = await exportImage(page, size, pictures, {type, maxBytes: 20 * 1024 * 1024});
      bytes += blob.size;
      if (bytes > 120 * 1024 * 1024) throw Error('Über 120 MB. Bitte weniger Seiten oder JPEG auswählen.');
      files.push(new File([blob], batchName(data, size, index, type), {type}));
    }
  }
  progress('ZIP wird erstellt …');
  return pictureArchive(files);
}

export function formatSet(parent, {s, pictures, task, notify}, indices, type) {
  const data = s.data;
  const formats = suggestedFormats(data.size);
  const selected = new Set(formats.slice(0, 3).map(key));
  const thumbs = thumbnails(pictures);
  const modal = popup(
    parent,
    'Mehrere Formate',
    `
    <div class="gd-pop-body gd-set-body">
      <div class="gd-set-head gd-row">${btn('more-sizes', 'plus', 'Format hinzufügen', 'gd-soft')}
        ${
          indices.length > 1
            ? `<div class="gd-row">${small('previous', 'chevron-left', 'Vorige Seite')}<b data-count></b>
          ${small('next', 'chevron-right', 'Nächste Seite')}</div>`
            : ''
        }</div>
      <div class="gd-set-grid"></div>
    </div>
    <footer class="gd-pop-foot gd-set-foot"><small role="status"></small>
      ${btn('dismiss', '', 'Zurück')}${btn('set-zip', 'download', 'ZIP herunterladen', 'gd-primary')}
    </footer>`,
    'gd-format-set'
  );
  let view = 0;
  const q = selector => modal.querySelector(selector);
  const grid = q('.gd-set-grid'),
    note = q('[role=status]'),
    download = q('[data-gd=set-zip]');
  function update() {
    note.textContent =
      selected.size > 8
        ? 'Höchstens acht Formate gleichzeitig.'
        : selected.size +
          ' ' +
          (selected.size === 1 ? 'Format' : 'Formate') +
          ' · ' +
          indices.length * selected.size +
          ' ' +
          (type === 'image/png' ? 'PNG' : 'JPEG');
    download.disabled = !selected.size || selected.size > 8;
  }
  function show() {
    thumbs.clear();
    const page = indices[view];
    if (indices.length > 1) {
      q('[data-count]').textContent = 'Seite ' + (page + 1);
      q('[data-gd=previous]').disabled = view === 0;
      q('[data-gd=next]').disabled = view === indices.length - 1;
    }
    grid.innerHTML = formats
      .map(
        f => `<label>
      <input type="checkbox" value="${key(f)}" ${selected.has(key(f)) ? 'checked' : ''}>
      <span class="gd-set-preview"><canvas aria-hidden="true"></canvas></span>
      <span class="gd-set-name">${network(f.platform)}<span>${esc(formatTitle(f))}<small>${pixels(f)}</small></span></span>
    </label>`
      )
      .join('');
    grid
      .querySelectorAll('canvas')
      .forEach((el, i) => thumbs.add(el, () => formatPage(data, page, formats[i]), formats[i], 460));
    update();
  }
  grid.addEventListener('change', e => {
    if (e.target.checked) selected.add(e.target.value);
    else selected.delete(e.target.value);
    update();
  });
  modal.addEventListener('close', () => thumbs.clear());
  modal.addEventListener('click', async e => {
    const action = e.target.closest('button')?.dataset.gd;
    if (action === 'previous' || action === 'next') {
      view += action === 'next' ? 1 : -1;
      show();
    }
    if (action === 'more-sizes') {
      const choice = await pickFormat(modal, data.size);
      if (!choice || !modal.open) return;
      const f = formatFor(choice.size),
        value = key(f);
      if (!formats.some(v => key(v) === value)) formats.push(f);
      selected.add(value);
      show();
      grid.querySelector('input[value="' + value + '"]').scrollIntoView({block: 'nearest'});
      grid.querySelector('input[value="' + value + '"]').focus({preventScroll: true});
    }
    if (action === 'set-zip') {
      const chosen = formats.filter(f => selected.has(key(f)));
      await task('Formate werden vorbereitet', async progress => {
        const archive = await renderBatch(data, pictures, indices, type, chosen, progress);
        downloadFile(archive, exportName(data.name) + '-Formate.zip');
        modal.close();
        parent.close();
        notify('ZIP-Download gestartet.');
      });
    }
  });
  show();
}

import {designFormats, formatFor} from '../workflows/design-formats.mjs';
import {variantKey, variantPage} from './variant-model.js';
import {variantShelf} from './variant-edits.js';
import {postChoices} from './variant-post.js';
import {variantPost} from './variant-post-dialog.js';
import {variantDialog} from './variant-dialog.js';
import {btn, esc, formatTitle, network, pixels, popup, small} from './ui.js';
import {pickFormat} from './formats.js';
import {thumbnails} from './thumbnails.js';
import {downloadFile, pictureArchive, exportName} from './output.js';
import {checkCodes} from './qr-paint.js';
import {exportImage} from './render.js';

const key = variantKey;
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
  return variantPage(data.pages[index], data.size, size);
}
export function batchName(doc, size, index, type) {
  const number = doc.pages.length > 1 ? '-' + String(index + 1).padStart(2, '0') : '';
  return exportName(doc.name) + '-' + key(size) + number + (type === 'image/png' ? '.png' : '.jpg');
}
export async function renderBatch(data, pictures, indices, type, sizes, progress, prepare = formatPage) {
  if (!sizes.length || sizes.length > 8 || !indices.length) throw Error('Bitte bis zu acht Formate wählen.');
  for (const size of sizes) for (const index of indices) checkCodes(prepare(data, index, size), index);
  const files = [];
  let bytes = 0;
  // Render serially. Several complete carousels in 4K should not occupy
  // a GPU context each or get decoded in parallel on a phone.
  for (const size of sizes) {
    for (const index of indices) {
      const page = prepare(data, index, size);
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

export function formatSet(parent, ctx, indices, type, alts, caption) {
  const {s, pictures, task, notify, library} = ctx;
  const data = structuredClone(s.data);
  if (alts)
    data.pages.forEach((p, i) => {
      if (alts[i] != null) p.alt = alts[i].trim();
    });
  const shelf = variantShelf(data, indices);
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
      ${btn('set-save', 'copy', 'Kopien speichern', 'gd-outline')}${btn('set-zip', 'download', 'ZIP herunterladen', 'gd-outline')}
      ${btn('set-plan', 'calendar', ctx.host.inEditor ? 'Zum Beitrag' : 'Beitrag planen', 'gd-primary')}
    </footer>`,
    'gd-format-set'
  );
  let view = 0;
  // Keep the working caption, page choices and additional channels while
  // switching between size comparison and the final handoff.
  const planState = {};
  const q = selector => modal.querySelector(selector);
  const grid = q('.gd-set-grid'),
    note = q('[role=status]'),
    download = q('[data-gd=set-zip]');
  const save = q('[data-gd=set-save]');
  const choices = () => formats.filter(f => selected.has(key(f)));
  const title = size => (size.platform ? formatTitle(size) : pixels(size));
  const close = () => {
    modal.close();
    if (parent !== ctx.root) parent.close();
  };
  function update() {
    const n = choices().filter(shelf.done).length;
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
    const plan = q('[data-gd=set-plan]');
    plan.hidden = download.disabled || !postChoices(ctx.host, choices(), indices).available;
    download.classList.toggle('gd-primary', plan.hidden);
    download.classList.toggle('gd-outline', !plan.hidden);
    save.disabled = download.disabled || n === selected.size;
    if (n && selected.size <= 8) note.textContent = n + ' von ' + selected.size + ' unter „Meine Designs“';
    save.querySelector('span').textContent =
      n && n === selected.size
        ? 'Gespeichert'
        : n
          ? 'Weitere speichern'
          : selected.size === 1
            ? 'Kopie speichern'
            : 'Kopien speichern';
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
        (f, j) => `<article class="gd-set-item"><label>
      <input type="checkbox" value="${key(f)}" ${selected.has(key(f)) ? 'checked' : ''}>
      <span class="gd-set-preview"><canvas aria-hidden="true"></canvas></span>
      <span class="gd-set-name">${network(f.platform)}<span>${esc(formatTitle(f))}<small>${pixels(f)}</small></span></span>
    </label>
    ${small('set-edit', 'edit', 'Layout anpassen · ' + formatTitle(f), String(j))}
    ${shelf.done(f) ? btn('set-open', 'check', 'Öffnen', 'gd-set-done', String(j)) : shelf.entries(f)?.size ? '<span class="gd-set-edited">Angepasst</span>' : ''}
    </article>`
      )
      .join('');
    grid
      .querySelectorAll('canvas')
      .forEach((el, i) => thumbs.add(el, () => shelf.page(page, formats[i]), formats[i], 460));
    update();
  }
  grid.addEventListener('change', e => {
    if (e.target.checked) selected.add(e.target.value);
    else selected.delete(e.target.value);
    update();
  });
  modal.addEventListener('close', () => thumbs.clear());
  modal.addEventListener('click', async e => {
    const b = e.target.closest('button');
    if (!b || b.disabled || ctx.busy()) return;
    const action = b.dataset.gd;
    if (action === 'set-edit') {
      const size = formats[Number(b.dataset.value)];
      const result = await variantDialog(modal, {
        data,
        pictures,
        size,
        indices,
        at: indices[view],
        initial: shelf.entries(size)
      });
      if (!result || !modal.open) return;
      shelf.update(size, result.entries);
      selected.add(key(size));
      view = indices.indexOf(result.at);
      const old = b.dataset.value;
      show();
      q('[data-gd=set-edit][data-value="' + old + '"]').focus({preventScroll: true});
      return;
    }
    if (action === 'set-plan') {
      const available = postChoices(ctx.host, choices(), indices);
      if (!available.available) return;
      const signature = JSON.stringify(choices().map(key));
      if (planState.signature === signature) available.rows = planState.rows;
      planState.signature = signature;
      planState.rows = available.rows;
      return variantPost(modal, ctx, {
        data,
        choices: available,
        indices,
        shelf,
        type,
        caption,
        close,
        planState,
        changed: sizes => {
          for (const size of sizes) {
            if (!formats.some(f => f.id === size.id)) formats.push(size);
            if (selected.size < 8) selected.add(key(size));
          }
          planState.signature = JSON.stringify(choices().map(key));
          show();
        }
      });
    }
    if (action === 'set-save') {
      await task('Kopien werden gespeichert', async progress => {
        const copies = choices().map(size => ({size, label: title(size)}));
        try {
          await shelf.save(library, copies, (i, n) => progress('Kopie ' + i + ' von ' + n));
        } finally {
          if (modal.open) show();
        }
      });
      return;
    }
    if (action === 'set-open') {
      const size = formats[Number(b.dataset.value)];
      const entry = shelf.receipt(size);
      if (!entry?.version) return;
      await task('Design wird geöffnet', async () => {
        if (ctx.saver.unsaved) await ctx.saver.flush();
        if (ctx.saver.unsaved) return;
        const copy = await library.get(entry.id);
        if (!modal.open) return;
        close();
        ctx.open(copy, view);
      });
      return;
    }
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
      const chosen = choices();
      await task('Formate werden vorbereitet', async progress => {
        const archive = await renderBatch(data, pictures, indices, type, chosen, progress, (_d, i, f) =>
          shelf.page(i, f)
        );
        downloadFile(archive, exportName(data.name) + '-Formate.zip');
        close();
        notify('ZIP-Download gestartet.');
      });
    }
  });
  show();
}

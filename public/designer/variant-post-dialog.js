import {inspectImages} from './variant-attach.js';
import {btn, channelName, esc, icon, network, pixels, popup, small} from './ui.js';
import {variantDialog} from './variant-dialog.js';
import {formatsForChannel, togglePostPage, channelType, savePostImages} from './variant-post.js';
import {thumbnails} from './thumbnails.js';
import {captionOffer, suggestedAlt} from './market.js';

function strip(row, indices) {
  return indices
    .map(
      i => `<button type="button" data-post-page="${i}" aria-label="${indices.length === 1 ? 'Layout anpassen · ' : ''}${esc(channelName(row.id))} · Seite ${i + 1}" aria-pressed="${row.pages.includes(i)}">
    <canvas aria-hidden="true"></canvas>${indices.length > 1 ? `<span>${i + 1}</span>` : ''}<i>${icon('check')}</i>
  </button>`
    )
    .join('');
}
function card(row, indices, type, remove) {
  const {id, size, manual, max} = row;
  const name = channelName(id);
  const options = formatsForChannel(id)
    .map(f => `<option value="${f.id}" ${f.id === size.id ? 'selected' : ''}>${esc(f.name)}</option>`)
    .join('');
  return `<article data-route="${id}">
    <div class="gd-post-controls">
      <div class="gd-post-name">${network(id)}<b>${esc(name)}</b>${manual ? '<small>Manuell</small>' : ''}
      ${remove ? small('route-remove', 'x', name + ' entfernen', id) : ''}</div>
      <div class="gd-post-pick">
        <select aria-label="Format für ${esc(name)}" data-route-size="${id}">${options}</select>
        ${small('route-adjust', 'edit', 'Layout anpassen · ' + name, id)}</div>
      <small>${pixels(size)} · ${channelType(id, type) === 'image/png' ? 'PNG' : 'JPEG'}${indices.length > 1 ? ' · ' + (max === 1 ? '1 Bild' : 'bis ' + Math.min(max, indices.length) + ' Bilder') : ''}</small>
    </div>
    <div class="gd-route-strip" role="group" aria-label="Bilder für ${esc(name)}">${strip(row, indices)}</div>
  </article>`;
}
export function variantPost(
  parent,
  ctx,
  {data, choices, indices, shelf, type, caption, close, planState, changed}
) {
  const {pictures, host, saver} = ctx;
  const {rows, locked, options, excluded} = choices;
  const proposal =
    planState.text ??
    caption ??
    captionOffer(ctx, {...data, pages: indices.map(i => data.pages[i])}).proposed;
  const modal = popup(
    parent,
    'Kanalbilder',
    `
    <div class="gd-pop-body gd-route-body">
      <div class="gd-post-list${indices.length === 1 ? ' gd-post-single' : ''}"></div>
      <div class="gd-post-extra"><label class="gd-post-add">${icon('plus')}Kanal hinzufügen<select aria-label="Kanal hinzufügen"></select></label>
      <small data-skip></small></div>
      ${host.hasText ? '' : `<label class="gd-post-caption">Beitragstext<textarea name="post-caption" rows="3" maxlength="20000" placeholder="Jetzt schreiben oder im Beitrag ergänzen …">${esc(proposal)}</textarea></label>`}
      <details class="gd-post-alt"><summary>Alternativtexte</summary>
      ${indices.map(i => `<label>Seite ${i + 1}<textarea data-alt="${i}" rows="2" maxlength="500">${esc(planState.alts?.[i] ?? (data.pages[i].alt || suggestedAlt(data.pages[i], data.name)))}</textarea></label>`).join('')}</details>
    </div>
    <footer class="gd-pop-foot gd-route-foot"><small role="status"></small>
      ${btn('route-back', 'chevron-left', 'Formate', 'gd-textual')}
      ${btn('route-open', 'calendar', host.inEditor ? 'Übernehmen' : 'Zum Beitrag', 'gd-primary')}
    </footer>`,
    'gd-variant-post'
  );
  const q = selector => modal.querySelector(selector);
  const list = q('.gd-post-list'),
    add = q('.gd-post-add select'),
    note = q('[role=status]');
  const thumbs = thumbnails(pictures, q('.gd-route-body'), 2);
  const fields = [...modal.querySelectorAll('textarea[data-alt]')];
  const dirty = new Set();
  modal.addEventListener('close', () => {
    thumbs.clear();
    planState.text = q('[name=post-caption]')?.value;
    planState.alts = Object.fromEntries(fields.map(f => [f.dataset.alt, f.value]));
    if (parent.open && dirty.size) changed(dirty);
  });
  function summary() {
    const n = rows.reduce((sum, r) => sum + r.pages.length, 0);
    const used = new Set(rows.flatMap(r => r.pages));
    const white = rows.some(
      r =>
        channelType(r.id, type) === 'image/jpeg' &&
        r.pages.some(i => data.pages[i].background === 'transparent')
    );
    fields.forEach(f => {
      f.parentElement.hidden = !used.has(Number(f.dataset.alt));
    });
    note.textContent =
      n + (n === 1 ? ' Bild' : ' Bilder') + ' · ' + (white ? 'JPEG auf Weiß' : 'Kopien in „Meine Designs“');
  }
  function show() {
    thumbs.clear();
    list.innerHTML = rows.map(r => card(r, indices, type, !locked && rows.length > 1)).join('');
    for (const row of rows) {
      const section = q('[data-route="' + row.id + '"]');
      section
        .querySelectorAll('canvas')
        .forEach((el, k) => thumbs.add(el, () => shelf.page(indices[k], row.size), row.size, 320));
    }
    const available = options.filter(id => !rows.some(r => r.id === id));
    add.parentElement.hidden = !!locked || !available.length || rows.length === 8;
    add.innerHTML =
      '<option value="">Kanal hinzufügen</option>' +
      available.map(id => `<option value="${id}">${esc(channelName(id))}</option>`).join('');
    q('[data-skip]').textContent = excluded.length
      ? 'Nur Kopie oder Download · ' + excluded.map(size => size.name || pixels(size)).join(', ')
      : '';
    q('.gd-post-extra').hidden = add.parentElement.hidden && !excluded.length;
    summary();
  }
  function focus(id) {
    const field = q('[data-route-size="' + id + '"]');
    field?.focus({preventScroll: true});
    field?.closest('article').scrollIntoView({block: 'nearest'});
  }
  add.onchange = () => {
    if (!add.value || locked || rows.length >= 8 || rows.some(r => r.id === add.value)) return;
    rows.push(choices.row(add.value));
    show();
    focus(rows.at(-1).id);
  };
  list.onchange = e => {
    const row = rows.find(r => r.id === e.target.dataset.routeSize);
    if (!row) return;
    const size = formatsForChannel(row.id).find(f => f.id === e.target.value);
    if (size) {
      row.size = size;
      show();
      focus(row.id);
    }
  };
  modal.addEventListener('click', async e => {
    const b = e.target.closest('button');
    if (!b || b.disabled || ctx.busy()) return;
    const action = b.dataset.gd;
    if (action === 'route-back') return modal.close();
    if (action === 'route-open') {
      const missing = fields.find(f => !f.parentElement.hidden && !f.value.trim());
      if (missing) {
        q('.gd-post-alt').open = true;
        missing.focus();
        note.textContent = 'Bitte Alternativtext ergänzen.';
        return;
      }
      const alts = fields.map(f => f.value.replace(/\s+/g, ' ').trim());
      const text = q('[name=post-caption]')?.value.trim() || '';
      return ctx.task('Kanalbilder werden vorbereitet', async progress => {
        if (saver.unsaved) await saver.flush();
        if (saver.unsaved) throw Error('Bitte das Design zuerst speichern.');
        rows.forEach(row => dirty.add(row.size));
        const byChannel = await savePostImages(ctx, {rows, indices, shelf, type, alts}, progress);
        progress('Bilder prüfen …');
        await inspectImages(byChannel, host);
        if (!modal.open) return;
        const first = rows[0].id;
        modal.close();
        close();
        await ctx.handoff(byChannel[first], text, first, byChannel);
      });
    }
    const article = b.closest('article');
    const row = rows.find(r => r.id === article?.dataset.route);
    if (!row) return;
    if (action === 'route-remove' && !locked && rows.length > 1) {
      const at = rows.indexOf(row);
      rows.splice(at, 1);
      show();
      focus(rows[Math.min(at, rows.length - 1)].id);
    } else if (action === 'route-adjust' || (indices.length === 1 && b.hasAttribute('data-post-page'))) {
      const size = row.size;
      const result = await variantDialog(modal, {
        data,
        pictures,
        size,
        indices,
        at: row.pages[0],
        initial: shelf.entries(size)
      });
      if (!result || !modal.open) return;
      shelf.update(size, result.entries);
      dirty.add(size);
      show();
      focus(row.id);
    } else if (b.hasAttribute('data-post-page')) {
      const pages = togglePostPage(row, Number(b.dataset.postPage));
      if (pages === row.pages && b.getAttribute('aria-pressed') === 'false') {
        note.textContent = channelName(row.id) + ' · Höchstens ' + row.max + ' Bilder. Erst eines abwählen.';
        return;
      }
      row.pages = pages;
      article
        .querySelectorAll('[data-post-page]')
        .forEach(button =>
          button.setAttribute('aria-pressed', String(pages.includes(Number(button.dataset.postPage))))
        );
      summary();
    }
  });
  show();
}

import {mockupDialog} from './mockup-dialog.js';
import {paperDialog} from './paper-dialog.js';
import {motionDialog} from './motion-dialog.js';
import {formatFor} from '../workflows/design-formats.mjs';
import {btn, esc, icon, formatTitle, pixels, popup} from './ui.js';
import {suggestedAlt, suggestedCaption, captionOffer} from './market.js';
import {thumbnails} from './thumbnails.js';
import {createOutputs} from './output.js';
import {saveTemplate} from './master-dialog.js';
import {formatSet} from './format-set.js';

export function outputOptions(ctx, intent = 'export') {
  const {s, root, pictures, host, task, notify, saver} = ctx;
  const {pages, size, name} = s.data;
  const format = formatFor(size),
    multi = pages.length > 1;
  const channels = host.inEditor ? host.channels : [format.platform].filter(Boolean);
  const {changed, matching, proposed} = captionOffer(ctx, s.data);
  const alts = pages.map(p => p.alt || suggestedAlt(p, name));
  const attaching = host.replacing
    ? 'Bild im Beitrag ersetzen'
    : host.inEditor
      ? 'In Beitrag übernehmen'
      : 'Beitrag planen';
  const modal = popup(
    root,
    'Design verwenden',
    `<div class="gd-pop-body gd-output">
    <div class="gd-illustration">
      <canvas data-preview aria-label="Exportvorschau"></canvas>
      ${multi ? `<div class="gd-film-strip">${pages.map((_, i) => `<button type="button" aria-label="Seite ${i + 1}" data-preview-page="${i}"><canvas aria-hidden="true"></canvas></button>`).join('')}</div>` : ''}
      <small>${esc(formatTitle(size))} · ${pixels(size)}</small>
    </div>
    <div class="gd-share-controls">
      <div class="gd-row gd-share-kind"><b>Dateiformat</b><div class="gd-mode-row">
        ${btn('file-type', '', 'JPEG', 'gd-tab', 'image/jpeg')}${btn('file-type', '', 'PNG', 'gd-tab', 'image/png')}${btn('pdf-export', '', 'PDF', 'gd-tab')}${btn('video-export', 'film', 'Video', 'gd-tab')}
      </div></div>
      ${
        multi
          ? `<label>Seiten<select name="scope"><option value="all">Alle ${pages.length} Seiten</option><option value="one">Diese Seite</option><option value="choose">Auswahl</option></select></label>
       <div class="gd-page-checks" hidden>${pages.map((_, i) => `<label class="gd-check"><input type="checkbox" name="page" value="${i}" checked> ${i + 1}</label>`).join('')}</div>`
          : ''
      }
      <label><span data-alt-for>Alternativtext</span><textarea name="alt" rows="3" maxlength="500"></textarea></label>
      ${
        proposed
          ? `<details class="gd-caption-choice"><summary>Beitragstext</summary>
        <textarea name="caption" rows="5" aria-label="Beitragstext" maxlength="20000">${esc(proposed)}</textarea></details>
        <label class="gd-check"><input type="checkbox" name="with-caption" checked> ${matching ? 'Angebotstext aktualisieren' : 'Angebotstext übernehmen'}</label>`
          : ''
      }
      ${changed && host.hasText && !matching ? '<small>Dein Text bleibt erhalten. Bitte die Angebote im Beitrag prüfen.</small>' : ''}
      <small data-output-hint></small>
      <div class="gd-output-actions">
        ${btn('plan', 'calendar', attaching, 'gd-primary')}
        ${btn('store', 'image', 'In Mediathek', 'gd-outline')}
        ${btn('download', 'download', 'Download', 'gd-outline')}
      </div>
      <div class="gd-more-outputs">
       ${btn('mockup', 'mockup', 'Mockups', 'gd-textual')}
       ${btn('save-master', 'design', 'Als Vorlage speichern', 'gd-textual')}
       ${btn('formats', 'size', 'Mehrere Formate', 'gd-textual')}
       ${btn('output-versions', 'clock', 'Versionsverlauf', 'gd-textual')}
      </div>
      <small role="status" aria-live="polite"></small>
    </div></div>`,
    'gd-export-modal'
  );
  const q = sel => modal.querySelector(sel);
  const scope = q('[name=scope]'),
    note = q('[role=status]'),
    alt = q('[name=alt]'),
    caption = q('[name=caption]');
  const thumbs = thumbnails(pictures);
  let page = s.index,
    type = pages.some(p => p.background === 'transparent') ? 'image/png' : 'image/jpeg';
  if (scope && host.inEditor && pages.length > host.remaining) scope.value = 'one';
  const selection = () =>
    !multi || scope.value === 'one'
      ? [page]
      : scope.value === 'choose'
        ? [...modal.querySelectorAll('[name=page]:checked')].map(t => Number(t.value))
        : pages.map((_, i) => i);
  function show() {
    const indices = selection();
    q('[data-gd="download"] span').textContent = indices.length > 1 ? 'Als ZIP' : 'Download';
    const missingAlt = indices.some(i => !alts[i].trim());
    const full = host.inEditor && indices.length > host.remaining;
    q('[data-gd="store"]').disabled = missingAlt || !indices.length;
    q('[data-gd="plan"]').disabled = full || missingAlt || !indices.length;
    q('[data-gd="download"]').disabled = !indices.length;
    q('[data-gd="formats"]').disabled = !indices.length;
    q('[data-gd="pdf-export"]').disabled = !indices.length;
    q('[data-gd="save-master"]').disabled = !indices.length;
    const hint = q('[data-output-hint]');
    const transparency = indices.some(i => pages[i].background === 'transparent');
    hint.textContent = !indices.length
      ? 'Bitte mindestens eine Seite auswählen.'
      : missingAlt
        ? 'Bitte einen Alternativtext für jede gewählte Seite eintragen.'
        : full
          ? 'Im Beitrag ist noch Platz für ' + host.remaining + ' Bilder.'
          : type === 'image/jpeg' && transparency
            ? 'JPEG ergänzt einen weißen Hintergrund. PNG erhält die Transparenz.'
            : format.usage !== 'post'
              ? 'Dieses Format ist zur manuellen Verwendung auf der Plattform gedacht.'
              : channels.includes('instagram') && type === 'image/png'
                ? 'Für den Instagram-Direktversand bitte JPEG wählen.'
                : '';
    hint.hidden = !hint.textContent;
    if (scope) q('.gd-page-checks').hidden = scope.value !== 'choose';
    for (const button of modal.querySelectorAll('[data-gd="file-type"]'))
      button.setAttribute('aria-pressed', String(type === button.dataset.value));
  }
  function preview(index) {
    page = index;
    thumbs.add(q('[data-preview]'), () => pages[index], size, 880);
    alt.value = alts[index];
    q('[data-alt-for]').textContent = 'Alternativtext' + (multi ? ' · Seite ' + (index + 1) : '');
    modal
      .querySelectorAll('[data-preview-page]')
      .forEach((el, i) => el.setAttribute('aria-pressed', String(index === i)));
    show();
  }
  if (multi)
    modal
      .querySelectorAll('[data-preview-page] canvas')
      .forEach((el, i) => thumbs.add(el, () => pages[i], size, 112));
  alt.oninput = () => {
    alts[page] = alt.value;
    show();
  };
  modal.addEventListener('change', () => {
    show();
    if (caption && caption.value === caption.defaultValue) {
      const text = suggestedCaption({...s.data, pages: selection().map(i => pages[i])});
      caption.value = text;
      caption.defaultValue = text;
    }
  });
  modal.addEventListener('close', () => thumbs.clear());
  modal.addEventListener('click', e => {
    const button = e.target.closest('button');
    if (!button) return;
    const key = button.dataset.gd;
    if (button.hasAttribute('data-preview-page')) {
      preview(Number(button.dataset.previewPage));
      scope?.dispatchEvent(new Event('change', {bubbles: true}));
      return;
    }
    if (key === 'file-type') {
      type = button.dataset.value;
      show();
      return;
    }
    if (key === 'pdf-export') return paperDialog(modal, ctx, selection());
    if (key === 'video-export') {
      const indices = selection();
      if (!indices.length) {
        note.textContent = 'Wähle mindestens eine Seite.';
        return;
      }
      return motionDialog(ctx, {
        indices,
        previous: modal,
        caption: q('[name=with-caption]')?.checked ? caption.value.trim() : ''
      });
    }
    if (key === 'output-versions') {
      modal.close();
      return ctx.dispatch('versions');
    }
    if (key === 'mockup') return mockupDialog(ctx, {previous: modal, index: page});
    if (key === 'save-master') {
      const subset = selection().map(i => ({
        ...pages[i],
        alt: alts[i] === suggestedAlt(pages[i], name) && !pages[i].alt ? '' : alts[i].trim()
      }));
      if (!subset.length) return;
      return saveTemplate(ctx, {...s.data, pages: subset}, () => modal.close(), modal);
    }
    if (key === 'formats')
      return formatSet(
        modal,
        ctx,
        selection(),
        type,
        alts.map((a, i) => (!pages[i].alt && a === suggestedAlt(pages[i], name) ? '' : a)),
        q('[name=with-caption]')?.checked ? caption.value.trim() : ''
      );
    if (!['store', 'download', 'plan'].includes(key)) return;
    const indices = selection(),
      download = key === 'download';
    if (!indices.length) return;
    const descriptions = alts.map(value => value.replace(/\s+/g, ' ').trim());
    const text = q('[name=with-caption]')?.checked ? caption.value.trim() : '';
    void task('Bilder werden vorbereitet', async progress => {
      note.textContent = '';
      try {
        s.change(
          doc => {
            doc.pages.forEach((p, i) => {
              if (descriptions[i] !== suggestedAlt(p, name) || p.alt) p.alt = descriptions[i];
            });
          },
          {event: 'input', key: 'alt'}
        );
        if (!download) {
          if (!s.entry.version && !saver.unsaved) saver.schedule();
          await saver.flush();
        }
        const results = await createOutputs(
          ctx,
          {indices, type, alts: descriptions, download, channels},
          (i, n) => progress('Bild ' + i + ' von ' + n)
        );
        if (key === 'plan') {
          modal.close();
          await ctx.handoff(results, text, format.platform);
        } else {
          modal.close();
          notify(
            download
              ? 'Download gestartet.'
              : results.length === 1
                ? 'Bild in der Mediathek gespeichert.'
                : results.length + ' Bilder in der Mediathek gespeichert.'
          );
        }
      } catch (error) {
        if (!modal.open) throw error;
        note.className = 'gd-error';
        note.textContent = error.message || 'Die Bilder konnten nicht gespeichert werden.';
      }
    });
  });
  preview(page);
  if (caption && scope?.value === 'one') {
    caption.value = suggestedCaption({...s.data, pages: [pages[page]]});
    caption.defaultValue = caption.value;
  }
  if (intent === 'print-pdf') q('[data-gd=pdf-export]').click();
  if (intent === 'export-video') q('[data-gd=video-export]').click();
}

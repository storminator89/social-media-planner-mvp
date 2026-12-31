import {designLimits} from '../workflows/design-model.mjs';
import {isSavedImage} from '../saved-images.js';
import {btn, decide, esc, icon, formatTitle, pixels, popup, small} from './ui.js';
import {masterCopy, asMaster, templateFields} from './masters.js';
import {uid} from './layers.js';
import {updatePageNumbers} from './templates.js';
import {imageDirectory} from './series-fields.js';
import {chooseSeriesImage} from './series-images.js';
import {previewArt} from './photos.js';
import {thumbnails} from './thumbnails.js';
import {formatButton, pickFormat} from './formats.js';
import {seriesPreview} from './series-preview.js';
import {masterPanel, fieldToggle, fieldInput} from './master-ui.js';

export function masterTile(item, compact = false) {
  const name = esc(item.name),
    id = esc(item.id);
  return `<article class="gd-saved gd-master-card"><button type="button" class="gd-card" data-gd="use-master" data-value="${id}">
     <span class="gd-sheet"><canvas aria-hidden="true"></canvas></span>
     <b>${name}</b><small>${compact ? '' : pixels(item.size) + ' · '}${item.count} ${item.count === 1 ? 'Seite' : 'Seiten'}</small>
   </button>
   ${
     compact
       ? ''
       : `<div class="gd-card-actions">
     ${small('edit-master', 'edit', 'Name und Schnellfelder ändern', item.id)}
     ${small('remove-master', 'trash', 'Vorlage löschen', item.id)}
   </div>`
   }</article>`;
}

export async function masterAction(ctx, key, id, refresh) {
  const {root, task, library} = ctx;
  const item =
    key === 'save-master'
      ? library.index.designs.find(d => d.id === id)
      : library.index.templates.find(d => d.id === id);
  if (!item) return;
  if (key === 'remove-master') {
    if (
      await decide(
        root,
        'Vorlage löschen?',
        `„${item.name}“ wird gelöscht. Erstellte Designs bleiben erhalten.`,
        'Löschen',
        {danger: true, icon: 'trash'}
      )
    ) {
      await task('Vorlage löschen', async () => {
        await library.remove(item);
        refresh();
      });
    }
    return;
  }
  const doc = await task('Vorlage laden', () => library.get(id));
  if (!doc) return;
  if (key === 'save-master') return saveTemplate(ctx, doc.data, refresh);
  if (doc.data.kind !== 'template') return;
  if (key === 'edit-master')
    return masterDialog(ctx, doc.data, {parent: root, editing: true, refresh, entry: doc});
  if (key === 'use-master') return masterDialog(ctx, doc.data, {parent: root});
}

export function saveTemplate(ctx, data, refresh, parent = ctx.root) {
  return masterDialog(ctx, data, {parent, editing: true, refresh});
}

function masterDialog(ctx, source, {parent, editing = false, refresh, entry}) {
  const {s, pictures, library, host, task, notify} = ctx;
  const insert = !editing && !!s;
  const replace = insert && !s.layers.length;
  const capacity = insert ? designLimits.pages - s.data.pages.length + Number(replace) : designLimits.pages;
  if (!capacity) {
    notify('Das Design hat bereits zehn Seiten.', true);
    return;
  }
  const {pages} = source;
  const original = entry || null;
  const images = imageDirectory(source, host.images().filter(isSavedImage));
  const fields = templateFields(source).filter(f => editing || f.selected);
  for (const field of fields) field.multiplePages = pages.length > 1;
  const values = new Map();
  const selection = new Set(pages.slice(0, capacity).map((_, i) => i));
  const size = {...(insert ? s.size : source.size)};
  const heading = editing ? (entry ? 'Vorlage bearbeiten' : 'Als Vorlage speichern') : source.name;
  const modal = popup(
    parent,
    heading,
    masterPanel(source.name, original ? null : library.index.templates, editing, insert, pages),
    'gd-batch gd-master'
  );
  const q = sel => modal.querySelector(sel);
  const action = key => q('[data-gd="' + key + '"]');
  const name = q('[data-master-name]'),
    target = q('[data-overwrite]'),
    note = q('[role=status]'),
    apply = action('master-apply'),
    panel = q('.gd-master-fields');
  const check = () => (name ? name.value.trim() : source.name);
  const thumbs = thumbnails(pictures, q('.gd-batch-input'));
  modal.addEventListener('close', () => thumbs.clear(), {once: true});
  modal.dataset.loaded = '';
  let at = 0,
    nonce = 0,
    scheduled = 0,
    highlight;
  const preview = seriesPreview({pictures, s: {size, data: s?.data || {pages: []}}}, modal, {
    choose,
    fields,
    noun: 'Seite'
  });
  const pageOf = (f, index = at) => f.targets.find(([i]) => i === index);
  const selectedCount = () => fields.filter(f => f.selected).length;
  const warning = label => {
    note.classList.toggle('gd-batch-error', !!label);
    note.textContent =
      label ||
      (editing
        ? selectedCount() === 1
          ? '1 Schnellfeld'
          : selectedCount() + ' Schnellfelder'
        : selection.size === 1
          ? '1 Seite'
          : selection.size + ' Seiten');
    apply.disabled = !!label;
  };
  function status() {
    for (const button of modal.querySelectorAll('[data-gd=pick-page]'))
      button.setAttribute('aria-pressed', String(selection.has(Number(button.dataset.value))));
    action('master-prev').disabled = !at;
    action('master-next').disabled = at === pages.length - 1;
    let problem = '';
    if (!check()) problem = 'Bitte einen Namen eingeben.';
    else if (!selection.size) problem = 'Bitte eine Seite auswählen.';
    else if (selection.size > capacity) problem = 'Noch ' + capacity + ' Seiten frei.';
    else if (editing && fields.some(f => f.selected && !f.label.trim()))
      problem = 'Bitte jedem Feld einen Namen geben.';
    else if (
      editing &&
      fields.some(
        f =>
          f.selected &&
          f.role === 'name' &&
          fields.some(
            price =>
              price.slot === f.slot &&
              price.role === 'price' &&
              pageOf(price, f.targets[0][0]) &&
              !price.selected
          )
      )
    )
      problem = 'Bitte auch den neuen Preis als Schnellfeld auswählen.';
    else if (editing && selectedCount() > designLimits.prompts)
      problem = 'Bis zu ' + designLimits.prompts + ' Schnellfelder sind möglich.';
    warning(problem);
  }
  function choose(id) {
    const index = fields.findIndex(f => pageOf(f)?.[1] === id);
    if (index < 0) return;
    const control = q('[data-row="' + index + '"]');
    if (!control || control.hidden) return;
    if (editing) control.querySelector('[data-enable]').click();
    else if (fields[index].photo) control.click();
    else control.querySelector('[data-master-value]').focus();
    control.scrollIntoView({block: 'nearest'});
  }
  function focusField(i) {
    const f = fields[i];
    if (!pageOf(f) || !selection.has(at))
      setPage(f.targets.find(([index]) => selection.has(index))?.[0] ?? f.targets[0][0]);
    highlight = pageOf(f)?.[1];
    preview.highlight(highlight);
  }
  function setPage(index) {
    at = Math.max(0, Math.min(index, pages.length - 1));
    highlight = undefined;
    preview.focus(at);
    draw();
  }
  const copy = only => {
    const active = new Map(
      [...values].filter(([key]) => fields[key].targets.some(([i]) => selection.has(i)))
    );
    return masterCopy(source, {name: check() || source.name, size, selection: only, images, values: active});
  };
  async function draw() {
    cancelAnimationFrame(scheduled);
    if (!modal.open) return;
    const token = ++nonce;
    status();
    if (!editing && pages.length > 1) {
      for (const row of panel.querySelectorAll('[data-row]')) {
        const field = fields[Number(row.dataset.row)];
        const count = field.targets.filter(([i]) => selection.has(i)).length;
        row.hidden = !count;
        const counter = row.querySelector('small span');
        if (counter) counter.textContent = count;
      }
      if (panel.querySelector('h3'))
        panel.querySelector('h3').hidden = !panel.querySelector('[data-row]:not([hidden])');
    }
    try {
      const doc = editing ? source : copy();
      if (!editing && selection.size < pages.length) {
        // Keep the entire strip navigable, but number the artwork exactly
        // as in the selected export and dim the omitted thumbnails.
        updatePageNumbers(doc.pages.filter((_, index) => selection.has(index)));
      }
      const pageMap = new Map(doc.pages.map((p, i) => [i, p]));
      const errors = new Map();
      const ok = await preview.refresh(
        pageMap,
        doc.pages.map((_, i) => i),
        at,
        errors
      );
      if (!ok || token !== nonce || !modal.open) return;
      for (const b of modal.querySelectorAll('[data-gd=batch-view]')) {
        const skipped = !selection.has(Number(b.dataset.value));
        b.toggleAttribute('data-excluded', skipped);
        if (skipped) b.setAttribute('aria-label', b.getAttribute('aria-label') + ', abgewählt');
      }
      preview.preview(errors.has(at) ? {error: errors.get(at)} : {page: doc.pages[at]});
      preview.highlight(highlight);
      q('.gd-batch-frame canvas').dataset.ready = 'true';
    } catch (error) {
      if (token === nonce) warning(error.message);
    }
  }
  function drawSoon() {
    nonce++;
    cancelAnimationFrame(scheduled);
    scheduled = requestAnimationFrame(draw);
  }
  function setFormat() {
    const control = q('[data-master-format]');
    if (editing || insert) control.innerHTML = `<small>${esc(formatTitle(size))} · ${pixels(size)}</small>`;
    else control.innerHTML = formatButton(size);
  }
  function drawFields() {
    panel.innerHTML = fields.length
      ? `<h3>${editing ? 'Schnellfelder · optional' : 'Schnell anpassen'}</h3>
   ${fields.map((f, i) => (editing ? fieldToggle(f, i, images) : fieldInput(f, i))).join('')}`
      : `<p>${editing ? 'Du kannst die Vorlage direkt speichern.' : 'Du bearbeitest eine Kopie. Die Vorlage bleibt erhalten.'}</p>`;
    if (!editing) imageThumbs();
  }
  function imageThumbs() {
    thumbs.clear();
    for (const button of panel.querySelectorAll('[data-photo-field]')) {
      const i = Number(button.dataset.photoField);
      button.querySelector('canvas').dataset.art = values.get(i) || fields[i].source;
    }
    previewArt(panel, thumbs);
  }
  function enable(index, selected) {
    const f = fields[index];
    f.selected = selected;
    q('[data-enable="' + index + '"]').checked = selected;
    q('[data-field-name="' + index + '"]').hidden = !selected;
    if (selected && f.role === 'name') {
      const price = fields.findIndex(
        v => v.slot === f.slot && v.role === 'price' && pageOf(v, f.targets[0][0])
      );
      if (price >= 0) enable(price, true);
    }
  }
  panel.addEventListener('focusin', e => {
    const row = e.target.closest('[data-row]');
    if (row) focusField(Number(row.dataset.row));
  });
  panel.addEventListener('focusout', () => {
    highlight = undefined;
    preview.highlight();
  });
  panel.onchange = e => {
    if (e.target.dataset.enable !== undefined) {
      const index = Number(e.target.dataset.enable);
      enable(index, e.target.checked);
      focusField(index);
      status();
    }
  };
  panel.oninput = e => {
    const {fieldName, masterValue} = e.target.dataset;
    if (fieldName !== undefined) {
      fields[Number(fieldName)].label = e.target.value;
      status();
    }
    if (masterValue !== undefined) {
      values.set(Number(masterValue), e.target.value);
      drawSoon();
    }
  };
  modal.addEventListener('click', async e => {
    const button = e.target.closest('button');
    if (!button) return;
    const {gd, value, photoField} = button.dataset;
    if (gd === 'master-prev' || gd === 'master-next') return setPage(at + (gd === 'master-prev' ? -1 : 1));
    if (gd === 'batch-view') return setPage(Number(value));
    if (gd === 'pick-page') {
      const i = Number(value);
      if (selection.has(i)) selection.delete(i);
      else selection.add(i);
      setPage(i);
    }
    if (gd === 'format') {
      const chosen = await pickFormat(modal, size);
      if (!chosen) return;
      Object.assign(size, chosen.size);
      setFormat();
      draw();
    }
    if (photoField !== undefined) {
      const index = Number(photoField);
      chooseSeriesImage(
        ctx,
        modal,
        images,
        0,
        values.get(index),
        source => {
          if (!source) values.delete(index);
          else values.set(index, source);
          imageThumbs();
          draw();
        },
        fields[index].label
      );
    }
  });
  if (target)
    target.onchange = () => {
      const current = library.index.templates.find(d => d.id === target.value);
      name.value = current?.name || source.name;
      apply.querySelector('span').textContent = current ? 'Vorlage ersetzen' : 'Speichern';
      if (!current) name.focus();
      status();
    };
  if (name) name.oninput = () => (editing ? status() : drawSoon());
  apply.onclick = async () => {
    try {
      if (editing) {
        const meta = original || library.index.templates.find(d => d.id === target?.value);
        if (target?.value && !meta) throw Error('Vorlage nicht mehr verfügbar.');
        const master = asMaster(source, check(), fields);
        if (
          meta &&
          !original &&
          !(await decide(
            modal,
            'Vorlage ersetzen?',
            `„${meta.name}“ wird ersetzt. Bereits erstellte Designs bleiben erhalten.`,
            'Ersetzen',
            {icon: 'design'}
          ))
        )
          return;
        const saved = await task('Vorlage speichern', () =>
          library.save(meta?.id || uid(), meta?.version || null, master)
        );
        if (!saved) return;
        modal.close();
        refresh?.();
        notify('Unter Vorlagen → Eigene gespeichert.');
      } else {
        const data = copy(selection);
        if (insert) {
          const index = s.index + Number(!replace);
          s.change(doc => doc.pages.splice(index, Number(replace), ...data.pages), {
            index,
            event: 'page',
            select: []
          });
          modal.close();
          if (ctx.narrow()) ctx.selectPanel('');
        } else {
          modal.close();
          await ctx.open({id: uid(), version: null, data}, 0, true);
        }
      }
    } catch (error) {
      warning(error.message);
    }
  };
  setFormat();
  drawFields();
  draw();
}

import {fieldLayer} from '../workflows/design-model.mjs';
import {imageSource} from './photo-fill.js';
import {popup} from './ui.js';
import {sheetText, tableWithHeader} from './sheet-table.js';
import {sheetFile} from './sheet-file.js';
import {sheetTemplate} from './excel-template.js';
import {exportName, downloadFile} from './output.js';
import {sampleList} from './catalog.js';
import {chooseSeriesImage} from './series-images.js';
import {isSavedImage} from '../saved-images.js';
import {designLimits} from '../workflows/design-model.mjs';
import {tableFields, illustrationExample, subjectLabel, subjectToken} from './series-subject.js';
import {guessBindings, templateTable, imageDirectory, altField} from './series-fields.js';
import {seriesRenderer, seriesDocument} from './series-merge.js';
import {seriesPreview} from './series-preview.js';
import {pickSeriesTheme, seriesEntry} from './series-themes.js';
import {seriesIntro, renderLinks, renderRows} from './series-ui.js';

function example(fields, page, size, images) {
  const product = fields.find(f => f.role === 'name');
  if (product?.label === 'Produkt' && fields.some(f => f.role === 'price')) {
    return sampleList(page.template.split('-')[0], size);
  }
  const blanks = [...new Set(fields.flatMap(f => f.tokens.map(t => t.name)))];
  if (blanks.length)
    return sheetText([blanks, ...['Alex', 'Mika', 'Kim'].map(name => blanks.map(() => name))]);
  const title =
    fields.find(f => f.id === 'title') || fields.find(f => !f.photo && !f.role && f.id !== altField);
  if (title) return sheetText([[title.label], ['Neu bei uns'], ['Nur am Freitag'], ['Letzte Chance']]);
  const photo = fields.find(f => f.photo);
  if (photo) return sheetText([[photo.label], ...images.entries.slice(0, 3).map(item => [item.label])]);
  return sheetText(templateTable(fields, images));
}

export function seriesDialog(ctx) {
  const {s, root, library, host} = ctx;
  const fields = tableFields(s.data, s.index);
  if (!fields.length) throw Error('Bitte zuerst einen Text oder ein Foto entsperren oder hinzufügen.');
  const images = imageDirectory(s.data, host.images().filter(isSavedImage));
  const picture = fields.some(f => f.tokens.length)
    ? undefined
    : fields.find(field => field.subject?.choices.length);
  const modal = popup(root, picture ? 'Serie erstellen' : 'Serie aus Tabelle', seriesIntro, 'gd-batch');
  const q = selector => modal.querySelector(selector);
  const action = name => q('[data-gd="batch-' + name + '"]');
  const input = q('[data-batch-paste]'),
    file = q('[data-batch-file]'),
    drop = action('file');
  const note = q('[role=status]'),
    apply = action('create'),
    rows = q('.gd-batch-rows'),
    bindings = q('.gd-bindings');
  const tabs = [...modal.querySelectorAll('[data-gd=batch-tab]')];
  const preview = seriesPreview(ctx, modal, {fields, choose});
  const controls = new Map(),
    override = new Map(),
    selected = new Set();
  const max = designLimits.pages;
  let table,
    links,
    draft,
    edit = -1,
    view = 0,
    mode = 'columns',
    errors = new Map(),
    pages = new Map(),
    revision = 0,
    timer;
  const chosen = () => [...selected].sort((a, b) => a - b);

  function message(label = '', bad = false) {
    note.textContent = label;
    note.classList.toggle('gd-batch-error', bad);
  }
  function step(loaded) {
    modal.toggleAttribute('data-loaded', loaded);
    q('.gd-batch-start').hidden = action('read').hidden = loaded;
    q('.gd-batch-mapping').hidden =
      q('.gd-batch-choose').hidden =
      action('back').hidden =
      apply.hidden =
        !loaded;
    message();
  }
  function drawRows() {
    if (mode === 'rows') {
      const offset = rows.scrollTop;
      rows.innerHTML = renderRows(table, selected, view, edit, errors);
      rows.scrollTop = offset;
    }
  }
  function tab(key) {
    mode = key;
    for (const button of tabs) button.setAttribute('aria-pressed', String(button.dataset.value === key));
    bindings.hidden = key !== 'columns';
    rows.hidden = key !== 'rows';
    preview.highlight();
    drawRows();
  }
  function choose(id) {
    tab('columns');
    const select = controls.get(id);
    if (!select) return;
    select.focus({preventScroll: true});
    select.scrollIntoView({block: 'nearest'});
    preview.highlight(id);
  }
  function captions() {
    const page = pages.get(view);
    for (const field of fields) {
      const el = controls.get(field.id),
        label = el.closest('[data-bind-id]');
      const item = page?.layers.find(l => l.id === fieldLayer(field.id));
      const description =
        field.id === altField
          ? page?.alt
          : field.subject
            ? subjectLabel(page, images)
            : field.photo
              ? images.name(item ? imageSource(item) : field.source)
              : field.link
                ? item?.link
                : item?.text;
      const content = description ?? field.value;
      label.dataset.bound = !!links.get(field.id) || !!override.get(view)?.has(field.id);
      const sample = label.querySelector('small');
      sample.textContent = content || '–';
      sample.title = content;
    }
    tabs[0].querySelector('span').textContent = 'Felder · ' + [...links.values()].filter(Boolean).length;
    tabs[1].querySelector('span').textContent = 'Zeilen · ' + selected.size + '/' + table.rows.length;
    action('prev').disabled = view <= 0;
    action('next').disabled = view >= table.rows.length - 1;
  }
  function present() {
    const error = errors.get(view);
    preview.preview(error ? {error} : {page: pages.get(view)});
    preview.focus(view);
    captions();
    for (const row of rows.querySelectorAll('[data-view]')) {
      row.dataset.error = errors.has(Number(row.dataset.view));
      row.setAttribute('aria-current', String(Number(row.dataset.view) === view));
    }
  }
  function currentView(index) {
    if (view === index) return;
    view = index;
    if (!pages.has(index) && !errors.has(index)) return update();
    present();
  }
  async function update() {
    clearTimeout(timer);
    const local = ++revision;
    draft = null;
    apply.disabled = true;
    const order = chosen();
    apply.querySelector('span').textContent =
      order.length === 1 ? '1 Seite erstellen' : order.length + ' Seiten erstellen';
    errors = new Map();
    pages = new Map();
    const render = seriesRenderer({page: s.page, fields, table, links, images});
    for (const index of new Set([...order, view])) {
      try {
        pages.set(index, render(index, override.get(index)));
      } catch (error) {
        errors.set(index, error);
      }
    }
    let result,
      reason = '';
    if (!order.length) reason = 'Bitte mindestens eine Zeile auswählen.';
    else if (!order.some(i => errors.has(i))) {
      try {
        result = seriesDocument(
          s.data,
          order.map(i => pages.get(i))
        );
        result.pages.forEach((p, i) => pages.set(order[i], p));
      } catch (error) {
        reason = error.message;
      }
    }
    present();
    message('Vorschau …');
    if (!(await preview.refresh(pages, order, view, errors)) || local !== revision) return;
    present();
    const problem = order.find(i => errors.has(i));
    if (problem !== undefined) {
      message('Zeile ' + (problem + 1) + ' prüfen', true);
      if (!errors.has(view) && mode === 'columns') currentView(problem);
      return;
    }
    if (!result) return message(reason, true);
    draft = result;
    apply.disabled = false;
    message('Als neues Design');
  }
  function review(text) {
    try {
      const next = tableWithHeader(text);
      const different = !table || JSON.stringify(next.headers) !== JSON.stringify(table.headers);
      if (different) links = guessBindings(fields, next.headers);
      if (input.value !== text) input.value = text;
      if (different || JSON.stringify(next.rows) !== JSON.stringify(table.rows)) {
        override.clear();
        selected.clear();
        view = 0;
        next.rows.slice(0, max).forEach((_, i) => selected.add(i));
      }
      table = next;
      edit = -1;
      bindings.innerHTML = renderLinks(fields, table.headers, links);
      controls.clear();
      for (const select of bindings.querySelectorAll('[data-bind]'))
        controls.set(select.dataset.bind, select);
      step(true);
      tab('columns');
      bindings.scrollTop = 0;
      rows.scrollTop = 0;
      update();
      tabs[0].focus({preventScroll: true});
    } catch (error) {
      message(error.message, true);
    }
  }
  function back() {
    revision++;
    clearTimeout(timer);
    try {
      input.value = sheetText([table.headers, ...table.rows]);
    } catch (error) {
      return message(error.message, true);
    }
    step(false);
    preview.reset();
    input.focus({preventScroll: true});
  }
  function changePhoto(key, source) {
    if (!override.has(view)) override.set(view, new Map());
    if (source) override.get(view).set(key, source);
    else override.get(view).delete(key);
    update();
  }
  async function takeFile(f) {
    if (!f || drop.disabled) return;
    drop.disabled = action('read').disabled = action('sample').disabled = true;
    message('Wird eingelesen …');
    try {
      const text = await sheetFile(modal, f);
      if (text !== null && modal.open) review(text);
      else message();
    } catch (error) {
      message(error.message, true);
    } finally {
      drop.disabled = action('sample').disabled = false;
      action('read').disabled = !input.value.trim();
    }
  }
  action('file').onclick = () => file.click();
  file.onchange = () => {
    takeFile(file.files[0]);
    file.value = '';
  };
  drop.ondragover = e => {
    e.preventDefault();
    drop.dataset.over = 'true';
  };
  drop.ondragleave = () => delete drop.dataset.over;
  drop.ondrop = e => {
    e.preventDefault();
    delete drop.dataset.over;
    takeFile(e.dataTransfer.files[0]);
  };
  action('template').onclick = async () => {
    try {
      const blob = await sheetTemplate(templateTable(fields, images));
      if (modal.open) downloadFile(blob, exportName(s.data.name) + '-Vorlage.xlsx');
    } catch (error) {
      message(error.message, true);
    }
  };
  const sample = action('sample');
  if (picture) {
    const retail = picture.subject.retail;
    seriesEntry(modal, ctx.pictures, picture);
    sample.onclick = () =>
      retail ? review(illustrationExample(picture)) : pickSeriesTheme(modal, ctx.pictures, picture, review);
  } else sample.onclick = () => review(example(fields, s.page, s.size, images));
  action('read').onclick = () => review(input.value);
  action('read').disabled = true;
  input.oninput = () => {
    action('read').disabled = drop.disabled || !input.value.trim();
    message();
  };
  action('back').onclick = back;
  action('prev').onclick = () => currentView(view - 1);
  action('next').onclick = () => currentView(view + 1);
  action('create').onclick = () => {
    if (draft && !apply.disabled) ctx.copy(draft, 0, {saveOriginal: false});
  };
  for (const button of tabs) button.onclick = () => tab(button.dataset.value);
  bindings.onchange = e => {
    const id = e.target.dataset.bind;
    if (!id) return;
    links.set(id, e.target.value);
    for (const overrides of override.values()) overrides.delete(id);
    update();
  };
  const mark = e => preview.highlight(e.target.closest('[data-bind-id]')?.dataset.bindId);
  bindings.onpointerover = bindings.onfocusin = mark;
  bindings.onpointerleave = bindings.onfocusout = () => preview.highlight();
  rows.onchange = e => {
    if (!e.target.hasAttribute('data-batch-row')) return;
    const index = Number(e.target.dataset.batchRow);
    if (e.target.checked && selected.size >= max) {
      e.target.checked = false;
      message('Höchstens zehn Seiten je Serie.', true);
      return;
    }
    if (e.target.checked) selected.add(index);
    else selected.delete(index);
    view = !e.target.checked && selected.size ? (chosen().find(i => i > index) ?? chosen().at(-1)) : index;
    drawRows();
    update();
    rows.querySelector('[data-batch-row="' + index + '"]').focus({preventScroll: true});
  };
  rows.oninput = e => {
    if (edit < 0 || !e.target.hasAttribute('data-cell-number')) return;
    const col = Number(e.target.dataset.cellNumber);
    table.rows[edit][col] = e.target.value.trim();
    view = edit;
    rows.querySelector('[data-view="' + edit + '"] b').textContent =
      table.rows[edit].find(Boolean) || 'Ohne Inhalt';
    for (const [id, key] of links) if (key === String(col)) override.get(edit)?.delete(id);
    revision++;
    draft = null;
    apply.disabled = true;
    clearTimeout(timer);
    timer = setTimeout(update, 160);
  };
  modal.addEventListener('click', e => {
    const button = e.target.closest('[data-gd]');
    if (!button) return;
    const {gd, value} = button.dataset;
    if (gd === 'batch-view' || gd === 'batch-row-view') currentView(Number(value));
    if (gd === 'batch-image') {
      const field = fields.find(f => f.id === value);
      if (!field?.photo) return;
      const picture = field.subject && pages.get(view);
      const current = subjectToken(picture || (field.subject ? s.page : null));
      const drawings = field.subject?.choices;
      chooseSeriesImage(
        ctx,
        modal,
        images,
        view,
        override.get(view)?.get(value),
        source => changePhoto(value, source),
        drawings?.length ? 'Motiv für Zeile ' + (view + 1) : undefined,
        {drawings, current}
      );
    }
    if (gd === 'batch-toggle') {
      const all = selected.size === Math.min(max, table.rows.length);
      selected.clear();
      if (!all) table.rows.slice(0, max).forEach((_, i) => selected.add(i));
      drawRows();
      update();
    }
    if (gd === 'batch-edit') {
      view = Number(value);
      edit = edit === view ? -1 : view;
      drawRows();
      update();
      if (edit !== -1) rows.querySelector('.gd-batch-cells textarea').focus();
    }
  });
  modal.addEventListener(
    'close',
    () => {
      revision++;
      clearTimeout(timer);
    },
    {once: true}
  );
  if (fields.some(field => field.role === 'photo')) {
    // Don't change a preview after the user has started reviewing it.
    library.recentProducts().then(
      products => {
        if (modal.open && !table) images.recent(products);
      },
      () => {
        /* Exact filenames and bundled art remain available offline. */
      }
    );
  }
  step(false);
  preview.reset();
  drop.focus({preventScroll: true});
}

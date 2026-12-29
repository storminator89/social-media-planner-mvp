import {inspectDesign} from '../workflows/design-model.mjs';
import {batches, fitsPhotos, tidyOptions, tidyPage} from './arrange.js';
import {paint} from './render.js';
import {btn, popup, small} from './ui.js';

export function arrangeDialog(ctx) {
  const {root, s, pictures} = ctx;
  const groups = batches(s.selected);
  if (groups.length < 2) throw Error('Wähle mindestens zwei Elemente oder Gruppen.');
  const options = tidyOptions(groups, s.size),
    canCrop = fitsPhotos(groups);
  const modal = popup(
    root,
    'Als Raster anordnen',
    `
 <div class="gd-pop-body gd-batch-body">
   <div class="gd-batch-input gd-master-setup gd-arrange-controls">
    <label>Fläche<select data-space><option value="canvas">Ganze Seite</option><option value="selection">Auswahl</option></select></label>
    <div class="gd-arrange-step"><span>Spalten</span>${small('less-columns', 'minus', 'Weniger Spalten')}
    <input type="number" aria-label="Spalten" min="1" max="${Math.min(groups.length, 12)}" value="${options.columns}" data-tidy="columns">
    ${small('more-columns', 'plus', 'Mehr Spalten')}</div>
    <label>Abstand in px<input type="number" data-tidy="gap" min="0" max="${Math.min(s.size.width, s.size.height)}" value="${options.gap}"></label>
    <label>Rand in px<input type="number" data-tidy="margin" min="0" max="${Math.min(s.size.width, s.size.height)}" value="${options.margin}"></label>
    <label>Größe<select data-tidy="mode">${canCrop ? '<option value="crop">Fotos bündig zuschneiden</option>' : ''}
    <option value="fit">Jedes Motiv einpassen</option><option value="equal">Größenverhältnisse erhalten</option></select></label>
    <label>Reihenfolge<select data-tidy="order"><option value="visual">Von links oben</option><option value="reverse">Vorderste Ebene zuerst</option><option value="layers">Hinterste Ebene zuerst</option></select></label>
    ${s.page.guides?.locked ? '' : `<label class="gd-check"><input type="checkbox" data-keep-guides> ${s.page.guides ? 'Hilfslinien ersetzen' : 'Hilfslinien behalten'}</label>`}
   </div>
   <div class="gd-batch-preview"><canvas aria-label="Vorschau der Anordnung"></canvas></div>
 </div>
 <footer class="gd-pop-foot gd-batch-foot"><small role="status"></small>${btn('dismiss', '', 'Abbrechen')}${btn('apply-grid', 'gridlines', 'Anordnen', 'gd-primary')}</footer>`,
    'gd-batch gd-tidy'
  );
  const q = sel => modal.querySelector(sel);
  const output = q('canvas'),
    status = q('[role=status]'),
    apply = q('[data-gd=apply-grid]');
  const columns = q('[data-tidy=columns]'),
    keep = q('[data-keep-guides]');
  let ready = false,
    next;
  const error = message => {
    status.classList.add('gd-batch-error');
    status.textContent = message;
    apply.disabled = true;
  };
  function display() {
    options.canvas = q('[data-space]').value === 'canvas';
    for (const input of modal.querySelectorAll('[data-tidy]')) {
      options[input.dataset.tidy] = input.type === 'number' ? input.valueAsNumber : input.value;
    }
    q('[data-tidy=margin]').parentElement.hidden = !options.canvas;
    if (keep) {
      keep.parentElement.hidden = !options.canvas || Math.ceil(groups.length / options.columns) > 12;
      options.guides = !keep.parentElement.hidden && keep.checked;
    }
    q('[data-gd=less-columns]').disabled = options.columns <= 1;
    q('[data-gd=more-columns]').disabled = options.columns >= Number(columns.max);
    if (!ready) return;
    try {
      next = tidyPage(s.page, s.size, s.ids, options);
      const data = {...s.data, pages: s.data.pages.with(s.index, next)};
      inspectDesign(data);
      const missing = paint(output, next, s.size, pictures, {maxSide: 1000});
      if (missing.size) throw Error('Ein Foto ist nicht verfügbar.');
      output.dataset.ready = 'true';
      status.classList.remove('gd-batch-error');
      status.textContent =
        groups.length + ' Elemente · ' + options.columns + ' × ' + Math.ceil(groups.length / options.columns);
      apply.disabled = false;
    } catch (e) {
      error(e.message);
    }
  }
  modal.addEventListener('input', display);
  for (const dir of ['more', 'less'])
    q('[data-gd=' + dir + '-columns]').onclick = () => {
      if (dir === 'more') columns.stepUp();
      else columns.stepDown();
      display();
    };
  apply.disabled = true;
  apply.onclick = () => {
    if (!next || !ready || apply.disabled) return;
    try {
      s.change(doc => {
        doc.pages[s.index] = next;
      });
      modal.close();
      if (options.guides) {
        ctx.stage.rulers.show();
        ctx.stage.fit();
      }
    } catch (e) {
      error(e.message);
    }
  };
  display();
  pictures
    .page(s.page)
    .then(() => {
      if (modal.open) {
        ready = true;
        display();
      }
    })
    .catch(e => error(e.message));
}

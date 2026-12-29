import {btn, esc, popup, small, tabs} from './ui.js';
import {downloadFile, exportName} from './output.js';
import {papers, perSheet, paperPlan} from './paper-layout.js';
import {proofSheet, paperDocument} from './paper-render.js';

const mm = n => n.toLocaleString('de-DE', {maximumFractionDigits: 1});
function controls() {
  return `<div class="gd-fill-workspace">
  <div class="gd-fill-view">
   <div class="gd-paper-stage"><canvas data-proof aria-label="PDF-Vorschau"></canvas></div>
   <div class="gd-paper-flip">
    ${small('paper-prev', 'chevron-left', 'Voriger Bogen')}
    <b data-paper-count></b>
    ${small('paper-next', 'chevron-right', 'Nächster Bogen')}
   </div>
  </div>
  <div class="gd-fill-form">
   <div class="gd-mode-row">${tabs(
     [
       ['screen', 'Digital', 'layers'],
       ['print', 'Druck', 'paper']
     ],
     'screen',
     'paper-tab'
   )}</div>
   <div class="gd-paper-settings" hidden>
    <div class="gd-paper-pair">
     <label>Papier<select name="paper">${Object.entries(papers)
       .slice(1)
       .map(([v, [s]]) => `<option value="${v}">${esc(s)}</option>`)
       .join('')}</select></label>
     <label>Ausrichtung<select name="orientation">
      <option value="auto">Automatisch</option><option value="portrait">Hochformat</option><option value="landscape">Querformat</option>
     </select></label>
    </div>
    <div class="gd-paper-pair">
     <label>Pro Bogen<select name="count">${perSheet.map(n => `<option value="${n}">${n} ${n === 1 ? 'Motiv' : 'Motive'}</option>`).join('')}</select></label>
     <label>Rand · mm<input name="margin" type="number" step="1" min="0" max="25" value="8"></label>
    </div>
    <label class="gd-check" hidden><input name="repeat" type="checkbox">Ein Motiv pro Bogen wiederholen</label>
    <label>Platzierung<select name="mode">
     <option value="fit">Vollständig zeigen</option>
     <option value="fill">Fläche füllen und zuschneiden</option>
     <option value="bleed">Randlos mit 3 mm Beschnitt</option>
    </select></label>
    <label class="gd-check"><input name="marks" type="checkbox">Schnittmarken</label>
   </div>
   <label>Qualität<select name="quality"><option value="high">Hoch</option><option value="compact">Kompakt</option></select></label>
   <div class="gd-paper-meta">
     <b data-paper-kind></b><small data-paper-details></small><small data-paper-hint></small>
   </div>
  </div>
 </div>
 <footer class="gd-pop-foot">
  <small role="status"></small>
  ${btn('dismiss', '', 'Zurück')}
  ${btn('paper-save', 'download', 'PDF laden', 'gd-primary')}
 </footer>`;
}
export function paperDialog(parent, {s, pictures}, indices) {
  if (!indices.length) return;
  const dialog = popup(parent, 'PDF herunterladen', controls(), 'gd-fill-modal gd-paper-dialog');
  const data = s.data;
  const q = sel => dialog.querySelector(sel);
  const field = key => q('[name="' + key + '"]');
  const proof = q('[data-proof]'),
    note = q('[role=status]'),
    save = q('[data-gd=paper-save]');
  const scratch = document.createElement('canvas');
  let digital = true,
    number = 0,
    revision = 0,
    job = null,
    plan = null;
  function describe() {
    const pages = plan.sheets.length;
    const {w, h} = plan.trim;
    const {clip} = plan.slots[0];
    const dimensions = (a, b) => mm(a) + ' × ' + mm(b);
    q('[data-paper-count]').textContent = number + 1 + ' / ' + pages;
    q('.gd-paper-flip').hidden = pages === 1;
    q('[data-gd=paper-prev]').disabled = !number;
    q('[data-gd=paper-next]').disabled = number >= pages - 1;
    q('[data-paper-kind]').textContent =
      pages +
      (digital ? (pages === 1 ? ' Seite' : ' Seiten') : pages === 1 ? ' Bogen' : ' Bögen') +
      ' · ' +
      (digital ? 'Originalformat' : dimensions(w, h) + ' mm');
    q('[data-paper-details]').textContent = digital
      ? dimensions(
          Math.round(data.size.width * plan.pixelScale),
          Math.round(data.size.height * plan.pixelScale)
        ) + ' px · RGB'
      : (plan.slots.length > 1 ? dimensions(clip.w, clip.h) + ' mm pro Motiv · ' : '') +
        plan.dpi +
        ' ppi · RGB';
    const hints = [];
    if (plan.cut === 5) hints.push('Layout angepasst. Die gestrichelte Linie zeigt den Endschnitt.');
    if (plan.crop) hints.push('Rund ' + plan.crop + ' % des Motivs liegen außerhalb der Fläche.');
    if (!digital && plan.dpi < 150) hints.push('Für mehr Schärfe ein kleineres Papier wählen.');
    if (indices.some(i => data.pages[i].background === 'transparent'))
      hints.push('Transparente Flächen werden weiß.');
    const hint = q('[data-paper-hint]');
    hint.textContent = hints.join(' ');
    hint.hidden = !hint.textContent;
  }
  function settings() {
    const count = Number(field('count').value);
    if (count > 1 && field('mode').value === 'bleed') field('mode').value = 'fit';
    const bleed = field('mode').value === 'bleed';
    const marks = field('marks');
    field('repeat').closest('label').hidden = count === 1;
    q('option[value=bleed]').disabled = count !== 1;
    marks.closest('label').hidden = bleed;
    const margin = field('margin');
    margin.disabled = bleed;
    margin.closest('label').hidden = bleed;
    margin.min = marks.checked && !bleed ? '3' : '0';
    if (!margin.validity.valid || margin.value === '')
      margin.value = String(
        Math.min(25, Math.max(Number(margin.min), Math.round(Number(margin.value) || 0)))
      );
    return {
      paper: digital ? 'original' : field('paper').value,
      orientation: field('orientation').value,
      count,
      mode: field('mode').value,
      margin: Number(margin.value),
      marks: marks.checked,
      repeat: field('repeat').checked,
      quality: field('quality').value
    };
  }
  function report(status = '', error = false) {
    note.textContent = status;
    note.classList.toggle('gd-batch-error', error);
  }
  async function refresh() {
    const token = ++revision;
    save.disabled = true;
    delete proof.dataset.ready;
    report();
    try {
      plan = paperPlan(data.size, indices, settings());
      number = Math.min(number, plan.sheets.length - 1);
      describe();
      const sources = new Set(plan.sheets[number].map(p => p.index));
      for (const i of sources) {
        await pictures.page(data.pages[i]);
        if (token !== revision || !dialog.open) return;
      }
      proofSheet(proof, data, pictures, plan, number, scratch);
      proof.dataset.ready = 'true';
      save.disabled = false;
    } catch (error) {
      if (token !== revision || !dialog.open) return;
      report(error.message || 'Die Vorschau konnte nicht geladen werden.', true);
    }
  }
  async function generate() {
    job = new AbortController();
    q('.gd-fill-workspace').inert = true;
    save.disabled = true;
    const back = q('.gd-pop-foot [data-gd=dismiss]');
    back.querySelector('span').textContent = 'Abbrechen';
    back.focus({preventScroll: true});
    try {
      const blob = await paperDocument(
        plan,
        data,
        pictures,
        (i, n) => report('Motiv ' + i + ' von ' + n),
        job.signal
      );
      if (!dialog.open || job.signal.aborted) return;
      downloadFile(blob, exportName(data.name) + '.pdf');
      report('PDF · ' + mm(Math.max(0.1, blob.size / 1048576)) + ' MB');
    } catch (error) {
      if (!job.signal.aborted) report(error.message || 'PDF konnte nicht erstellt werden.', true);
    } finally {
      job = null;
      q('.gd-fill-workspace').inert = false;
      back.querySelector('span').textContent = 'Zurück';
      save.disabled = false;
    }
  }
  dialog.addEventListener('change', () => {
    if (!job) void refresh();
  });
  dialog.addEventListener('click', e => {
    const button = e.target.closest('button');
    if (job || !button || button.disabled) return;
    const {gd: key, value} = button.dataset;
    if (key === 'paper-save') return void generate();
    if (key === 'paper-tab') {
      digital = value === 'screen';
      q('.gd-paper-settings').hidden = digital;
      for (const tab of dialog.querySelectorAll('[data-gd=paper-tab]'))
        tab.setAttribute('aria-pressed', String(tab === button));
    } else if (key === 'paper-next' || key === 'paper-prev') number += key === 'paper-next' ? 1 : -1;
    else return;
    void refresh();
  });
  dialog.addEventListener(
    'close',
    () => {
      revision++;
      job?.abort();
      scratch.width = scratch.height = proof.width = proof.height = 1;
    },
    {once: true}
  );
  void refresh();
}

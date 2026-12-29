import {qrDefaults, qrLink, qrPatterns, qrContrast} from '../workflows/design-model.mjs';
import {btn, esc, popup, icon, tabs} from './ui.js';
import {centerBox, createLayer, shorter} from './layers.js';
import {downloadFile} from './output.js';
import {qrMatrix} from './qr-matrix.js';
import {drawQr, quietZone} from './qr-paint.js';

const schemes = [
  ['#0f121c', '#ffffff', 'Schwarz'],
  ['#33235b', '#f2eaff', 'Lavendel'],
  ['#74202e', '#ffebdb', 'Pfirsich'],
  ['#073f35', '#f1ffdf', 'Salbei'],
  ['#132858', '#dbf0ff', 'Himmel'],
  ['#452713', '#fff0c1', 'Vanille']
];

function qrFields(initial, editing) {
  return `<form class="gd-qr-layout" novalidate>
   <div class="gd-qr-sample"><canvas width="600" height="600" aria-label="Vorschau des QR-Codes"></canvas>
    <output data-hostname></output>
   </div>
   <div class="gd-qr-fields">
    <label>Link<input data-qr-link type="text" inputmode="url" autocomplete="off" spellcheck="false" autocapitalize="off" maxlength="1024" placeholder="https://beispiel.de/angebote" value="${esc(initial.link)}"></label>
    <div class="gd-mode-row" role="group" aria-label="Stil">${tabs(Object.entries(qrPatterns), initial.pattern, 'qr-pattern')}</div>
    <div class="gd-qr-chips" role="group" aria-label="Farbpaare">
    ${schemes.map(([ink, paper, name], i) => `<button type="button" title="${name}" aria-label="${name}" data-qr-pair="${i}"><canvas aria-hidden="true" width="72" height="72"></canvas></button>`).join('')}
    </div>
    <div class="gd-qr-colors">
      <label><input data-qr-ink type="color" value="${esc(initial.qrInk)}">Code</label>
      <label><input data-qr-paper type="color" value="${esc(initial.qrPaper)}">Hintergrund</label>
    </div>
    <small data-qr-status role="status"></small>
   </div>
   <footer class="gd-pop-foot">
    ${btn('qr-png', 'download', 'PNG', 'gd-plain', '', 'disabled aria-label="QR-Code einzeln herunterladen" title="QR-Code einzeln herunterladen"')}
    ${btn('dismiss', '', 'Abbrechen')}
    <button class="gd-btn gd-primary" type="submit" disabled>${icon(editing ? 'check' : 'plus')}${editing ? 'Übernehmen' : 'Einfügen'}</button>
   </footer>
  </form>`;
}
export function qrDialog(ctx, target = null) {
  const {root, s} = ctx;
  const page = s.page,
    blank = target?.type === 'blank',
    edit = target && !blank;
  if (
    target &&
    (target.locked || target.hidden || !s.layers.includes(target) || (!blank && target.type !== 'qr'))
  )
    return;
  const initial = edit ? target : qrDefaults;
  const modal = popup(root, 'QR-Code', qrFields(initial, edit), 'gd-qr-modal');
  const q = sel => modal.querySelector(sel);
  const input = q('[data-qr-link]'),
    canvas = q('.gd-qr-sample canvas'),
    ink = q('[data-qr-ink]'),
    paper = q('[data-qr-paper]');
  const submit = q('[type=submit]'),
    save = q('[data-gd=qr-png]'),
    note = q('[data-qr-status]'),
    domain = q('[data-hostname]');
  const pairs = [...modal.querySelectorAll('[data-qr-pair]')];
  const patterns = [...modal.querySelectorAll('[data-gd=qr-pattern]')];
  const side = Math.round(shorter(s.size) * 0.32);
  let pattern = initial.pattern;
  for (const [i, chip] of pairs.entries()) {
    const [fg, bg] = schemes[i],
      c = chip.querySelector('canvas').getContext('2d');
    c.fillStyle = bg;
    c.fillRect(0, 0, 72, 72);
    c.fillStyle = fg;
    c.beginPath();
    c.arc(36, 36, 21, 0, 2 * Math.PI);
    c.fill();
    chip.onclick = () => {
      ink.value = fg;
      paper.value = bg;
      refresh();
    };
  }
  for (const button of patterns)
    button.onclick = () => {
      pattern = button.dataset.value;
      refresh();
    };
  function paint(code) {
    const context = canvas.getContext('2d');
    drawQr(context, {...code, w: canvas.width, h: canvas.height});
  }
  function refresh() {
    const value = input.value.trim(),
      fg = ink.value,
      bg = paper.value;
    submit.disabled = save.disabled = true;
    domain.textContent = '';
    note.textContent = '';
    note.removeAttribute('data-error');
    input.removeAttribute('aria-invalid');
    for (const [i, chip] of pairs.entries())
      chip.setAttribute('aria-pressed', String(fg === schemes[i][0] && bg === schemes[i][1]));
    for (const button of patterns)
      button.setAttribute('aria-pressed', String(button.dataset.value === pattern));
    const contrast = qrContrast(fg, bg);
    try {
      const qr = {link: value ? qrLink(value) : '', qrInk: fg, qrPaper: bg, pattern};
      if (contrast < 5)
        throw Error('Für bessere Lesbarkeit den Code dunkler oder den Hintergrund heller wählen.');
      paint(qr);
      if (!value) return;
      const host = new URL(qr.link).host;
      domain.textContent = host;
      domain.title = qr.link;
      const modules = qrMatrix(qr.link).size + 2 * quietZone;
      const dimension = target ? Math.min(target.w, target.h) : side;
      const small = dimension < 3 * modules;
      note.textContent = small
        ? 'Für den Scan auf mindestens ' + 3 * modules + ' px vergrößern.'
        : 'Kontrast ' + contrast.toLocaleString('de-DE', {maximumFractionDigits: 1}) + ' ∶ 1';
      submit.disabled = save.disabled = false;
      return qr;
    } catch (error) {
      paint(qrDefaults);
      if (contrast >= 5) input.setAttribute('aria-invalid', 'true');
      note.dataset.error = 'true';
      note.textContent = error.message;
    }
  }
  for (const field of [input, ink, paper]) field.oninput = refresh;
  q('form').onsubmit = e => {
    e.preventDefault();
    const values = refresh();
    if (!values || s.page !== page) return;
    try {
      if (edit) {
        if (!s.layers.includes(target) || target.locked || target.hidden)
          throw Error('Diese Ebene kann nicht verändert werden.');
        s.change(() => Object.assign(target, values), {select: [target.id]});
      } else {
        const item = createLayer('qr', centerBox(s.size, side, side), values);
        if (blank) s.fill(target, item);
        else s.add([item]);
      }
      modal.close();
      if (ctx.narrow()) ctx.selectPanel('');
      ctx.stage.focus();
    } catch (error) {
      note.dataset.error = 'true';
      note.textContent = error.message;
    }
  };
  save.onclick = () => {
    const qr = refresh();
    if (!qr) return;
    const file = document.createElement('canvas');
    const count = qrMatrix(qr.link).size + 2 * quietZone;
    const side = Math.ceil(1080 / count) * count;
    file.width = file.height = side;
    drawQr(file.getContext('2d'), {...qr, w: side, h: side});
    file.toBlob(blob => {
      if (!modal.open) return;
      if (blob) downloadFile(blob, 'QR-Code.png');
      else note.textContent = 'Download fehlgeschlagen.';
    }, 'image/png');
  };
  refresh();
  input.focus();
  input.select();
}

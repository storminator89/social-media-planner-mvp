import {designFonts} from '../workflows/design-model.mjs';
import {currentStyle, styledPage} from './style-engine.js';
import {validColor} from './style-catalog.js';
import {paint, loadDesignFonts} from './render.js';
import {btn, esc, icon, popup, small, decide} from './ui.js';

const labels = ['Hintergrund', 'Text', 'Akzent', 'Zweite Farbe', 'Fläche'];
function swatch(color, i) {
  return `<div class="gd-style-swatch" title="${labels[i]}"><input type="color" value="${esc(color)}" aria-label="${labels[i]}">
    <input type="text" class="gd-hex" autocomplete="off" spellcheck="false" aria-label="${labels[i]} als Hexwert" maxlength="7" required value="${esc(color)}">
 </div>`;
}
function fontMenu(title, index, font) {
  return `<label>${title}<select name="font-${index}">
    ${Object.entries(designFonts)
      .map(([id, f]) => `<option value="${esc(id)}" ${font === id ? 'selected' : ''}>${esc(f)}</option>`)
      .join('')}</select></label>`;
}
export function editStyle(ctx, source) {
  const {s, root, styleLibrary, looks, pictures} = ctx;
  if (!source && styleLibrary.full)
    return ctx.notify('16 eigene Stile gespeichert. Entferne zuerst einen Stil.');
  const sample = currentStyle(s.page);
  const choice = looks.selected?.page === s.page ? looks.selected.style : null;
  const fonts =
    source?.fonts ||
    (choice && looks.mode !== 'colors' && choice.only !== 'colors' ? choice.fonts : sample.fonts);
  const colors =
    source?.colors ||
    (choice && looks.mode !== 'fonts' && choice.only !== 'fonts' ? choice.colors : sample.colors);
  const name = source?.name || 'Mein Stil ' + (styleLibrary.entries.length + 1);
  const box = popup(
    root,
    source ? 'Stil bearbeiten' : 'Eigenen Stil speichern',
    `<form>
    <div class="gd-pop-body gd-style-composer">
      <div class="gd-style-test"><canvas aria-label="Stilvorschau"></canvas><span hidden>Vorschau fehlt</span></div>
      <div class="gd-style-fields">
      <label>Name<input name="label" required maxlength="32" autocomplete="off" placeholder="Mein Stil" value="${esc(name)}"></label>
      <div class="gd-style-paints">${colors.map(swatch).join('')}</div>
      ${fontMenu('Überschrift', 0, fonts[0])}${fontMenu('Lauftext', 1, fonts[1])}
      <small>Für dieses Konto in diesem Browser.</small>
      </div>
    </div>
    <footer class="gd-pop-foot">${source ? small('forget-style', 'trash', 'Stil entfernen') : ''}${btn('dismiss', '', 'Abbrechen')}<button type="submit" class="gd-btn gd-primary">${icon('check')} Speichern</button></footer>
  </form>`,
    'gd-style-dialog'
  );
  const label = box.querySelector('[name=label]');
  const fields = [...box.querySelectorAll('input[type=color]')];
  const menus = [...box.querySelectorAll('select')];
  const read = () => ({name: label.value, colors: fields.map(f => f.value), fonts: menus.map(f => f.value)});
  const canvas = box.querySelector('canvas'),
    warning = canvas.nextElementSibling;
  let revision = 0;
  async function draw() {
    const token = ++revision;
    const style = read();
    const page = styledPage(s.page, style);
    try {
      await pictures.page(page);
      if (!box.open || revision !== token) return;
      paint(canvas, page, s.size, pictures, {maxSide: 580});
      warning.hidden = true;
      canvas.hidden = false;
      if (!page.layers.some(l => l.type === 'text' && !l.hidden)) {
        // Blank canvases still need a sample of the chosen typefaces.
        await drawLetters(canvas, style, () => revision === token && box.open);
      }
    } catch {
      if (box.open && revision === token) {
        canvas.hidden = true;
        warning.hidden = false;
      }
    }
  }
  label.select();
  label.oninput = () => label.setCustomValidity('');
  fields.forEach(field => {
    const hex = field.nextElementSibling;
    field.oninput = () => {
      hex.setCustomValidity('');
      hex.value = field.value;
      draw();
    };
    hex.oninput = () => {
      const value = '#' + hex.value.trim().replace(/^#/, '');
      if (!validColor(value)) {
        hex.setCustomValidity('Bitte sechs Hex-Zeichen eingeben.');
        return;
      }
      hex.setCustomValidity('');
      field.value = value;
      draw();
    };
    hex.onchange = () => {
      if (hex.validity.valid) hex.value = field.value;
    };
  });
  for (const menu of menus) menu.onchange = draw;
  draw();
  function finish(stored) {
    box.close();
    for (const key of looks.steps.keys()) if (key.startsWith('local-')) looks.steps.delete(key);
    looks.selected = null;
    ctx.selectPanel('styles');
    if (!stored) ctx.notify('Browser-Speicher gesperrt. Die Änderung gilt nur in dieser Sitzung.');
  }
  if (source)
    box.querySelector('[data-gd="forget-style"]').onclick = async () => {
      if (
        await decide(root, 'Stil entfernen?', source.name + ' aus deinen Stilen entfernen?', 'Entfernen', {
          danger: true
        })
      )
        finish(styleLibrary.remove(source.id));
    };
  box.querySelector('form').onsubmit = e => {
    e.preventDefault();
    let stored;
    try {
      stored = styleLibrary.save(read(), source?.id);
    } catch (error) {
      label.setCustomValidity(error.message);
      label.reportValidity();
      return;
    }
    finish(stored);
  };
}
async function drawLetters(canvas, style, live) {
  await loadDesignFonts(style.fonts);
  if (!live()) return;
  const ctx = canvas.getContext('2d');
  ctx.save();
  ctx.resetTransform();
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.font = `bold ${Math.min(canvas.width, canvas.height) * 0.32}px "${designFonts[style.fonts[0]]}"`;
  ctx.fillStyle = style.colors[1];
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('Aa', 0, 0);
  ctx.restore();
}

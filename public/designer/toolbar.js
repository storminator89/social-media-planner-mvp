import {designFonts} from '../workflows/design-model.mjs';
import {atStyle, partial} from './text.js';
import {btn, esc, icon, small, divider} from './ui.js';

const marks = [
  ['bold', 'B', 'Fett'],
  ['italic', 'I', 'Kursiv'],
  ['underline', 'U', 'Unterstrichen'],
  ['strike', 'S', 'Durchgestrichen'],
  ['case', 'Aa', 'Groß- und Kleinschreibung']
];
const nextAlign = {left: 'center', center: 'right', right: 'left'};
export function toolNavigation(side) {
  const label = side === 'left' ? 'Vorherige Werkzeuge' : 'Weitere Werkzeuge';
  return `<button type="button" class="gd-btn gd-more-tools" data-tool-scroll="${side}" title="${label}" aria-label="${label}" hidden>${icon('chevron-' + side)}</button>`;
}
export function watchToolbar(row, signal) {
  const wrap = row.parentElement;
  const left = row.previousElementSibling,
    right = row.nextElementSibling;
  const edges = () => {
    left.disabled = row.scrollLeft <= 1;
    right.disabled = row.scrollLeft + row.clientWidth >= row.scrollWidth - 1;
  };
  function sync() {
    const style = getComputedStyle(wrap);
    const available = wrap.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    const room = available - (row.offsetWidth - row.clientWidth);
    left.hidden = right.hidden = row.scrollWidth <= room + 1;
    edges();
  }
  const observer = new ResizeObserver(sync);
  observer.observe(wrap);
  signal.addEventListener('abort', () => observer.disconnect(), {once: true});
  row.addEventListener('scroll', edges, {signal, passive: true});
  for (const button of [left, right]) {
    button.addEventListener(
      'click',
      () => {
        const by = Math.max(100, row.clientWidth - 85) * (button === left ? -1 : 1);
        row.scrollBy({
          left: by,
          behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'
        });
      },
      {signal}
    );
  }
  return sync;
}
export function activeValue(item, range, key) {
  return range && range.from !== range.to ? atStyle(item, range.from, key) : item[key];
}
export function darkSample(button, color) {
  const sample = button.querySelector('.gd-sample');
  if (!sample) return;
  sample.classList.toggle('gd-transparent', color === 'transparent');
  sample.style.backgroundColor = color === 'transparent' ? '' : color;
}
function colorButton(label, value = 'color', word = false) {
  return `<button type="button" class="gd-btn gd-icon gd-paint${word ? ' gd-text-color' : ''}" data-gd="colors" data-value="${value}" title="${label}" aria-label="${label}">${word ? 'A' : ''}<span class="gd-sample"></span></button>`;
}
export function fontSizeHTML(item) {
  return `<div class="gd-fontsize">${small('font-step', 'minus', 'Schrift verkleinern', '-1')}
    <input data-font-size type="number" step="0.1" min="1" max="4096" aria-label="Schriftgröße" value="${Math.round(item.size * 10) / 10}">
    ${small('font-step', 'plus', 'Schrift vergrößern', '1')}</div>`;
}
function textTools(item) {
  return `<button type="button" class="gd-btn gd-family" title="Schriftart wählen" data-gd="panel" data-value="fonts" aria-label="Schriftart, ${esc(designFonts[item.font])}"><span>${esc(designFonts[item.font])}</span>${icon('chevron-down')}</button>
    ${fontSizeHTML(item)}
    ${colorButton('Textfarbe', 'color', true)}
    ${marks.map(([key, label, title]) => btn(key === 'case' ? 'case' : 'mark', '', label, 'gd-format-mark gd-' + key, key, `title="${title}" aria-label="${title}"`)).join('')}
    ${small('align-text', item.align, 'Text ausrichten', nextAlign[item.align])}
    ${small('panel', 'bullets', 'Listen', 'lists')}
    ${small('panel', 'spacing', 'Schriftstärke und Abstände', 'spacing')}
    ${btn('panel', '', 'Effekte', 'gd-plain', 'effects')}`;
}
function shapeTools(item) {
  return (
    colorButton('Füllfarbe') +
    btn('panel', 'shape', 'Form', 'gd-plain', 'shape') +
    btn('outline', '', 'Kontur', 'gd-plain', '', `aria-pressed="${item.outline}"`)
  );
}
function photoTools(item) {
  return (
    btn('replace', 'image-plus', 'Ersetzen') +
    (item.grid ? btn('collage', 'design', 'Collage', '', 'edit') : '') +
    divider +
    btn('panel', 'adjustments', 'Bild bearbeiten', 'gd-plain', 'photo') +
    btn('crop', 'crop', 'Zuschneiden') +
    small('photo-tab', 'mask', 'Rahmen', 'frame') +
    small('flip', 'flip', 'Horizontal spiegeln')
  );
}
function toolbarContent(s, stage) {
  const item = s.item;
  if (stage.crop)
    return (
      btn('cancel-crop', 'x', 'Abbrechen') +
      divider +
      small('turn', 'undo', '90° nach links', '-90') +
      small('turn', 'redo', '90° nach rechts', '90') +
      divider +
      btn('finish-crop', 'check', 'Fertig', 'gd-primary')
    );
  if (!s.ids.length) {
    return (
      colorButton('Hintergrundfarbe', 'background') +
      btn('panel', 'palette', 'Farben', 'gd-plain', 'colors') +
      divider +
      btn('safe', 'size', 'Schutzbereich', 'gd-plain', '', `aria-pressed="${stage.safe}"`) +
      divider +
      small('duplicate-page', 'copy', 'Seite duplizieren') +
      small('remove-page', 'trash', 'Seite löschen', '', s.data.pages.length <= 1 ? 'disabled' : '')
    );
  }
  if (s.locked) return btn('lock', 'unlock', 'Entsperren');
  let main;
  if (item?.type === 'text') main = textTools(item);
  else if (item?.type === 'photo') main = photoTools(item);
  else if (item?.type === 'shape') main = shapeTools(item);
  else main = s.grouped ? btn('ungroup', 'ungroup', 'Gruppe auflösen') : btn('group', 'group', 'Gruppieren');
  if (s.selected.length === 2 && s.selected.every(l => l.type === 'photo'))
    main = btn('swap-images', 'flip', 'Fotos tauschen') + divider + main;
  return (
    main +
    divider +
    small('panel', 'opacity', 'Deckkraft', 'opacity') +
    btn('panel', '', 'Position', 'gd-plain', 'position') +
    small('tools', 'more', 'Aktionen')
  );
}
export function updateMarks(container, item, range) {
  if (item?.type !== 'text') return;
  const at = partial(item, range) ? range.from : -1;
  const font = designFonts[atStyle(item, at, 'font')];
  const family = container.querySelector('.gd-family');
  if (family) {
    family.querySelector('span').textContent = font;
    family.setAttribute('aria-label', 'Schriftart, ' + font);
  }
  const size = container.querySelector('[data-font-size]');
  if (size && document.activeElement !== size)
    size.value = Math.round(item.size * atStyle(item, at, 'scale') * 10) / 10;
  for (const key of ['bold', 'italic', 'underline', 'strike']) {
    container
      .querySelector('[data-gd="mark"][data-value="' + key + '"]')
      ?.setAttribute('aria-pressed', String(activeValue(item, range, key)));
  }
  darkSample(container, activeValue(item, range, 'color'));
}
export function drawToolbar(container, s, stage) {
  const html = toolbarContent(s, stage);
  const old = container.scrollLeft;
  container.innerHTML = html;
  container.scrollLeft = old;
  if (s.item?.type === 'text') updateMarks(container, s.item, stage.edit.range);
  else darkSample(container, s.item?.color ?? s.page.background);
}

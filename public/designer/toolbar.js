import {canCombine} from './combine-shapes.js';
import {canTrace} from './pen-geometry.js';
import {canWriteSvg} from './vector-assembly.js';
import {canTransfer} from './page-layers.js';
import {paintKey} from './gradient-presets.js';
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
  // Page controls as whole units. Changing the selected layer must never
  // introduce a scrollbar that changes the height of the drawing area.
  let stride = 0;
  function sync() {
    const style = getComputedStyle(wrap),
      bar = getComputedStyle(row);
    const available = wrap.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    const room = available - parseFloat(bar.paddingLeft) - parseFloat(bar.paddingRight) - 2;
    const children = [...row.children],
      paged = children[0]?.classList.contains('gd-tool-page');
    const tools = paged ? children.flatMap(p => [...p.children]) : children;
    const gap = parseFloat(bar.columnGap);
    const widths = tools.map(el => {
      const css = getComputedStyle(el);
      return el.getBoundingClientRect().width + parseFloat(css.marginLeft) + parseFloat(css.marginRight);
    });
    const length = widths.reduce((sum, w) => sum + w + gap, -gap);
    const fit = length <= room;
    const previous = stride ? Math.round(row.scrollLeft / stride) : 0;
    const focus = document.activeElement,
      hasFocus = row.contains(focus);
    left.hidden = right.hidden = fit;
    row.classList.toggle('gd-paged', !fit);
    const groups = [[]];
    let used = 0;
    const limit = fit
      ? Infinity
      : room - 2 * (left.getBoundingClientRect().width + parseFloat(style.columnGap)) - 1;
    for (const [i, tool] of tools.entries()) {
      if (used && used + gap + widths[i] > limit) {
        groups.push([]);
        used = 0;
      }
      groups.at(-1).push(tool);
      used += widths[i] + (used ? gap : 0);
    }
    const rebuild = fit
      ? paged
      : !paged ||
        children.length !== groups.length ||
        children.some((el, i) => el.childElementCount !== groups[i].length);
    if (rebuild) {
      if (fit) row.replaceChildren(...tools);
      else
        row.replaceChildren(
          ...groups.map(group => {
            const page = document.createElement('div');
            page.className = 'gd-tool-page';
            page.append(...group);
            return page;
          })
        );
      if (hasFocus) focus.focus({preventScroll: true});
    }
    stride = fit ? 0 : (row.scrollWidth - row.clientWidth) / Math.max(1, groups.length - 1);
    const current = hasFocus ? groups.findIndex(group => group.some(el => el.contains(focus))) : previous;
    row.scrollLeft = stride * Math.min(Math.max(0, current), groups.length - 1);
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
        const by = stride * (button === left ? -1 : 1);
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
export function darkSample(button, color, fill) {
  const sample = button.querySelector('.gd-sample');
  if (!sample) return;
  sample.classList.toggle('gd-transparent', color === 'transparent');
  sample.style.backgroundColor = color === 'transparent' ? '' : color;
  sample.style.backgroundImage = fill ? paintKey(fill) : '';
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
    ${btn('panel', '', 'Effekte', 'gd-plain', 'effects')}
    ${btn('text-path', 'route', item.letterPath ? 'Textpfad bearbeiten' : 'Textpfad', 'gd-plain')}`;
}
function shapeTools(item) {
  if (item.shape === 'ink')
    return (
      colorButton('Strichfarbe') +
      btn('panel', 'draw', 'Strich', 'gd-plain', 'stroke') +
      btn('start-draw', 'plus', 'Zeichnen')
    );
  return (
    colorButton(item.shape === 'vector' && item.outline ? 'Strichfarbe' : 'Füllfarbe') +
    (canTrace(item) ? btn('edit-pen', 'nib', 'Pfad bearbeiten', 'gd-soft') : '') +
    btn('panel', 'shape', 'Form', 'gd-plain', 'shape') +
    btn('outline', '', 'Kontur', 'gd-plain', '', `aria-pressed="${item.outline}"`)
  );
}
function photoTools(item) {
  return (
    (item.id === 'mockup-print' ? btn('mockup', 'mockup', 'Mockup bearbeiten', 'gd-soft') : '') +
    btn('replace', 'image-plus', 'Ersetzen') +
    (item.grid ? btn('collage', 'design', 'Collage', '', 'edit') : '') +
    divider +
    btn('panel', 'adjustments', 'Bild bearbeiten', 'gd-plain', 'photo') +
    (item.panorama ? btn('panorama', 'panorama', 'Panorama', 'gd-soft') : '') +
    btn('crop', 'crop', 'Zuschneiden') +
    small('retouch', 'heal', 'Foto retuschieren') +
    small('photo-tab', 'mask', 'Rahmen', 'frame') +
    small('flip', 'flip', 'Horizontal spiegeln')
  );
}
function toolbarContent(s, stage) {
  const item = s.item;
  if (stage.drawing)
    return (
      small('fit', 'size', 'Ansicht einpassen', '', 'data-ink-fit') +
      (stage.drawing.brush === 'erase'
        ? btn('choose-tip', 'draw', 'Stift', 'gd-plain', stage.drawing.previous || 'pen')
        : btn('choose-tip', 'eraser', 'Radierer', 'gd-plain', 'erase')) +
      divider +
      btn('close-panel', 'check', 'Fertig', 'gd-primary')
    );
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
      btn('animate', 'motion', 'Animieren', 'gd-plain') +
      divider +
      (s.layers.some(l => !l.hidden && !l.locked && ['text', 'photo'].includes(l.type))
        ? btn('series', 'table', 'Serie', 'gd-plain', '', 'title="Serie aus Tabelle"')
        : '') +
      btn(
        'panel',
        'gridlines',
        'Hilfslinien',
        'gd-plain',
        'guides',
        'title="Lineale und Hilfslinien · Umschalt + R"'
      ) +
      btn('safe', 'size', 'Schutzbereich', 'gd-plain', '', `aria-pressed="${stage.safe}"`) +
      divider +
      small('duplicate-page', 'copy', 'Seite duplizieren') +
      small('remove-page', 'trash', 'Seite löschen', '', s.data.pages.length <= 1 ? 'disabled' : '')
    );
  }
  if (s.locked) return btn('lock', 'unlock', 'Entsperren');
  let main;
  if (item?.type === 'text') main = textTools(item);
  else if (item?.type === 'blank')
    main =
      btn('fill-layer', 'text', 'Text', '', 'text') +
      btn('fill-layer', 'image', 'Foto', '', 'photo') +
      btn('fill-layer', 'shape', 'Form', '', 'shape') +
      btn('fill-layer', 'chart', 'Daten', '', 'chart') +
      btn('fill-layer', 'qr', 'QR-Code', '', 'qr');
  else if (item?.type === 'chart')
    main = btn('edit-chart', item.chart === 'table' ? 'table' : 'chart', 'Daten bearbeiten', 'gd-soft');
  else if (item?.type === 'qr')
    main = btn('edit-qr', 'qr', item.link ? 'QR-Code bearbeiten' : 'Link hinterlegen', 'gd-soft');
  else if (item?.type === 'photo') main = photoTools(item);
  else if (item?.type === 'shape') main = shapeTools(item);
  else
    main = s.grouped
      ? btn('panel', 'adjustments', 'Bearbeiten', 'gd-soft', 'adjust') +
        btn('ungroup', 'ungroup', 'Gruppe auflösen')
      : btn('arrange', 'gridlines', 'Anordnen', 'gd-soft') +
        btn('group', 'group', 'Gruppieren') +
        btn('save-element', 'folder', 'Als Element speichern', 'gd-plain');
  if (canCombine(s.selected)) main = btn('combine-shapes', 'combine', 'Kombinieren', 'gd-soft') + main;
  if (canWriteSvg(s.selected))
    main += btn('vector-export', 'download', 'SVG', 'gd-plain', '', 'title="Vektorgrafik herunterladen"');
  if (item?.photoFill) main = small('adjust-fill', 'image', 'Fotofüllung ändern') + divider + main;
  if (s.selected.length === 2 && s.selected.every(l => l.type === 'photo'))
    main = btn('swap-images', 'flip', 'Fotos tauschen') + divider + main;
  return (
    main +
    divider +
    (item?.type === 'blank' ? '' : btn('animate', 'motion', 'Animieren', 'gd-plain')) +
    small('panel', 'opacity', 'Deckkraft & Mischmodus', 'opacity') +
    btn('panel', '', 'Position', 'gd-plain', 'position') +
    (s.data.pages.length > 1 && canTransfer(s.selected)
      ? btn('pass-layers', 'pages', 'Auf Seiten', 'gd-plain')
      : '') +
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
  darkSample(container, activeValue(item, range, 'color'), item.gradient);
}
export function drawToolbar(container, s, stage) {
  const html = toolbarContent(s, stage);
  const old = container.scrollLeft;
  container.innerHTML = html;
  container.scrollLeft = old;
  if (s.item?.type === 'text') updateMarks(container, s.item, stage.edit.range);
  else darkSample(container, s.item?.color ?? s.page.background, (s.item || s.page).gradient);
}

import {btn, esc, icon, small} from './ui.js';
import {motionEffects} from '../workflows/design-model.mjs';
import {fps, itemMotion} from './motion.js';
import {spanOf} from './timing-model.js';
import {targets, seconds} from './motion-ui.js';

export function trackLayout() {
  return `<section class="gd-tracks" hidden aria-label="Zeitleiste">
  <div class="gd-track-tools">
  ${btn('time-arrange', 'motion', 'Nacheinander', 'gd-soft')}
  <div class="gd-track-shortcuts">
  ${small('time-undo', 'undo', 'Rückgängig (Strg+Z)')}
  ${small('time-redo', 'redo', 'Wiederholen (Strg+Umschalt+Z)')}
  </div>
  <div class="gd-track-shortcuts gd-track-trimming">
  ${small('time-keys', 'keyframe', 'Keyframes bearbeiten')}
  ${small('time-start', 'timingStart', 'Anfang an die Abspielposition setzen')}
  ${small('time-end', 'timingEnd', 'Ende an die Abspielposition setzen')}
  ${small('time-all', 'timingSpan', 'Ganze Seite ausfüllen')}
  </div>
  <output data-time-span></output>
  <div class="gd-track-shortcuts gd-track-zoom">
  ${small('time-snap', 'timingSnap', 'An Kanten einrasten (Alt zum Aussetzen)', '', 'aria-pressed="true"')}
  ${small('time-minus', 'minus', 'Zeitleiste verkleinern')}
  <button type="button" data-gd="time-zoom" aria-label="Ganze Zeitleiste zeigen" title="Ganze Zeitleiste zeigen">100 %</button>
  ${small('time-plus', 'plus', 'Zeitleiste vergrößern')}
  </div></div>
  <div class="gd-track-scroll" role="region" aria-label="Zeitspuren" tabindex="0">
  <div class="gd-track-bed">
  <div class="gd-track-line gd-track-top">
    <div class="gd-track-title"><b data-track-page></b><small data-track-current></small></div>
    <div class="gd-track-ruler" data-scrub><div data-scale></div><i class="gd-track-tip"></i></div>
  </div>
  <div class="gd-track-list"></div>
  <div class="gd-track-needle" aria-hidden="true"><i></i><b hidden></b></div>
  </div>
  </div>
  </section>`;
}
const slotRole = {
  photo: 'Produktbild',
  price: 'Angebot',
  old: 'Bisher',
  name: 'Produkt',
  unit: 'Menge',
  saving: 'Rabatt',
  seal: 'Siegel',
  base: 'Grundpreis',
  ticket: 'Preisschild'
};
const roles = [
  'photo',
  'name',
  'old',
  'price',
  'saving',
  'ticket',
  'seal',
  'unit',
  'base',
  'was',
  'now',
  'tag',
  'glow',
  'card'
];
export function trackRows(page) {
  const list = targets(page);
  const groups = new Map();
  const rows = list.map(target => {
    const group = target.id.startsWith('g:');
    const l = target.layers[0];
    const role = /^item(\d+)-(\w+)$/.exec(l.id);
    const order = role ? Number(role[1]) * 100 + Math.max(0, roles.indexOf(role[2])) : 1000;
    const name = group
      ? target.layers.find(t => t.id.endsWith('-name'))?.text || target.name.replace(/^Gruppe · /, '')
      : (!l.label && role && Object.hasOwn(slotRole, role[2]) && slotRole[role[2]]) || target.name;
    const kind = group ? 'group' : role && ['price', 'old', 'saving'].includes(role[2]) ? role[2] : l.type;
    const glyph = group
      ? 'layers'
      : {text: 'text', photo: 'image', chart: 'chart', qr: 'qr'}[l.type] || 'shape';
    const row = {...target, glyph, kind, order, caption: name, group, children: []};
    if (group) groups.set(l.group, row);
    return row;
  });
  const result = [];
  for (const row of rows) {
    const group = !row.group && groups.get(row.layers[0].group);
    if (group) {
      group.children.push(row);
      row.parent = group.id;
      group.order = Math.min(row.order, group.order);
    } else result.push(row);
  }
  const bySlot = (a, b) => a.order - b.order;
  return result.sort(bySlot).flatMap(t => [t, ...t.children.sort(bySlot)]);
}
export function trackMarkup(row, i) {
  const title = esc(row.name);
  const label = esc(row.caption);
  return `<div class="gd-track-line" data-row="${i}" data-kind="${esc(row.kind)}" ${row.parent ? 'data-child' : ''}>
   <div class="gd-track-title">
    ${row.group ? small('time-expand', 'chevron-right', 'Gruppe öffnen · ' + row.caption, i, 'aria-expanded="false"') : ''}
    <button type="button" data-gd="time-pick" data-value="${i}" title="${title}" aria-label="${title}">
    ${row.group ? '' : icon(row.glyph)}<span>${label}</span></button>
   </div>
   <div class="gd-track-lane" data-scrub>
    <div class="gd-track-clip">
      <i class="gd-track-diamonds" aria-hidden="true"></i>
      <button type="button" data-grip="start" aria-label="Anfang von ${label} verschieben"></button>
      <button type="button" data-grip="move" aria-label="${label} verschieben"><span></span></button>
      <button type="button" data-grip="end" aria-label="Ende von ${label} verschieben"></button>
    </div>
   </div></div>`;
}
export function describeTrack(row, frames) {
  const controls = row.layers.map(itemMotion);
  const {start, end} = spanOf(controls, frames);
  const effect = controls.every(c => c.effect === controls[0].effect)
    ? motionEffects[controls[0].effect]
    : 'Gemischt';
  const label = row.caption === row.name ? '' : row.name + ' · ';
  return {start, end, description: label + effect, span: seconds(start) + ' – ' + seconds(end)};
}
export function paintTrack(line, row, frames) {
  const {start, end, span, description} = describeTrack(row, frames);
  const clip = line.querySelector('.gd-track-clip');
  clip.style.left = (start * 100) / frames + '%';
  clip.style.width = ((end - start) * 100) / frames + '%';
  clip.querySelector('span').textContent = description;
  const diamonds = clip.querySelector('.gd-track-diamonds');
  const points = row.layers[0].motion?.keys?.points;
  const positions = points?.map(p => p.at).join() || '';
  if (diamonds.dataset.at !== positions) {
    diamonds.dataset.at = positions;
    diamonds.replaceChildren(
      ...(points || []).map(p => {
        const mark = line.ownerDocument.createElement('i');
        mark.style.left = p.at / 100 + '%';
        return mark;
      })
    );
  }
  for (const button of clip.querySelectorAll('button')) {
    button.title = button.getAttribute('aria-label') + ' · ' + span + ' · ← →';
    button.setAttribute('aria-description', span + '. Mit Pfeiltasten verschieben.');
  }
}
export function drawScale(root, frames) {
  const px = root.clientWidth / frames;
  const step = [1, 2, 5, 10, 25, 50, 100, 150, 300].find(n => px * n > 48) || frames;
  const count = Math.floor(frames / step);
  const labels = [];
  for (let i = 0; i <= count; i++) {
    const at = i * step;
    if (at > 0 && (frames - at) * px < 15) continue;
    const marker = root.ownerDocument.createElement('span');
    marker.style.left = (at * 100) / frames + '%';
    marker.textContent = seconds(at);
    labels.push(marker);
  }
  root.replaceChildren(...labels);
  root.closest('.gd-track-bed').style.setProperty('--step', (step * 100) / frames + '%');
}
export function trackClock(frame) {
  return (frame / fps).toLocaleString('de-DE', {minimumFractionDigits: 2, maximumFractionDigits: 2}) + ' s';
}

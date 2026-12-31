import {animatedIllustrations, canMoveDrawing} from './motion-drawings.js';
import {templateById} from './templates.js';
import {
  motionLooks,
  motionEffects,
  motionTransitions,
  motionOverlays,
  motionCampaigns
} from '../workflows/design-model.mjs';
import {layerTitle} from './layer-panel.js';
import {btn, esc, icon, small, tabs, pixels} from './ui.js';
import {fps, clock, isVisible, itemMotion, pageMotion} from './motion.js';

const seconds = frames => (frames / fps).toLocaleString('de-DE', {maximumFractionDigits: 2}) + ' s';
const choices = (labels, current) =>
  Object.entries(labels)
    .map(
      ([id, label]) => `<option value="${esc(id)}" ${id === current ? 'selected' : ''}>${esc(label)}</option>`
    )
    .join('');
const exitLabels = {none: 'Bleibt stehen', fade: 'Ausblenden', lift: 'Nach oben', shrink: 'Verkleinern'};
const marks = {
  still: 'M6 4h12v16H6z M9 8h6 M9 12h4',
  editorial: 'M6 4h13v13H6z M3 7v13h13 M9 13l4-4 3 3',
  burst:
    'M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2 M12 8a4 4 0 1 1 0 8 4 4 0 0 1 0-8z',
  flow: 'M3 7h15l-4-4m6 14H5l4 4M7 12h10',
  launch: 'M12 20V4m-7 7 7-7 7 7M5 16v4m14-4v4',
  reveal: 'M5 5h14v14H5z M10 5v14 M14 9l2 3-2 3',
  story: 'M4 5h16M12 5v14M8 19h8 M19 12v8',
  sketch: 'M3 20c0-6 7-6 6-2s-2 5 5-1 M10 12l1-4 6-6 4 4-6 6-5 1z'
};
function lookTiles(look) {
  return `<div class="gd-motion-looks">${Object.entries(motionLooks)
    .filter(([id]) => id !== 'illustration')
    .map(
      ([id, title]) =>
        `<button type="button" class="gd-motion-choice" data-gd="motion-look" data-value="${id}" aria-pressed="${look === id}"><svg class="gd-glyph" viewBox="0 0 24 24" aria-hidden="true"><path d="${marks[id]}" /></svg><span>${title}</span></button>`
    )
    .join('')}</div>`;
}
export function motionLayout(pages, indices) {
  return `<div class="gd-motion-workspace">
  <div class="gd-motion-view">
   <div class="gd-motion-stage"><canvas data-movie aria-label="Animationsvorschau"></canvas></div>
   <div class="gd-motion-controls">
    ${small('motion-play', 'play', 'Abspielen', '', 'disabled')}
    <output data-time></output>
    <input data-seek type="range" min="0" max="1" value="0" step="1" disabled aria-label="Videoposition">
    <output data-duration></output>
    ${small('motion-loop', 'restart', 'Wiederholen', '', 'aria-pressed="false"')}
   </div>
   ${pages.length > 1 ? `<div class="gd-motion-strip" aria-label="Seiten">${pages.map((_, i) => `<button type="button" data-gd="motion-page" data-value="${i}" aria-label="Seite ${indices[i] + 1}"><canvas aria-hidden="true"></canvas><span>${indices[i] + 1}</span><small></small></button>`).join('')}</div>` : ''}
  </div>
  <div class="gd-motion-settings">
    <div class="gd-mode-row">${tabs(
      [
        ['page', 'Seite', 'design'],
        ['layer', 'Ebene', 'layers'],
        ['output', 'Video', 'film']
      ],
      'page',
      'motion-tab'
    )}</div>
    <div class="gd-motion-form"></div>
  </div>
 </div>
 <footer class="gd-pop-foot gd-motion-foot">
  <div class="gd-motion-report"><span role="status" aria-live="polite">Vorschau wird geladen …</span><progress hidden max="1"></progress></div>
  ${btn('motion-to-video', 'film', 'Als Video', 'gd-outline')}
  ${btn('motion-apply', 'check', 'Übernehmen', 'gd-primary')}
  ${btn('motion-download', 'download', 'Download', 'gd-outline', '', 'hidden disabled')}
  ${btn('motion-post', 'calendar', 'Beitrag planen', 'gd-primary', '', 'hidden disabled')}
  ${btn('motion-cancel', 'x', 'Abbrechen', 'gd-outline', '', 'hidden')}
 </footer>`;
}
function drawingButton(look, style = 'gd-soft') {
  const picked = look === 'illustration';
  return btn(
    'motion-look',
    picked ? 'check' : 'sparkles',
    motionLooks.illustration,
    style,
    'illustration',
    `aria-pressed="${picked}"`
  );
}
function campaignButton(page, look) {
  const active = Object.hasOwn(motionCampaigns, look);
  const id = active ? look : templateById(page.template)?.season;
  const selected = Object.hasOwn(motionCampaigns, id);
  const drawings = animatedIllustrations(page).length > 0;
  const action =
    drawings && !selected
      ? drawingButton(look, 'gd-theme-suggest')
      : selected
        ? btn(
            'motion-theme',
            active ? 'check' : 'film',
            motionCampaigns[id] + (active ? '' : ' animieren'),
            'gd-theme-suggest',
            id,
            `aria-pressed="${active}"`
          )
        : '';
  return `<div class="gd-theme-action" data-picked="${active || (look === 'illustration' && drawings)}">${action}
 <label class="gd-theme-pick">${action ? '' : icon('film') + '<span>Aktionsstil wählen</span>'}${icon('chevron-down')}
 <select data-theme-select aria-label="Aktionsstil wählen">
 <option value="" disabled ${active ? '' : 'selected'}>Aktionsstil wählen</option>
 ${choices(motionCampaigns, active ? id : '')}</select></label></div>${drawings && selected ? drawingButton(look) : ''}`;
}
export function pageForm(page, multi, index) {
  const {look, frames, transition, overlay} = pageMotion(page);
  return `${campaignButton(page, look)}${lookTiles(look)}
  <label class="gd-motion-speed"><span>Dauer <output>${seconds(frames)}</output></span>
   <input type="range" data-frames min="25" max="300" step="5" value="${frames}" aria-label="Seitendauer in Sekunden" aria-valuetext="${seconds(frames)}">
  </label>
  <label>Effekt<select data-overlay>${choices(motionOverlays, overlay)}</select></label>
  ${
    multi
      ? `<label>Übergang ${index ? 'zur Seite' : 'zwischen Seiten'}<select data-transition>${choices(motionTransitions, transition)}</select></label>
  ${btn('motion-all', 'layers', look === 'illustration' ? 'Alle Motive beleben' : 'Auf alle Seiten anwenden', 'gd-soft')}`
      : ''
  }`;
}
export function targets(page) {
  const result = [],
    seen = new Set();
  const pickable = page.layers
    .filter(isVisible)
    .filter(l => !l.locked && (l.type !== 'text' || l.text.trim()));
  for (const l of [...pickable].reverse()) {
    if (l.group && !seen.has(l.group)) {
      seen.add(l.group);
      const layers = pickable.filter(x => x.group === l.group);
      const title = layers.find(x => x.type === 'text') || l;
      if (layers.length > 1 && !page.layers.some(x => x.group === l.group && x.locked)) {
        result.push({name: 'Gruppe · ' + layerTitle(title), id: 'g:' + l.group, layers});
      }
    }
    result.push({name: layerTitle(l), id: 'l:' + l.id, layers: [l]});
  }
  return result;
}
export function layerForm(page, target, list) {
  if (!target)
    return `<div class="gd-empty">${icon('layers')}Keine sichtbare, entsperrte Ebene auf dieser Seite.</div>`;
  const {effect, start, end, exit} = itemMotion(target.layers[0]);
  const {frames} = pageMotion(page);
  const effects = {...motionEffects};
  if (!target.layers.every(l => l.type === 'text')) {
    delete effects.type;
    delete effects.strike;
  }
  if (!target.layers.every(l => l.shape === 'ink')) delete effects.trace;
  const labels = Object.fromEntries(list.map(t => [t.id, t.name]));
  const mixed = target.layers.some(
    l => JSON.stringify(itemMotion(l)) !== JSON.stringify(itemMotion(target.layers[0]))
  );
  return `${canMoveDrawing(target.layers) ? drawingButton(pageMotion(page).look) : ''}<label>Auswahl<select data-target>${choices(labels, target.id)}</select></label>
    ${mixed ? '<small>Die Gruppe hat unterschiedliche Einstellungen.</small>' : ''}
    <div class="gd-motion-pair">
      <label>Einstieg<select data-effect>${choices(effects, effect)}</select></label>
      <label>Ausgang<select data-exit>${choices(exitLabels, exit)}</select></label>
    </div>
    <div class="gd-motion-timing"><div><b>Sichtbar</b><output data-window>${seconds((frames * start) / 1000)} – ${seconds((frames * end) / 1000)}</output></div>
      <div class="gd-motion-trim"><i></i><input aria-label="Einblenden ab" type="range" data-time-key="start" min="0" max="1000" step="5" value="${start}">
       <input aria-label="Sichtbar bis" type="range" data-time-key="end" min="0" max="1000" step="5" value="${end}"></div>
    </div>
    <div class="gd-travel-entry">
    ${btn('motion-path', 'route', target.layers.some(l => l.motion?.path) ? 'Pfad bearbeiten' : 'Bewegungspfad', 'gd-soft')}
    ${btn('motion-keys', 'keyframe', 'Keyframes' + (target.layers[0].motion?.keys ? ' · ' + target.layers[0].motion.keys.points.length : ''), 'gd-soft')}
    ${small('motion-reset', 'undo', 'Ebene zurücksetzen')}</div>`;
}
export function outputForm(formats, format, frames, caption, canAttach) {
  return `<label>Videoformat<select data-video-format ${formats?.length ? '' : 'disabled'}>${formats?.length ? formats.map((f, i) => `<option value="${i}" ${format === i ? 'selected' : ''}>${f.label} · ${pixels(f.config)}</option>`).join('') : `<option>${formats ? 'Nicht verfügbar' : 'Formate werden geprüft …'}</option>`}</select></label>
 <small>${clock(frames)} · ${fps} Bilder/s · Ohne Ton</small>
 ${formats && !formats.length ? '<p role="alert">Kein Video-Encoder verfügbar. Öffne das Design in einem aktuellen Browser mit WebCodecs.</p>' : ''}
 ${canAttach ? (caption !== null ? `<label>Beitragstext<textarea data-motion-caption rows="5" maxlength="20000" placeholder="Optional">${esc(caption)}</textarea></label>` : '<small>Dein Beitragstext bleibt erhalten.</small>') : '<small>Dein Beitrag enthält bereits Medien. Für ein Video brauchst du einen Beitrag ohne Anhänge.</small>'}`;
}
export {seconds};

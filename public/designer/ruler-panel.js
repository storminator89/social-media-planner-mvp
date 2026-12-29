import {btn, small, icon, decide, popup} from './ui.js';
import {
  axes,
  changeGuide,
  dimension,
  fromPixel,
  markPixel,
  applyGuides,
  layoutGuides,
  blankGuides
} from './guide-math.js';

const settings = size => ({
  columns: 3,
  rows: 3,
  margin: Math.round(Math.min(size.width, size.height) * 0.05),
  gap: 0
});
const labels = {columns: 'Spalten', rows: 'Zeilen', margin: 'Rand in px', gap: 'Abstand in px'};
const templates = [
  ['2', 'Hälften', 2, 2],
  ['3', 'Drittel', 3, 3],
  ['columns', 'Spalten', 3, 1],
  ['frame', 'Rand', 1, 1]
];
const caption = axis => (axis === 'x' ? 'Senkrecht' : 'Waagerecht');
const gridIcon = (x, y) => `<svg viewBox="0 0 40 30" aria-hidden="true">
  <rect x="1" y="1" width="38" height="28" rx="3"/>
  ${x + y === 2 ? '<rect x="6" y="6" width="28" height="18" rx="1.5"/>' : Array.from({length: x - 1}, (_, i) => `<path d="M${(40 / x) * (i + 1)} 2v26"/>`).join('') + Array.from({length: y - 1}, (_, i) => `<path d="M2 ${(30 / y) * (i + 1)}h36"/>`).join('')}
 </svg>`;
export function rulerPanel({s, stage, gridConfig}) {
  const {guides} = s.page,
    locked = guides?.locked,
    visible = stage.rulers.visible;
  const config = gridConfig || settings(s.size);
  return `<div class="gd-panel-stack gd-ruler-tools">
  <div class="gd-row">${btn('guide-visible', visible ? 'eye' : 'hidden', visible ? 'Eingeblendet' : 'Einblenden', 'gd-soft', '', `aria-pressed="${visible}"`)}
  ${guides ? small('guide-lock', locked ? 'unlock' : 'lock', locked ? 'Entsperren' : 'Sperren', '', 'aria-pressed="' + !!locked + '"') : ''}</div>
  ${
    locked
      ? `<div class="gd-empty">${icon('lock')} Linien gesperrt${btn('guide-lock', 'unlock', 'Entsperren', 'gd-outline')}</div>`
      : `
  <section><h3>Raster</h3>
   <div class="gd-rule-grid">${templates.map(([id, text, x, y]) => `<button type="button" class="gd-rule-preset" data-gd="guide-pattern" data-value="${id}">${gridIcon(x, y)}${text}</button>`).join('')}</div>
  </section>
  <details ${gridConfig ? 'open' : ''}><summary>Eigenes Raster</summary>
   <div class="gd-two-fields">${Object.keys(labels)
     .map(
       key =>
         `<label>${labels[key]}<input data-grid-setting="${key}" type="number" step="1" min="${key === 'rows' || key === 'columns' ? 1 : 0}" max="${key === 'rows' || key === 'columns' ? 12 : Math.max(s.size.width, s.size.height)}" value="${config[key]}"></label>`
     )
     .join('')}</div>
   ${btn('guide-pattern', 'gridlines', 'Raster anwenden', 'gd-primary', 'custom')}
  </details>
  ${axes
    .map(axis => {
      const length = dimension(s.size, axis);
      return `<section>
     <h3>${caption(axis)} · px</h3>
     <div class="gd-rule-values">
      ${(guides?.[axis] || [])
        .map(mark => {
          const value = markPixel(mark, length),
            ref = axis + ':' + mark;
          return `<div>${btn('guide-edit', '', String(value), 'gd-tab', ref, 'title="Position ändern"')}${small('guide-remove', 'x', caption(axis) + ' ' + value + ' px entfernen', ref)}</div>`;
        })
        .join('')}
      ${btn('guide-edit', 'plus', 'Linie', 'gd-outline', axis, 'aria-label="' + caption(axis) + 'e Linie hinzufügen"')}
     </div></section>`;
    })
    .join('')}`
  }
  ${guides && s.data.pages.length > 1 ? btn('guide-all', 'layers', 'Für alle Seiten', 'gd-soft') : ''}
  ${guides && !locked ? btn('guide-clear', 'trash', 'Linien entfernen', 'gd-plain') : ''}
  </div>`;
}
function position(root, axis, current, length) {
  const value = current ? markPixel(current, length) : length / 2;
  const modal = popup(
    root,
    caption(axis) + 'e Linie',
    `
 <div class="gd-pop-body"><label>Position in Pixeln<input type="number" data-guide-input step="0.01" value="${value}" min="0.01" max="${length - 0.01}"></label>
 <small>${length} px ${axis === 'x' ? 'Seitenbreite' : 'Seitenhöhe'}</small></div>
 <footer class="gd-pop-foot">${btn('dismiss', '', 'Abbrechen')}${btn('guide-apply', 'check', 'Übernehmen', 'gd-primary')}</footer>`,
    'gd-confirm'
  );
  const field = modal.querySelector('[data-guide-input]');
  const ok = modal.querySelector('[data-gd=guide-apply]');
  field.required = true;
  field.focus();
  field.select();
  ok.onclick = () => {
    if (field.reportValidity()) modal.close('apply');
  };
  field.onkeydown = e => {
    if (e.key === 'Enter') {
      e.preventDefault();
      ok.click();
    }
  };
  return new Promise(resolve => {
    modal.onclose = () =>
      resolve(modal.returnValue === 'apply' ? fromPixel(field.valueAsNumber, length) : null);
  });
}
export async function guideAction(ctx, key, value) {
  const {stage, s, root} = ctx;
  const data = s.page.guides || blankGuides();
  const [axis, index] = value.split(':');
  const previous = Number(index) || null;
  if (key === 'guide-visible') {
    stage.rulers.show(!stage.rulers.visible);
    stage.fit();
    ctx.update('tools');
    if (ctx.panel === 'guides') ctx.selectPanel('guides');
    return;
  }
  if (key === 'guide-all') {
    const affected = s.data.pages.filter(p => p !== s.page && !p.guides?.locked);
    if (!affected.length) throw Error('Die übrigen Seiten sind gesperrt.');
    if (
      affected.some(p => p.guides) &&
      !(await decide(
        root,
        'Hilfslinien übernehmen?',
        'Die Linien auf den anderen entsperrten Seiten werden ersetzt.',
        'Übernehmen'
      ))
    )
      return;
    s.change(
      () => {
        for (const p of affected) applyGuides(p, data);
      },
      {event: 'guides'}
    );
    ctx.notify(
      'Auf ' + affected.length + ' weitere ' + (affected.length === 1 ? 'Seite' : 'Seiten') + ' übertragen.'
    );
    return;
  }
  if (data.locked && key !== 'guide-lock') return;
  let draft;
  if (key === 'guide-lock') draft = {...data, locked: !data.locked};
  if (key === 'guide-clear') draft = null;
  if (key === 'guide-remove') draft = changeGuide(data, axis, previous, null);
  if (key === 'guide-edit') {
    const mark = await position(root, axis, previous, dimension(s.size, axis));
    if (!mark) return;
    draft = changeGuide(data, axis, previous, mark);
  }
  if (key === 'guide-pattern') {
    if (value === 'custom') {
      const config = {};
      for (const field of root.querySelectorAll('[data-grid-setting]')) {
        field.required = true;
        if (!field.reportValidity()) return;
        config[field.dataset.gridSetting] = field.valueAsNumber;
      }
      draft = layoutGuides(s.size, config);
      ctx.gridConfig = config;
    } else {
      const preset = templates.find(([id]) => id === value);
      if (!preset) return;
      draft = layoutGuides(s.size, {
        columns: preset[2],
        rows: preset[3],
        margin: value === 'frame' ? settings(s.size).margin : 0
      });
      ctx.gridConfig = null;
    }
  }
  if (draft === undefined) return;
  if (!stage.rulers.visible) {
    stage.rulers.show();
    stage.fit();
  }
  s.change((_, page) => applyGuides(page, draft), {event: 'guides'});
}

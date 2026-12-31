import {btn, esc, small} from './ui.js';
import {penCount} from './pen-geometry.js';
const action = (key, icon, label, style = '', value = '') =>
  btn('pen-' + key, icon, label, style, value, `title="${esc(label)}" aria-label="${esc(label)}"`);
const tool = (id, name, icon) => action('mode', icon, name, '', id);
export function penControls({s, library}, item) {
  const colors = [
    ...new Set(
      [
        ...(library.index.market?.profile?.colors || []),
        ...s.layers.filter(l => !l.hidden).map(l => l.color),
        s.page.background,
        '#ffffff',
        '#151428',
        '#6446dd',
        '#ee5044',
        '#ffc153',
        '#11815f'
      ].filter(c => /^#[\da-f]{6}$/i.test(c))
    )
  ].slice(0, 6);
  return `<div class="gd-pen-top">
 <div>${tool('pen', 'Zeichnen', 'nib')}${tool('edit', 'Punkte', 'move')}${tool('hand', 'Verschieben', 'hand')}</div>
 <div>${small('pen-undo', 'undo', 'Rückgängig')}${small('pen-redo', 'redo', 'Wiederholen')}</div>
 <div>${small('pen-clean', 'eye', 'Vorschau ohne Punkte')}${small('pen-fit', 'full', 'Ganze Seite')}${small('pen-detail', 'target', 'Auf die Form zoomen')}</div>
 </div>
 <div class="gd-pen-layout">
  <div class="gd-pen-view">
    <canvas tabindex="0" aria-label="Pfad zeichnen und Punkte verschieben"></canvas>
    <div class="gd-pen-hint">
      <b>Klicken für Ecken · Ziehen für Kurven</b>
      <div>${action('seed', 'draw-arc', 'Welle', '', 'wave')}${action('seed', 'heart', 'Herz', '', 'heart')}${action('seed', 'label', 'Etikett', '', 'ticket')}</div>
    </div>
    <div class="gd-pen-scale">
      ${small('pen-zoom', 'minus', 'Verkleinern', 'out')}
      <output data-scale></output>${small('pen-zoom', 'plus', 'Vergrößern', 'in')}
    </div>
  </div>
  <div class="gd-pen-settings">
    <div class="gd-pen-actions">
     ${action('curve', 'draw-arc', 'Kurve', '', 'smooth')}
     ${action('curve', 'draw-line', 'Ecke', '', 'corner')}
     ${small('pen-delete', 'trash', 'Punkt entfernen')}
     ${action('close', 'route', 'Pfad schließen')}
     ${action('new', 'plus', 'Neuer Teilpfad')}
    </div>
    <div class="gd-pen-coordinates">${['X', 'Y'].map((a, i) => `<label>${a}<input type="number" step="any" min="-16384" max="32768" data-pen-pos="${i}" aria-label="Position ${a}"></label>`).join('')}</div>
    <div class="gd-pen-paint">
      <div class="gd-pen-kinds">
      <input type="color" aria-label="Pfadfarbe" data-pen-ink>
      ${action('kind', 'draw', 'Kontur', '', 'outline')}${action('kind', 'shape', 'Fläche', '', 'fill')}
      </div>
      <div class="gd-pen-swatches">${colors.map(c => `<button type="button" data-gd="pen-swatch" data-value="${c}" aria-label="Farbe ${c}" title="${c}"></button>`).join('')}</div>
      <div data-pen-stroke>
        <label class="gd-pen-weight">Stärke<input type="range" data-pen-width min="1" max="180" step="0.5" aria-label="Strichstärke"><output></output></label>
        <div class="gd-pen-ends">
        <label>Enden<select data-pen-field="cap"><option value="round">Rund</option><option value="butt">Flach</option><option value="square">Eckig</option></select></label>
        <label>Ecken<select data-pen-field="join"><option value="round">Rund</option><option value="miter">Spitz</option><option value="bevel">Schräg</option></select></label></div>
      </div>
      <label data-pen-holes class="gd-check"><input type="checkbox" data-pen-cut> Überlappungen ausstanzen</label>
      ${item?.photoFill || item?.gradient ? '<small>Eine neue Farbe ersetzt die Füllung.</small>' : ''}
    </div>
  </div>
 </div>
 <footer class="gd-pop-foot">
 <small data-pen-stats></small><span role="alert" hidden></span>
 ${action('dismiss', '', 'Abbrechen')}${action('apply', 'check', item ? 'Übernehmen' : 'Einfügen', 'gd-primary')}
 </footer>`;
}

export function linkPen(dlg, session, state, view) {
  const q = sel => dlg.querySelector(sel),
    all = sel => dlg.querySelectorAll(sel);
  const get = name => q('[data-gd="pen-' + name + '"]');
  const controls = Object.fromEntries(
    ['delete', 'new', 'close', 'apply', 'detail', 'undo', 'redo', 'clean'].map(key => [key, get(key)])
  );
  const weight = q('[data-pen-width]'),
    swatches = all('[data-gd="pen-swatch"]'),
    modes = all('[data-gd="pen-mode"]'),
    kinds = all('[data-gd="pen-kind"]');
  const positions = all('[data-pen-pos]'),
    curves = all('[data-gd="pen-curve"]'),
    fields = all('[data-pen-field]');
  const closeLabel = controls.close.querySelector('span'),
    status = q('[data-pen-stats]'),
    message = q('.gd-pop-foot [role=alert]');
  for (const el of swatches) el.style.backgroundColor = el.dataset.value;
  function sync() {
    const {path, data, point, selected} = session;
    const count = penCount(data.paths);
    controls.undo.disabled = !session.canUndo;
    controls.redo.disabled = !session.canRedo;
    controls.apply.disabled = !session.valid || !view.drawable;
    controls.new.disabled = !session.valid;
    controls.detail.disabled = !session.valid;
    controls.delete.disabled = !selected;
    controls.close.disabled = !path || path.knots.length < 12;
    const text = path?.closed ? 'Pfad öffnen' : 'Pfad schließen';
    if (closeLabel.textContent !== text) {
      closeLabel.textContent = text;
      controls.close.title = text;
      controls.close.setAttribute('aria-label', text);
    }
    controls.clean.setAttribute('aria-pressed', String(state.clean));
    for (const el of modes)
      el.setAttribute('aria-pressed', String(!state.clean && state.mode === el.dataset.value));
    for (const el of kinds)
      el.setAttribute('aria-pressed', String(data.outline === (el.dataset.value === 'outline')));
    for (const el of curves) el.disabled = !selected || path.knots.length < 12;
    for (const el of positions) {
      el.disabled = !selected;
      if (el !== document.activeElement)
        el.value = selected
          ? String(Math.round(path.knots[point + Number(el.dataset.penPos)] * 10) / 10)
          : '';
    }
    for (const el of fields) el.value = data[el.dataset.penField];
    for (const el of swatches) el.setAttribute('aria-pressed', String(el.dataset.value === data.color));
    q('[data-pen-cut]').checked = data.rule === 'evenodd';
    q('[data-pen-holes]').hidden = data.outline;
    q('[data-pen-stroke]').hidden = !data.outline;
    q('[data-pen-ink]').value = data.color;
    weight.max = Math.max(180, Math.ceil(data.weight));
    weight.value = data.weight;
    weight.nextElementSibling.textContent =
      (Math.round(data.weight * 10) / 10).toLocaleString('de-DE') + ' px';
    q('[data-scale]').textContent = view.percent + ' %';
    q('.gd-pen-hint').hidden = !!count || state.clean;
    status.textContent = count
      ? count +
        (count === 1 ? ' Punkt' : ' Punkte') +
        (data.paths.length > 1 ? ' · ' + data.paths.length + ' Pfade' : '')
      : 'Neuer Pfad';
    status.hidden = !message.hidden;
  }
  return {
    sync,
    message(text = '') {
      message.textContent = text;
      message.hidden = !text;
      status.hidden = !!text;
    }
  };
}
